/** 게임 상태와 진행(틱) 로직 — UI와 분리된 순수 TS 모듈(테스트 대상). */
import type { AdapterStatus, DataMode, IntelEvent, LogEntry, Mode, RoleId, Severity } from '../types';
import { ROLE_BY_ID, SCORE_KEYS, type ScoreKey } from '../data/roles';
import { CONFLICTS, SNAPSHOT_DATE } from '../data/conflicts';
import { CITIES } from '../data/cities';
import { ACTS } from '../data/campaign';
import { REPLAY_BY_ID } from '../data/replay';
import { COUNTRY_BY_ISO2 } from '../data/countries';
import { initEcon, stepEconDay, type EconState } from './econ';
import { initDefense, stepDefenseDay, type DefenseState } from './defense';
import { initAgents, stepAgentsWeek, type AgentState } from './agents';
import { initDepartments, makeTask, processTasks, canAssign, type Department, type Task, type TaskType } from './departments';
import { MISSION_TEMPLATES, stepReady, templateFor, type MissionInstance } from './missions';
import { fuse, makeEvent, type FusionStats } from './fusion';
import type { GeneratedReport } from './reports';
import { clamp, mulberry32 } from './util';

export type LayerId = 'borders' | 'cities' | 'conflicts' | 'cables' | 'satellites' | 'internet' | 'disasters' | 'events' | 'sanctions' | 'logistics' | 'energy' | 'finance' | 'diplomacy' | 'humanitarian' | 'reliability' | 'chokepoints' | 'nodes';
export const LAYER_KO: Record<LayerId, string> = { borders: '국가·국경', cities: '주요 도시', conflicts: '국제 분쟁', cables: '해저 광케이블', satellites: '위성 궤도', internet: '인터넷 장애', disasters: '자연재해', events: '사건(전체)', sanctions: '경제 제재', logistics: '국제 물류', energy: '에너지 공급망', finance: '국제 금융시장', diplomacy: '외교 관계', humanitarian: '인도주의 위기', reliability: '정보 신뢰도', chokepoints: '해협·운하', nodes: '전략 거점' };
export interface CampaignState { act: number; hour: number; flags: string[]; fired: string[]; decided: string[]; pending: { act: number; idx: number } | null; completed: number[]; debriefs: string[] }
export interface ReplayState { id: string; revealed: string[]; decided: string[]; pending: string | null; ended: boolean }
export interface SandboxConfig { intensity: Record<string, number>; chokepoints: Record<string, number>; durationDays: number; krCyber: number; krEnergyImp: number; krStability: number }
export interface Outcome { kind: 'win' | 'lose' | 'review'; reason: string; at: string; score: number }
export interface GameState {
  version: 1; mode: Mode; role: RoleId; seed: number; rngState: number; simTime: number; startTime: number; hourAcc: number;
  budget: number; bonus: Record<ScoreKey, number>; metrics: Record<ScoreKey, number>;
  events: IntelEvent[]; fusion: FusionStats | null; departments: Department[]; tasks: Task[]; missions: MissionInstance[];
  econ: EconState; defense: DefenseState; agents: AgentState;
  campaign: CampaignState | null; replay: ReplayState | null; sandbox: SandboxConfig | null;
  log: LogEntry[]; reports: GeneratedReport[]; adapters: Record<string, AdapterStatus>;
  counters: { lowStab: number; debt: number; tension: number; days: number }; outcome: Outcome | null;
  showSim: boolean; settings: { reliefwebAppname: string; autoLive: boolean };
}
export const SAVE_VERSION = 1;

