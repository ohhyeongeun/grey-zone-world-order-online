import type { Reliability } from '../types';

/** 분쟁 관측 시나리오 — 기준 스냅샷.
 * 기준일 SNAPSHOT_DATE 시점에 공개 보도를 검색해 정리한 상태 요약이다(REFERENCE).
 * 이후 변화는 LIVE 피드(ReliefWeb/GDELT 등)로 갱신해야 하며, 스냅샷은 '현재 상태'를 보장하지 않는다.
 * 원칙: 정밀 군사 표적·실시간 병력 위치는 담지 않는다. 피해 통계는 발표 기관을 명시한 '주장'으로만 기재한다. */
export const SNAPSHOT_DATE = '2026-12-15';

export interface ConflictSource { title: string; publisher: string; url: string; date: string; reliability: Reliability; note?: string }
export interface TimelineItem { date: string; text: string; src: number[]; claim?: boolean }
export interface ConflictScenario {
  id: string; ko: string; region: string;
  status: 'active_war' | 'ceasefire_fragile' | 'unstable' | 'tension' | 'transition' | 'unknown';
  statusKo: string; summary: string;
  parties: string[]; cities: string[]; countries: string[];
  center: [number, number]; radiusKm: number;
  timeline: TimelineItem[];
  diplomacy: string; ceasefire: string;
  humanitarianLinks: { name: string; url: string }[];
  econChannels: string[]; sanctionsNote: string; reconstruction: string;
  sources: ConflictSource[];
  /** SIM 모델 초기 강도(0~1) — 게임 계산용 가정치 */
  simIntensity: number;
  exposure: { energy: number; shipping: number; grain: number; semis: number; defense: number };
}

