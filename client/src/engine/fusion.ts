/** 정보 융합 엔진: Collection → Normalization → Deduplication → Geolocation → Correlation → Verification → Assessment
 * (Decision·Review는 플레이어 행동과 사후 검토 단계에서 처리)
 * 원칙
 *  1) 같은 원본 보도를 인용한 기사들은 originKey가 같아 독립 증거로 중복 계산하지 않는다.
 *  2) 상관(시공간 근접)과 인과를 구분한다 — relatedEvents는 '상관'만 뜻한다.
 *  3) 충분한 근거 없이 특정 국가·조직을 배후로 지목하는 가설을 생성하지 않는다(행위자 미상으로 표기).
 *  4) SIM 사건과 실제 사건은 절대 병합하지 않는다. */
import type { Category, DataMode, IntelEvent, Reliability, Credibility, Severity, SourceRef } from '../types';
import { SEVERITY_ORDER } from '../types';
import { CITIES } from '../data/cities';
import { COUNTRIES } from '../data/countries';
import { CONFLICTS } from '../data/conflicts';
import { canonicalUrl, haversineKm, jaccard, tokenize } from './util';

export const REL_W: Record<Reliability, number> = { A: 0.9, B: 0.75, C: 0.55, D: 0.35, E: 0.2, F: 0.4 };
export const CRED_W: Record<Credibility, number> = { 1: 1.0, 2: 0.85, 3: 0.65, 4: 0.45, 5: 0.25, 6: 0.5 };
export const MODE_W: Record<DataMode, number> = { LIVE: 1, REFERENCE: 1, CACHED: 0.9, SIM: 1, FAILED: 0, BLOCKED: 0 };
export const SINGLE_SOURCE_CAP = 0.6;
export const CONFIDENCE_FORMULA =
  'conf = 1 − Π_k (1 − w_k),  w_k = max_{s∈cluster k}( R(s) × C(s) × M(s) ) — 독립 원천(originKey) 클러스터 k별 최댓값만 반영. 독립 원천이 1개면 상한 0.60. 공식 관측기관 단일 계측은 상한 대신 0.85 상한.';

const realClass = (m: DataMode) => (m === 'SIM' ? 'sim' : 'real');
const DEDUP_WINDOW_H: Partial<Record<Category, number>> = { disaster: 6, conflict: 48, cyber: 24 * 7, cable: 72, internet: 24, humanitarian: 72, sanctions: 72, diplomacy: 48 };
const DEDUP_DIST_KM: Partial<Record<Category, number>> = { disaster: 150, conflict: 80, cable: 400, internet: 500, humanitarian: 300 };

export function independentClusters(sources: SourceRef[]): Map<string, SourceRef[]> {
  const m = new Map<string, SourceRef[]>();
  for (const s of sources) {
    const k = s.originKey || canonicalUrl(s.url) || s.publisher;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(s);
  }
  return m;
}
export function computeConfidence(sources: SourceRef[]): number {
  if (!sources.length) return 0;
  const clusters = independentClusters(sources);
  let prodNot = 1;
  let officialMax = 0;
  for (const list of clusters.values()) {
    const w = Math.max(...list.map((s) => REL_W[s.reliability] * CRED_W[s.credibility] * MODE_W[s.mode]));
    prodNot *= 1 - w;
    if (list.some((s) => s.official)) officialMax = Math.max(officialMax, w);
  }
  let c = 1 - prodNot;
  if (clusters.size === 1) c = Math.min(c, officialMax > 0 ? 0.85 : SINGLE_SOURCE_CAP);
  return Math.round(c * 100) / 100;
}
export function verificationOf(e: IntelEvent): IntelEvent['verificationStatus'] {
  if (e.tags.includes('retracted')) return 'retracted';
  if (e.tags.includes('disputed')) return 'disputed';
  const clusters = independentClusters(e.sources);
  const strong = [...clusters.values()].filter((l) => l.some((s) => (s.reliability === 'A' || s.reliability === 'B') && s.credibility <= 2));
  const official = e.sources.some((s) => s.official && s.reliability === 'A' && s.credibility <= 2);
  if ((clusters.size >= 2 && strong.length >= 1) || official) return 'verified';
  if (clusters.size >= 2 || e.sources.some((s) => (s.reliability === 'A' || s.reliability === 'B') && s.credibility <= 3)) return 'partially_verified';
  return 'unverified';
}

