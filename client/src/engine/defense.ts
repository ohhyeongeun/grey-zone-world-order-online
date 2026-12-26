/** 방위산업 경제 모델(SIM) — 공개 재무정보 기반 산업경제 분석용 추상 모델.
 * 전쟁이 났다고 매출·주가를 자동 상승시키지 않는다. 지시서의 11단계 조달 파이프라인을 따른다:
 * 1 지정학 위험 → 2 국방정책 검토 → 3 예산 편성 → 4 의회·행정 승인 → 5 조달계획 발표 → 6 입찰·계약 → 7 수주잔고
 * → 8 생산능력·설비투자 → 9 계약 이행·납품 → 10 매출 인식(진행률) → 11 영업이익·현금흐름
 * 부정적 변수: 수출 승인 거부, 제재, 계약 취소, 생산 차질, 원가 상승, 경쟁사 등장.
 * 특정 무기의 공급 최적화나 군사작전 지원 기능은 없다(분야는 '방공/지상' 같은 추상 범주만 사용). */
import { COMPANIES, COMPANY_BY_ID } from '../data/companies';
import { KR_RESULTS_2025, KR_BACKLOG } from '../data/krdefense';
import { COUNTRY_BY_ISO2 } from '../data/countries';
import type { EconState } from './econ';
import { clamp, gaussian, quantile } from './util';

export const STAGES = ['지정학 위험 변화', '국방정책 검토', '정부 예산 편성', '의회·행정 승인', '조달 계획 발표', '국제 입찰·계약', '수주잔고 반영', '생산능력·설비투자', '계약 이행·납품', '매출 인식', '영업이익·현금흐름'];
const STAGE_LAG_DAYS = [0, 45, 120, 60, 45, 120, 1, 0, 0, 0, 0];
const STAGE_PASS_P = [1, 0.85, 0.75, 0.8, 0.95, 0.9, 1, 1, 1, 1, 1];
export type SystemCat = 'land' | 'artillery' | 'air' | 'naval' | 'missile' | 'airdef' | 'c4i' | 'space' | 'ammo';

export interface Program {
  id: string; buyer: string; system: SystemCat; valueUsdBn: number; stage: number; stageDay: number; createdDay: number;
  awardedTo?: string; status: 'active' | 'cancelled' | 'denied' | 'awarded' | 'delivering' | 'completed';
  deliveredPct: number; deliveryYears: number; note: string; mode: 'SIM';
}
export interface CompanySim {
  id: string; base: 'REFERENCE' | 'INDEX'; unit: string;
  revenue: number; otherRevenue: number; backlog: number; capacity: number; capexPipeline: { day: number; add: number }[];
  margin: number; fcf: number; recognizedYTD: number; newOrders: number; priceIdx: number | null; history: { d: number; rev: number; bl: number; px: number | null }[];
  costIdx: number; events: string[];
}
export interface DefenseState { programs: Program[]; companies: Record<string, CompanySim>; contractsSim: { id: string; day: number; buyer: string; company: string; system: SystemCat; value: number }[]; seq: number }