export function rand(g: GameState): number { const r = mulberry32(g.rngState)(); g.rngState = (Math.imul(g.rngState, 1664525) + 1013904223) >>> 0; return r; }
export function addLog(g: GameState, kind: LogEntry['kind'], text: string, mode: DataMode = 'SIM') {
  g.log.unshift({ t: new Date().toISOString(), simT: new Date(g.simTime).toISOString(), kind, text, mode });
  if (g.log.length > 400) g.log.length = 400;
}
/** 분쟁 스냅샷 타임라인을 REFERENCE 사건으로 변환(기준일 이후 변화는 LIVE로 확인) */
export function referenceEvents(): IntelEvent[] {
  const out: IntelEvent[] = [];
  for (const c of CONFLICTS) {
    c.timeline.forEach((t, i) => {
      const city = CITIES.find((x) => c.cities.includes(x.id) && c.countries.includes(x.cc)) || CITIES.find((x) => c.cities[0] === x.id);
      const srcs = t.src.map((k) => c.sources[k]).filter(Boolean);
      const date = t.date.length === 7 ? t.date + '-15' : t.date;
      const sev: Severity = c.status === 'active_war' ? 'ORANGE' : c.status === 'unstable' ? 'ORANGE' : 'YELLOW';
      out.push(makeEvent({
        id: `ref-${c.id}-${i}`, title: `${c.ko}: ${t.text}`, category: /휴전|회담|협상|성명|외교|촉구|정상/.test(t.text) ? 'diplomacy' : /유전|석유|OPEC|원유|호르무즈/.test(t.text) ? 'energy' : /통항|운송|선박|해운/.test(t.text) ? 'logistics' : /실향|기근|난민|인도/.test(t.text) ? 'humanitarian' : 'conflict',
        dataMode: 'REFERENCE', severity: sev, scenarioId: c.id,
        location: { latitude: c.center[0], longitude: c.center[1], precision: 'region', place: c.region, country: city?.cc },
        occurredAt: `${date}T00:00:00Z`, publishedAt: srcs[0]?.date ? `${srcs[0].date.length === 7 ? srcs[0].date + '-15' : srcs[0].date.length === 4 ? srcs[0].date + '-12-01' : srcs[0].date}T00:00:00Z` : null, collectedAt: `${SNAPSHOT_DATE}T00:00:00Z`,
        sources: srcs.map((s, j) => ({ id: `${c.id}-${i}-${j}`, name: s.title, publisher: s.publisher, url: s.url, publishedAt: s.date, retrievedAt: `${SNAPSHOT_DATE}T00:00:00Z`, reliability: s.reliability, credibility: t.claim ? 4 : 2, originKey: s.publisher.replace(/\s*\(.*\)/, ''), mode: 'REFERENCE' as DataMode })),
        observedFacts: t.claim ? [] : [t.text], unverifiedClaims: t.claim ? [`${t.text} (발표·주장 — 출처 기관 명시)`] : [],
        tags: ['snapshot', c.id], externalIds: [`ref:${c.id}:${i}`],
      }));
    });
  }
  return out;
}
export function initGame(mode: Mode, role: RoleId, opts: { seed?: number; replayId?: string; sandbox?: SandboxConfig; now?: number } = {}): GameState {
  const now = opts.now ?? Date.now();
  const R = ROLE_BY_ID[role];
  const seed = opts.seed ?? (now & 0xffffffff) >>> 0;
  const bonus = Object.fromEntries(SCORE_KEYS.map((k) => [k, 0])) as Record<ScoreKey, number>;
  const g: GameState = {
    version: 1, mode, role, seed, rngState: seed, simTime: now, startTime: now, hourAcc: 0, budget: R.budget, bonus, metrics: { ...bonus },
    events: [], fusion: null, departments: initDepartments(R.intelBonus as Record<string, number>), tasks: [], missions: [],
    econ: initEcon(), defense: initDefense(), agents: initAgents(), campaign: null, replay: null, sandbox: null,
    log: [], reports: [], adapters: {}, counters: { lowStab: 0, debt: 0, tension: 0, days: 0 }, outcome: null,
    showSim: mode !== 'LIVE', settings: { reliefwebAppname: '', autoLive: true },
  };
  if (mode === 'LIVE') {
    ingest(g, referenceEvents());
    addLog(g, 'system', `LIVE INTELLIGENCE: 분쟁 기준 스냅샷(${SNAPSHOT_DATE}) 로드. 이후 변화는 실시간 피드로만 반영됩니다.`, 'REFERENCE');
  } else if (mode === 'CAMPAIGN') {
    g.simTime = Date.UTC(2027, 2, 1, 0, 0);
    g.campaign = { act: 0, hour: 0, flags: [], fired: [], decided: [], pending: null, completed: [], debriefs: [] };
    addLog(g, 'system', `${ACTS[0].title} 시작 — 모든 사건은 가상 시나리오입니다.`);
  } else if (mode === 'REPLAY') {
    const sc = REPLAY_BY_ID[opts.replayId || 'gfc2008'];
    g.simTime = new Date(sc.start).getTime();
    g.replay = { id: sc.id, revealed: [], decided: [], pending: null, ended: false };
    g.showSim = false;
    addLog(g, 'system', `CRISIS REPLAY: ${sc.ko}. ${sc.start.slice(0, 10)} 시점 이후 공개된 정보는 시간이 흐를 때까지 보이지 않습니다.`, 'REFERENCE');
  } else if (mode === 'SANDBOX') {
    const sb = opts.sandbox || defaultSandbox();
    g.sandbox = sb; Object.assign(g.econ.intensity, sb.intensity); Object.assign(g.econ.chokepoints, sb.chokepoints);
    const kr = g.econ.countries.KR; kr.energyImp = sb.krEnergyImp; kr.stability = sb.krStability; kr.base.stability = sb.krStability;
    addLog(g, 'system', '샌드박스: 사용자 설정 초기 조건으로 가상 국제정세를 시뮬레이션합니다.');
  }
  recomputeMetrics(g);
  return g;
}
export function defaultSandbox(): SandboxConfig {
  return { intensity: Object.fromEntries(CONFLICTS.map((c) => [c.id, c.simIntensity])), chokepoints: {}, durationDays: 365, krCyber: 60, krEnergyImp: 81, krStability: 74 };
}
export function ingest(g: GameState, incoming: IntelEvent[]) {
  if (!incoming.length) return;
  const { events, stats } = fuse(g.events, incoming);
  g.events = events.sort((a, b) => (b.publishedAt || b.collectedAt).localeCompare(a.publishedAt || a.collectedAt)).slice(0, 900);
  g.fusion = stats;
}
export function setAdapterStatus(g: GameState, s: AdapterStatus) { g.adapters[s.id] = s; }

