/** 국제경제·전쟁경제 시뮬레이션(SIM). 모든 계수는 교육·게임용 가정이며 실제 시장 예측이 아니다.
 * 연쇄: 분쟁 → 지정학 불확실성(GPR) → 국방예산(지연) → 원자재·운임 → 생산비 → 물가·금리 → 소비·투자 → 성장 → 재정 → 사회 안정
 * 계산식은 ECON_FORMULAS로 UI에 그대로 공개한다. */
import { COUNTRIES } from '../data/countries';
import { CONFLICTS } from '../data/conflicts';
import { CHOKEPOINTS } from '../data/geo_static';
import { clamp, haversineKm } from './util';

export interface CountryEcon {
  iso2: string; gdp: number; growth: number; cpi: number; ppi: number; rate: number | null; fx: number; debt: number;
  fiscal: number; defense: number; reserves: number; ca: number; unemp: number; ip: number; exports: number; imports: number;
  energyImp: number; stability: number; gpr: number;
  base: { growth: number; cpi: number; rate: number | null; unemp: number; defense: number; stability: number; fiscal: number; exports: number; imports: number };
  live: Record<string, { value: number; year: string; source: string }>;
}
export interface GlobalEcon { oil: number; gas: number; freight: number; vol: number; grain: number; steel: number; nonferrous: number; supplyChain: number; gpr: number; insurance: number; energyRisk: number; shippingRisk: number; grainRisk: number; semisRisk: number }
export interface Shock { id: string; label: string; kind: 'oil' | 'freight' | 'vol' | 'grain' | 'demand' | 'fx' | 'credit' | 'defense' | 'supply'; size: number; countries?: string[]; halfLifeDays: number; startedAt: number; mode: 'SIM' | 'REFERENCE' }
export interface MarketSeries { id: string; ko: string; kind: 'index' | 'commodity' | 'fx' | 'rate' | 'risk'; value: number; base: number; mode: 'SIM' | 'LIVE' | 'CACHED'; source?: string; asOf?: string; note?: string; hist: number[] }
export interface EconState {
  countries: Record<string, CountryEcon>; global: GlobalEcon; base: GlobalEcon;
  intensity: Record<string, number>; chokepoints: Record<string, number>;
  shocks: Shock[]; history: { t: number; oil: number; freight: number; vol: number; gpr: number; krw: number; kcpi: number; kgrowth: number; kdef: number }[];
  markets: MarketSeries[]; sectors: SectorResult | null; day: number;
}

