// 공통 타입 정의. 실제 관측(LIVE/CACHED/REFERENCE)과 가상 계산(SIM)을 타입 수준에서 구분한다.

/** 데이터 모드
 * LIVE: 이번 세션에 외부 API에서 실제로 받아온 값
 * CACHED: 과거에 실제로 받아온 값(수집 시각 표시)
 * REFERENCE: 검증된 정적 기준자료(좌표, 회원국, 공시·보도 수치 등, 기준일 표시)
 * SIM: 게임 모델이 계산한 가상 값 — 현실 예측 아님
 * FAILED / BLOCKED: 연결 실패 / 실행 환경 보안정책 등으로 차단 */
export type DataMode = 'LIVE' | 'CACHED' | 'REFERENCE' | 'SIM' | 'FAILED' | 'BLOCKED';
export type Severity = 'WHITE' | 'BLUE' | 'YELLOW' | 'ORANGE' | 'RED';
export const SEVERITY_ORDER: Severity[] = ['WHITE', 'BLUE', 'YELLOW', 'ORANGE', 'RED'];
export const SEVERITY_KO: Record<Severity, string> = { WHITE: '일반 정보', BLUE: '관찰 필요', YELLOW: '주의', ORANGE: '심각', RED: '중대 위기' };

export type Category =
  | 'conflict' | 'diplomacy' | 'disaster' | 'cable' | 'internet' | 'cyber' | 'sanctions' | 'monetary'
  | 'markets' | 'energy' | 'logistics' | 'space' | 'government' | 'media' | 'humanitarian' | 'disinfo';
export const CATEGORY_KO: Record<Category, string> = {
  conflict: '분쟁', diplomacy: '외교', disaster: '자연재해', cable: '해저케이블', internet: '인터넷 장애', cyber: '사이버',
  sanctions: '제재', monetary: '통화정책', markets: '금융시장', energy: '에너지', logistics: '물류', space: '우주·위성',
  government: '정부 발표', media: '언론 보도', humanitarian: '인도주의', disinfo: '허위정보',
};

/** NATO/Admiralty 체계: 출처 신뢰도 A~F, 정보 신빙성 1~6 */
export type Reliability = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type Credibility = 1 | 2 | 3 | 4 | 5 | 6;

export interface SourceRef {
  id: string;
  name: string;            // 기사/레코드 제목 또는 데이터셋 이름
  publisher: string;       // 발행 기관
  url?: string;
  publishedAt?: string | null;
  retrievedAt: string;     // 수집 시각(ISO)
  reliability: Reliability;
  credibility: Credibility;
  /** 원천 키: 같은 원본 보도를 인용한 기사들은 같은 originKey를 가져 독립 증거로 중복 계산되지 않는다 */
  originKey: string;
  official?: boolean;
  mode: DataMode;
}

export interface Impact { level: number; channels: string[]; note: string }

export interface GeoPoint {
  latitude: number | null;
  longitude: number | null;
  precision: 'exact' | 'city' | 'country' | 'region' | 'unknown';
  place?: string;
  country?: string; // ISO2
  suspect?: boolean;
}

/** 지시서 3장의 표준 사건 객체(+확장 필드) */
export interface IntelEvent {
  id: string;
  title: string;
  category: Category;
  location: GeoPoint;
  occurredAt: string | null;
  publishedAt: string | null;
  collectedAt: string;
  /** 재현 모드: 이 시각 이전에는 플레이어에게 노출 금지 */
  availableAt?: string | null;
  sources: SourceRef[];
  confidence: number | null;
  severity: Severity | null;
  verificationStatus: 'unverified' | 'partially_verified' | 'verified' | 'disputed' | 'retracted';
  relatedEvents: string[];
  observedFacts: string[];
  unverifiedClaims: string[];
  analyticalHypotheses: string[];
  alternativeExplanations: string[];
  intelligenceGaps: string[];
  economicImpact: Impact | null;
  diplomaticImpact: Impact | null;
  infrastructureImpact: Impact | null;
  dataMode: DataMode;
  tags: string[];
  magnitude?: number;
  injectionFlag?: boolean;
  /** 원천 식별자(USGS id 등) — 중복 제거용 */
  externalIds: string[];
  /** 분석 오류 플래그(부서 정확도 실패 시) — 방첩 검토로 해소 */
  analysisError?: boolean;
  scenarioId?: string;
}

export interface City {
  id: string; ko: string; en: string; cc: string; lat: number; lon: number;
  pop: number | null; geonameId: number | null; region: string; regionKo: string; flags: string[];
}

export interface CountryInfo {
  iso2: string; iso3: string; num: string; ko: string; en: string; region: string;
  capital?: string; lat: number; lon: number; currency?: string; euro?: boolean;
  sim: EconBaseline;
}

export interface EconBaseline {
  gdp: number;            // 명목 GDP, 십억 달러
  growth: number;         // 실질성장률 %
  cpi: number;            // 소비자물가 상승률 %
  rate: number | null;    // 기준금리 %
  debt: number;           // 정부부채 %GDP
  ca: number;             // 경상수지 %GDP
  unemp: number;          // 실업률 %
  defense: number;        // 국방비 %GDP
  energyImp: number;      // 에너지 수입 의존도 %(음수=순수출)
  reserves: number;       // 외환보유액 십억 달러
  exports: number;        // 수출 십억 달러
  imports: number;        // 수입 십억 달러
  stability: number;      // 국내 안정성 0~100(게임 지표)
}

export type Mode = 'LIVE' | 'CAMPAIGN' | 'SANDBOX' | 'REPLAY';
export type RoleId = 'jcso' | 'nsc' | 'cb' | 'trade' | 'risk' | 'io' | 'defecon' | 'factcheck';

export interface LogEntry { t: string; simT: string; kind: 'decision' | 'system' | 'agent' | 'mission' | 'alert' | 'report' | 'error'; text: string; mode: DataMode }

export interface AdapterStatus {
  id: string; name: string; mode: DataMode; lastOk?: string; lastTry?: string; error?: string; count?: number;
  needsKey?: boolean; viaServer?: boolean; note?: string; cadence: string;
}