// ---------------- 정책·작업·임무 ----------------
export function applyEffects(g: GameState, eff: Record<string, number>, why: string) {
  for (const [k, v] of Object.entries(eff)) if (k in g.bonus) g.bonus[k as ScoreKey] = clamp(g.bonus[k as ScoreKey] + v, -50, 50);
  if (Object.keys(eff).length) addLog(g, 'decision', `${why} → 효과: ${Object.entries(eff).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join(', ')}`);
  recomputeMetrics(g);
}
export function assignTask(g: GameState, type: TaskType, eventId?: string, priority = 2): { ok: boolean; why?: string } {
  const ev = g.events.find((e) => e.id === eventId);
  const chk = canAssign(type, ev); if (!chk.ok) return chk;
  if (g.tasks.filter((t) => t.status === 'queued' || t.status === 'active').length > 80) return { ok: false, why: '작업 대기열 포화(80건)' };
  g.tasks.push(makeTask(type, g.simTime, eventId, undefined, priority));
  addLog(g, 'decision', `작업 배정: ${type}${ev ? ` — ${ev.title.slice(0, 40)}` : ''}`);
  return { ok: true };
}
export function startMission(g: GameState, eventId: string): { ok: boolean; why?: string; id?: string } {
  const ev = g.events.find((e) => e.id === eventId); if (!ev) return { ok: false, why: '사건 없음' };
  const tpl = templateFor(ev); if (!tpl) return { ok: false, why: '해당 범주의 대응 임무 템플릿 없음' };
  if (g.missions.some((m) => m.eventId === eventId && !m.closed)) return { ok: false, why: '이미 진행 중인 임무' };
  const id = `M${g.missions.length + 1}`;
  g.missions.push({ id, templateId: tpl.id, ko: tpl.ko, eventId, created: g.simTime, steps: tpl.steps.map((s) => ({ id: s.id, status: 'todo' })), closed: false, mode: 'SIM' });
  addLog(g, 'mission', `가상 대응 임무 생성: ${tpl.ko} (근거 사건: ${ev.title.slice(0, 50)}) — 게임 내부 상태에만 영향`);
  return { ok: true, id };
}
export function runMissionStep(g: GameState, missionId: string, stepId: string): { ok: boolean; why?: string } {
  const m = g.missions.find((x) => x.id === missionId); if (!m || m.closed) return { ok: false, why: '임무 없음' };
  const tpl = MISSION_TEMPLATES.find((t) => t.id === m.templateId)!; const step = tpl.steps.find((s) => s.id === stepId)!;
  const st = m.steps.find((s) => s.id === stepId)!;
  if (st.status !== 'todo') return { ok: false, why: '이미 실행됨' };
  if (!stepReady(m, tpl, stepId)) return { ok: false, why: `선행 단계 필요: ${(step.requires || []).join(', ')}` };
  if (g.budget < step.cost) return { ok: false, why: `예산 부족(필요 ${step.cost})` };
  g.budget -= step.cost;
  const t = makeTask('respond', g.simTime, m.eventId, m.id, 3); t.dept = step.dept; t.effort = step.hours;
  g.tasks.push(t); st.status = 'running'; st.taskId = t.id;
  return { ok: true };
}
export function decideCampaign(g: GameState, choiceId: string) {
  const c = g.campaign; if (!c || !c.pending) return;
  const act = ACTS[c.pending.act]; const d = act.decisions[c.pending.idx]; const ch = d.choices.find((x) => x.id === choiceId); if (!ch) return;
  if (ch.cost) g.budget -= ch.cost;
  if (ch.setFlag) c.flags.push(ch.setFlag);
  c.decided.push(`${act.id}:${c.pending.idx}:${ch.id}`); c.pending = null;
  applyEffects(g, ch.effects, `[캠페인 결정] ${act.title}: ${ch.label}`);
}
export function decideReplay(g: GameState, optionId: string) {
  const r = g.replay; if (!r || !r.pending) return;
  const sc = REPLAY_BY_ID[r.id]; const d = sc.decisions.find((x) => x.id === r.pending)!; const op = d.options.find((o) => o.id === optionId); if (!op) return;
  r.decided.push(`${d.id}:${op.id}`); r.pending = null;
  applyEffects(g, op.effects, `[재현 대안 정책·가상] ${op.label}`);
}
/** 역할별 정책 수단(게임 내부 효과만) */
export const POLICY_TOOLS: Record<string, { ko: string; cost: number; effects: Record<string, number>; econ?: (e: EconState) => void }> = {
  diplomacy: { ko: '외교 협의 채널 가동', cost: 15, effects: { cooperation: 2, deescalation: 1 } },
  humanitarian: { ko: '인도주의 지원 기여', cost: 40, effects: { humanitarian: 3, civilian: 2, fiscal: -1 } },
  resilience: { ko: '핵심 인프라 복원력 투자', cost: 50, effects: { resilience: 3, fiscal: -1 } },
  disclosure: { ko: '검증 결과 공개 브리핑', cost: 5, effects: { disinfo: 2, accuracy: 1 } },
  monetary: { ko: '(가상) 기준금리 조정 신호', cost: 0, effects: { economy: 1 }, econ: (e) => { const k = e.countries.KR; if (k.rate !== null) k.rate = Math.max(0, k.rate - 0.25); } },
  swapline: { ko: '(가상) 통화스와프 협의', cost: 10, effects: { economy: 2, cooperation: 1 }, econ: (e) => { e.countries.KR.fx = Math.max(60, e.countries.KR.fx - 2); } },
  liquidity: { ko: '(가상) 유동성 공급', cost: 30, effects: { economy: 2, fiscal: -1 }, econ: (e) => e.shocks.push({ id: 'liq' + e.day, label: '[SIM] 유동성 공급', kind: 'credit', size: -0.05, halfLifeDays: 60, startedAt: e.day, mode: 'SIM' }) },
  tradepolicy: { ko: '(가상) 공급망 협정 추진', cost: 20, effects: { supply: 2, cooperation: 1 } },
  stockpile: { ko: '(가상) 핵심 원자재 비축', cost: 60, effects: { supply: 3, fiscal: -1 }, econ: (e) => e.shocks.push({ id: 'stk' + e.day, label: '[SIM] 비축 확대', kind: 'supply', size: -0.05, halfLifeDays: 180, startedAt: e.day, mode: 'SIM' }) },
  hedge: { ko: '(가상 포트폴리오) 위험 헤지', cost: 5, effects: { economy: 1, accuracy: 1 } },
  stress: { ko: '스트레스 테스트 실시', cost: 5, effects: { accuracy: 1, fiscal: 1 } },
  mediation: { ko: '휴전 중재 지원', cost: 30, effects: { deescalation: 3, cooperation: 2 }, econ: (e) => { for (const k of Object.keys(e.intensity)) e.intensity[k] = clamp(e.intensity[k] - 0.01, 0, 1); } },
  reconstruction: { ko: '재건 협력 기금 출연', cost: 60, effects: { reconstruction: 4, humanitarian: 1, fiscal: -1 } },
  procurement: { ko: '조달 파이프라인 정밀 분석', cost: 5, effects: { accuracy: 2 } },
  verify: { ko: '팩트체크 협업망 가동', cost: 10, effects: { disinfo: 3, accuracy: 1 } },
};
export function usePolicy(g: GameState, tool: string): { ok: boolean; why?: string } {
  const p = POLICY_TOOLS[tool]; if (!p) return { ok: false, why: '정책 없음' };
  if (!ROLE_BY_ID[g.role].tools.includes(tool) && !['report', 'task', 'mission'].includes(tool)) return { ok: false, why: '현재 역할에서 사용할 수 없는 수단' };
  if (g.budget < p.cost) return { ok: false, why: '예산 부족' };
  g.budget -= p.cost; p.econ?.(g.econ);
  applyEffects(g, p.effects, `[정책] ${p.ko}`);
  return { ok: true };
}
export function deptAction(g: GameState, deptId: string, action: 'hire' | 'train' | 'rest'): { ok: boolean; why?: string } {
  const d = g.departments.find((x) => x.id === deptId); if (!d) return { ok: false };
  const cost = action === 'hire' ? 25 : action === 'train' ? 20 : 5;
  if (g.budget < cost) return { ok: false, why: '예산 부족' };
  g.budget -= cost;
  if (action === 'hire') d.staff += 2; else if (action === 'train') { d.skill = clamp(d.skill + 4, 0, 100); d.accuracy = clamp(d.accuracy + 0.01, 0.5, 0.97); d.fatigue = clamp(d.fatigue + 5, 0, 100); } else d.fatigue = clamp(d.fatigue - 25, 0, 100);
  addLog(g, 'decision', `${d.id}: ${action === 'hire' ? '인력 +2' : action === 'train' ? '교육 훈련' : '휴식 배정'} (비용 ${cost})`);
  return { ok: true };
}