export const CONFLICTS: ConflictScenario[] = [
  {
    id: 'ru-ua', ko: '러시아·우크라이나 전쟁', region: '동유럽', status: 'active_war',
    statusKo: '교전 지속 · 협상 진행(포괄 휴전 미성립)',
    summary: '2022년 2월 24일 러시아의 전면 침공 이후 5년차. 미국 중재의 협상이 이어지고 있으나 휴전·영토·안보보장 문제에서 합의에 이르지 못했다.',
    parties: ['우크라이나', '러시아', '중재: 미국', '지원·협의: 유럽 5개국(E5)·EU·NATO'],
    cities: ['kyiv', 'kharkiv', 'odesa', 'lviv', 'dnipro', 'zaporizhzhia', 'kherson', 'donetsk', 'luhansk', 'moscow', 'stpetersburg', 'belgorod', 'rostov', 'minsk', 'warsaw', 'bucharest'],
    countries: ['UA', 'RU', 'BY', 'PL', 'RO'], center: [48.6, 35.5], radiusKm: 750,
    timeline: [
      { date: '2022-02-24', text: '러시아의 우크라이나 전면 침공 시작', src: [4] },
      { date: '2026-11-10', text: '아부다비 3자 회담(미·러·우): 대규모 포로 교환 합의, 휴전·영토·장기 안보보장은 진전 없음', src: [0] },
      { date: '2026-12-07', text: '크렘린 대변인: 연내 3자 회담 추가 개최 계획 없음(협상 "정체"로 보기는 이르다고 언급)', src: [0, 3] },
      { date: '2026-12-11', text: '크렘린: 푸틴 대통령이 연말·정교회 성탄 기간 한시 휴전을 제안했다고 확인. 12/24~26 휴전안은 미확정', src: [1], claim: true },
      { date: '2026-12-16', text: '파리에서 우크라이나·유럽 대탄도미사일 방어 연합 회의 예정', src: [2] },
    ],
    diplomacy: '미국 특사단 중재 + 우크라이나·E5·EU·NATO 주간 조율회의. 3자 직접회담은 2026.11 아부다비가 최근.',
    ceasefire: '포괄 휴전 없음. 한시(연휴) 휴전 제안 보도 — 성립 여부는 LIVE 확인 필요.',
    humanitarianLinks: [
      { name: 'UN OCHA 우크라이나', url: 'https://www.unocha.org/ukraine' },
      { name: 'UNHCR 우크라이나 상황 데이터', url: 'https://data.unhcr.org/en/situations/ukraine' },
      { name: 'OHCHR 우크라이나', url: 'https://www.ohchr.org/en/countries/ukraine' },
    ],
    econChannels: ['유럽 에너지(가스·원유) 가격', '흑해 곡물 수출', '유럽 국방예산·탄약 수요', '재건 수요', '대러 제재·수출통제'],
    sanctionsNote: '다수 국가의 대러 제재가 유지 중. 세부 대상은 서버의 OFAC 어댑터 연동 시 공식 목록으로 표시.',
    reconstruction: '피해·재건 수요는 World Bank·EU·UN 공동 평가(RDNA) 공식 발표를 참조(수치는 게임에 하드코딩하지 않음).',
    sources: [
      { title: 'Kremlin: No Russia-US-Ukraine talks by year-end', publisher: 'Xinhua (China Daily HK 게재)', url: 'https://www.chinadailyhk.com/article/643886', date: '2026-12-08', reliability: 'C', note: '국영 매체 — 다른 출처와 교차확인 필요' },
      { title: 'Russia Confirms New Year Truce as 25 December Pause Remains Unclear', publisher: 'IBTimes UK', url: 'https://www.ibtimes.co.uk/kremlin-putin-proposed-ukraine-ceasefires-new-year-christmas-1838306', date: '2026-12-11', reliability: 'C' },
      { title: 'Ukraine, US and Europe weigh peace talks with Russia', publisher: 'Al Jazeera', url: 'https://aljazeera.com/news/2026/12/10/ukraine-us-and-europe-weigh-peace-talks-with-russia', date: '2026-12-10', reliability: 'B' },
      { title: 'Kremlin says negotiation process has stalled', publisher: 'Kurs.com.ua', url: 'https://kurs.com.ua/en/novost/1491465-u-kremli-zajavili-pro-galmuvannja-peregovornogo-procesu-shodo-ukrayini', date: '2026-12-07', reliability: 'C' },
      { title: 'UN General Assembly resolution ES-11/1 (2022-03-02)', publisher: 'United Nations', url: 'https://digitallibrary.un.org/record/3959039', date: '2022-03-02', reliability: 'A' },
    ],
    simIntensity: 0.8, exposure: { energy: 0.7, shipping: 0.3, grain: 0.8, semis: 0.1, defense: 0.9 },
  },
  {
    id: 'il-ps', ko: '이스라엘·팔레스타인 분쟁', region: '중동', status: 'ceasefire_fragile',
    statusKo: '휴전 발효(2025.10.10~) · 2단계 이행 정체 · 간헐적 공습·교전',
    summary: '2023년 10월 7일 하마스 주도 공격으로 시작된 전쟁은 2025년 10월 10일 미국 중재 20개항 휴전안으로 대규모 교전이 멈췄다. 1년이 지난 시점에도 2단계 이행(무장해제·통치·재건)이 정체되어 있다.',
    parties: ['이스라엘', '하마스', '팔레스타인 자치정부', '중재: 미국·카타르·이집트·튀르키예'],
    cities: ['jerusalem', 'telaviv', 'gaza', 'ramallah', 'amman', 'cairo'], countries: ['IL', 'PS', 'EG', 'JO'],
    center: [31.45, 34.45], radiusKm: 140,
    timeline: [
      { date: '2023-10-07', text: '하마스 주도의 이스라엘 공격, 전쟁 발발', src: [0] },
      { date: '2025-10-10', text: '20개항 휴전안 1단계 발효, 생존 인질 20명 3일 내 석방', src: [0] },
      { date: '2026-01-26', text: '마지막 사망 인질 유해 수습(이스라엘군 발표)', src: [0] },
      { date: '2026-10-10', text: '휴전 1년: 이행 정체 평가. 가자 보건부는 휴전 이후 이스라엘 공격으로 1,400명 이상 사망했다고 발표', src: [1, 0], claim: true },
    ],
    diplomacy: '미국·카타르·이집트·튀르키예 중재. 국제안정화군(ISF) 구성은 지연 보도.',
    ceasefire: '휴전 유지 중이나 위반 상호 주장·공습 지속. 2단계 진입 여부 LIVE 확인 필요.',
    humanitarianLinks: [
      { name: 'UN OCHA 팔레스타인 점령지', url: 'https://www.ochaopt.org/' },
      { name: 'UNRWA 상황 보고', url: 'https://www.unrwa.org/' },
    ],
    econChannels: ['재건 수요', '이스라엘 국방비·재정', '레바논·홍해 연계 위험', '관광·항공'],
    sanctionsNote: '분쟁 관련 제재·수출통제는 국가별로 상이 — 공식 목록 연동 시 표시.',
    reconstruction: '가자 재건 비용은 UN·EU·World Bank 공동평가 공식 발표 참조.',
    sources: [
      { title: 'One Year: Assessing the Status of the Gaza Ceasefire', publisher: 'J Street Policy Center', url: 'https://jstreet.org/resources/one-year-assessing-status-gaza-ceasefire', date: '2026-10-09', reliability: 'C', note: '옹호 성향 단체 — 사실관계는 교차확인' },
      { title: 'Gaza ceasefire anniversary: more dead as strikes continue', publisher: 'AP (Philadelphia Inquirer 게재)', url: 'https://www.inquirer.com/news/nation-world/gaza-ceasefire-anniversary-more-dead-israeli-strikes-continue-rebuilding-hamas-trump-netanyahu-20261010.html', date: '2026-10-10', reliability: 'B' },
    ],
    simIntensity: 0.45, exposure: { energy: 0.2, shipping: 0.3, grain: 0.1, semis: 0.05, defense: 0.6 },
  },
  {
    id: 'me-escalation', ko: '중동 지역 확전 위험(이란·걸프)', region: '중동', status: 'unstable',
    statusKo: '불안정 — 2026 이란 전쟁 이후 휴전 파기·협상 반복, 걸프 해상 사건 보도 지속',
    summary: '2026년 2월 28일 미국·이스라엘의 대이란 공격으로 전쟁이 발발했고, 4월 휴전·6월 양해각서(MoU)로 호르무즈가 일시 재개방됐다. 7월 8일 미국이 휴전 종료를 선언하고 재공습했으며, 이후 협상과 경제 압박이 병행되고 있다.',
    parties: ['이란', '미국', '이스라엘', '걸프 국가', '중재: 카타르·파키스탄·오만'],
    cities: ['tehran', 'baghdad', 'riyadh', 'doha', 'abudhabi', 'muscat', 'beirut', 'damascus', 'jerusalem', 'telaviv'],
    countries: ['IR', 'IL', 'SA', 'AE', 'QA', 'OM', 'IQ', 'LB', 'KW'], center: [27.5, 52.0], radiusKm: 950,
    timeline: [
      { date: '2026-02-28', text: '미국·이스라엘의 대이란 공격으로 전쟁 발발', src: [0] },
      { date: '2026-04-08', text: '미·이란 2주 휴전 발표 — 호르무즈 통항은 거의 재개되지 않음', src: [1] },
      { date: '2026-05-01', text: 'UAE의 OPEC·OPEC+ 탈퇴 발효(4.28 발표)', src: [5] },
      { date: '2026-06-17', text: '미·이란 양해각서(MoU) 서명: 60일 휴전, 기뢰 제거·안전 통항', src: [2] },
      { date: '2026-06-22', text: '이란, 이스라엘의 레바논 공습을 이유로 호르무즈 재봉쇄 선언', src: [3] },
      { date: '2026-07-08', text: '미국 "휴전 종료" 선언 후 재공습, 이란은 쿠웨이트·바레인 내 미군기지 공격 주장. 협상 지속 가능성 언급', src: [0] },
      { date: '2026-12-06', text: '사우디·이란·카타르·튀르키예·파키스탄·이집트 외교장관, 도하포럼에서 외교적 긴장완화 촉구', src: [4] },
      { date: '2026-12-11', text: '호르무즈 해역 선박 피격·폭발 관련 보도 지속(IRGC 주장 포함)', src: [4], claim: true },
    ],
    diplomacy: '카타르·파키스탄 중재 MoU(2026.6) 이후 협상 재개·중단 반복. 미국은 경제 압박 병행.',
    ceasefire: '공식 휴전 붕괴(2026.7.8) 이후 협상 채널 존재. 현재 교전 수준은 LIVE 확인 필요.',
    humanitarianLinks: [{ name: 'UN OCHA 중동', url: 'https://www.unocha.org/' }, { name: 'ReliefWeb 이란', url: 'https://reliefweb.int/country/irn' }],
    econChannels: ['원유·LNG 위험 프리미엄', '해상보험료', '걸프 항로·호르무즈 통항', '에너지 수입국 무역수지', 'OPEC+ 공급 정책'],
    sanctionsNote: '대이란 제재 강화 보도(2026.12). 원유 판매 라이선스 철회(2026.7) 보도.',
    reconstruction: '에너지 인프라 피해 복구 비용 — OPEC 등 공식 언급만 참조.',
    sources: [
      { title: 'US carries out another round of strikes on Iran after Trump says ceasefire is over', publisher: 'AP (ABC7 게재)', url: 'https://abc7.com/post/iran-targets-bahrain-kuwait-us-launches-strikes-limits-sale-iranian-oil/19468397/', date: '2026-07-08', reliability: 'B' },
      { title: 'Iran ceasefire raises hopes for reopening key Strait of Hormuz', publisher: 'UN News', url: 'https://news.un.org/en/story/2026/04/1167270', date: '2026-04-08', reliability: 'A' },
      { title: 'Deal to end hostilities between U.S. and Iran faces most serious challenge yet', publisher: 'The War Zone', url: 'https://twz.com/news-features/deal-to-end-hostilities-between-u-s-and-iran-faces-most-serious-challenge-yet', date: '2026-07', reliability: 'C' },
      { title: 'Shipping stalls in Strait of Hormuz after Iran declares key waterway shut', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/economy/2026/6/22/shipping-stalls-in-strait-of-hormuz-after-iran-declares-key-waterway-shut', date: '2026-06-22', reliability: 'B' },
      { title: 'Iran war live (Doha Forum; Hormuz incidents)', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/amp/news/liveblog/2026/12/6/iran-war-live-irgc-says-5-ships-on-fire-hezbollah-protests-in-beirut', date: '2026-12-06', reliability: 'B' },
      { title: 'What are OPEC and OPEC+, and why has the UAE quit?', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/economy/2026/4/28/what-are-opec-and-opec-and-why-has-the-uae-quit', date: '2026-04-28', reliability: 'B' },
    ],
    simIntensity: 0.65, exposure: { energy: 1.0, shipping: 0.8, grain: 0.2, semis: 0.1, defense: 0.8 },
  },
  {
    id: 'red-sea', ko: '홍해 해상운송 위기', region: '중동·아프리카의 뿔', status: 'tension',
    statusKo: '통항 회복 중 · 후티-사우디 충돌 확대로 위험 지속',
    summary: '2023년 11월 시작된 후티의 상선 공격은 2025년 가자 휴전 이후 크게 줄었다. 2026년 11월 바브엘만데브·수에즈 통항이 2023년 12월 이후 최고치를 기록했지만, 후티와 사우디의 충돌 확대로 위험이 남아 있다.',
    parties: ['후티(안사르알라)', '사우디아라비아 주도 연합', '해운사·보험사', '다국적 해상안보 작전'],
    cities: ['sanaa', 'aden', 'djibouti', 'cairo', 'riyadh'], countries: ['YE', 'SA', 'DJ', 'EG'], center: [15.5, 41.5], radiusKm: 900,
    timeline: [
      { date: '2023-11-19', text: '후티, 홍해에서 갤럭시 리더호 나포 — 상선 공격 본격화', src: [3] },
      { date: '2025-10', text: '가자 휴전 이후 후티의 상선 공격 중단(ACLED 집계: 2024년 150건 → 2025년 7건)', src: [2] },
      { date: '2026-03', text: '호르무즈 봉쇄로 사우디 얀부(홍해) 경유 원유 선적 증가 → 홍해 통항 증가', src: [0] },
      { date: '2026-07-22', text: '후티의 사우디 항만 위협 — 새로운 해운 리스크 부상', src: [1] },
      { date: '2026-11', text: '바브엘만데브 1,380회·수에즈 1,388회 통항 — 2023.12 이후 최고', src: [0] },
    ],
    diplomacy: '사우디-후티 충돌 확대, 해운업계는 단계적 복귀.',
    ceasefire: '해당 없음(분쟁 당사자 다수). 상선 공격 재개 여부 LIVE 확인 필요.',
    humanitarianLinks: [{ name: 'UN OCHA 예멘', url: 'https://www.unocha.org/yemen' }],
    econChannels: ['아시아–유럽 컨테이너 운임', '희망봉 우회 비용·운송 시간', '전쟁위험 보험료', '수에즈 통항 수입(이집트)'],
    sanctionsNote: '후티 관련 지정·제재는 국가별 상이.',
    reconstruction: '예멘 인도주의·재건은 UN 발표 참조.',
    sources: [
      { title: 'Red Sea Traffic is Recovering, But The Houthis Aren’t Committed to Freedom of Navigation', publisher: 'FDD', url: 'https://www.fdd.org/analysis/policy-briefs/red-sea-traffic-is-recovering-but-the-houthis-arent-committed-to-freedom-of-navigation/', date: '2026-12-09', reliability: 'C', note: '옹호 성향 싱크탱크 — 통항 수치는 해운 데이터 인용' },
      { title: 'Houthi threat to Saudi port traffic adds fresh Red Sea shipping risk', publisher: 'S&P Global', url: 'https://www.spglobal.com/energy/en/news-research/latest-news/crude-oil/072226-houthi-threat-to-saudi-port-traffic-adds-fresh-red-sea-shipping-risk-analysts', date: '2026-07-22', reliability: 'B' },
      { title: 'How the Red Sea shipping crisis affects global trade (ACLED 수치 인용)', publisher: 'WorldAtlas', url: 'https://www.worldatlas.com/economics/how-the-red-sea-shipping-crisis-affects-global-trade.html', date: '2026', reliability: 'C' },
      { title: 'Houthi Ship Attacks Are Affecting Red Sea Trade Routes', publisher: 'Washington Institute', url: 'https://www.washingtoninstitute.org/policy-analysis/houthi-ship-attacks-are-affecting-red-sea-trade-routes', date: '2023-12', reliability: 'C' },
    ],
    simIntensity: 0.4, exposure: { energy: 0.6, shipping: 1.0, grain: 0.3, semis: 0.2, defense: 0.3 },
  },
  {
    id: 'korea', ko: '한반도 긴장', region: '동아시아', status: 'tension',
    statusKo: '긴장 — 북한 탄도미사일 시험 지속',
    summary: '북한은 2026년 12월 9~10일 이틀 연속 탄도미사일을 발사했고, 보도에 따르면 이는 2026년 19번째 탄도미사일 발사다. 12월 1일에는 김정은 위원장과 시진핑 주석이 베이징에서 회담했다.',
    parties: ['대한민국', '북한', '미국', '일본', '중국'], cities: ['seoul', 'pyongyang', 'busan', 'tokyo', 'beijing'],
    countries: ['KR', 'KP', 'JP', 'CN', 'US'], center: [38.3, 127.2], radiusKm: 380,
    timeline: [
      { date: '2026-12-01', text: '김정은–시진핑 베이징 회담', src: [1] },
      { date: '2026-12-09', text: '북한 단거리탄도미사일 다수 발사 — 2026년 19번째 탄도미사일 발사(코리아헤럴드 인용 보도)', src: [0, 1] },
      { date: '2026-12-10', text: '이틀 연속 발사, 한국 대통령실 긴급 안보회의 소집', src: [2] },
    ],
    diplomacy: '한국 정부는 대화 재개를 촉구, 북한은 대미 압박 메시지.',
    ceasefire: '1953년 정전협정 체제 유지.',
    humanitarianLinks: [{ name: 'UN OCHA (DPRK 관련 공개 자료 제한적)', url: 'https://www.unocha.org/' }],
    econChannels: ['원화·한국 위험 프리미엄', '방산 수요', '반도체 공급망 심리', '해운 보험'],
    sanctionsNote: 'UN 안보리 대북 제재 결의 체제(이행 감시 체계 변화 포함) — 공식 문서 참조.',
    reconstruction: '해당 없음.',
    sources: [
      { title: 'North Korea fires multiple short-range ballistic missiles', publisher: 'Seoulz (코리아헤럴드 인용)', url: 'https://www.seoulz.com/news/north-korea-fires-multiple-short-range-ballistic-missiles-toward-east', date: '2026-12-09', reliability: 'C' },
      { title: 'North Korea fires multiple short-range ballistic missiles', publisher: 'Al Jazeera', url: 'https://aljazeera.com/news/2026/12/9/north-korea-fires-possible-ballistic-missile-into-the-sea', date: '2026-12-09', reliability: 'B' },
      { title: 'North Korea spends second day launching ballistic missiles', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/news/2026/12/10/north-korea-spends-second-day-launching-ballistic-missiles', date: '2026-12-10', reliability: 'B' },
    ],
    simIntensity: 0.35, exposure: { energy: 0.1, shipping: 0.3, grain: 0.05, semis: 0.6, defense: 0.7 },
  },
  {
    id: 'taiwan', ko: '대만해협 긴장', region: '동아시아', status: 'tension',
    statusKo: '긴장 — 대규모 훈련 이후 군사 압박 지속(최신 상황 LIVE 확인 필요)',
    summary: '미국이 2025년 12월 18일 111억 달러 규모의 대만 무기판매를 발표한 뒤, 중국은 12월 29~30일 대만 주변에서 봉쇄를 모의한 대규모 훈련 "정의사명-2025"를 실시했다. 2026년 12월 현재 상황은 이 스냅샷에 포함되지 않았다.',
    parties: ['중국', '대만', '미국', '일본'], cities: ['taipei', 'kaohsiung', 'shanghai', 'beijing', 'okinawa', 'manila'],
    countries: ['CN', 'TW', 'US', 'JP'], center: [24.0, 120.5], radiusKm: 420,
    timeline: [
      { date: '2025-12-18', text: '미국, 대만에 111억 달러 규모 무기판매 발표', src: [0] },
      { date: '2025-12-29', text: '중국 동부전구 "정의사명-2025" 대만 주변 훈련(주요 항만 봉쇄 모의)', src: [0, 1] },
    ],
    diplomacy: '미·중 정상 접촉(2026.12 G20 마이애미 보도) 등 고위급 채널 — LIVE 확인.',
    ceasefire: '해당 없음.', humanitarianLinks: [],
    econChannels: ['반도체 공급망', '동아시아 해상운송', '외국인 투자 흐름', '환율 변동성', '재고 확보 비용'],
    sanctionsNote: '미·중 간 기술 수출통제가 핵심 변수.', reconstruction: '해당 없음.',
    sources: [
      { title: 'China Launches Blockade Drills Around Taiwan in Protest of U.S. Arms Sales', publisher: 'USNI News', url: 'https://news.usni.org/2025/12/29/china-launches-blockade-drills-around-taiwan-in-protest-of-u-s-arms-sales', date: '2025-12-29', reliability: 'B' },
      { title: 'Timeline and analysis of the Justice Mission-2025 joint exercise', publisher: 'Taiwan Security Monitor (GMU)', url: 'https://tsm.schar.gmu.edu/creeping-closer-timeline-and-analysis-of-the-justice-mission-2025-joint-exercise/', date: '2026-01', reliability: 'B' },
    ],
    simIntensity: 0.3, exposure: { energy: 0.2, shipping: 0.7, grain: 0.05, semis: 1.0, defense: 0.6 },
  },
  {
    id: 'scs', ko: '남중국해 분쟁', region: '동남아시아', status: 'tension',
    statusKo: '긴장 — 해경 간 대치·물대포 사용 반복',
    summary: '2026년 12월 5일 루손 북부 해역에서 중국 조사선을 둘러싸고 중국 해경이 필리핀 해경선에 물대포를 사용했다. 필리핀의 외교 항의를 중국은 12월 9일 거부했다.',
    parties: ['필리핀', '중국', '베트남', '미국(동맹)'], cities: ['manila', 'hanoi', 'singapore', 'kaohsiung'],
    countries: ['PH', 'CN', 'VN'], center: [15.0, 116.5], radiusKm: 950,
    timeline: [
      { date: '2026-09-18', text: '필리핀 해경: 중국 선박이 팔라완 인근에서 필리핀 정부 선박과 충돌했다고 주장', src: [2], claim: true },
      { date: '2026-12-05', text: '루손 북부 해역에서 중국 해경, 필리핀 해경선(BRP Teresa Magbanua)에 물대포 사용', src: [0] },
      { date: '2026-12-09', text: '중국 외교부, 필리핀 항의 거부·해경 조치 정당성 주장', src: [1] },
    ],
    diplomacy: '외교 항의·반박 반복. 2016 중재판정에 대한 입장 차 지속.', ceasefire: '해당 없음.', humanitarianLinks: [],
    econChannels: ['동남아 해상운송', '어업', '에너지 탐사', '해상보험'], sanctionsNote: '해당 없음.', reconstruction: '해당 없음.',
    sources: [
      { title: 'Chinese, Philippine Cutters Spar in Luzon Strait Dispute', publisher: 'USNI News', url: 'https://news.usni.org/2026/12/08/chinese-philippine-cutters-spar-in-luzon-strait-dispute', date: '2026-12-08', reliability: 'B' },
      { title: 'China rejects Philippine protest, defends coast guard actions', publisher: 'Manila Bulletin', url: 'https://mb.com.ph/2026/12/09/china-rejects-philippine-protest-defends-coast-guard-actions-in-sea-encounter', date: '2026-12-09', reliability: 'B' },
      { title: 'Chinese ship rams Philippines gov’t vessel in South China Sea: Coastguard', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/news/2026/9/18/chinese-ship-rams-philippines-govt-vessel-in-south-china-sea-coastguard', date: '2026-09-18', reliability: 'B' },
    ],
    simIntensity: 0.25, exposure: { energy: 0.3, shipping: 0.6, grain: 0.1, semis: 0.4, defense: 0.4 },
  },
  {
    id: 'in-pk', ko: '인도·파키스탄 긴장', region: '남아시아', status: 'tension',
    statusKo: '긴장 — 2025년 무력충돌·휴전 이후 통제선(LoC) 긴장 반복',
    summary: '2025년 4월 파할감 테러 이후 5월 양국 간 무력충돌과 휴전이 있었고, 2026년에도 통제선 주변 긴장이 다시 높아졌다는 보도가 이어졌다.',
    parties: ['인도', '파키스탄'], cities: ['newdelhi', 'islamabad'], countries: ['IN', 'PK'], center: [33.8, 74.5], radiusKm: 420,
    timeline: [
      { date: '2025-04-22', text: '인도령 카슈미르 파할감 테러 → 양국 긴장 고조, 5월 무력충돌 후 휴전', src: [0] },
      { date: '2026-09-18', text: '통제선 양측 주민 전쟁 대비 — 긴장 재고조 보도', src: [1] },
    ],
    diplomacy: '직접 대화 제한적.', ceasefire: '2025.5 휴전 이후 간헐적 위반 주장.',
    humanitarianLinks: [], econChannels: ['남아시아 위험 프리미엄', '인더스 수자원', '방산 수요'],
    sanctionsNote: '해당 없음.', reconstruction: '해당 없음.',
    sources: [
      { title: 'Conflict Between India and Pakistan (Global Conflict Tracker)', publisher: 'CFR', url: 'https://www.cfr.org/global-conflict-tracker/conflict/conflict-between-india-and-pakistan', date: '2026', reliability: 'B' },
      { title: 'On both sides of the line of control, Kashmiris watch, wait and prepare for war', publisher: 'Reuters (bdnews24 게재)', url: 'https://bdnews24.com/world/987672da06de', date: '2026-09-18', reliability: 'B' },
    ],
    simIntensity: 0.25, exposure: { energy: 0.1, shipping: 0.1, grain: 0.2, semis: 0.05, defense: 0.6 },
  },
  {
    id: 'sudan', ko: '수단 내전', region: '아프리카', status: 'active_war',
    statusKo: '교전 지속 — 4년차, 세계 최대 실향·기아 위기',
    summary: '2023년 4월 15일 수단군(SAF)과 신속지원군(RSF)의 충돌로 시작된 내전이 계속되고 있다. RSF는 다르푸르 대부분을, SAF는 동부와 수도권 일부(옴두르만 등)를 통제한다는 보도가 이어진다.',
    parties: ['수단군(SAF)', '신속지원군(RSF)', '중재 시도: 다수 국가·국제기구'], cities: ['khartoum', 'omdurman', 'addisababa', 'cairo', 'djibouti'],
    countries: ['SD', 'EG', 'ET', 'DJ'], center: [14.0, 29.0], radiusKm: 950,
    timeline: [
      { date: '2023-04-15', text: 'SAF–RSF 무력충돌 발발', src: [0] },
      { date: '2025-10', text: 'RSF, 엘파셰르 장악 — UN 조사는 이후 "제노사이드 징후" 지적(2026.2 보고)', src: [0] },
      { date: '2025-12-08', text: 'RSF, 헤글리그 유전 장악', src: [1] },
      { date: '2026-04-28', text: '옴두르만(SAF 통제)으로 피란 행렬 — 기근으로 인한 이주 보도', src: [2] },
      { date: '2026-05', text: 'UNHCR: 국내실향민 890만 명 / OCHA: 지원 필요 인구 3,370만 명(UNRIC 정리)', src: [3], claim: true },
    ],
    diplomacy: '휴전 협상 반복 실패. SAF 지도부는 RSF 무장해제 없는 타협 거부 입장 보도.',
    ceasefire: '휴전 없음.',
    humanitarianLinks: [
      { name: 'UN OCHA 수단', url: 'https://www.unocha.org/sudan' },
      { name: 'UNHCR 수단 상황 데이터', url: 'https://data.unhcr.org/en/situations/sudansituation' },
    ],
    econChannels: ['식량 가격', '석유 수송(남수단 연계)', '홍해 항만', '난민 유입국 재정'],
    sanctionsNote: '관련 개인·기업 제재 — 공식 목록 연동 시 표시.', reconstruction: 'UN·World Bank 평가 참조.',
    sources: [
      { title: 'What Is the Extent of Sudan’s Humanitarian Crisis?', publisher: 'CFR', url: 'https://www.cfr.org/articles/what-extent-sudans-humanitarian-crisis', date: '2026', reliability: 'B' },
      { title: 'War in Sudan: Humanitarian collapse, fighting, deadlock, December 2025', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/news/2025/12/31/war-in-sudan-humanitarian-collapse-fighting-deadlock-december-2025', date: '2025-12-31', reliability: 'B' },
      { title: 'Families forced into displacement by famine in Sudan', publisher: 'Al Jazeera', url: 'https://www.aljazeera.com/news/2026/4/28/families-forced-into-displacement-by-famine-in-sudan', date: '2026-04-28', reliability: 'B' },
      { title: 'The UN and the crisis in Sudan', publisher: 'UNRIC', url: 'https://unric.org/en/the-un-and-the-crisis-in-sudan-jul-dec-2025/', date: '2026', reliability: 'A' },
    ],
    simIntensity: 0.75, exposure: { energy: 0.15, shipping: 0.2, grain: 0.4, semis: 0, defense: 0.2 },
  },
  {
    id: 'other', ko: '기타 신규 분쟁·불안정', region: '전 세계', status: 'transition',
    statusKo: '관찰 — 베네수엘라 전환기 불안 등(최신 상태 LIVE 확인 필요)',
    summary: '2026년 1월 3일 미국의 카라카스 군사작전으로 마두로 대통령이 체포되었고, 이후 로드리게스 대행 체제와 미국의 관여 아래 전환기가 이어지고 있다. 소말리아·에콰도르 등은 이 스냅샷에 최신 근거를 포함하지 않았다.',
    parties: ['베네수엘라 대행정부', '미국', '야권'], cities: ['caracas', 'quito', 'mogadishu', 'addisababa'],
    countries: ['VE', 'EC', 'SO', 'ET'], center: [10.5, -66.9], radiusKm: 300,
    timeline: [
      { date: '2026-01-03', text: '미국, 카라카스 군사작전으로 마두로 대통령 부부 체포', src: [0, 1] },
      { date: '2026-03-05', text: '미국·베네수엘라 외교관계 7년 만에 복원', src: [1] },
    ],
    diplomacy: '미국 관여 하 전환 진행 — 정치적 탄압 보도도 지속.', ceasefire: '해당 없음.',
    humanitarianLinks: [{ name: 'R4V(베네수엘라 난민·이주민 플랫폼)', url: 'https://www.r4v.info/' }],
    econChannels: ['원유 공급(베네수엘라)', '역내 이주'], sanctionsNote: '대베네수엘라 제재 변화 — 공식 목록 연동 시 표시.', reconstruction: '해당 없음.',
    sources: [
      { title: 'Venezuela’s Post-Maduro Political Transition and U.S. Policy', publisher: 'Congressional Research Service', url: 'https://www.everycrsreport.com/files/2026-11-30_R49186_6937116e5081a865a11059189b61f3034b401ae5.html', date: '2026-11-30', reliability: 'A' },
      { title: 'Venezuela country focus: Aftermath of US intervention', publisher: 'EUAA', url: 'https://www.euaa.europa.eu/venezuela-country-focus/18-aftermath-us-intervention', date: '2026', reliability: 'A' },
    ],
    simIntensity: 0.2, exposure: { energy: 0.3, shipping: 0.1, grain: 0.05, semis: 0, defense: 0.1 },
  },
];
export const CONFLICT_BY_ID: Record<string, ConflictScenario> = Object.fromEntries(CONFLICTS.map((c) => [c.id, c]));
export const STATUS_KO: Record<ConflictScenario['status'], string> = {
  active_war: '교전 지속', ceasefire_fragile: '취약한 휴전', unstable: '불안정', tension: '긴장', transition: '전환기', unknown: '미확인',
};
