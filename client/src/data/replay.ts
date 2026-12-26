import type { Category } from '../types';

/** CRISIS REPLAY: 과거 공개 사건 타임라인. availableAt 이전에는 플레이어에게 보이지 않는다(사후 정보 차단).
 * postHoc 항목은 재현 종료 이후에야 알려진 정보로, 재현 중에는 절대 노출하지 않고 사후 검토(AAR)에서만 보여준다.
 * 수치는 널리 알려진 공식 발표만 사용하고, 인명 피해 수치는 넣지 않는다. */
export interface ReplayItem {
  id: string; at: string; title: string; category: Category; lat: number; lon: number; cc: string;
  facts: string[]; publisher: string; url?: string;
  shock?: Partial<Record<'oil' | 'vol' | 'credit' | 'fx' | 'grain' | 'freight' | 'defense' | 'demand', number>>;
}
export interface ReplayDecision { id: string; at: string; prompt: string; options: { id: string; label: string; effects: Record<string, number>; note: string }[] }
export interface ReplayScenario {
  id: string; ko: string; start: string; end: string; focus: string[]; brief: string;
  items: ReplayItem[]; decisions: ReplayDecision[]; postHoc: { at: string; text: string }[]; fictional?: boolean;
}
const FED = 'https://www.federalreserve.gov/newsevents/pressreleases.htm';
const UNDL = 'https://digitallibrary.un.org/';
export const REPLAYS: ReplayScenario[] = [
  {
    id: 'gfc2008', ko: '2008년 글로벌 금융위기', start: '2008-09-01T00:00:00Z', end: '2008-12-31T00:00:00Z', focus: ['US', 'KR', 'GB', 'DE'],
    brief: '미국 주택금융 부실이 대형 금융기관 연쇄 위기로 번지는 국면. 당시 공개된 정보만으로 금융안정·환율 대응을 결정하라.',
    items: [
      { id: 'g1', at: '2008-09-07T15:00:00Z', title: 'Fannie Mae·Freddie Mac 정부 관리(conservatorship) 편입', category: 'markets', lat: 38.9, lon: -77.04, cc: 'US', facts: ['미 재무부·FHFA 발표'], publisher: 'U.S. Treasury / FHFA', shock: { credit: 0.1 } },
      { id: 'g2', at: '2008-09-15T05:00:00Z', title: '리먼브러더스 파산보호(Chapter 11) 신청', category: 'markets', lat: 40.71, lon: -74.01, cc: 'US', facts: ['미국 최대 규모 파산 신청', '같은 시기 메릴린치 인수 발표'], publisher: 'Lehman Brothers 발표', shock: { credit: 0.35, vol: 0.4 } },
      { id: 'g3', at: '2008-09-16T22:00:00Z', title: '연준, AIG에 최대 850억 달러 신용공여 승인', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['연방준비제도이사회 발표'], publisher: 'Federal Reserve', url: FED, shock: { credit: -0.05 } },
      { id: 'g4', at: '2008-09-19T13:00:00Z', title: '미 재무부, 머니마켓펀드 임시 보증 프로그램 발표', category: 'government', lat: 38.9, lon: -77.04, cc: 'US', facts: ['MMF 대량 환매 대응'], publisher: 'U.S. Treasury' },
      { id: 'g5', at: '2008-09-29T18:00:00Z', title: '미 하원, 1차 금융구제법안 부결 — 증시 급락', category: 'government', lat: 38.89, lon: -77.01, cc: 'US', facts: ['의회 표결 부결'], publisher: 'U.S. House of Representatives', shock: { vol: 0.3 } },
      { id: 'g6', at: '2008-10-03T18:00:00Z', title: '긴급경제안정법(EESA·TARP) 서명', category: 'government', lat: 38.9, lon: -77.04, cc: 'US', facts: ['부실자산구제프로그램 근거 법률'], publisher: 'The White House', shock: { credit: -0.1 } },
      { id: 'g7', at: '2008-10-08T11:00:00Z', title: '주요 중앙은행 동시 금리 인하(각 0.5%p)', category: 'monetary', lat: 51.51, lon: -0.13, cc: 'GB', facts: ['연준·ECB·영란은행 등 공동 발표'], publisher: 'Federal Reserve 외', url: FED, shock: { vol: -0.1 } },
      { id: 'g8', at: '2008-10-27T02:00:00Z', title: '한국은행 기준금리 0.75%p 긴급 인하', category: 'monetary', lat: 37.57, lon: 126.98, cc: 'KR', facts: ['임시 금융통화위원회'], publisher: '한국은행', url: 'https://www.bok.or.kr/' },
      { id: 'g9', at: '2008-10-30T03:00:00Z', title: '연준, 한국은행 등 4개국 중앙은행과 각 300억 달러 통화스와프 체결', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['한국·브라질·멕시코·싱가포르'], publisher: 'Federal Reserve', url: FED, shock: { fx: -0.25 } },
      { id: 'g10', at: '2008-11-15T20:00:00Z', title: 'G20 첫 정상회의(워싱턴) 공동선언', category: 'diplomacy', lat: 38.9, lon: -77.04, cc: 'US', facts: ['금융시장·세계경제 정상회의'], publisher: 'G20' },
      { id: 'g11', at: '2008-12-16T19:00:00Z', title: '연준, 정책금리 목표범위 0~0.25%로 인하', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['FOMC 성명'], publisher: 'Federal Reserve', url: FED },
    ],
    decisions: [
      { id: 'gd1', at: '2008-09-14T12:00:00Z', prompt: '대형 투자은행 부실 확산 조짐. 가상의 금융안정 대응을 선택하라.', options: [
        { id: 'liquidity', label: '유동성 공급 확대 준비', effects: { economy: 4, fiscal: -2 }, note: '시장 경색 완화 가정' },
        { id: 'wait', label: '시장 자율 해결 관망', effects: { economy: -4 }, note: '연쇄 부실 확대 위험' },
        { id: 'coordinate', label: '국제 공조 채널 가동', effects: { cooperation: 4, economy: 2 }, note: '정보 공유 가정' },
      ] },
      { id: 'gd2', at: '2008-10-24T00:00:00Z', prompt: '원화 급락과 달러 유동성 부족. 가상의 외환 대응을 선택하라.', options: [
        { id: 'swap', label: '통화스와프 조기 요청', effects: { economy: 5, cooperation: 3 }, note: '대외 신뢰 회복 가정' },
        { id: 'reserves', label: '외환보유액 대규모 개입', effects: { economy: 2, fiscal: -3 }, note: '보유액 소진 위험' },
        { id: 'controls', label: '자본유출 통제 검토', effects: { economy: -2, cooperation: -3 }, note: '신뢰 하락 위험' },
      ] },
    ],
    postHoc: [{ at: '2010-03-11', text: '리먼 파산 조사관 보고서(밸루카스 보고서) 공개 — 회계처리 문제 지적. 재현 중에는 알 수 없던 정보.' }],
  },
  {
    id: 'crimea2014', ko: '2014년 크림반도 위기', start: '2014-02-18T00:00:00Z', end: '2014-04-30T00:00:00Z', focus: ['UA', 'RU', 'US', 'DE'],
    brief: '우크라이나 정변 직후 크림반도에서 정체불명 병력이 등장한 국면. 귀속을 단정하지 말고 확인된 사실 위주로 판단하라.',
    items: [
      { id: 'c1', at: '2014-02-22T16:00:00Z', title: '우크라이나 의회, 야누코비치 대통령 직무 박탈 의결', category: 'government', lat: 50.45, lon: 30.52, cc: 'UA', facts: ['최고라다 표결'], publisher: 'Verkhovna Rada' },
      { id: 'c2', at: '2014-02-27T06:00:00Z', title: '무장 병력, 심페로폴의 크림 의회·정부청사 점거', category: 'conflict', lat: 44.95, lon: 34.1, cc: 'UA', facts: ['휘장 없는 무장 병력 목격 보도'], publisher: '통신사 보도 종합' },
      { id: 'c3', at: '2014-03-01T14:00:00Z', title: '러시아 연방평의회, 우크라이나 내 군 사용 승인', category: 'government', lat: 55.75, lon: 37.62, cc: 'RU', facts: ['대통령 요청 승인'], publisher: 'Federation Council' },
      { id: 'c4', at: '2014-03-03T07:00:00Z', title: '러시아 중앙은행 기준금리 5.5%→7.0% 인상', category: 'monetary', lat: 55.75, lon: 37.62, cc: 'RU', facts: ['루블 급락 대응'], publisher: 'Bank of Russia', shock: { fx: 0.2, vol: 0.15 } },
      { id: 'c5', at: '2014-03-16T20:00:00Z', title: '크림 "주민투표" 실시(우크라이나·대다수 국가 불인정)', category: 'government', lat: 44.95, lon: 34.1, cc: 'UA', facts: ['국제적 정당성 논란'], publisher: '통신사 보도 종합' },
      { id: 'c6', at: '2014-03-17T15:00:00Z', title: '미국·EU, 1차 제재(자산동결·여행금지) 발표', category: 'sanctions', lat: 50.85, lon: 4.35, cc: 'BE', facts: ['개인 대상 제재'], publisher: 'Council of the EU / U.S. Treasury', shock: { vol: 0.05 } },
      { id: 'c7', at: '2014-03-18T12:00:00Z', title: '러시아, 크림 편입 조약 서명', category: 'government', lat: 55.75, lon: 37.62, cc: 'RU', facts: ['국제법적 효력 다툼'], publisher: 'Kremlin' },
      { id: 'c8', at: '2014-03-24T20:00:00Z', title: 'G7 헤이그 선언 — 러시아의 G8 참여 중단', category: 'diplomacy', lat: 52.08, lon: 4.3, cc: 'NL', facts: ['G7 정상 성명'], publisher: 'G7' },
      { id: 'c9', at: '2014-03-27T20:00:00Z', title: 'UN 총회 결의 68/262 "우크라이나의 영토 보전" 채택', category: 'diplomacy', lat: 40.75, lon: -73.97, cc: 'US', facts: ['찬성 100, 반대 11, 기권 58'], publisher: 'UN General Assembly', url: UNDL },
      { id: 'c10', at: '2014-04-07T08:00:00Z', title: '도네츠크·루한스크·하르키우 행정청사 점거 사태', category: 'conflict', lat: 48.0, lon: 37.8, cc: 'UA', facts: ['동부 지역 소요 확산'], publisher: '통신사 보도 종합' },
      { id: 'c11', at: '2014-04-15T10:00:00Z', title: '우크라이나 정부 "대테러작전" 개시 발표', category: 'conflict', lat: 50.45, lon: 30.52, cc: 'UA', facts: ['동부 무장세력 대응'], publisher: 'Government of Ukraine' },
      { id: 'c12', at: '2014-04-17T18:00:00Z', title: '제네바 4자(미·EU·러·우) 공동성명', category: 'diplomacy', lat: 46.2, lon: 6.14, cc: 'CH', facts: ['긴장완화 조치 합의'], publisher: 'U.S. Department of State' },
    ],
    decisions: [
      { id: 'cd1', at: '2014-02-28T06:00:00Z', prompt: '정체불명 무장 병력의 행위자 판단 근거가 부족하다. 가상의 공개 대응 수위를 선택하라.', options: [
        { id: 'verify', label: '확인된 사실만 공개, 귀속 판단 보류', effects: { accuracy: 5, disinfo: 3 }, note: '분석 정확도 우선' },
        { id: 'attribute', label: '즉시 특정 국가 배후 단정 발표', effects: { accuracy: -6, deescalation: -3 }, note: '근거 부족 단정은 감점' },
        { id: 'diplo', label: '외교 채널 우선·국제기구 회부', effects: { cooperation: 4, deescalation: 2 }, note: '다자 대응' },
      ] },
      { id: 'cd2', at: '2014-04-10T00:00:00Z', prompt: '유럽 에너지 수급 불안. 가상의 에너지 안보 대응을 선택하라.', options: [
        { id: 'lng', label: 'LNG 대체 조달 계약', effects: { supply: 4, fiscal: -2 }, note: '비용 증가' },
        { id: 'stock', label: '비축유 방출 준비', effects: { supply: 2 }, note: '단기 완충' },
        { id: 'none', label: '현상 유지', effects: { supply: -2 }, note: '충격 노출' },
      ] },
    ],
    postHoc: [{ at: '2014-07-17', text: 'MH17 격추 등 이후 전개 — 재현 종료 시점 이후 정보.' }],
  },
  {
    id: 'covid2020', ko: '2020년 코로나19 경제 충격', start: '2019-12-31T00:00:00Z', end: '2020-04-30T00:00:00Z', focus: ['CN', 'KR', 'US', 'IT'],
    brief: '원인불명 폐렴 보고에서 팬데믹·금융시장 충격으로 이어지는 국면. 불확실성 속 조기 경보와 금융안정 대응을 결정하라.',
    items: [
      { id: 'v1', at: '2019-12-31T12:00:00Z', title: '우한시 위생건강위원회, 원인불명 폐렴 집단발생 공지', category: 'humanitarian', lat: 30.59, lon: 114.31, cc: 'CN', facts: ['지방 보건당국 공지'], publisher: 'Wuhan Municipal Health Commission' },
      { id: 'v2', at: '2020-01-09T12:00:00Z', title: 'WHO: 중국 당국이 신종 코로나바이러스를 원인으로 확인했다고 발표', category: 'humanitarian', lat: 46.23, lon: 6.13, cc: 'CH', facts: ['WHO 성명'], publisher: 'WHO', url: 'https://www.who.int/news/item/27-04-2020-who-timeline---covid-19' },
      { id: 'v3', at: '2020-01-23T02:00:00Z', title: '우한 도시 봉쇄 시행', category: 'government', lat: 30.59, lon: 114.31, cc: 'CN', facts: ['교통 차단'], publisher: '중국 지방정부 발표', shock: { demand: -0.05 } },
      { id: 'v4', at: '2020-01-30T20:00:00Z', title: 'WHO, 국제공중보건비상사태(PHEIC) 선포', category: 'humanitarian', lat: 46.23, lon: 6.13, cc: 'CH', facts: ['긴급위원회 권고'], publisher: 'WHO', url: 'https://www.who.int/news/item/27-04-2020-who-timeline---covid-19', shock: { vol: 0.1 } },
      { id: 'v5', at: '2020-02-20T03:00:00Z', title: '대구 지역 확진자 급증', category: 'humanitarian', lat: 35.87, lon: 128.6, cc: 'KR', facts: ['지역사회 확산'], publisher: '질병관리본부', shock: { demand: -0.05 } },
      { id: 'v6', at: '2020-03-03T15:00:00Z', title: '연준, 정책금리 0.5%p 긴급 인하', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['임시 FOMC'], publisher: 'Federal Reserve', url: FED },
      { id: 'v7', at: '2020-03-09T14:00:00Z', title: '국제유가 폭락·글로벌 증시 급락', category: 'markets', lat: 40.71, lon: -74.01, cc: 'US', facts: ['산유국 감산 합의 결렬 이후 유가 급락'], publisher: '시장 데이터', shock: { oil: -0.3, vol: 0.5 } },
      { id: 'v8', at: '2020-03-11T17:00:00Z', title: 'WHO, 코로나19를 팬데믹으로 규정', category: 'humanitarian', lat: 46.23, lon: 6.13, cc: 'CH', facts: ['사무총장 브리핑'], publisher: 'WHO', url: 'https://www.who.int/news/item/27-04-2020-who-timeline---covid-19', shock: { demand: -0.15 } },
      { id: 'v9', at: '2020-03-15T21:00:00Z', title: '연준, 0~0.25%로 인하 및 대규모 자산매입', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['일요일 긴급 발표'], publisher: 'Federal Reserve', url: FED },
      { id: 'v10', at: '2020-03-16T08:00:00Z', title: '한국은행 기준금리 0.5%p 긴급 인하(0.75%)', category: 'monetary', lat: 37.57, lon: 126.98, cc: 'KR', facts: ['임시 금융통화위원회'], publisher: '한국은행', url: 'https://www.bok.or.kr/' },
      { id: 'v11', at: '2020-03-19T13:00:00Z', title: '연준, 한국은행 등 9개 중앙은행과 통화스와프(한국 600억 달러)', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['달러 유동성 공급'], publisher: 'Federal Reserve', url: FED, shock: { fx: -0.2 } },
      { id: 'v12', at: '2020-04-20T19:00:00Z', title: 'WTI 5월물, 사상 처음 마이너스(-37.63달러)로 마감', category: 'energy', lat: 35.99, lon: -96.77, cc: 'US', facts: ['저장공간 부족·만기 도래'], publisher: 'NYMEX 시장 데이터', shock: { oil: -0.2 } },
    ],
    decisions: [
      { id: 'vd1', at: '2020-01-24T00:00:00Z', prompt: '감염병 확산 신호가 늘고 있다. 가상의 조기 경보 수준을 결정하라.', options: [
        { id: 'raise', label: '경보 격상·공급망 점검 지시', effects: { resilience: 5, economy: -1 }, note: '선제 대응' },
        { id: 'watch', label: '관찰 유지', effects: { resilience: -3 }, note: '대응 지연 위험' },
      ] },
      { id: 'vd2', at: '2020-03-13T00:00:00Z', prompt: '금융시장 급변과 달러 유동성 경색. 가상의 금융안정 대응을 선택하라.', options: [
        { id: 'swap', label: '통화스와프 조기 협의', effects: { economy: 5, cooperation: 3 }, note: '' },
        { id: 'liq', label: '국내 유동성 대량 공급', effects: { economy: 3, fiscal: -2 }, note: '' },
        { id: 'none', label: '관망', effects: { economy: -4 }, note: '' },
      ] },
    ],
    postHoc: [{ at: '2021-03-30', text: 'WHO-중국 공동 기원 조사 보고서 발표 — 재현 중 알 수 없던 정보.' }],
  },
  {
    id: 'ukraine2022', ko: '2022년 러시아의 우크라이나 전면 침공', start: '2022-02-15T00:00:00Z', end: '2022-06-30T00:00:00Z', focus: ['UA', 'RU', 'DE', 'PL', 'KR'],
    brief: '병력 집결과 외교 교착에서 전면 침공·제재·에너지 충격으로 이어지는 국면. 당시 정보로 에너지·곡물·금융 대응을 결정하라.',
    items: [
      { id: 'u1', at: '2022-02-21T19:00:00Z', title: '러시아, "도네츠크·루한스크 인민공화국" 독립 승인', category: 'government', lat: 55.75, lon: 37.62, cc: 'RU', facts: ['대통령령 서명'], publisher: 'Kremlin', shock: { vol: 0.1 } },
      { id: 'u2', at: '2022-02-22T12:00:00Z', title: '독일, 노르트스트림2 인증 절차 중단', category: 'energy', lat: 52.52, lon: 13.4, cc: 'DE', facts: ['총리 발표'], publisher: 'Bundesregierung', shock: { oil: 0.05 } },
      { id: 'u3', at: '2022-02-24T03:00:00Z', title: '러시아의 우크라이나 전면 침공 개시', category: 'conflict', lat: 50.45, lon: 30.52, cc: 'UA', facts: ['다수 지역 동시 공격 보도'], publisher: 'Government of Ukraine / 통신사', shock: { oil: 0.2, grain: 0.3, vol: 0.4, defense: 0.3 } },
      { id: 'u4', at: '2022-02-26T22:00:00Z', title: '미·EU·영·캐, 일부 러시아 은행 SWIFT 배제·중앙은행 제재 발표', category: 'sanctions', lat: 50.85, lon: 4.35, cc: 'BE', facts: ['공동성명'], publisher: 'European Commission 외', shock: { fx: 0.3 } },
      { id: 'u5', at: '2022-02-28T07:00:00Z', title: '러시아 중앙은행 기준금리 9.5%→20% 인상', category: 'monetary', lat: 55.75, lon: 37.62, cc: 'RU', facts: ['긴급 조치'], publisher: 'Bank of Russia' },
      { id: 'u6', at: '2022-03-02T18:00:00Z', title: 'UN 총회 결의 ES-11/1 채택(찬성 141)', category: 'diplomacy', lat: 40.75, lon: -73.97, cc: 'US', facts: ['긴급특별총회'], publisher: 'UN General Assembly', url: UNDL },
      { id: 'u7', at: '2022-03-08T16:00:00Z', title: '미국, 러시아산 원유 수입 금지 발표', category: 'sanctions', lat: 38.9, lon: -77.04, cc: 'US', facts: ['행정명령'], publisher: 'The White House', shock: { oil: 0.1 } },
      { id: 'u8', at: '2022-03-16T18:00:00Z', title: '연준 0.25%p 인상(2018년 이후 첫 인상)', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['FOMC 성명'], publisher: 'Federal Reserve', url: FED },
      { id: 'u9', at: '2022-04-07T16:00:00Z', title: 'UN 총회, 러시아 인권이사회 이사국 자격 정지', category: 'diplomacy', lat: 40.75, lon: -73.97, cc: 'US', facts: ['총회 표결'], publisher: 'UN General Assembly', url: UNDL },
      { id: 'u10', at: '2022-06-03T10:00:00Z', title: 'EU 6차 제재 패키지 채택(러시아산 원유 해상 수입 금지 포함)', category: 'sanctions', lat: 50.85, lon: 4.35, cc: 'BE', facts: ['이사회 채택'], publisher: 'Council of the EU', shock: { oil: 0.05 } },
      { id: 'u11', at: '2022-06-15T18:00:00Z', title: '연준 0.75%p 인상', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', facts: ['FOMC 성명'], publisher: 'Federal Reserve', url: FED, shock: { vol: 0.1 } },
    ],
    decisions: [
      { id: 'ud1', at: '2022-02-23T00:00:00Z', prompt: '침공 임박 징후. 가상의 정보 공개 전략을 선택하라.', options: [
        { id: 'release', label: '검증된 정보의 선제적 공개', effects: { disinfo: 5, cooperation: 3 }, note: '허위 명분 차단 가정' },
        { id: 'hold', label: '비공개 유지', effects: { disinfo: -2 }, note: '' },
      ] },
      { id: 'ud2', at: '2022-03-05T00:00:00Z', prompt: '에너지·곡물 가격 급등. 가상의 공급 안정 대응을 선택하라.', options: [
        { id: 'spr', label: '비축유 공동방출 참여', effects: { supply: 4, cooperation: 2, fiscal: -1 }, note: '' },
        { id: 'grain', label: '곡물 수입선 다변화', effects: { supply: 3, fiscal: -1 }, note: '' },
        { id: 'none', label: '현상 유지', effects: { supply: -3, economy: -2 }, note: '' },
      ] },
    ],
    postHoc: [{ at: '2022-09-26', text: '노르트스트림 가스관 폭발 발생 및 원인 수사 — 재현 종료 이후 정보.' }],
  },
  {
    id: 'mideast2023', ko: '2023년 중동 분쟁', start: '2023-10-07T00:00:00Z', end: '2024-01-31T00:00:00Z', focus: ['IL', 'PS', 'YE', 'EG'],
    brief: '10·7 공격 이후 가자 전쟁과 홍해 해운 위기로 확산되는 국면. 인도주의·해운·에너지 대응을 결정하라.',
    items: [
      { id: 'm1', at: '2023-10-07T06:00:00Z', title: '하마스 주도 이스라엘 공격 — 이스라엘 전쟁 상태 선언', category: 'conflict', lat: 31.4, lon: 34.4, cc: 'IL', facts: ['대규모 공격·인질 납치 보도'], publisher: 'Government of Israel / 통신사', shock: { vol: 0.15, oil: 0.05 } },
      { id: 'm2', at: '2023-10-09T12:00:00Z', title: '이스라엘, 가자지구 전면 봉쇄 발표', category: 'conflict', lat: 31.5, lon: 34.47, cc: 'PS', facts: ['전력·연료·식량 반입 차단 발표'], publisher: 'Government of Israel' },
      { id: 'm3', at: '2023-10-27T18:00:00Z', title: '이스라엘 지상작전 확대·가자 통신 두절', category: 'conflict', lat: 31.5, lon: 34.47, cc: 'PS', facts: ['통신망 장애 보도'], publisher: '통신사 보도 종합' },
      { id: 'm4', at: '2023-11-19T15:00:00Z', title: '후티, 홍해에서 갤럭시 리더호 나포', category: 'logistics', lat: 15.0, lon: 42.0, cc: 'YE', facts: ['차량운반선 나포'], publisher: '해운업계·통신사', shock: { freight: 0.1 } },
      { id: 'm5', at: '2023-11-24T05:00:00Z', title: '일시 휴전·인질-수감자 교환 시작(12.1까지)', category: 'diplomacy', lat: 31.5, lon: 34.47, cc: 'PS', facts: ['카타르·이집트 중재'], publisher: 'Qatar MOFA' },
      { id: 'm6', at: '2023-12-15T12:00:00Z', title: '주요 해운사 홍해 통항 잇단 중단 발표', category: 'logistics', lat: 12.6, lon: 43.33, cc: 'YE', facts: ['희망봉 우회 시작'], publisher: '해운사 발표', shock: { freight: 0.5 } },
      { id: 'm7', at: '2023-12-18T20:00:00Z', title: '미국, 홍해 다국적 해상안보 작전 발표', category: 'diplomacy', lat: 38.9, lon: -77.04, cc: 'US', facts: ['번영의 수호자 작전'], publisher: 'U.S. Department of Defense' },
      { id: 'm8', at: '2024-01-12T00:00:00Z', title: '미·영, 예멘 후티 목표물 공습', category: 'conflict', lat: 15.35, lon: 44.21, cc: 'YE', facts: ['공동 성명'], publisher: 'U.S. / U.K. 정부', shock: { freight: 0.1 } },
      { id: 'm9', at: '2024-01-26T12:00:00Z', title: 'ICJ, 남아공 대 이스라엘 사건 잠정조치 명령', category: 'diplomacy', lat: 52.09, lon: 4.3, cc: 'NL', facts: ['국제사법재판소 명령'], publisher: 'International Court of Justice', url: 'https://www.icj-cij.org/' },
    ],
    decisions: [
      { id: 'md1', at: '2023-10-10T00:00:00Z', prompt: '분쟁 지역 민간인 보호와 자국민 대피. 가상의 대응 우선순위를 정하라.', options: [
        { id: 'human', label: '인도주의 지원·국제기구 협력 우선', effects: { humanitarian: 5, civilian: 4, fiscal: -1 }, note: '' },
        { id: 'evac', label: '자국민 대피 자산 우선 배치', effects: { civilian: 2, resilience: 2 }, note: '' },
      ] },
      { id: 'md2', at: '2023-12-20T00:00:00Z', prompt: '홍해 해운 차질. 가상의 물류 대응을 선택하라.', options: [
        { id: 'cape', label: '희망봉 우회 비용 지원', effects: { supply: 3, fiscal: -2 }, note: '' },
        { id: 'escort', label: '다국적 호위 작전 참여', effects: { supply: 2, cooperation: 3, deescalation: -1 }, note: '' },
        { id: 'stock', label: '핵심 원자재 비축 확대', effects: { supply: 3, fiscal: -1 }, note: '' },
      ] },
    ],
    postHoc: [{ at: '2025-10-10', text: '2025년 10월 휴전안 발효 — 재현 시점에는 알 수 없던 미래 정보.' }],
  },
  {
    id: 'virtual2027', ko: '2027년 가상 국제정세', start: '2027-01-01T00:00:00Z', end: '2027-12-31T00:00:00Z', focus: ['KR', 'US', 'CN', 'JP'], fictional: true,
    brief: '전부 가상 시나리오(SIM). 2026년 12월 기준 공개 정세를 출발점으로 하되 이후 전개는 게임 모델이 생성한다. 현실 예측이 아니다.',
    items: [
      { id: 'x1', at: '2027-01-15T00:00:00Z', title: '[가상] 동북아 해역 대규모 해저케이블 동시 장애(원인 미상)', category: 'cable', lat: 34.5, lon: 129.5, cc: 'KR', facts: ['가상 사건 — 원인 불명'], publisher: '게임 시나리오(SIM)', shock: { vol: 0.1 } },
      { id: 'x2', at: '2027-03-02T00:00:00Z', title: '[가상] 국제 원자재 시장 급변 — 해상보험료 급등', category: 'markets', lat: 51.51, lon: -0.13, cc: 'GB', facts: ['가상 사건'], publisher: '게임 시나리오(SIM)', shock: { oil: 0.15, freight: 0.2 } },
      { id: 'x3', at: '2027-06-20T00:00:00Z', title: '[가상] 위성항법 교란 신고 급증(행위자 미상)', category: 'space', lat: 37.5, lon: 127.0, cc: 'KR', facts: ['가상 사건'], publisher: '게임 시나리오(SIM)' },
      { id: 'x4', at: '2027-09-10T00:00:00Z', title: '[가상] 다자 해양안보 협상 개시', category: 'diplomacy', lat: 1.29, lon: 103.85, cc: 'SG', facts: ['가상 사건'], publisher: '게임 시나리오(SIM)' },
    ],
    decisions: [
      { id: 'xd1', at: '2027-01-16T00:00:00Z', prompt: '[가상] 원인 미상 케이블 장애. 대응 방침은?', options: [
        { id: 'joint', label: '국제 공동조사 제안', effects: { cooperation: 5, accuracy: 3 }, note: '' },
        { id: 'blame', label: '조기 귀속 발표', effects: { accuracy: -5, deescalation: -4 }, note: '근거 부족' },
        { id: 'reroute', label: '우회 경로 확보 우선', effects: { resilience: 5 }, note: '' },
      ] },
    ],
    postHoc: [],
  },
];
export const REPLAY_BY_ID: Record<string, ReplayScenario> = Object.fromEntries(REPLAYS.map((r) => [r.id, r]));