// ---------------- 지표 ----------------
export function recomputeMetrics(g: GameState) {
  const e = g.econ, kr = e.countries.KR, b = g.bonus;
  const avgI = Object.values(e.intensity).reduce((a, x) => a + x, 0) / Math.max(1, Object.keys(e.intensity).length);
  const warI = Math.max(0, ...CONFLICTS.filter((c) => c.status === 'active_war').map((c) => e.intensity[c.id] || 0));
  const verified = g.events.filter((x) => x.dataMode !== 'SIM' && x.verificationStatus === 'verified').length;
  const errors = g.events.filter((x) => x.analysisError).length;
  const doneOk = g.tasks.filter((t) => t.status === 'done').length, failed = g.tasks.filter((t) => t.status === 'failed').length;
  const m: Record<ScoreKey, number> = {
    deescalation: 100 - avgI * 100, civilian: 70 - warI * 35, economy: 50 + (kr.growth - kr.base.growth) * 10 - Math.max(0, kr.cpi - kr.base.cpi) * 5,
    resilience: 50 - g.events.filter((x) => (x.category === 'cable' || x.category === 'internet' || x.category === 'cyber') && x.severity === 'RED').length * 2,
    accuracy: 50 + Math.min(25, verified * 0.5) + Math.min(15, doneOk * 0.5) - failed * 1.5 - errors * 3, disinfo: 45, fiscal: 55 - (kr.debt - COUNTRY_BY_ISO2.KR.sim.debt) * 2 + (g.budget < 0 ? -15 : 0),
    cooperation: 50, humanitarian: 40, supply: e.global.supplyChain, reconstruction: 40,
  };
  for (const k of SCORE_KEYS) g.metrics[k] = Math.round(clamp(m[k] + b[k], 0, 100));
}
export function compositeScore(g: GameState): number {
  const w = ROLE_BY_ID[g.role].weights;
  return Math.round(SCORE_KEYS.reduce((a, k) => a + g.metrics[k] * (w[k] || 0), 0));
}
export function hud(g: GameState) {
  const real = g.events.filter((e) => e.dataMode !== 'SIM');
  const conf = real.length ? real.reduce((a, e) => a + (e.confidence ?? 0), 0) / real.length : 0;
  const st = Object.values(g.adapters);
  return {
    budget: Math.round(g.budget), intelReliability: Math.round(conf * 100), globalTension: Math.round(g.econ.global.gpr), socialStability: Math.round(g.econ.countries.KR.stability),
    economicStability: g.metrics.economy, infraResilience: g.metrics.resilience, diplomaticCredibility: g.metrics.cooperation,
    live: st.filter((s) => s.mode === 'LIVE').length, cached: st.filter((s) => s.mode === 'CACHED').length, failed: st.filter((s) => s.mode === 'FAILED' || s.mode === 'BLOCKED').length, total: st.length,
  };
}

