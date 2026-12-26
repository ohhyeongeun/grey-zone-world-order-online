/** 해협·운하, 해저케이블 회랑(개략도), 물류·에너지 흐름, 금융 허브 — 지구본 광역 레이어용 정적 데이터.
 * 해협 좌표는 지역 단위 대표점이다. 특정 시설의 취약점 분석이 아니라 '지역 단위 경제 충격'을 모델링하기 위한 위치다. */

export interface Chokepoint {
  id: string; ko: string; en: string; lat: number; lon: number;
  flows: ('oil' | 'lng' | 'container' | 'grain' | 'bulk')[];
  significance: string; conflict?: string; simDisruption: number; source?: { name: string; url: string };
}
export const CHOKEPOINTS: Chokepoint[] = [
  { id: 'hormuz', ko: '호르무즈해협', en: 'Strait of Hormuz', lat: 26.57, lon: 56.25, flows: ['oil', 'lng'], significance: '세계 석유·가스 교역량의 약 5분의 1이 지나는 통로로 보도됨(UN News, 2026.4)', conflict: 'me-escalation', simDisruption: 0.45, source: { name: 'UN News 2026-04-08', url: 'https://news.un.org/en/story/2026/04/1167270' } },
  { id: 'suez', ko: '수에즈운하', en: 'Suez Canal', lat: 30.58, lon: 32.33, flows: ['container', 'oil', 'bulk'], significance: '아시아–유럽 최단 항로. 홍해 위기 이후 통항 감소 → 2026.11 회복세', conflict: 'red-sea', simDisruption: 0.25 },
  { id: 'babelmandeb', ko: '바브엘만데브해협', en: 'Bab el-Mandeb', lat: 12.58, lon: 43.33, flows: ['container', 'oil'], significance: '홍해 남쪽 관문. 후티 위협·사우디 충돌의 영향권', conflict: 'red-sea', simDisruption: 0.3 },
  { id: 'malacca', ko: '말라카해협', en: 'Strait of Malacca', lat: 2.5, lon: 101.4, flows: ['oil', 'container', 'lng'], significance: '인도양–남중국해를 잇는 동아시아 에너지 수입의 핵심 항로', conflict: 'scs', simDisruption: 0.05 },
  { id: 'taiwanstrait', ko: '대만해협', en: 'Taiwan Strait', lat: 24.4, lon: 119.6, flows: ['container', 'bulk'], significance: '동북아 컨테이너 물류·반도체 공급망 연결부', conflict: 'taiwan', simDisruption: 0.1 },
  { id: 'panama', ko: '파나마운하', en: 'Panama Canal', lat: 9.08, lon: -79.68, flows: ['container', 'lng', 'grain'], significance: '대서양–태평양 연결. 가뭄 시 통항 제한 이력', simDisruption: 0.05 },
  { id: 'bosporus', ko: '보스포루스해협', en: 'Bosporus', lat: 41.12, lon: 29.07, flows: ['grain', 'oil'], significance: '흑해 곡물·원유의 지중해 출구', conflict: 'ru-ua', simDisruption: 0.15 },
  { id: 'blacksea', ko: '흑해', en: 'Black Sea', lat: 43.3, lon: 34.0, flows: ['grain', 'oil'], significance: '우크라이나·러시아 곡물 수출 해역', conflict: 'ru-ua', simDisruption: 0.35 },
  { id: 'goodhope', ko: '희망봉', en: 'Cape of Good Hope', lat: -34.36, lon: 18.47, flows: ['container', 'oil', 'bulk'], significance: '홍해 우회 항로 — 운송 시간·연료비 증가', simDisruption: 0.0 },
  { id: 'nsr', ko: '북극해 항로(NSR)', en: 'Northern Sea Route', lat: 75.5, lon: 100.0, flows: ['lng', 'bulk'], significance: '계절 운항 항로. 제재·보험 제약', simDisruption: 0.2 },
];