// ---------------- 초기화 ----------------
export function initEcon(): EconState {
  const countries: Record<string, CountryEcon> = {};
  for (const c of COUNTRIES) {
    const s = c.sim;
    const fiscal = s.debt > 100 ? -4 : s.debt > 60 ? -3 : -1.5;
    countries[c.iso2] = {
      iso2: c.iso2, gdp: s.gdp, growth: s.growth, cpi: s.cpi, ppi: s.cpi, rate: s.rate, fx: 100, debt: s.debt, fiscal, defense: s.defense,
      reserves: s.reserves, ca: s.ca, unemp: s.unemp, ip: 100, exports: s.exports, imports: s.imports, energyImp: s.energyImp,
      stability: s.stability, gpr: 50,
      base: { growth: s.growth, cpi: s.cpi, rate: s.rate, unemp: s.unemp, defense: s.defense, stability: s.stability, fiscal, exports: s.exports, imports: s.imports },
      live: {},
    };
  }
  const base: GlobalEcon = { oil: 80, gas: 100, freight: 100, vol: 18, grain: 100, steel: 100, nonferrous: 100, supplyChain: 75, gpr: 50, insurance: 100, energyRisk: 0, shippingRisk: 0, grainRisk: 0, semisRisk: 0 };
  const intensity = Object.fromEntries(CONFLICTS.map((c) => [c.id, c.simIntensity]));
  const chokepoints = Object.fromEntries(CHOKEPOINTS.map((c) => [c.id, c.simDisruption]));
  const st: EconState = { countries, global: { ...base }, base, intensity, chokepoints, shocks: [], history: [], markets: initMarkets(), sectors: null, day: 0 };
  updateRisks(st);
  st.sectors = computeSectors(st);
  return st;
}
function initMarkets(): MarketSeries[] {
  const m = (id: string, ko: string, kind: MarketSeries['kind'], v: number, note?: string): MarketSeries => ({ id, ko, kind, value: v, base: v, mode: 'SIM', hist: [v], note });
  return [
    m('KOSPI', 'KOSPI', 'index', 100), m('KOSDAQ', 'KOSDAQ', 'index', 100), m('SP500', 'S&P 500', 'index', 100), m('NDX', 'NASDAQ 100', 'index', 100),
    m('DJIA', 'Dow Jones', 'index', 100), m('SX5E', 'EURO STOXX 50', 'index', 100), m('DAX', 'DAX', 'index', 100), m('FTSE', 'FTSE 100', 'index', 100),
    m('N225', 'Nikkei 225', 'index', 100), m('HSI', 'Hang Seng', 'index', 100), m('SHCOMP', 'Shanghai Composite', 'index', 100),
    m('WTI', 'WTI', 'commodity', 76), m('BRENT', 'Brent', 'commodity', 80), m('NATGAS', '천연가스(지수)', 'commodity', 100), m('GOLD', '금(지수)', 'commodity', 100),
    m('SILVER', '은(지수)', 'commodity', 100), m('COPPER', '구리(지수)', 'commodity', 100), m('IRONORE', '철광석(지수)', 'commodity', 100), m('ALU', '알루미늄(지수)', 'commodity', 100),
    m('NICKEL', '니켈(지수)', 'commodity', 100), m('URANIUM', '우라늄(지수)', 'commodity', 100), m('WHEAT', '밀(지수)', 'commodity', 100), m('CORN', '옥수수(지수)', 'commodity', 100),
    m('USDKRW', 'USD/KRW(지수)', 'fx', 100), m('EURUSD', 'EUR/USD(지수)', 'fx', 100), m('USDJPY', 'USD/JPY(지수)', 'fx', 100), m('USDCNY', 'USD/CNY(지수)', 'fx', 100),
    m('USDRUB', 'USD/RUB(지수)', 'fx', 100), m('USDCHF', 'USD/CHF(지수)', 'fx', 100),
    m('UST2Y', '미 국채 2년(%)', 'rate', 3.9), m('UST10Y', '미 국채 10년(%)', 'rate', 4.3), m('KTB3Y', '한국 국고채 3년(%)', 'rate', 2.7), m('BUND10', '독일 국채 10년(%)', 'rate', 2.6), m('JGB10', '일본 국채 10년(%)', 'rate', 1.6),
    m('VIX', 'VIX', 'risk', 18), m('CDX', '신용위험지수(가상)', 'risk', 100),
  ];
}