// ---- Geolocation ----
const GAZ: { names: string[]; lat: number; lon: number; cc: string; precision: 'city' | 'country' }[] = [
  ...CITIES.map((c) => ({ names: [c.en.toLowerCase(), c.ko, c.en.split(' (')[0].toLowerCase()], lat: c.lat, lon: c.lon, cc: c.cc, precision: 'city' as const })),
  ...COUNTRIES.map((c) => ({ names: [c.en.toLowerCase(), c.ko], lat: c.lat, lon: c.lon, cc: c.iso2, precision: 'country' as const })),
];
export function geolocate(e: IntelEvent): IntelEvent {
  const L = e.location;
  const valid = L.latitude !== null && L.longitude !== null && Math.abs(L.latitude) <= 90 && Math.abs(L.longitude) <= 180;
  if (valid) {
    const suspect = Math.abs(L.latitude!) < 0.01 && Math.abs(L.longitude!) < 0.01; // null island
    return suspect ? { ...e, location: { ...L, suspect: true }, intelligenceGaps: uniq([...e.intelligenceGaps, '좌표가 (0,0) — 위치 신뢰 불가']) } : e;
  }
  const title = e.title.toLowerCase();
  const hit = GAZ.find((g) => g.names.some((n) => n.length > 2 && title.includes(n)));
  if (hit) return { ...e, location: { latitude: hit.lat, longitude: hit.lon, precision: hit.precision, country: hit.cc, place: hit.names[0] } };
  return { ...e, location: { latitude: null, longitude: null, precision: 'unknown' }, intelligenceGaps: uniq([...e.intelligenceGaps, '위치 정보 없음 — 지도 미표시']) };
}

// ---- Deduplication ----
function sameEvent(a: IntelEvent, b: IntelEvent): boolean {
  if (realClass(a.dataMode) !== realClass(b.dataMode)) return false;
  if (a.externalIds.some((x) => b.externalIds.includes(x))) return true;
  const au = a.sources.map((s) => canonicalUrl(s.url)).filter(Boolean);
  if (au.length && b.sources.some((s) => { const c = canonicalUrl(s.url); return c && au.includes(c); })) return true;
  if (a.category !== b.category) return false;
  const ta = new Date(a.occurredAt || a.publishedAt || a.collectedAt).getTime();
  const tb = new Date(b.occurredAt || b.publishedAt || b.collectedAt).getTime();
  const dtH = Math.abs(ta - tb) / 3.6e6;
  const haveGeo = a.location.latitude !== null && b.location.latitude !== null;
  const dist = haveGeo ? haversineKm(a.location.latitude!, a.location.longitude!, b.location.latitude!, b.location.longitude!) : Infinity;
  // 지진: 서로 다른 기관(USGS·GDACS)의 동일 지진 — 시각 15분, 거리 100km, 규모차 0.5 이내
  if (a.category === 'disaster' && a.magnitude !== undefined && b.magnitude !== undefined && a.tags.includes('earthquake') && b.tags.includes('earthquake')) {
    return dtH <= 0.25 && dist <= 100 && Math.abs(a.magnitude - b.magnitude) <= 0.5;
  }
  const win = DEDUP_WINDOW_H[a.category] ?? 24;
  if (dtH > win) return false;
  const near = haveGeo ? dist <= (DEDUP_DIST_KM[a.category] ?? 250) : (a.location.country && a.location.country === b.location.country);
  if (!near) return false;
  return jaccard(tokenize(a.title), tokenize(b.title)) >= 0.5;
}
const MODE_RANK: Record<DataMode, number> = { LIVE: 5, CACHED: 4, REFERENCE: 3, SIM: 2, FAILED: 1, BLOCKED: 0 };
function maxSev(a: Severity | null, b: Severity | null): Severity | null {
  if (!a) return b; if (!b) return a;
  return SEVERITY_ORDER.indexOf(a) >= SEVERITY_ORDER.indexOf(b) ? a : b;
}
const uniq = <T,>(a: T[]) => [...new Set(a)];
export function mergeEvents(a: IntelEvent, b: IntelEvent): IntelEvent {
  const srcKey = (s: SourceRef) => canonicalUrl(s.url) || s.id;
  const sources = [...a.sources];
  for (const s of b.sources) if (!sources.some((x) => srcKey(x) === srcKey(s))) sources.push(s);
  const earliest = (x: string | null, y: string | null) => (!x ? y : !y ? x : (x < y ? x : y));
  const m: IntelEvent = {
    ...a,
    title: a.title.length >= b.title.length ? a.title : b.title,
    occurredAt: earliest(a.occurredAt, b.occurredAt), publishedAt: earliest(a.publishedAt, b.publishedAt),
    collectedAt: a.collectedAt > b.collectedAt ? a.collectedAt : b.collectedAt,
    sources, severity: maxSev(a.severity, b.severity),
    dataMode: MODE_RANK[a.dataMode] >= MODE_RANK[b.dataMode] ? a.dataMode : b.dataMode,
    externalIds: uniq([...a.externalIds, ...b.externalIds]), tags: uniq([...a.tags, ...b.tags]),
    observedFacts: uniq([...a.observedFacts, ...b.observedFacts]), unverifiedClaims: uniq([...a.unverifiedClaims, ...b.unverifiedClaims]),
    magnitude: a.magnitude ?? b.magnitude, injectionFlag: a.injectionFlag || b.injectionFlag,
  };
  return m;
}
export function dedupe(events: IntelEvent[]): { events: IntelEvent[]; merged: number } {
  const out: IntelEvent[] = [];
  let merged = 0;
  for (const e of events) {
    const i = out.findIndex((x) => sameEvent(x, e));
    if (i >= 0) { out[i] = mergeEvents(out[i], e); merged++; } else out.push(e);
  }
  return { events: out, merged };
}

