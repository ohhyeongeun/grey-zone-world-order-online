/** 국가별 AI 에이전트(가상 모델). 실제 정부의 의도를 아는 것처럼 표현하지 않는다.
 * 모든 결정은 '◯◯(모델)'의 효용 계산 결과로만 로그에 남는다. 관계 초기값도 게임 가정치(SIM)다. */
import { COUNTRY_BY_ISO2 } from '../data/countries';
import type { EconState } from './econ';
import { clamp } from './util';

export const AGENT_ISO = ['US', 'CN', 'RU', 'UA', 'KR', 'KP', 'JP', 'TW', 'IL', 'IR', 'SA', 'AE', 'TR', 'IN', 'PK', 'DE', 'FR', 'GB', 'PL', 'EG', 'QA', 'PH'];
export const POLICIES = ['negotiate', 'jointInvestigation', 'sanctions', 'tradeCoop', 'infraInvest', 'defensePosture', 'emergencyEcon', 'humanitarianAid'] as const;
export type Policy = typeof POLICIES[number];
export const POLICY_KO: Record<Policy, string> = { negotiate: '외교 협상', jointInvestigation: '국제 공동조사', sanctions: '경제 제재', tradeCoop: '무역 협력', infraInvest: '인프라 투자', defensePosture: '방어 태세 강화', emergencyEcon: '긴급 경제정책', humanitarianAid: '인도주의 지원' };
export interface Agent {
  iso2: string; power: number; energySecurity: number; tech: number; resilience: number; domestic: number;
  goals: { security: number; economy: number; prestige: number; humanitarian: number }; risk: number; credibility: number;
  last?: { policy: Policy; target?: string; day: number; why: string };
}
export interface AgentState { agents: Record<string, Agent>; rel: Record<string, Record<string, number>>; sanctions: { by: string; on: string; day: number; strength: number }[] }