// ---------------- 위험 계산 ----------------
function updateRisks(st: EconState) {
  const g = st.global;
  let energy = 0, shipping = 0, grain = 0, semis = 0;
  for (const c of CHOKEPOINTS) {
    const d = st.chokepoints[c.id] || 0;
    if (c.flows.includes('oil') || c.flows.includes('lng')) energy += d * (c.id === 'hormuz' ? 0.55 : 0.12);
    if (c.flows.includes('container') || c.flows.includes('bulk')) shipping += d * (c.id === 'suez' || c.id === 'babelmandeb' ? 0.3 : c.id === 'goodhope' ? 0 : 0.12);
    if (c.flows.includes('grain')) grain += d * 0.25;
  }
  let gprSum = 0;
  for (const c of CONFLICTS) {
    const I = st.intensity[c.id] || 0;
    gprSum += I * (0.5 + c.exposure.defense * 0.5);
    energy += I * c.exposure.energy * 0.08; shipping += I * c.exposure.shipping * 0.06; grain += I * c.exposure.grain * 0.1; semis += I * c.exposure.semis * 0.15;
  }
  g.energyRisk = clamp(energy, 0, 1.5); g.shippingRisk = clamp(shipping, 0, 1.5); g.grainRisk = clamp(grain, 0, 1.5); g.semisRisk = clamp(semis, 0, 1.5);
  g.gpr = clamp(35 + gprSum * 9, 0, 100);
  for (const k of Object.keys(st.countries)) {
    const cc = COUNTRIES.find((x) => x.iso2 === k)!;
    let p = 0;
    for (const c of CONFLICTS) {
      const I = st.intensity[c.id] || 0;
      if (c.countries.includes(k)) p += I * 45;
      else { const d = haversineKm(cc.lat, cc.lon, c.center[0], c.center[1]); if (d < c.radiusKm * 3) p += I * 15 * (1 - d / (c.radiusKm * 3)); }
    }
    st.countries[k].gpr = clamp(30 + p + (g.gpr - 50) * 0.3, 0, 100);
  }
}
const shockSum = (st: EconState, kind: Shock['kind'], iso2?: string) =>
  st.shocks.filter((s) => s.kind === kind && (!s.countries || !iso2 || s.countries.includes(iso2))).reduce((a, s) => a + s.size, 0);
const approach = (x: number, target: number, k: number) => x + (target - x) * k;