// ---- Correlation (상관만 — 인과 아님) ----
export function correlate(events: IntelEvent[]): IntelEvent[] {
  const real = events.filter((e) => e.location.latitude !== null);
  const rel = new Map<string, Set<string>>();
  const add = (x: string, y: string) => { if (!rel.has(x)) rel.set(x, new Set()); rel.get(x)!.add(y); };
  for (let i = 0; i < real.length; i++) {
    for (let j = i + 1; j < real.length; j++) {
      const a = real[i], b = real[j];
      if (realClass(a.dataMode) !== realClass(b.dataMode)) continue;
      const dt = Math.abs(new Date(a.occurredAt || a.collectedAt).getTime() - new Date(b.occurredAt || b.collectedAt).getTime()) / 3.6e6;
      if (dt > 72) continue;
      const d = haversineKm(a.location.latitude!, a.location.longitude!, b.location.latitude!, b.location.longitude!);
      const infra = ['cable', 'internet', 'disaster'];
      const linked = (d < 300) || (d < 800 && infra.includes(a.category) && infra.includes(b.category));
      if (linked) { add(a.id, b.id); add(b.id, a.id); }
    }
  }
  // 분쟁 시나리오 반경 할당
  return events.map((e) => {
    let scenarioId = e.scenarioId;
    if (!scenarioId && e.location.latitude !== null) {
      const sc = CONFLICTS.find((c) => haversineKm(c.center[0], c.center[1], e.location.latitude!, e.location.longitude!) <= c.radiusKm && c.id !== 'other');
      if (sc && ['conflict', 'diplomacy', 'humanitarian', 'logistics', 'energy', 'sanctions'].includes(e.category)) scenarioId = sc.id;
    }
    const r = rel.get(e.id);
    return { ...e, scenarioId, relatedEvents: r ? uniq([...e.relatedEvents, ...r]).slice(0, 12) : e.relatedEvents };
  });
}