const USD_PER_KRW_TN = 1 / 1.4; // 1조 원 ≈ 0.714 십억 달러로 환산(가정치, SIM)
export function initDefense(): DefenseState {
  const companies: Record<string, CompanySim> = {};
  for (const c of COMPANIES) {
    const ref = KR_RESULTS_2025.find((r) => r.company === c.id);
    const bl = KR_BACKLOG.find((b) => b.company === c.id);
    const rev = ref ? ref.revenue : 100;
    companies[c.id] = {
      id: c.id, base: ref ? 'REFERENCE' : 'INDEX', unit: ref ? '조 원(2025 실적 기준점 + SIM 전개)' : 'SIM 지수(2025=100)',
      revenue: rev, otherRevenue: rev * 0.45, backlog: bl ? bl.krwTn : rev * 2.2, capacity: rev * 1.15, capexPipeline: [],
      margin: ref ? ref.op / ref.revenue : 0.09, fcf: 0, recognizedYTD: 0, newOrders: 0, priceIdx: c.listed ? 100 : null, history: [], costIdx: 100, events: [],
    };
  }
  return { programs: [], companies, contractsSim: [], seq: 0 };
}
const THREAT_MIX: Record<string, SystemCat[]> = {
  EE: ['land', 'artillery', 'ammo', 'airdef'], ME: ['airdef', 'missile', 'air'], EA: ['naval', 'missile', 'airdef', 'c4i', 'space'], OT: ['c4i', 'air', 'naval'],
};
const REGION_OF: Record<string, string> = { '동유럽': 'EE', '유럽': 'EE', '중동': 'ME', '동아시아': 'EA', '동남아시아': 'EA', '남아시아': 'EA', '오세아니아': 'EA' };
/** 수출 가능 여부(추상): 판매국–구매국 관계가 매우 나쁘거나 구매국이 분쟁 당사국이면 승인 거부 확률 상승 */
function exportApproval(seller: string, buyer: string, econ: EconState, rand: () => number): boolean {
  if (seller === buyer) return true;
  const b = econ.countries[buyer];
  const conflictRisk = b ? clamp((b.gpr - 60) / 40, 0, 1) : 0;
  return rand() > 0.08 + conflictRisk * 0.25;
}
export function stepDefenseDay(ds: DefenseState, econ: EconState, day: number, rand: () => number, log: (s: string) => void) {
  // 1) 신규 프로그램 생성: GPR과 국방비 증가가 모두 있어야 생성(전쟁=자동 수주가 아님)
  for (const c of Object.values(econ.countries)) {
    const dDef = c.defense - c.base.defense;
    if (c.gpr < 55 || dDef < 0.05) continue;
    const p = 0.0025 * (c.gpr - 55) / 45 * Math.min(1, dDef / 0.5) * Math.sqrt(c.gdp / 1000);
    if (rand() < p) {
      const reg = REGION_OF[COUNTRY_BY_ISO2[c.iso2]?.region] || 'OT';
      const mix = THREAT_MIX[reg]; const system = mix[Math.floor(rand() * mix.length)];
      const value = Math.max(0.2, c.gdp * c.defense / 100 * (0.03 + rand() * 0.08));
      ds.seq++;
      ds.programs.push({ id: `P${ds.seq}`, buyer: c.iso2, system, valueUsdBn: Math.round(value * 100) / 100, stage: 1, stageDay: day, createdDay: day, status: 'active', deliveredPct: 0, deliveryYears: 2 + Math.floor(rand() * 4), note: '', mode: 'SIM' });
    }
  }
  // 2) 단계 진행
  for (const pr of ds.programs) {
    if (pr.status !== 'active') continue;
    if (pr.stage <= 5 && day - pr.stageDay >= STAGE_LAG_DAYS[pr.stage]) {
      if (rand() < STAGE_PASS_P[pr.stage]) { pr.stage++; pr.stageDay = day; }
      else { pr.status = 'cancelled'; pr.note = `${STAGES[pr.stage]} 단계에서 중단(예산·승인 실패)`; }
    } else if (pr.stage === 6 && day - pr.stageDay >= STAGE_LAG_DAYS[6]) {
      // 입찰: 분야 경쟁력 × 수출승인 × 관계
      const cands = COMPANIES.filter((c) => (c.competitiveness[pr.system] || 0) > 0.2);
      const scored = cands.map((c) => ({ c, s: (c.competitiveness[pr.system] || 0) * (c.country === pr.buyer ? 1.6 : 1) * (0.7 + rand() * 0.6) })).sort((a, b) => b.s - a.s);
      const win = scored.find(({ c }) => exportApproval(c.country, pr.buyer, econ, rand));
      if (!win) { pr.status = 'denied'; pr.note = '수출 승인 불가로 유찰'; continue; }
      if (win !== scored[0]) log(`[SIM] ${COMPANY_BY_ID[scored[0].c.id].ko} 수출 승인 불확실 → 차순위 업체로 이동`);
      pr.awardedTo = win.c.id; pr.stage = 7; pr.stageDay = day; pr.status = 'awarded';
      const cs = ds.companies[win.c.id];
      const add = cs.base === 'REFERENCE' ? pr.valueUsdBn / USD_PER_KRW_TN : pr.valueUsdBn * 3;
      cs.backlog += add; cs.newOrders += add;
      ds.contractsSim.push({ id: pr.id, day, buyer: pr.buyer, company: win.c.id, system: pr.system, value: pr.valueUsdBn });
      if (cs.backlog > cs.capacity * 3.2) cs.capexPipeline.push({ day: day + 540, add: cs.capacity * 0.15 }); // 설비투자 → 1.5년 후 생산능력
      log(`[SIM] 가상 계약: ${COUNTRY_BY_ISO2[pr.buyer]?.ko ?? pr.buyer} ${pr.system} 사업 → ${COMPANY_BY_ID[win.c.id].ko} (${pr.valueUsdBn}십억$, 납품 ${pr.deliveryYears}년)`);
    }
    if (pr.status === 'awarded' && rand() < 0.03 / 365) { pr.status = 'cancelled'; pr.note = '계약 취소(가상)'; const cs = ds.companies[pr.awardedTo!]; cs.backlog *= 0.97; }
  }
  // 3) 기업: 생산능력 내 납품 → 진행률 매출 인식 → 이익·현금흐름
  const supplyPenalty = clamp((70 - econ.global.supplyChain) / 70, 0, 0.5);
  for (const cs of Object.values(ds.companies)) {
    for (const cx of cs.capexPipeline.filter((x) => x.day <= day)) cs.capacity += cx.add;
    cs.capexPipeline = cs.capexPipeline.filter((x) => x.day > day);
    cs.costIdx = 0.5 * econ.global.steel + 0.3 * econ.global.nonferrous + 20;
    const deliverable = Math.min(cs.backlog, (cs.capacity / 365) * (1 - supplyPenalty));
    cs.backlog -= deliverable;
    const other = cs.otherRevenue / 365;
    const dayRev = deliverable * 0.55 + other; // 수주 잔고 중 방산 매출 인식(가정: 55%가 당일 인식, 나머지는 기타·마일스톤)
    const marginAdj = clamp(cs.margin - (cs.costIdx - 100) / 100 * 0.08, -0.05, 0.25);
    cs.recognizedYTD += dayRev;
    cs.revenue = cs.revenue * (364 / 365) + dayRev; // 연환산 매출(이동)
    cs.fcf = cs.revenue * marginAdj * 0.7;
    if (cs.priceIdx !== null) {
      const fundamentals = (cs.backlog / Math.max(1, cs.capacity)) * 0.002 + (marginAdj - 0.08) * 0.01;
      cs.priceIdx = Math.max(5, cs.priceIdx * Math.exp(fundamentals / 30 - (econ.global.vol - 18) / 4000 + gaussian(rand) * 0.012));
    }
    if (day % 7 === 0) { cs.history.push({ d: day, rev: cs.revenue, bl: cs.backlog, px: cs.priceIdx }); if (cs.history.length > 300) cs.history.shift(); }
  }
}
/** 예상 매출 = 기존 계약 매출 + 신규 계약의 기간별 인식액 + 기타 사업 매출 (5년) */
export function projectRevenue(cs: CompanySim, pending: { value: number; prob: number; years: number }[], years = 5) {
  const out: { y: number; existing: number; newRec: number; other: number; total: number }[] = [];
  let bl = cs.backlog;
  for (let y = 1; y <= years; y++) {
    const existing = Math.min(bl, cs.capacity); bl -= existing;
    const newRec = pending.reduce((a, p) => a + (y <= p.years ? (p.value * p.prob) / p.years : 0), 0);
    const other = cs.otherRevenue * Math.pow(1.02, y);
    out.push({ y, existing: existing * 0.55, newRec, other, total: existing * 0.55 + newRec + other });
  }
  return out;
}
/** DCF + 몬테카를로(마진·할인율·수주확률 불확실성) */
export function dcfMonteCarlo(cs: CompanySim, rand: () => number, n = 800, opts = { wacc: 0.085, g: 0.02, tax: 0.22 }) {
  const ev: number[] = [];
  for (let i = 0; i < n; i++) {
    const m = clamp(cs.margin + gaussian(rand) * 0.015, -0.05, 0.3);
    const w = clamp(opts.wacc + gaussian(rand) * 0.01, 0.04, 0.2);
    const pend = [{ value: cs.newOrders * 0.3, prob: clamp(0.5 + gaussian(rand) * 0.2, 0, 1), years: 4 }];
    const rev = projectRevenue(cs, pend);
    let pv = 0;
    rev.forEach((r, k) => { pv += (r.total * m * (1 - opts.tax) * 0.85) / Math.pow(1 + w, k + 1); });
    const last = rev[rev.length - 1].total * m * (1 - opts.tax) * 0.85;
    pv += (last * (1 + opts.g)) / (w - opts.g) / Math.pow(1 + w, rev.length);
    ev.push(pv);
  }
  return { p10: quantile(ev, 0.1), p50: quantile(ev, 0.5), p90: quantile(ev, 0.9), samples: ev };
}
/** 한국 방산수출 증감의 국내 파급(산업연구원 2025 추정 배수로 보정한 SIM): 생산·부가가치·고용·무역수지 */
export function krRipple(exportDeltaKrwTn: number) {
  return { production: exportDeltaKrwTn * (46.4 / 22.7), valueAdded: exportDeltaKrwTn * (13.7 / 22.7), employment: Math.round(exportDeltaKrwTn * (101000 / 22.7)), tradeBalanceUsdBn: exportDeltaKrwTn * USD_PER_KRW_TN };
}