// ---------------- 일 단위 스텝 ----------------
export const ECON_PARAMS = {
  oilElasticityEnergyRisk: 0.6, oilElasticityGpr: 0.15, oilSpeed: 0.15, freightElasticity: 1.6, freightSpeed: 0.1,
  volBase: 15, volGpr: 20, volSpeed: 0.2, cpiPassOil: 0.04, cpiPassFreight: 0.02, cpiPassGrain: 0.03, cpiPassFx: 0.1, cpiSpeed: 0.05,
  taylorInfl: 0.5, taylorGap: 0.5, rateSpeed: 0.02, growthRate: 0.3, growthGpr: 0.04, growthOil: 0.02, growthDefenseMult: 0.4, growthTrade: 0.03, growthSpeed: 0.03,
  defenseSens: 1.5, defenseHalfLifeDays: 180, okun: 0.4, stabCpi: 0.5, stabUnemp: 0.8, stabGpr: 0.15, stabSpeed: 0.05,
};
export function stepEconDay(st: EconState, rand: () => number) {
  const P = ECON_PARAMS, g = st.global, b = st.base;
  // 충격 감쇠
  st.shocks = st.shocks.map((s) => ({ ...s, size: s.size * Math.pow(0.5, 1 / s.halfLifeDays) })).filter((s) => Math.abs(s.size) > 0.002);
  updateRisks(st);
  const oilT = b.oil * (1 + P.oilElasticityEnergyRisk * g.energyRisk + P.oilElasticityGpr * (g.gpr - 50) / 50 + shockSum(st, 'oil'));
  g.oil = Math.max(10, approach(g.oil, oilT, P.oilSpeed) * (1 + (rand() - 0.5) * 0.012));
  g.gas = Math.max(20, approach(g.gas, 100 * (1 + 0.9 * g.energyRisk + shockSum(st, 'oil') * 0.8), 0.1));
  g.freight = Math.max(40, approach(g.freight, 100 * (1 + P.freightElasticity * g.shippingRisk + shockSum(st, 'freight')), P.freightSpeed));
  g.insurance = approach(g.insurance, 100 * (1 + 2.0 * g.shippingRisk + 0.8 * g.energyRisk), 0.1);
  g.vol = Math.max(9, approach(g.vol, P.volBase + P.volGpr * (g.gpr - 50) / 50 + shockSum(st, 'vol') * 30 + shockSum(st, 'credit') * 25, P.volSpeed) + (rand() - 0.5) * 0.6);
  g.grain = approach(g.grain, 100 * (1 + 0.8 * g.grainRisk + shockSum(st, 'grain')), 0.08);
  g.steel = approach(g.steel, 100 * (1 + 0.15 * g.shippingRisk + 0.1 * (g.gpr - 50) / 50 + 0.1 * shockSum(st, 'defense')), 0.05);
  g.nonferrous = approach(g.nonferrous, 100 * (1 + 0.25 * shockSum(st, 'defense') + 0.12 * (g.gpr - 50) / 50 + 0.1 * g.semisRisk), 0.05);
  g.supplyChain = clamp(approach(g.supplyChain, b.supplyChain - 35 * g.shippingRisk - 25 * g.semisRisk - 20 * shockSum(st, 'supply'), 0.08), 0, 100);
  const oilPct = (g.oil / b.oil - 1) * 100, frPct = (g.freight / 100 - 1) * 100, grPct = (g.grain / 100 - 1) * 100;
  const us = st.countries.US;
  for (const c of Object.values(st.countries)) {
    const B = c.base;
    const openness = clamp((c.exports + c.imports) / Math.max(1, c.gdp), 0.05, 2.5);
    const imp = c.energyImp / 100;
    const fxPct = c.fx - 100;
    const cpiT = B.cpi + P.cpiPassOil * clamp(imp, -1, 1) * oilPct * (imp > 0 ? 1 : 0.3) + P.cpiPassFreight * openness * frPct + P.cpiPassGrain * grPct * (imp > 0.5 ? 1 : 0.5) + P.cpiPassFx * fxPct + shockSum(st, 'demand', c.iso2) * -3;
    c.cpi = approach(c.cpi, cpiT, P.cpiSpeed);
    c.ppi = approach(c.ppi, cpiT + 0.6 * (P.cpiPassOil * oilPct + P.cpiPassFreight * frPct), 0.08);
    if (c.rate !== null && B.rate !== null) {
      const rT = clamp(B.rate + P.taylorInfl * (c.cpi - B.cpi) + P.taylorGap * (c.growth - B.growth), 0, 60);
      c.rate = approach(c.rate, rT, P.rateSpeed);
    }
    const exporter = c.energyImp < -50 ? 1 : 0;
    const dDef = c.defense - B.defense;
    const growthT = B.growth - P.growthRate * ((c.rate ?? 0) - (B.rate ?? 0)) - P.growthGpr * (c.gpr - 50) * 0.5
      - P.growthOil * clamp(imp, 0, 1) * oilPct * 0.5 + exporter * 0.015 * oilPct + P.growthDefenseMult * dDef
      - P.growthTrade * openness * frPct * 0.3 + shockSum(st, 'demand', c.iso2) * 8 - shockSum(st, 'credit') * 4 - (100 - g.supplyChain - 25) * 0.02;
    c.growth = approach(c.growth, growthT, P.growthSpeed);
    // 국방비: GPR이 55를 넘으면 반감기 180일로 목표 쪽 이동(예산·의회 승인 지연 근사)
    const defT = B.defense + P.defenseSens * Math.max(0, c.gpr - 55) / 45 * (B.defense > 5 ? 1.5 : 1) + shockSum(st, 'defense', c.iso2);
    c.defense = approach(c.defense, defT, 1 - Math.pow(0.5, 1 / P.defenseHalfLifeDays));
    c.fiscal = approach(c.fiscal, B.fiscal - (c.defense - B.defense) - 0.3 * Math.max(0, B.growth - c.growth), 0.02);
    const gNom = c.growth + c.cpi, rEff = (c.rate ?? 2) * 0.6;
    c.debt = clamp(c.debt * (1 + (rEff - gNom) / 100 / 365) - c.fiscal / 365, 0, 400);
    if (c.iso2 !== 'US' && c.iso2 !== 'EC') {
      const fxT = 100 * (1 + 0.004 * (c.cpi - us.cpi) + 0.01 * (c.gpr - 50) / 10 - 0.002 * ((c.rate ?? 0) - (us.rate ?? 0)) - 0.003 * c.ca + shockSum(st, 'fx', c.iso2));
      c.fx = clamp(approach(c.fx, fxT, 0.02) * (1 + (rand() - 0.5) * 0.004), 30, 400);
    }
    c.unemp = clamp(approach(c.unemp, B.unemp - P.okun * (c.growth - B.growth), 0.03), 0.1, 60);
    c.ip = approach(c.ip, 100 * (1 + (c.growth - B.growth) * 0.03 - (75 - g.supplyChain) * 0.002), 0.05);
    const tradeAdj = 1 - 0.002 * frPct * openness * 0.2;
    c.exports = approach(c.exports, B.exports * tradeAdj * (1 + exporter * oilPct / 100 * 0.6), 0.03);
    c.imports = approach(c.imports, B.imports * tradeAdj * (1 + clamp(imp, 0, 1) * oilPct / 100 * 0.2), 0.03);
    c.ca = approach(c.ca, (c.exports - c.imports) / Math.max(1, c.gdp) * 100 * 0.6, 0.02);
    c.reserves = Math.max(0, c.reserves * (1 + c.ca / 100 / 365 * 0.5));
    c.gdp = c.gdp * (1 + (c.growth + c.cpi) / 100 / 365);
    const stabT = B.stability - P.stabCpi * Math.max(0, c.cpi - B.cpi) - P.stabUnemp * Math.max(0, c.unemp - B.unemp) - P.stabGpr * (c.gpr - 50);
    c.stability = clamp(approach(c.stability, stabT, P.stabSpeed), 0, 100);
  }
  stepMarkets(st, rand);
  st.day++;
  if (st.day % 7 === 0 || st.history.length < 2) st.sectors = computeSectors(st);
  const k = st.countries.KR;
  st.history.push({ t: st.day, oil: g.oil, freight: g.freight, vol: g.vol, gpr: g.gpr, krw: k.fx, kcpi: k.cpi, kgrowth: k.growth, kdef: k.defense });
  if (st.history.length > 800) st.history.shift();
}
function stepMarkets(st: EconState, rand: () => number) {
  const g = st.global;
  const dvol = (g.vol - 18) / 100;
  const link: Record<string, string> = { KOSPI: 'KR', KOSDAQ: 'KR', SP500: 'US', NDX: 'US', DJIA: 'US', SX5E: 'DE', DAX: 'DE', FTSE: 'GB', N225: 'JP', HSI: 'CN', SHCOMP: 'CN' };
  for (const m of st.markets) {
    if (m.mode !== 'SIM') continue;
    const z = (rand() - 0.5) * 2;
    if (m.kind === 'index') {
      const c = st.countries[link[m.id]];
      const mu = ((c?.growth ?? 2) + 4) / 100 / 252;
      const sigma = (g.vol / 100) / Math.sqrt(252);
      m.value = Math.max(5, m.value * Math.exp(mu - 0.5 * dvol * 0.05 + sigma * z * 0.9));
    } else if (m.kind === 'commodity') {
      const t: Record<string, number> = { WTI: g.oil * 0.95, BRENT: g.oil, NATGAS: g.gas, GOLD: 100 * (1 + (g.gpr - 50) / 200 + dvol * 0.5), SILVER: 100 * (1 + (g.gpr - 50) / 300), COPPER: g.nonferrous, IRONORE: g.steel, ALU: g.nonferrous * 0.98, NICKEL: g.nonferrous * 1.02, URANIUM: 100 * (1 + g.energyRisk * 0.3), WHEAT: g.grain, CORN: g.grain * 0.97 };
      m.value = Math.max(1, approach(m.value, t[m.id] ?? m.value, 0.2) * (1 + z * 0.006));
    } else if (m.kind === 'fx') {
      const iso: Record<string, string> = { USDKRW: 'KR', USDJPY: 'JP', USDCNY: 'CN', USDRUB: 'RU', USDCHF: 'CH' };
      if (iso[m.id]) m.value = st.countries[iso[m.id]].fx;
      else if (m.id === 'EURUSD') m.value = 10000 / st.countries.DE.fx;
    } else if (m.kind === 'rate') {
      const r: Record<string, number> = { UST2Y: (st.countries.US.rate ?? 4) - 0.1, UST10Y: (st.countries.US.rate ?? 4) + 0.3 + st.countries.US.debt / 400, KTB3Y: (st.countries.KR.rate ?? 2.5) + 0.2, BUND10: (st.countries.DE.rate ?? 2) + 0.6, JGB10: (st.countries.JP.rate ?? 0.5) + 1.1 };
      m.value = approach(m.value, r[m.id] ?? m.value, 0.1);
    } else if (m.id === 'VIX') m.value = g.vol;
    else if (m.id === 'CDX') m.value = approach(m.value, 100 * (1 + dvol * 1.5 + shockSum(st, 'credit')), 0.15);
    m.hist.push(m.value);
    if (m.hist.length > 400) m.hist.shift();
  }
}