// ---- Assessment: 범주별 기본 가설·대안·정보공백·영향(규칙 기반) ----
const ATTRIBUTION_RULE = '행위자 귀속은 공식 조사 결과 또는 복수의 독립·고신뢰 출처가 확보되기 전까지 보류';
const BASE: Partial<Record<Category, { hyp: string[]; alt: string[]; gaps: string[]; econ: number; dip: number; infra: number; ch: string[] }>> = {
  cable: { hyp: ['선박 닻·어구에 의한 물리적 손상', '해저 지진·산사태 등 자연현상'], alt: ['장비 노후·전력 장애', '의도적 손상(행위자 미상 — ' + ATTRIBUTION_RULE + ')'], gaps: ['케이블 운영사 공식 발표', '해역 AIS 항적', '지진 관측 기록'], econ: 2, dip: 1, infra: 4, ch: ['국제 통신 지연', '금융 거래 회선', '우회 경로 용량'] },
  internet: { hyp: ['전력망 장애 연쇄', '해저·지상 회선 장애'], alt: ['정부 차단 조치', '사이버 공격(행위자 미상)'], gaps: ['연결성 측정 데이터', '통신사·정부 발표'], econ: 2, dip: 1, infra: 4, ch: ['디지털 서비스 중단', '결제망'] },
  cyber: { hyp: ['공개 취약점의 광범위 악용 가능성'], alt: ['제한적·표적형 악용', '오탐/과대 보고'], gaps: ['벤더 패치 배포 여부', '노출 자산 규모(가상 환경)'], econ: 2, dip: 0, infra: 3, ch: ['패치 우선순위', '랜섬웨어 연계 여부'] },
  disaster: { hyp: ['해당 지역 인명·인프라 피해 가능성(취약성 의존)'], alt: ['피해가 제한적일 가능성'], gaps: ['현지 당국 피해 발표', 'GDACS 영향 평가'], econ: 2, dip: 1, infra: 3, ch: ['지역 공급망', '보험 손실', '인도주의 수요'] },
  conflict: { hyp: ['국지적 긴장 고조 지속'], alt: ['단발성 사건으로 소멸', '협상 국면 전환'], gaps: ['독립 검증된 현장 정보', '당사자 공식 입장'], econ: 3, dip: 4, infra: 2, ch: ['에너지·곡물 가격', '해상 보험', '국방비'] },
  humanitarian: { hyp: ['인도주의 수요 증가'], alt: ['접근 제약으로 실제 수요 과소 집계'], gaps: ['UN OCHA 상황 보고', '접근 가능 지역 정보'], econ: 1, dip: 3, infra: 2, ch: ['원조 예산', '난민·실향'] },
  sanctions: { hyp: ['대상국 무역·금융 흐름 위축'], alt: ['우회 경로로 효과 제한(게임에서 우회 방법은 다루지 않음)'], gaps: ['공식 지정 목록', '시행 일정'], econ: 3, dip: 3, infra: 0, ch: ['무역량', '환율', '수출통제'] },
  monetary: { hyp: ['금리·환율 경로를 통한 파급'], alt: ['시장 선반영'], gaps: ['중앙은행 성명 원문'], econ: 3, dip: 0, infra: 0, ch: ['금리', '환율', '자산가격'] },
  markets: { hyp: ['위험회피 심리 확산'], alt: ['일시적 변동'], gaps: ['거래량·유동성 지표'], econ: 3, dip: 0, infra: 0, ch: ['변동성', '신용스프레드'] },
  energy: { hyp: ['에너지 가격 상방 압력'], alt: ['재고·대체 공급으로 완충'], gaps: ['물동량 데이터', '재고 통계'], econ: 4, dip: 2, infra: 1, ch: ['원유·가스 가격', '물가'] },
  logistics: { hyp: ['운송 시간·운임 상승'], alt: ['선대 재배치로 단기 흡수'], gaps: ['통항량', '보험료'], econ: 3, dip: 1, infra: 1, ch: ['해상운임', '재고 비용'] },
  space: { hyp: ['위성 서비스 장애 가능성'], alt: ['궤도 예측 오차·자연현상(우주기상)'], gaps: ['공개 궤도 데이터(TLE) 갱신', '운영자 발표'], econ: 1, dip: 1, infra: 3, ch: ['항법·통신 서비스'] },
  disinfo: { hyp: ['조직적 확산 가능성'], alt: ['자발적 오인·풍문'], gaps: ['최초 게시 원본', '독립 사실 확인'], econ: 1, dip: 1, infra: 0, ch: ['사회적 신뢰'] },
  diplomacy: { hyp: ['외교 국면 변화'], alt: ['수사적 발언에 그칠 가능성'], gaps: ['공식 문서·성명 원문'], econ: 1, dip: 3, infra: 0, ch: ['협상 일정'] },
  government: { hyp: ['정책 변화의 후속 조치'], alt: ['시행 지연'], gaps: ['관보·원문'], econ: 2, dip: 2, infra: 0, ch: ['정책'] },
  media: { hyp: ['보도 주장 — 원 출처 확인 필요'], alt: ['오보 가능성'], gaps: ['원 출처'], econ: 1, dip: 1, infra: 0, ch: ['여론'] },
};
const SEV_LEVEL: Record<Severity, number> = { WHITE: 0.2, BLUE: 0.4, YELLOW: 0.6, ORANGE: 0.8, RED: 1 };
export function assess(e: IntelEvent): IntelEvent {
  const b = BASE[e.category] || BASE.media!;
  const s = e.severity ? SEV_LEVEL[e.severity] : 0.4;
  const lvl = (x: number) => Math.round(Math.min(5, x * s * 1.25) * 10) / 10;
  const confidence = computeConfidence(e.sources);
  const verificationStatus = verificationOf({ ...e, confidence });
  const gaps = [...e.intelligenceGaps];
  if (independentClusters(e.sources).size < 2 && e.dataMode !== 'SIM') gaps.push('독립 출처 1개 — 교차검증 필요');
  if (e.sources.length > independentClusters(e.sources).size) gaps.push(`같은 원본 인용 기사 ${e.sources.length - independentClusters(e.sources).size}건은 독립 증거에서 제외됨`);
  if (e.injectionFlag) gaps.push('수집 텍스트에서 지시문(프롬프트 인젝션) 패턴 탐지 — 데이터로만 취급');
  return {
    ...e, confidence, verificationStatus,
    analyticalHypotheses: e.analyticalHypotheses.length ? e.analyticalHypotheses : b.hyp,
    alternativeExplanations: e.alternativeExplanations.length ? e.alternativeExplanations : b.alt,
    intelligenceGaps: uniq([...gaps, ...b.gaps]),
    economicImpact: e.economicImpact || { level: lvl(b.econ), channels: b.ch, note: '규칙 기반 초기 평가(SIM 모델)' },
    diplomaticImpact: e.diplomaticImpact || { level: lvl(b.dip), channels: [], note: '규칙 기반 초기 평가(SIM 모델)' },
    infrastructureImpact: e.infrastructureImpact || { level: lvl(b.infra), channels: [], note: '규칙 기반 초기 평가(SIM 모델)' },
  };
}