/** 관계 초기값(−100~100) — 공개 외교 관계를 거칠게 요약한 게임 가정(SIM). 기본 0 */
const REL0: [string, string, number][] = [
  ['US', 'KR', 70], ['US', 'JP', 70], ['US', 'GB', 75], ['US', 'DE', 55], ['US', 'FR', 55], ['US', 'PL', 65], ['US', 'IL', 60], ['US', 'TW', 45], ['US', 'PH', 55], ['US', 'SA', 35], ['US', 'AE', 40], ['US', 'QA', 40], ['US', 'IN', 35], ['US', 'UA', 45],
  ['US', 'CN', -30], ['US', 'RU', -45], ['US', 'IR', -80], ['US', 'KP', -75], ['CN', 'RU', 50], ['CN', 'KP', 45], ['CN', 'TW', -60], ['CN', 'JP', -25], ['CN', 'PH', -40], ['CN', 'IN', -20], ['CN', 'PK', 55],
  ['RU', 'UA', -95], ['RU', 'IR', 40], ['RU', 'KP', 45], ['RU', 'PL', -60], ['RU', 'GB', -50], ['RU', 'DE', -40], ['UA', 'PL', 55], ['UA', 'GB', 60], ['UA', 'DE', 50], ['UA', 'FR', 50],
  ['KR', 'JP', 35], ['KR', 'KP', -55], ['KR', 'PL', 50], ['JP', 'TW', 35], ['IL', 'IR', -90], ['SA', 'IR', -25], ['AE', 'IR', -15], ['QA', 'IR', 10], ['TR', 'IL', -30], ['IN', 'PK', -65], ['EG', 'IL', 10], ['SA', 'AE', 50], ['DE', 'FR', 70], ['GB', 'FR', 55], ['PL', 'DE', 45],
];
export function initAgents(): AgentState {
  const rel: AgentState['rel'] = {};
  for (const a of AGENT_ISO) { rel[a] = {}; for (const b of AGENT_ISO) rel[a][b] = a === b ? 100 : 0; }
  for (const [a, b, v] of REL0) { if (rel[a] && rel[b]) { rel[a][b] = v; rel[b][a] = v; } }
  const agents: Record<string, Agent> = {};
  for (const iso of AGENT_ISO) {
    const c = COUNTRY_BY_ISO2[iso];
    const gdp = c?.sim.gdp ?? 100;
    agents[iso] = {
      iso2: iso, power: clamp(Math.log10(gdp) * 22 + (c?.sim.defense ?? 2) * 2, 5, 100), energySecurity: clamp(60 - (c?.sim.energyImp ?? 50) * 0.4, 5, 100),
      tech: clamp(Math.log10(gdp) * 18, 5, 95), resilience: clamp((c?.sim.stability ?? 50) * 0.9, 5, 95), domestic: c?.sim.stability ?? 50,
      goals: { security: 0.35, economy: 0.35, prestige: 0.15, humanitarian: 0.15 }, risk: 0.3 + ((iso.charCodeAt(0) + iso.charCodeAt(1)) % 5) * 0.1, credibility: 60,
    };
  }
  return { agents, rel, sanctions: [] };
}
/** 주 1회 의사결정: 효용 = 목표 가중치 × 기대효과 − 위험·비용 + 성향 잡음 */
export function stepAgentsWeek(as: AgentState, econ: EconState, day: number, rand: () => number, log: (s: string) => void) {
  for (const a of Object.values(as.agents)) {
    const c = econ.countries[a.iso2]; if (!c) continue;
    const threat = c.gpr / 100, econStress = clamp((c.cpi - c.base.cpi) / 10 + (c.base.growth - c.growth) / 4, 0, 1);
    const rivals = Object.entries(as.rel[a.iso2]).filter(([k, v]) => k !== a.iso2 && v < -40).map(([k]) => k);
    const friends = Object.entries(as.rel[a.iso2]).filter(([k, v]) => k !== a.iso2 && v > 40).map(([k]) => k);
    const U: Record<Policy, number> = {
      negotiate: a.goals.security * threat * 0.8 + 0.1 - a.risk * 0.1,
      jointInvestigation: 0.15 + (econ.global.shippingRisk + econ.global.energyRisk) * 0.2,
      sanctions: rivals.length ? a.goals.prestige * 0.4 + threat * 0.3 - econStress * 0.4 + a.risk * 0.2 : -1,
      tradeCoop: a.goals.economy * (0.3 + econStress * 0.6),
      infraInvest: (100 - a.resilience) / 100 * 0.5,
      defensePosture: a.goals.security * threat * (0.6 + a.risk * 0.6),
      emergencyEcon: econStress * 0.9,
      humanitarianAid: a.goals.humanitarian * (Object.values(econ.intensity).reduce((x, y) => x + y, 0) / 10),
    };
    let best: Policy = 'tradeCoop', bu = -9;
    for (const p of POLICIES) { const u = U[p] + (rand() - 0.5) * 0.15 * (0.5 + a.risk); if (u > bu) { bu = u; best = p; } }
    let target: string | undefined;
    const why = `위협 ${threat.toFixed(2)} · 경제 스트레스 ${econStress.toFixed(2)} · 위험성향 ${a.risk.toFixed(1)}`;
    switch (best) {
      case 'sanctions': {
        target = rivals[Math.floor(rand() * rivals.length)];
        as.sanctions.push({ by: a.iso2, on: target, day, strength: 0.3 + rand() * 0.4 });
        as.rel[a.iso2][target] = clamp(as.rel[a.iso2][target] - 5, -100, 100); as.rel[target][a.iso2] = clamp(as.rel[target][a.iso2] - 5, -100, 100);
        econ.shocks.push({ id: `sx${day}${a.iso2}`, label: `[SIM] ${a.iso2}→${target} 제재`, kind: 'demand', size: -0.02, countries: [target], halfLifeDays: 120, startedAt: day, mode: 'SIM' });
        break;
      }
      case 'negotiate': case 'jointInvestigation': {
        target = (rivals.length ? rivals : friends)[Math.floor(rand() * Math.max(1, (rivals.length ? rivals : friends).length))];
        if (target) { as.rel[a.iso2][target] = clamp(as.rel[a.iso2][target] + 3, -100, 100); as.rel[target][a.iso2] = clamp(as.rel[target][a.iso2] + 2, -100, 100); }
        for (const k of Object.keys(econ.intensity)) econ.intensity[k] = clamp(econ.intensity[k] - 0.003, 0, 1);
        break;
      }
      case 'tradeCoop': target = friends[Math.floor(rand() * Math.max(1, friends.length))]; if (target) econ.shocks.push({ id: `tc${day}${a.iso2}`, label: `[SIM] ${a.iso2} 무역협력`, kind: 'demand', size: 0.005, countries: [a.iso2, target], halfLifeDays: 90, startedAt: day, mode: 'SIM' }); break;
      case 'infraInvest': a.resilience = clamp(a.resilience + 1.5, 0, 100); break;
      case 'defensePosture': econ.shocks.push({ id: `dp${day}${a.iso2}`, label: `[SIM] ${a.iso2} 방어태세`, kind: 'defense', size: 0.05, countries: [a.iso2], halfLifeDays: 365, startedAt: day, mode: 'SIM' }); break;
      case 'emergencyEcon': econ.shocks.push({ id: `ee${day}${a.iso2}`, label: `[SIM] ${a.iso2} 긴급경제정책`, kind: 'demand', size: 0.01, countries: [a.iso2], halfLifeDays: 60, startedAt: day, mode: 'SIM' }); break;
      case 'humanitarianAid': a.credibility = clamp(a.credibility + 1, 0, 100); break;
    }
    a.last = { policy: best, target, day, why };
    if (rand() < 0.35) log(`[가상 모델] ${COUNTRY_BY_ISO2[a.iso2]?.ko ?? a.iso2}(모델): ${POLICY_KO[best]}${target ? ` → ${COUNTRY_BY_ISO2[target]?.ko ?? target}` : ''} (근거: ${why}) — 실제 정부 의도와 무관`);
  }
  as.sanctions = as.sanctions.filter((s) => day - s.day < 365);
}