// ---------------- 산업연관(Leontief) ----------------
export const SECTORS = ['방위산업', '조선업', '해운업', '정유업', '에너지', '반도체', '항공업', '건설업', '금융업', '농업', '통신업', '보험업'];
/** 가상 산업연관 계수 A[i][j]: j 산업 1단위 생산에 필요한 i 산업 투입(교육용 근사, SIM) */
export const IO_A: number[][] = (() => {
  const cols: number[][] = [
    [0.10, 0.02, 0.01, 0.02, 0.03, 0.08, 0.01, 0.01, 0.03, 0, 0.02, 0.01], // 방위산업
    [0.03, 0.15, 0.01, 0.02, 0.04, 0.03, 0, 0.02, 0.04, 0, 0.01, 0.02],    // 조선
    [0, 0.05, 0.08, 0.18, 0.01, 0.01, 0, 0, 0.04, 0, 0.01, 0.05],          // 해운
    [0, 0, 0.04, 0.05, 0.04, 0, 0, 0, 0.02, 0, 0, 0.01],                    // 정유
    [0, 0, 0.03, 0.20, 0.10, 0, 0, 0.03, 0.03, 0, 0.01, 0.01],              // 에너지
    [0, 0, 0.02, 0.01, 0.06, 0.20, 0, 0.03, 0.03, 0, 0.02, 0.01],           // 반도체
    [0, 0, 0, 0.25, 0.02, 0.02, 0.05, 0, 0.04, 0, 0.02, 0.03],              // 항공
    [0, 0, 0.02, 0.04, 0.03, 0.01, 0, 0.10, 0.05, 0, 0.01, 0.02],           // 건설
    [0, 0, 0, 0, 0.01, 0.01, 0, 0, 0.15, 0, 0.05, 0.02],                    // 금융
    [0, 0, 0.03, 0.05, 0.04, 0, 0, 0, 0.03, 0.12, 0, 0.02],                 // 농업
    [0, 0, 0, 0, 0.04, 0.08, 0, 0.03, 0.03, 0, 0.10, 0.01],                 // 통신
    [0, 0, 0, 0, 0, 0, 0, 0, 0.10, 0, 0.03, 0.08],                          // 보험
  ];
  const n = cols.length; const A = Array.from({ length: n }, () => Array(n).fill(0));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) A[i][j] = cols[j][i];
  return A;
})();
/** 기준 최종수요(가상 단위) */
export const IO_F0 = [40, 60, 50, 80, 90, 150, 40, 120, 110, 30, 70, 40];
export function invert(M: number[][]): number[][] {
  const n = M.length; const A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c]; if (Math.abs(d) < 1e-12) throw new Error('singular');
    for (let k = 0; k < 2 * n; k++) A[c][k] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = 0; k < 2 * n; k++) A[r][k] -= f * A[c][k]; }
  }
  return A.map((r) => r.slice(n));
}
const I_minus = (A: number[][]) => A.map((r, i) => r.map((v, j) => (i === j ? 1 : 0) - v));
export const LEONTIEF = invert(I_minus(IO_A));
export const PRICE_INV = invert(I_minus(IO_A[0].map((_, j) => IO_A.map((r) => r[j])))); // (I − Aᵀ)⁻¹
export const mulMV = (M: number[][], v: number[]) => M.map((r) => r.reduce((a, x, j) => a + x * v[j], 0));
export interface SectorResult { outputPct: number[]; pricePct: number[]; demandShock: number[]; costShock: number[]; note: string }
export function computeSectors(st: EconState): SectorResult {
  const g = st.global, k = st.countries.KR, w = Object.values(st.countries);
  const defRise = w.reduce((a, c) => a + (c.defense - c.base.defense) * c.gdp, 0) / w.reduce((a, c) => a + c.base.defense * c.gdp, 0);
  const df = IO_F0.map(() => 0);
  df[0] = IO_F0[0] * defRise * 1.2;                          // 국방 수요
  df[1] = IO_F0[1] * (defRise * 0.3 + g.shippingRisk * 0.05); // 함정·선박 수요
  df[2] = IO_F0[2] * (g.freight / 100 - 1) * 0.3;            // 운임 상승 → 해운 매출(물량은 감소 가능)
  df[6] = IO_F0[6] * (-(g.vol - 18) / 100 - g.energyRisk * 0.08); // 항공 수요 위축
  df[7] = IO_F0[7] * (st.intensity['ru-ua'] < 0.3 ? 0.04 : 0) + IO_F0[7] * (k.growth - k.base.growth) * 0.02; // 재건·경기
  df[9] = IO_F0[9] * (g.grain / 100 - 1) * 0.2;
  const dx = mulMV(LEONTIEF, df), x0 = mulMV(LEONTIEF, IO_F0);
  const dv = IO_F0.map(() => 0);
  dv[3] = 0.7 * (g.oil / st.base.oil - 1); dv[4] = 0.4 * (g.gas / 100 - 1); dv[2] = 0.5 * (g.freight / 100 - 1);
  dv[11] = 0.3 * (g.insurance / 100 - 1); dv[0] = 0.15 * (g.nonferrous / 100 - 1) + 0.1 * (g.steel / 100 - 1); dv[1] = 0.2 * (g.steel / 100 - 1);
  const dp = mulMV(PRICE_INV, dv);
  return { outputPct: dx.map((v, i) => (v / x0[i]) * 100), pricePct: dp.map((v) => v * 100), demandShock: df, costShock: dv, note: '가상 산업연관표(12부문) 기반 SIM 결과 — 실제 산업연관표 아님' };
}