/** 해저케이블 '회랑' 개략도 — 실제 케이블 시스템 경로가 아니다(SCHEMATIC).
 * 로컬/서버 실행 시 TeleGeography 공개 API를 시도하고, 실패하면 이 개략도를 표시한다. */
export interface CableCorridor { id: string; ko: string; path: [number, number][]; landings: string[] }
export const CABLE_CORRIDORS: CableCorridor[] = [
  { id: 'transpac-n', ko: '북태평양 횡단 회랑(한·일–미 서해안)', path: [[35.1, 129.0], [34.5, 135], [35.0, 140.1], [40, 160], [45, -170], [42, -150], [37.5, -125], [34.0, -118.4]], landings: ['부산', '일본 태평양 연안', '미국 서해안'] },
  { id: 'transpac-s', ko: '남태평양 회랑(동남아–괌–하와이–미국)', path: [[1.3, 103.9], [8, 118], [13.4, 144.8], [21.3, -158], [33.9, -118.4]], landings: ['싱가포르', '괌', '하와이', '미국 서해안'] },
  { id: 'asia-europe', ko: '아시아–유럽 회랑(홍해·수에즈 경유)', path: [[1.3, 103.9], [6, 95], [7, 80], [12, 60], [12.6, 43.5], [20, 38.5], [27.5, 34], [31.3, 32.3], [33, 25], [36.5, 12], [43.3, 5.4]], landings: ['싱가포르', '인도 서해안', '지부티', '수에즈', '마르세유'] },
  { id: 'gulf-india', ko: '걸프–인도 회랑', path: [[25.3, 56.4], [24.5, 59], [22, 64], [19, 72.8]], landings: ['푸자이라', '뭄바이'] },
  { id: 'transatl', ko: '대서양 횡단 회랑(미국–유럽)', path: [[40.6, -73.9], [42, -60], [48, -35], [51, -15], [50.5, -4.5]], landings: ['미국 동부', '영국'] },
  { id: 'atl-south', ko: '남대서양 회랑(브라질–포르투갈)', path: [[-3.7, -38.5], [5, -30], [20, -22], [38.7, -9.3]], landings: ['포르탈레자', '리스본'] },
  { id: 'west-africa', ko: '서아프리카 연안 회랑', path: [[38.7, -9.3], [28, -16], [14.7, -17.4], [5, -4], [6.4, 3.4], [-4.3, 11.8], [-22.9, 14.5], [-33.9, 18.4]], landings: ['리스본', '다카르', '라고스', '케이프타운'] },
  { id: 'east-africa', ko: '동아프리카 연안 회랑', path: [[11.6, 43.2], [2.0, 45.3], [-4.0, 39.7], [-15, 41], [-29.9, 31.0]], landings: ['지부티', '모가디슈', '몸바사', '더반'] },
  { id: 'intra-asia', ko: '아시아 역내 회랑(한·중·대만·필리핀·동남아)', path: [[35.1, 129.0], [31.2, 121.8], [25.1, 121.8], [22.6, 120.3], [14.6, 120.9], [10.8, 106.7], [1.3, 103.9]], landings: ['부산', '상하이', '타이베이', '가오슝', '마닐라', '호찌민', '싱가포르'] },
  { id: 'aus-asia', ko: '호주–동남아 회랑', path: [[-31.9, 115.8], [-20, 112], [-6, 106.8], [1.3, 103.9]], landings: ['퍼스', '자카르타', '싱가포르'] },
  { id: 'baltic', ko: '발트해 회랑', path: [[59.4, 24.7], [59.3, 18.1], [55.7, 12.6], [54.4, 18.6]], landings: ['탈린', '스톡홀름', '코펜하겐', '그단스크'] },
  { id: 'blacksea', ko: '흑해 회랑', path: [[41.0, 28.9], [42.5, 33], [44.6, 33.5], [46.5, 30.7], [41.6, 41.6]], landings: ['이스탄불', '오데사', '바투미'] },
];

