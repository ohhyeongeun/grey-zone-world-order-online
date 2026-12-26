import type { Category, Severity } from '../types';

/** CAMPAIGN: Act 1~6 — 전부 가상 시나리오(SIM). 실제 지명은 배경으로만 쓰며, 사건의 행위자는 모두 가상 조직이다.
 * 어떤 실재 국가·조직도 사건의 배후로 설정하지 않는다. 선택에 따라 flags가 쌓이고 이후 Act의 사건·선택지가 달라진다.
 * 원본 「GREY ZONE: 비인가 작전」의 Act 1~3 제목을 계승해 재구성했다(원본 소스 미확보 — 병합 대기). */
export interface CampaignEvent {
  at: number; title: string; category: Category; lat: number; lon: number; cc: string; severity: Severity;
  facts: string[]; claims: string[]; sources: { publisher: string; origin: string; rel: 'A' | 'B' | 'C' | 'D' | 'E' | 'F'; cred: 1 | 2 | 3 | 4 | 5 | 6 }[];
  requiresFlag?: string; excludesFlag?: string; tags?: string[];
}
export interface CampaignChoice { id: string; label: string; desc: string; effects: Record<string, number>; setFlag?: string; cost?: number }
export interface CampaignDecision { at: number; prompt: string; choices: CampaignChoice[]; requiresFlag?: string }
export interface CampaignAct {
  id: number; title: string; codename: string; brief: string; durationH: number;
  objectives: { id: string; text: string; metric: string; target: number }[];
  events: CampaignEvent[]; decisions: CampaignDecision[]; debrief: (flags: Set<string>) => string;
}
/** 원본 프로토타입의 '8개 전략 거점'을 재구성(원본 확보 시 교체) */
export const STRATEGIC_NODES = [
  { id: 'n-seoul', ko: '서울 본부(JCSO)', city: 'seoul' }, { id: 'n-busan', ko: '부산 케이블 육양 거점', city: 'busan' },
  { id: 'n-tokyo', ko: '도쿄 연락 거점', city: 'tokyo' }, { id: 'n-taipei', ko: '타이베이 관측 거점', city: 'taipei' },
  { id: 'n-singapore', ko: '싱가포르 해협 거점', city: 'singapore' }, { id: 'n-djibouti', ko: '지부티 홍해 거점', city: 'djibouti' },
  { id: 'n-marseille', ko: '마르세유 케이블 허브', city: 'marseille' }, { id: 'n-london', ko: '런던 금융 거점', city: 'london' },
];
const S = (publisher: string, origin: string, rel: CampaignEvent['sources'][0]['rel'], cred: CampaignEvent['sources'][0]['cred']) => ({ publisher, origin, rel, cred });
export const ACTS: CampaignAct[] = [
  {
    id: 1, title: 'Act 1 · 유령 신호', codename: 'GHOST SIGNAL', durationH: 72,
    brief: '대한해협 해저케이블 구간에서 연결성 저하가 관측되고, 정체불명의 신호 패턴 보고가 들어온다. 사고인지, 자연현상인지, 의도적 행위인지 확인되지 않았다. 근거 없이 단정하지 말라.',
    objectives: [{ id: 'o1', text: '원인 판단 전 독립 출처 2개 이상 확보', metric: 'accuracy', target: 55 }, { id: 'o2', text: '통신 복원력 유지', metric: 'resilience', target: 50 }],
    events: [
      { at: 1, title: '[가상] 부산–후쿠오카 구간 해저케이블 지연 급증', category: 'cable', lat: 34.6, lon: 129.4, cc: 'KR', severity: 'YELLOW', facts: ['연결성 측정값 하락(가상 측정망)'], claims: [], sources: [S('가상 인터넷 측정망', 'net-measure', 'B', 2)], tags: ['act1'] },
      { at: 6, title: '[가상] 익명 게시판: "케이블은 고의로 절단됐다" 주장 확산', category: 'disinfo', lat: 35.18, lon: 129.07, cc: 'KR', severity: 'BLUE', facts: [], claims: ['고의 절단설(근거 미제시)'], sources: [S('익명 게시판', 'anon-board', 'F', 5), S('인용 블로그 A', 'anon-board', 'E', 5), S('인용 블로그 B', 'anon-board', 'E', 5)], tags: ['act1', 'circular'] },
      { at: 14, title: '[가상] 해역 선박 자동식별(AIS) 기록: 해당 시각 대형 화물선 투묘 흔적', category: 'logistics', lat: 34.7, lon: 129.3, cc: 'KR', severity: 'BLUE', facts: ['AIS 항적 이상 정지(가상 데이터)'], claims: [], sources: [S('가상 AIS 집계 서비스', 'ais', 'B', 3)], tags: ['act1'] },
      { at: 30, title: '[가상] 케이블 운영사 예비조사: 닻 끌림 손상 가능성', category: 'cable', lat: 34.6, lon: 129.4, cc: 'KR', severity: 'YELLOW', facts: ['예비 손상 분석'], claims: [], sources: [S('가상 케이블 운영사', 'operator', 'A', 2)], tags: ['act1'] },
    ],
    decisions: [{ at: 8, prompt: '정체불명 신호와 고의 절단설이 확산 중이다. 공식 대응은?', choices: [
      { id: 'verify', label: '검증 진행 중 공지 + 독립 조사', desc: '확인된 사실만 공개하고 수집 과제를 배정한다.', effects: { accuracy: 6, disinfo: 4 }, setFlag: 'careful' },
      { id: 'attribute', label: '"외부 세력의 공격" 조기 발표', desc: '근거 없는 귀속 — 이후 사실 확인 시 큰 감점.', effects: { accuracy: -10, cooperation: -6, deescalation: -5 }, setFlag: 'rash' },
      { id: 'silent', label: '무대응', desc: '정보 공백이 허위정보를 키운다.', effects: { disinfo: -5 } },
    ] }],
    debrief: (f) => f.has('rash') ? '조기 귀속 발표가 사실과 달랐다(가상 결론: 닻 끌림 사고). 대외 신뢰가 하락했다.' : '가상 결론: 선박 닻 끌림에 의한 사고. 검증 우선 원칙이 신뢰를 지켰다.',
  },
  {
    id: 2, title: 'Act 2 · 거울의 방', codename: 'HALL OF MIRRORS', durationH: 96,
    brief: '가상의 허위정보 네트워크 "미러하우스"가 위조 문서를 여러 매체에 동시에 흘리고 있다. 같은 원본을 인용한 기사들을 독립 증거로 착각하지 말라.',
    objectives: [{ id: 'o1', text: '순환 보도(같은 원본 인용) 식별', metric: 'disinfo', target: 60 }, { id: 'o2', text: '사회적 신뢰도 유지', metric: 'civilian', target: 50 }],
    events: [
      { at: 2, title: '[가상] "정부 비밀 보고서" 유출 주장 — 3개 매체 동시 보도', category: 'disinfo', lat: 37.57, lon: 126.98, cc: 'KR', severity: 'YELLOW', facts: [], claims: ['유출 문서가 진본이라는 주장'], sources: [S('가상 매체 α', 'mirror-doc', 'C', 4), S('가상 매체 β', 'mirror-doc', 'C', 4), S('가상 매체 γ', 'mirror-doc', 'D', 4)], tags: ['act2', 'circular'] },
      { at: 20, title: '[가상] 문서 메타데이터 분석: 작성 도구 버전이 공개 시점과 불일치', category: 'disinfo', lat: 37.57, lon: 126.98, cc: 'KR', severity: 'BLUE', facts: ['메타데이터 시점 불일치'], claims: [], sources: [S('JCSO 디지털포렌식(가상)', 'jcso-forensic', 'A', 2)], tags: ['act2'] },
      { at: 40, title: '[가상] 동일 문구가 다국어로 재가공되어 해외 커뮤니티 확산', category: 'media', lat: 51.51, lon: -0.13, cc: 'GB', severity: 'YELLOW', facts: [], claims: ['해외 언론도 확인했다는 주장'], sources: [S('가상 커뮤니티', 'mirror-doc', 'E', 5)], requiresFlag: 'careful', tags: ['act2'] },
    ],
    decisions: [{ at: 24, prompt: '위조 정황이 확인되기 시작했다. 대응 방식은?', choices: [
      { id: 'transparency', label: '검증 과정 전면 공개(근거·한계 포함)', desc: '투명성으로 신뢰 회복.', effects: { disinfo: 8, civilian: 4, accuracy: 3 }, setFlag: 'transparent' },
      { id: 'takedown', label: '플랫폼에 삭제 요청만 진행', desc: '확산 속도는 줄지만 설명 공백.', effects: { disinfo: 2, civilian: -2 } },
      { id: 'counter', label: '맞불 성격의 반박 캠페인', desc: '여론 조작 의혹을 부른다(감점).', effects: { disinfo: -6, cooperation: -4 }, setFlag: 'manipulative' },
    ] }],
    debrief: (f) => f.has('manipulative') ? '반박 캠페인이 오히려 의혹을 키웠다. 정보 검증 기관의 중립성이 훼손되었다.' : '순환 보도 구조를 밝혀 허위 문서의 영향력을 낮췄다.',
  },
  {
    id: 3, title: 'Act 3 · 데드맨 스위치', codename: "DEAD MAN'S SWITCH", durationH: 96,
    brief: '가상의 랜섬웨어 집단 "데드핸드"가 가상 항만물류 시스템에 시한 장치를 심었다고 주장한다. 공개된 취약점 정보를 근거로 패치 우선순위와 격리를 결정하라. 모든 시스템은 게임 내부의 가상 시스템이다.',
    objectives: [{ id: 'o1', text: '가상 핵심 시스템 가용성 유지', metric: 'resilience', target: 55 }, { id: 'o2', text: '공급망 안정성 유지', metric: 'supply', target: 50 }],
    events: [
      { at: 1, title: '[가상] "72시간 후 물류 시스템 마비" 협박 메시지 접수', category: 'cyber', lat: 35.1, lon: 129.04, cc: 'KR', severity: 'ORANGE', facts: ['협박 메시지 수신(가상)'], claims: ['시한 장치 설치 주장'], sources: [S('가상 항만운영사 CERT', 'port-cert', 'B', 3)], tags: ['act3'] },
      { at: 10, title: '[가상] 침해지표: 원격접속 게이트웨이 취약점 악용 흔적', category: 'cyber', lat: 35.1, lon: 129.04, cc: 'KR', severity: 'ORANGE', facts: ['로그 상 비정상 세션(가상)'], claims: [], sources: [S('JCSO 사이버방어(가상)', 'jcso-cyber', 'A', 2)], tags: ['act3'] },
      { at: 50, title: '[가상] 일부 터미널 예약 시스템 지연', category: 'logistics', lat: 35.1, lon: 129.04, cc: 'KR', severity: 'YELLOW', facts: ['처리 지연(가상)'], claims: [], sources: [S('가상 항만운영사', 'port-ops', 'B', 2)], excludesFlag: 'isolated', tags: ['act3'] },
    ],
    decisions: [{ at: 12, prompt: '시한이 다가온다. 가상 네트워크 대응은?', choices: [
      { id: 'isolate', label: '게이트웨이 격리 + 우선 패치', desc: '일시적 서비스 저하를 감수하고 확산 차단.', effects: { resilience: 6, supply: -2 }, setFlag: 'isolated', cost: 40 },
      { id: 'monitor', label: '모니터링 강화만', desc: '서비스는 유지되지만 위험 노출.', effects: { resilience: -6 } },
      { id: 'pay', label: '요구 수용 검토', desc: '게임 내에서도 권장되지 않는다 — 재발 위험·신뢰 하락.', effects: { resilience: -3, cooperation: -4, fiscal: -4 } },
    ] }],
    debrief: (f) => f.has('isolated') ? '격리·패치로 가상 시한 장치가 무력화됐다.' : '대응 지연으로 가상 물류 시스템 일부가 마비되었다.',
  },
  {
    id: 4, title: 'Act 4 · 금융전쟁', codename: 'FINANCIAL WAR', durationH: 120,
    brief: '가상의 투기 펀드 네트워크가 루머와 결합된 공매도로 원화와 금융시장 변동성을 키운다. 환율·유동성·공급망 파급을 분석해 가상 정책 대응을 설계하라.',
    objectives: [{ id: 'o1', text: '경제 안정도 유지', metric: 'economy', target: 55 }, { id: 'o2', text: '재정 건전성 유지', metric: 'fiscal', target: 45 }],
    events: [
      { at: 2, title: '[가상] 원/달러 환율 급등(가상 시장)', category: 'markets', lat: 37.57, lon: 126.98, cc: 'KR', severity: 'ORANGE', facts: ['가상 시장 지표 급변'], claims: [], sources: [S('가상 거래소 데이터', 'sim-market', 'B', 2)], tags: ['act4'] },
      { at: 8, title: '[가상] "대형 은행 유동성 위기" 루머', category: 'disinfo', lat: 37.57, lon: 126.98, cc: 'KR', severity: 'YELLOW', facts: [], claims: ['유동성 위기 주장'], sources: [S('가상 메신저 채널', 'rumor', 'F', 6)], tags: ['act4'] },
      { at: 30, title: '[가상] 주요국 중앙은행 협의 채널 가동', category: 'monetary', lat: 38.9, lon: -77.04, cc: 'US', severity: 'BLUE', facts: ['협의 개시(가상)'], claims: [], sources: [S('가상 중앙은행 성명', 'cb', 'A', 2)], requiresFlag: 'transparent', tags: ['act4'] },
    ],
    decisions: [{ at: 10, prompt: '[가상] 외환시장 급변. 정책 대응은?', choices: [
      { id: 'swap', label: '통화스와프·국제 공조', desc: 'Act 2 신뢰도가 높으면 효과 증가.', effects: { economy: 7, cooperation: 4 }, setFlag: 'swap' },
      { id: 'reserves', label: '외환보유액 개입', desc: '단기 안정, 보유액 감소.', effects: { economy: 4, fiscal: -4 } },
      { id: 'controls', label: '자본통제', desc: '신뢰 하락.', effects: { economy: -3, cooperation: -5 } },
    ] }],
    debrief: (f) => f.has('swap') ? '국제 공조로 시장이 안정됐다(가상).' : '단독 대응 비용이 컸다(가상).',
  },
  {
    id: 5, title: 'Act 5 · 침묵의 궤도', codename: 'SILENT ORBIT', durationH: 96,
    brief: '가상의 위성항법 교란 신고와 저궤도 근접 경보가 겹친다. 공개 궤도 데이터와 다자 통보 체계로 대응하라. 위성 공격 기능은 존재하지 않는다.',
    objectives: [{ id: 'o1', text: '인프라 복원력 유지', metric: 'resilience', target: 55 }, { id: 'o2', text: '국제협력 수준', metric: 'cooperation', target: 55 }],
    events: [
      { at: 3, title: '[가상] 수도권 항공·해운 GNSS 이상 신고 급증', category: 'space', lat: 37.46, lon: 126.44, cc: 'KR', severity: 'ORANGE', facts: ['항법 이상 신고 증가(가상)'], claims: [], sources: [S('가상 항공안전 보고체계', 'aviation', 'B', 2)], tags: ['act5'] },
      { at: 18, title: '[가상] 저궤도 위성 근접 경보(파편 추정)', category: 'space', lat: 30.0, lon: 140.0, cc: 'JP', severity: 'YELLOW', facts: ['근접 접근 예측(가상)'], claims: ['의도적 기동 주장'], sources: [S('공개 궤도 데이터 분석(가상)', 'orbit', 'B', 3), S('익명 SNS', 'sns', 'F', 6)], tags: ['act5'] },
    ],
    decisions: [{ at: 20, prompt: '[가상] 위성 근접 경보와 교란 신고. 대응은?', choices: [
      { id: 'notify', label: '다자 통보·공동 분석 요청', desc: '투명성 확보.', effects: { cooperation: 6, deescalation: 3 }, setFlag: 'orbit-coop' },
      { id: 'backup', label: '지상 백업 항법 체계 전환', desc: '복원력 강화.', effects: { resilience: 6, fiscal: -2 } },
      { id: 'accuse', label: '의도적 공격으로 규정', desc: '근거 부족 — 긴장 고조.', effects: { deescalation: -7, accuracy: -5 } },
    ] }],
    debrief: (f) => f.has('orbit-coop') ? '공동 분석으로 파편 회피 기동이 조율됐다(가상).' : '불확실성이 남은 채 위기가 지나갔다(가상).',
  },
  {
    id: 6, title: 'Act 6 · 새로운 국제질서', codename: 'NEW ORDER', durationH: 120,
    brief: '연쇄 위기 이후 다자 협상 테이블이 열렸다. 지금까지의 신뢰·협력 기록이 협상력을 결정한다. 분쟁 완화, 경제 안정, 인도주의, 장기 재건의 균형을 찾아라.',
    objectives: [{ id: 'o1', text: '국제협력', metric: 'cooperation', target: 60 }, { id: 'o2', text: '장기 재건', metric: 'reconstruction', target: 55 }],
    events: [
      { at: 4, title: '[가상] 해양·디지털 인프라 보호 다자 협상 개막', category: 'diplomacy', lat: 1.29, lon: 103.85, cc: 'SG', severity: 'BLUE', facts: ['협상 개막(가상)'], claims: [], sources: [S('가상 국제기구 발표', 'io', 'A', 2)], tags: ['act6'] },
      { at: 40, title: '[가상] 일부 국가 협상 이탈 위협', category: 'diplomacy', lat: 46.2, lon: 6.14, cc: 'CH', severity: 'YELLOW', facts: [], claims: ['협상 이탈 시사'], sources: [S('가상 외교 소식통', 'diplo', 'C', 4)], excludesFlag: 'orbit-coop', tags: ['act6'] },
    ],
    decisions: [{ at: 30, prompt: '[가상] 최종 합의안의 우선순위는?', choices: [
      { id: 'infra', label: '해저케이블·위성 인프라 공동 보호 체계', desc: '복원력·협력.', effects: { resilience: 6, cooperation: 5 }, setFlag: 'infra-pact' },
      { id: 'recon', label: '분쟁 피해지역 재건 기금', desc: '재건·인도주의.', effects: { reconstruction: 7, humanitarian: 5, fiscal: -3 }, setFlag: 'recon-fund' },
      { id: 'trade', label: '공급망 안정 협정', desc: '경제·공급망.', effects: { supply: 6, economy: 4 } },
    ] }],
    debrief: (f) => (f.has('infra-pact') || f.has('recon-fund')) ? '다자 합의가 체결되었다(가상). 새로운 협력 질서의 기초가 마련됐다.' : '부분 합의에 그쳤다(가상).',
  },
];