// ---------------- 공개 계산식 ----------------
export const ECON_FORMULAS: { name: string; f: string }[] = [
  { name: '유가', f: 'oil* = oil₀ × (1 + 0.6·energyRisk + 0.15·(GPR−50)/50 + Σshock_oil);  oil ← oil + 0.15·(oil* − oil)' },
  { name: '해상운임', f: 'freight* = 100 × (1 + 1.6·shippingRisk + Σshock_freight);  속도 0.1/일' },
  { name: '변동성(VIX형)', f: 'vol* = 15 + 20·(GPR−50)/50 + 30·Σshock_vol + 25·Σshock_credit' },
  { name: '소비자물가', f: 'π* = π₀ + 0.04·m_e·Δoil% + 0.02·open·Δfreight% + 0.03·Δgrain% + 0.1·Δfx%  (m_e: 에너지 수입의존도, open: 무역/GDP)' },
  { name: '기준금리(테일러형)', f: 'r* = r₀ + 0.5·(π − π₀) + 0.5·(g − g₀),  r ← r + 0.02·(r* − r)' },
  { name: '성장률', f: 'g* = g₀ − 0.3·Δr − 0.02·GPR_gap − 0.02·m_e·Δoil%·0.5 + 0.4·Δdefense%GDP − 0.009·open·Δfreight% − 0.02·(공급망 손실)' },
  { name: '국방비(지연)', f: 'def* = def₀ + 1.5·max(0, GPR_c − 55)/45;  반감기 180일로 접근(편성·승인 지연 근사)' },
  { name: '정부부채', f: 'd ← d·(1 + (0.6·r − (g+π))/100/365) − fiscal/365' },
  { name: '환율(달러 대비 지수)', f: 'fx* = 100·(1 + 0.004·(π−π_US) + 0.01·(GPR_c−50)/10 − 0.002·(r−r_US) − 0.003·CA)' },
  { name: '실업률(오쿤)', f: 'u* = u₀ − 0.4·(g − g₀)' },
  { name: '사회 안정도', f: 's* = s₀ − 0.5·max(0, π−π₀) − 0.8·max(0, u−u₀) − 0.15·(GPR_c − 50)' },
  { name: '산업 산출(레온티예프)', f: 'Δx = (I − A)⁻¹ Δf' },
  { name: '산업 가격(비용 전가)', f: 'Δp = (I − Aᵀ)⁻¹ Δv  (Δv: 원유·가스·운임·보험료·원자재 비용 충격)' },
];