// ---------------- 진행(틱) ----------------
/** hours만큼 시뮬레이션 시간을 진행한다. 경제·방산은 일 단위, 국가 에이전트는 주 단위, 부서는 시간 단위. */
export function advance(g: GameState, hours: number) {
  if (g.outcome && g.outcome.kind === 'lose') return;
  const r = () => rand(g);
  const stepH = hours > 24 * 14 ? 24 : 1;
  for (let h = 0; h < hours; h += stepH) {
    const prevDay = Math.floor(g.simTime / 864e5);
    g.simTime += stepH * 3.6e6;
    processTasks(g.departments, g.tasks, stepH, r, (t, ok) => onTaskDone(g, t, ok));
    if (g.campaign) stepCampaign(g, stepH);
    if (g.replay) stepReplay(g);
    const day = Math.floor(g.simTime / 864e5);
    if (day !== prevDay) dailyStep(g, r);
  }
  g.tasks = g.tasks.filter((t) => t.status === 'queued' || t.status === 'active' || g.simTime - t.createdAt < 7 * 864e5).slice(-300);
  recomputeMetrics(g);
}
function dailyStep(g: GameState, r: () => number) {
  stepEconDay(g.econ, r);
  stepDefenseDay(g.defense, g.econ, g.econ.day, r, (s) => addLog(g, 'system', s));
  if (g.econ.day % 7 === 0) stepAgentsWeek(g.agents, g.econ, g.econ.day, r, (s) => addLog(g, 'agent', s));
  // 예산: 월 배정액의 1/30 수입, 부서 인건비 지출
  const R = ROLE_BY_ID[g.role];
  g.budget += R.budget / 30 - g.departments.reduce((a, d) => a + d.staff * 0.35, 0);
  // bonus 감쇠(장기적으로 구조 지표로 수렴)
  for (const k of SCORE_KEYS) g.bonus[k] *= 0.995;
  if (g.showSim && g.mode !== 'REPLAY') maybeSimEvent(g, r);
  g.counters.days++;
  checkOutcome(g);
}
function onTaskDone(g: GameState, t: Task, ok: boolean) {
  const ev = g.events.find((e) => e.id === t.eventId);
  if (t.missionId) {
    const m = g.missions.find((x) => x.id === t.missionId);
    if (m) {
      const st = m.steps.find((s) => s.taskId === t.id);
      const tpl = MISSION_TEMPLATES.find((x) => x.id === m.templateId)!;
      if (st) { st.status = 'done'; const step = tpl.steps.find((s) => s.id === st.id)!; applyEffects(g, Object.fromEntries(Object.entries(step.effects).map(([k, v]) => [k, ok ? v : v * 0.3])), `[임무] ${m.ko}: ${step.ko}${ok ? '' : ' (부분 성공)'}`); }
      if (m.steps.every((s) => s.status === 'done')) { m.closed = true; addLog(g, 'mission', `임무 완료: ${m.ko}`); }
    }
    return;
  }
  if (!ev) return;
  if (!ok) {
    if (t.type === 'counter') { addLog(g, 'error', `방첩 검토 실패 — ${ev.title.slice(0, 40)} 재검토 필요`); return; }
    ev.analysisError = true; addLog(g, 'error', `분석 오류 발생(부서 정확도 실패): ${ev.title.slice(0, 50)} — COUNTER-INTEL 검토로 바로잡을 수 있음`);
    return;
  }
  switch (t.type) {
    case 'verify': case 'collect':
      if (ev.dataMode === 'SIM') {
        ev.sources.push({ id: `chk-${t.id}`, name: '부서 교차검증(가상)', publisher: `JCSO ${t.dept}`, retrievedAt: new Date().toISOString(), reliability: 'B', credibility: 2, originKey: `jcso-${t.id}`, mode: 'SIM' });
        ingest(g, []);
      } else ev.observedFacts = [...new Set([...ev.observedFacts, `[${t.dept}] 공개 출처 교차확인 수행 — 추가 독립 출처는 실제 수집분만 인정`])];
      break;
    case 'counter': ev.analysisError = false; if (ev.tags.includes('circular')) { ev.tags.push('disputed'); g.bonus.disinfo += 3; } addLog(g, 'system', `방첩 검토 완료: ${ev.title.slice(0, 40)}`); break;
    case 'geolocate': ev.location = { ...ev.location, suspect: false }; break;
    default: break;
  }
  g.bonus.accuracy = clamp(g.bonus.accuracy + 0.4, -50, 50);
}
const SIM_TEMPL: { cat: IntelEvent['category']; title: string; cc: string; sev: Severity; kind?: 'oil' | 'freight' | 'vol' | 'supply' }[] = [
  { cat: 'logistics', title: '[SIM] 해상보험료 급등 — 가상 시장 반응', cc: 'GB', sev: 'YELLOW', kind: 'freight' },
  { cat: 'cyber', title: '[SIM] 가상 금융망 서비스 거부 시도 탐지', cc: 'KR', sev: 'YELLOW' },
  { cat: 'disinfo', title: '[SIM] 조작 의심 영상 확산(가상 SNS)', cc: 'KR', sev: 'BLUE' },
  { cat: 'energy', title: '[SIM] 가상 정유 설비 가동 차질', cc: 'SG', sev: 'YELLOW', kind: 'oil' },
  { cat: 'cable', title: '[SIM] 가상 해저케이블 구간 신호 저하', cc: 'JP', sev: 'YELLOW' },
  { cat: 'markets', title: '[SIM] 가상 신흥국 통화 급락', cc: 'TR', sev: 'YELLOW', kind: 'vol' },
  { cat: 'space', title: '[SIM] 위성항법 이상 신고(가상)', cc: 'KR', sev: 'BLUE' },
];
function maybeSimEvent(g: GameState, r: () => number) {
  const p = 0.12 + g.econ.global.gpr / 600;
  if (r() > p) return;
  const t = SIM_TEMPL[Math.floor(r() * SIM_TEMPL.length)];
  const c = COUNTRY_BY_ISO2[t.cc];
  const id = `sim-${g.econ.day}-${Math.floor(r() * 1e6)}`;
  const now = new Date(g.simTime).toISOString();
  ingest(g, [makeEvent({ id, title: t.title, category: t.cat, dataMode: 'SIM', severity: t.sev, location: { latitude: c.lat + (r() - 0.5) * 2, longitude: c.lon + (r() - 0.5) * 2, precision: 'region', country: t.cc }, occurredAt: now, publishedAt: now, collectedAt: now,
    sources: [{ id, name: t.title, publisher: '게임 시나리오 엔진(SIM)', retrievedAt: now, reliability: 'C', credibility: 3, originKey: 'sim-engine', mode: 'SIM' }], tags: ['sim'], externalIds: [id] })]);
  if (t.kind) g.econ.shocks.push({ id, label: t.title, kind: t.kind, size: 0.03 + r() * 0.05, halfLifeDays: 20, startedAt: g.econ.day, mode: 'SIM' });
}
function stepCampaign(g: GameState, hours: number) {
  const c = g.campaign!; if (c.act >= ACTS.length) return;
  const act = ACTS[c.act];
  if (c.pending) return; // 결정 대기 중에는 해당 Act 시계 정지
  c.hour += hours;
  act.events.forEach((ev, i) => {
    const key = `${act.id}:${i}`;
    if (c.fired.includes(key) || ev.at > c.hour) return;
    if (ev.requiresFlag && !c.flags.includes(ev.requiresFlag)) { c.fired.push(key); return; }
    if (ev.excludesFlag && c.flags.includes(ev.excludesFlag)) { c.fired.push(key); return; }
    c.fired.push(key);
    const now = new Date(g.simTime).toISOString(); const id = `camp-${key}`;
    ingest(g, [makeEvent({ id, title: ev.title, category: ev.category, dataMode: 'SIM', severity: ev.severity, location: { latitude: ev.lat, longitude: ev.lon, precision: 'city', country: ev.cc }, occurredAt: now, publishedAt: now, collectedAt: now,
      sources: ev.sources.map((s, j) => ({ id: `${id}-${j}`, name: ev.title, publisher: s.publisher, retrievedAt: now, reliability: s.rel, credibility: s.cred, originKey: s.origin, mode: 'SIM' as DataMode })),
      observedFacts: ev.facts, unverifiedClaims: ev.claims, tags: ['campaign', ...(ev.tags || [])], externalIds: [id] })]);
    addLog(g, 'alert', `[가상] ${ev.title}`);
  });
  const di = act.decisions.findIndex((d, i) => d.at <= c.hour && !c.decided.some((x) => x.startsWith(`${act.id}:${i}:`)) && (!d.requiresFlag || c.flags.includes(d.requiresFlag)));
  if (di >= 0) { c.pending = { act: c.act, idx: di }; addLog(g, 'alert', `결정 필요: ${act.decisions[di].prompt}`); return; }
  if (c.hour >= act.durationH) {
    const fl = new Set(c.flags); const text = act.debrief(fl);
    c.debriefs.push(`${act.title}: ${text}`); c.completed.push(act.id); addLog(g, 'system', `${act.title} 종료 — ${text}`);
    c.act++; c.hour = 0;
    if (c.act < ACTS.length) addLog(g, 'system', `${ACTS[c.act].title} 시작`);
    else { const s = compositeScore(g); g.outcome = { kind: s >= 55 ? 'win' : 'review', reason: s >= 55 ? '캠페인 완수 — 종합 평가 기준(55) 달성' : '캠페인 종료 — 종합 평가 기준 미달', at: new Date(g.simTime).toISOString(), score: s }; }
  }
}
function stepReplay(g: GameState) {
  const r = g.replay!; const sc = REPLAY_BY_ID[r.id];
  const fresh = sc.items.filter((it) => !r.revealed.includes(it.id) && new Date(it.at).getTime() <= g.simTime);
  if (fresh.length) {
    ingest(g, fresh.map((it) => makeEvent({
      id: `rp-${sc.id}-${it.id}`, title: it.title, category: it.category, dataMode: sc.fictional ? 'SIM' : 'REFERENCE', severity: 'YELLOW', availableAt: it.at,
      location: { latitude: it.lat, longitude: it.lon, precision: 'city', country: it.cc }, occurredAt: it.at, publishedAt: it.at, collectedAt: it.at,
      sources: [{ id: `rp-${it.id}`, name: it.title, publisher: it.publisher, url: it.url, publishedAt: it.at, retrievedAt: it.at, reliability: sc.fictional ? 'C' : 'A', credibility: sc.fictional ? 3 : 2, originKey: it.publisher, official: !sc.fictional, mode: sc.fictional ? 'SIM' : 'REFERENCE' }],
      observedFacts: it.facts, tags: ['replay', sc.id], externalIds: [`rp:${it.id}`],
    })));
    for (const it of fresh) {
      r.revealed.push(it.id); addLog(g, 'alert', `[${it.at.slice(0, 10)}] ${it.title}`, sc.fictional ? 'SIM' : 'REFERENCE');
      if (it.shock) for (const [k, v] of Object.entries(it.shock)) g.econ.shocks.push({ id: `rp${it.id}${k}`, label: `[재현 충격] ${it.title}`, kind: k as never, size: v as number, halfLifeDays: 30, startedAt: g.econ.day, mode: 'REFERENCE' });
    }
  }
  if (!r.pending) {
    const d = sc.decisions.find((x) => new Date(x.at).getTime() <= g.simTime && !r.decided.some((y) => y.startsWith(x.id + ':')));
    if (d) { r.pending = d.id; addLog(g, 'alert', `결정 필요(가상 대안 정책): ${d.prompt}`); }
  }
  if (!r.ended && g.simTime >= new Date(sc.end).getTime()) {
    r.ended = true; const s = compositeScore(g);
    g.outcome = { kind: 'review', reason: `재현 종료 — 사후 검토(AAR). 사후에 밝혀진 정보: ${sc.postHoc.map((p) => `${p.at} ${p.text}`).join(' / ') || '없음'}`, at: new Date(g.simTime).toISOString(), score: s };
  }
}
/** 재현 모드에서 플레이어에게 보여도 되는 사건인지(사후 정보 차단) */
export function visibleInReplay(g: GameState, e: IntelEvent): boolean {
  if (!g.replay || !e.availableAt) return true;
  return new Date(e.availableAt).getTime() <= g.simTime;
}
export function checkOutcome(g: GameState) {
  const kr = g.econ.countries.KR;
  g.counters.lowStab = kr.stability < 20 ? g.counters.lowStab + 1 : 0;
  g.counters.debt = g.budget < -300 ? g.counters.debt + 1 : 0;
  g.counters.tension = g.econ.global.gpr >= 95 ? g.counters.tension + 1 : 0;
  const at = new Date(g.simTime).toISOString(), score = compositeScore(g);
  if (g.counters.lowStab >= 3) g.outcome = { kind: 'lose', reason: '사회 안정도 20 미만이 3일 지속', at, score };
  else if (g.counters.debt >= 7) g.outcome = { kind: 'lose', reason: '작전 예산 −300 이하가 7일 지속(파산)', at, score };
  else if (g.counters.tension >= 7) g.outcome = { kind: 'lose', reason: '글로벌 긴장도 95 이상이 7일 지속', at, score };
  else if (g.metrics.cooperation < 10) g.outcome = { kind: 'lose', reason: '외교적 신뢰도 붕괴(10 미만)', at, score };
  else if (g.mode === 'SANDBOX' && g.sandbox && g.counters.days >= g.sandbox.durationDays && !g.outcome) g.outcome = { kind: score >= 55 ? 'win' : 'review', reason: `샌드박스 ${g.sandbox.durationDays}일 완주`, at, score };
}

// ---------------- 저장 / 불러오기 ----------------
export function serialize(g: GameState): string { return JSON.stringify({ saveVersion: SAVE_VERSION, savedAt: new Date().toISOString(), game: g }); }
export function deserialize(s: string): GameState {
  const o = JSON.parse(s);
  if (!o || typeof o !== 'object' || !o.game) throw new Error('저장 파일 형식 오류');
  if (o.saveVersion !== SAVE_VERSION) throw new Error(`지원하지 않는 저장 버전: ${o.saveVersion}`);
  const g = o.game as GameState;
  if (!g.econ || !g.events || !Array.isArray(g.departments)) throw new Error('저장 데이터 누락');
  return g;
}