export interface FusionStats { collected: number; afterDedup: number; merged: number; geolocated: number; correlatedPairs: number; verified: number; at: string }
/** 전체 파이프라인. 기존 사건 목록에 새 수집분을 합친다. */
export function fuse(existing: IntelEvent[], incoming: IntelEvent[], now = new Date().toISOString()): { events: IntelEvent[]; stats: FusionStats } {
  const geo = incoming.map(geolocate);
  const { events: deduped, merged } = dedupe([...existing, ...geo]);
  const correlated = correlate(deduped);
  const assessed = correlated.map(assess);
  const pairs = assessed.reduce((n, e) => n + e.relatedEvents.length, 0) / 2;
  return {
    events: assessed,
    stats: { collected: incoming.length, afterDedup: deduped.length, merged, geolocated: geo.filter((e) => e.location.latitude !== null).length, correlatedPairs: Math.round(pairs), verified: assessed.filter((e) => e.verificationStatus === 'verified').length, at: now },
  };
}

/** 표준 사건 객체 생성 헬퍼 */
export function makeEvent(p: Partial<IntelEvent> & Pick<IntelEvent, 'id' | 'title' | 'category' | 'dataMode'>): IntelEvent {
  return {
    location: { latitude: null, longitude: null, precision: 'unknown' }, occurredAt: null, publishedAt: null,
    collectedAt: new Date().toISOString(), sources: [], confidence: null, severity: null, verificationStatus: 'unverified',
    relatedEvents: [], observedFacts: [], unverifiedClaims: [], analyticalHypotheses: [], alternativeExplanations: [],
    intelligenceGaps: [], economicImpact: null, diplomaticImpact: null, infrastructureImpact: null, tags: [], externalIds: [],
    ...p,
  } as IntelEvent;
}