// ---------------- 계량 도구 ----------------
/** 다중회귀(OLS, 정규방정식). X: n×k (상수항 자동 추가) */
export function ols(y: number[], X: number[][]): { beta: number[]; r2: number; rmse: number } {
  const n = y.length, Xc = X.map((r) => [1, ...r]), k = Xc[0].length;
  const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => Xc.reduce((a, r) => a + r[i] * r[j], 0)));
  const Xty = Array.from({ length: k }, (_, i) => Xc.reduce((a, r, t) => a + r[i] * y[t], 0));
  const beta = mulMV(invert(XtX.map((r, i) => r.map((v, j) => v + (i === j ? 1e-9 : 0)))), Xty);
  const yhat = Xc.map((r) => r.reduce((a, v, j) => a + v * beta[j], 0));
  const ym = y.reduce((a, v) => a + v, 0) / n;
  const sse = y.reduce((a, v, t) => a + (v - yhat[t]) ** 2, 0), sst = y.reduce((a, v) => a + (v - ym) ** 2, 0);
  return { beta, r2: sst ? 1 - sse / sst : 0, rmse: Math.sqrt(sse / n) };
}
/** AR(1) 추정 + h기 예측 */
export function ar1(series: number[], h = 30): { phi: number; c: number; forecast: number[] } {
  if (series.length < 5) return { phi: 0, c: series[series.length - 1] ?? 0, forecast: [] };
  const y = series.slice(1), x = series.slice(0, -1).map((v) => [v]);
  const { beta } = ols(y, x);
  const f: number[] = []; let last = series[series.length - 1];
  for (let i = 0; i < h; i++) { last = beta[0] + beta[1] * last; f.push(last); }
  return { phi: beta[1], c: beta[0], forecast: f };
}
/** 이벤트 스터디: 시장모형 기반 누적초과수익률(CAR) */
export function eventStudy(asset: number[], market: number[], eventIdx: number, est = 60, win = 10): { car: number[]; alpha: number; beta: number } {
  const r = (s: number[]) => s.slice(1).map((v, i) => Math.log(v / s[i]));
  const ra = r(asset), rm = r(market);
  const lo = Math.max(0, eventIdx - est - win), hi = Math.max(lo + 5, eventIdx - win);
  const { beta } = ols(ra.slice(lo, hi), rm.slice(lo, hi).map((v) => [v]));
  const car: number[] = []; let acc = 0;
  for (let t = Math.max(0, eventIdx - win); t < Math.min(ra.length, eventIdx + win); t++) { acc += ra[t] - (beta[0] + beta[1] * rm[t]); car.push(acc); }
  return { car, alpha: beta[0], beta: beta[1] };
}
/** 스트레스 테스트: 상태 복사본에 충격을 넣고 N일 진행 */
export function stressTest(st: EconState, shocks: Omit<Shock, 'id' | 'startedAt'>[], days: number, rand: () => number) {
  const s: EconState = JSON.parse(JSON.stringify(st));
  s.shocks.push(...shocks.map((x, i) => ({ ...x, id: 'stress' + i, startedAt: 0 })));
  for (let d = 0; d < days; d++) stepEconDay(s, rand);
  return s;
}