/** 국제 물류 주요 항로(광역) — 개략도. 차질 수준은 SIM 모델 값으로 표시된다. */
export interface Route { id: string; ko: string; path: [number, number][]; via: string[] }
export const SHIPPING_ROUTES: Route[] = [
  { id: 'asia-eu-suez', ko: '아시아–유럽(수에즈)', path: [[31.2, 121.8], [22, 114], [1.3, 103.9], [6, 80], [12.6, 43.5], [27.5, 34], [31.3, 32.3], [36, 15], [51.9, 4.1]], via: ['malacca', 'babelmandeb', 'suez'] },
  { id: 'asia-eu-cape', ko: '아시아–유럽(희망봉 우회)', path: [[1.3, 103.9], [-10, 80], [-34.4, 18.5], [-10, -5], [20, -20], [36, -10], [51.9, 4.1]], via: ['malacca', 'goodhope'] },
  { id: 'gulf-asia', ko: '걸프–동아시아 원유', path: [[26.6, 56.3], [23, 62], [8, 78], [1.3, 103.9], [22, 114], [35.1, 129.0]], via: ['hormuz', 'malacca'] },
  { id: 'transpacific', ko: '태평양 횡단(동아시아–미국)', path: [[35.1, 129.0], [40, 160], [42, -150], [33.7, -118.3]], via: [] },
  { id: 'blacksea-grain', ko: '흑해 곡물', path: [[46.5, 30.7], [43.3, 34.0], [41.1, 29.1], [38, 24], [31.3, 32.3]], via: ['blacksea', 'bosporus'] },
  { id: 'us-asia-panama', ko: '미 동부–아시아(파나마)', path: [[40.6, -73.9], [25, -78], [9.1, -79.7], [20, -120], [35.1, 129.0]], via: ['panama'] },
];
export const ENERGY_FLOWS: Route[] = [
  { id: 'gulf-oil-east', ko: '걸프 원유 → 아시아', path: [[26.6, 56.3], [8, 78], [1.3, 103.9], [35.1, 129.0]], via: ['hormuz', 'malacca'] },
  { id: 'gulf-lng-eu', ko: '걸프 LNG → 유럽', path: [[25.9, 51.6], [12.6, 43.5], [30.0, 32.5], [43.3, 5.4]], via: ['hormuz', 'babelmandeb', 'suez'] },
  { id: 'yanbu-redsea', ko: '사우디 동서 파이프라인 → 얀부(홍해) 우회 수출', path: [[26.3, 50.1], [24.1, 38.1], [27.5, 34], [31.3, 32.3]], via: ['suez'] },
  { id: 'us-lng-eu', ko: '미국 LNG → 유럽', path: [[29.7, -93.9], [35, -60], [45, -20], [51.9, 4.1]], via: [] },
  { id: 'ru-oil-asia', ko: '러시아 원유 → 아시아', path: [[43.1, 131.9], [35.1, 129.0], [31.2, 121.8]], via: [] },
];
export const FINANCE_HUBS: { id: string; ko: string; lat: number; lon: number; index: string }[] = [
  { id: 'nyc', ko: '뉴욕', lat: 40.71, lon: -74.01, index: 'S&P 500 · NASDAQ 100 · Dow' },
  { id: 'ldn', ko: '런던', lat: 51.51, lon: -0.13, index: 'FTSE 100' },
  { id: 'fra', ko: '프랑크푸르트', lat: 50.11, lon: 8.68, index: 'DAX · EURO STOXX 50' },
  { id: 'tyo', ko: '도쿄', lat: 35.68, lon: 139.69, index: 'Nikkei 225' },
  { id: 'sha', ko: '상하이', lat: 31.23, lon: 121.47, index: 'Shanghai Composite' },
  { id: 'hkg', ko: '홍콩', lat: 22.28, lon: 114.16, index: 'Hang Seng' },
  { id: 'sel', ko: '서울', lat: 37.57, lon: 126.98, index: 'KOSPI · KOSDAQ' },
  { id: 'sin', ko: '싱가포르', lat: 1.29, lon: 103.85, index: 'STI' },
];
