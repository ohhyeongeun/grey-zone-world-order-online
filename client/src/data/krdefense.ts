/** 대한민국 방위산업 대시보드 기준자료(REFERENCE). 모든 수치는 출처·성격(공식/보도/2차 출처)을 함께 둔다.
 * 확인되지 않은 금액은 null로 두고 '금액 미확인'으로 표시한다(지어내지 않음). */
export interface RefSource { name: string; url?: string; date: string; kind: '공식' | '보도' | '2차 출처' | '보도(URL 미첨부)' }

export const KR_EXPORTS: { year: number; usdBn: number; src: RefSource; note?: string }[] = [
  { year: 2022, usdBn: 17.3, src: { name: '정부 발표 인용 보도(2022년 연간 방산수출 수주)', date: '2023-01', kind: '보도(URL 미첨부)' }, note: '원문 확인 필요' },
  { year: 2023, usdBn: 13.5, src: { name: 'CEO스코어데일리', url: 'https://ceoscoredaily.com/page/view/2025010715514765137', date: '2025-01-07', kind: '보도' } },
  { year: 2024, usdBn: 9.5, src: { name: 'CEO스코어데일리', url: 'https://ceoscoredaily.com/page/view/2025010715514765137', date: '2025-01-07', kind: '보도' } },
  { year: 2025, usdBn: 15.44, src: { name: '산업연구원 보고서 인용(파이낸셜뉴스)', url: 'https://www.fnnews.com/news/202604211415463252', date: '2026-04-21', kind: '보도' }, note: '전년 대비 +62.5%' },
];
/** 산업연구원(2026.4) 파급효과 추정: 2025년 수주 154.4억 달러(약 22.7조 원) 기준 */
export const KR_RIPPLE = {
  exportKrwTn: 22.7, productionInducedTn: 46.4, valueAddedTn: 13.7, employment: 101000,
  src: { name: '산업연구원 「파급효과로 살펴본 방산수출의 경제적·산업적 의의」 인용 보도', url: 'https://www.fnnews.com/news/202604211829021670', date: '2026-04-21', kind: '보도' } as RefSource,
};
/** 2025년 말 수주잔고(조 원) */
export const KR_BACKLOG: { company: string; krwTn: number }[] = [
  { company: 'hanwha-aero', krwTn: 37.2 }, { company: 'hyundai-rotem', krwTn: 29.7735 }, { company: 'kai', krwTn: 27.3437 }, { company: 'lig-da', krwTn: 26.23 },
];
export const KR_BACKLOG_SRC: RefSource = { name: '메트로신문(기업 공시 정리)', url: 'https://www.metroseoul.co.kr/article/20260224500455', date: '2026-02-24', kind: '보도' };
/** 2025년 연결 실적(조 원) */
export const KR_RESULTS_2025: { company: string; revenue: number; op: number; src: RefSource; note?: string }[] = [
  { company: 'hanwha-aero', revenue: 26.6078, op: 3.0345, src: KR_BACKLOG_SRC },
  { company: 'hyundai-rotem', revenue: 5.839, op: 1.0056, src: KR_BACKLOG_SRC },
  { company: 'lig-da', revenue: 4.3069, op: 0.3231, src: { name: '뉴시스(파이낸셜뉴스 게재) 잠정실적', url: 'https://www.fnnews.com/news/202601301348555217', date: '2026-01-30', kind: '보도' }, note: '영업이익은 잠정 발표(3,231억). 확정 공시와 차이 가능 — DART 연동 시 공시값 우선. 매출은 2차 출처 기준.' },
];
export const KR_DEFENSE_BUDGET: { year: number; krwTn: number; growth: number; kind: string; src: RefSource }[] = [
  { year: 2026, krwTn: 65.8642, growth: 7.5, kind: '확정 예산', src: { name: '링커리어 기업분석(국방부 발표 인용)', url: 'https://linkareer.com/company-analysis/208', date: '2026', kind: '2차 출처' } },
  { year: 2027, krwTn: 73.2777, growth: 8.2, kind: '정부안', src: { name: '링커리어 기업분석(국방부 발표 인용)', url: 'https://linkareer.com/company-analysis/208', date: '2026', kind: '2차 출처' } },
];
/** 공개 수출 계약(실제). 금액을 확인하지 못한 계약은 null. */
export interface RealContract { id: string; date: string; buyer: string; system: string; company: string; qty?: string; valueKrwTn?: number | null; valueNote?: string; status: string; src: RefSource }
export const KR_REAL_CONTRACTS: RealContract[] = [
  { id: 'pl-frame-2022', date: '2022-07', buyer: 'PL', system: 'K2·K9·FA-50·천무 기본(총괄)계약', company: '다수', qty: 'K2 1,000 · K9 672 · FA-50 48 · 천무 288', valueKrwTn: null, valueNote: '총괄계약 — 금액은 이행계약별', status: '이행계약 순차 체결', src: { name: '연합뉴스(다음 게재)', url: 'https://v.daum.net/v/20250703005641076', date: '2025-07-03', kind: '보도' } },
  { id: 'pl-exec1-2022', date: '2022', buyer: 'PL', system: '1차 이행계약(K2·K9·FA-50·천무)', company: '현대로템·한화에어로스페이스·KAI', qty: 'K2 180 · K9 212 · FA-50 48 · 천무', valueKrwTn: null, valueNote: '금액 미확인', status: '납품 진행', src: { name: '연합뉴스(다음 게재)', url: 'https://v.daum.net/v/20250703005641076', date: '2025-07-03', kind: '보도' } },
  { id: 'pl-k9-2023', date: '2023', buyer: 'PL', system: 'K9 자주포 2차 이행계약', company: 'hanwha-aero', valueKrwTn: null, valueNote: '금액 미확인', status: '계약 체결', src: { name: '뉴데일리', url: 'https://www.newdaily.co.kr/site/data/html/2025/07/02/2025070200425.amp.html', date: '2025-07-02', kind: '보도' } },
  { id: 'pl-chunmoo-2024', date: '2024', buyer: 'PL', system: '천무 2차 이행계약', company: 'hanwha-aero', valueKrwTn: null, valueNote: '금액 미확인', status: '계약 체결', src: { name: '뉴데일리', url: 'https://www.newdaily.co.kr/site/data/html/2025/07/02/2025070200425.amp.html', date: '2025-07-02', kind: '보도' } },
  { id: 'pl-k2-2025', date: '2025-08-01', buyer: 'PL', system: 'K2 전차 2차 이행계약(국내 117 + 현지생산 63)', company: 'hyundai-rotem', qty: '180대', valueKrwTn: 8.8, valueNote: '약 8.8조 원(협상 완료 시 보도)', status: '계약 체결 — 단일 방산수출 최대', src: { name: '한국경제', url: 'https://www.hankyung.com/article/202507024716Y', date: '2025-07-02', kind: '보도' } },
  { id: 'me-msam', date: '2022~2024', buyer: 'AE·SA·IQ', system: '천궁-II(M-SAM) 중동 3개국', company: 'lig-da', valueKrwTn: null, valueNote: '국가별 금액 미확인', status: '계약 체결(보도)', src: { name: '증권 리서치 요약', url: 'https://alphadistill.com/report/16', date: '2026-03-10', kind: '2차 출처' } },
];
