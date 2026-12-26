import type { RoleId } from '../types';

/** 플레이어 역할: 역할별 사용 가능 정보·정책 수단·평가 가중치가 다르다. */
export interface Role {
  id: RoleId; ko: string; brief: string;
  tools: string[];            // 사용 가능한 정책 수단(actions id)
  weights: Record<string, number>; // 평가 가중치(합 1)
  intelBonus: Partial<Record<string, number>>; // 부서 숙련 보정
  budget: number;             // 시작 작전 예산(억 원, 게임 단위)
}
export const SCORE_KEYS = ['deescalation', 'civilian', 'economy', 'resilience', 'accuracy', 'disinfo', 'fiscal', 'cooperation', 'humanitarian', 'supply', 'reconstruction'] as const;
export type ScoreKey = typeof SCORE_KEYS[number];
export const SCORE_KO: Record<ScoreKey, string> = {
  deescalation: '분쟁 완화', civilian: '민간인 피해 감소', economy: '경제 안정성', resilience: '인프라 복원력', accuracy: '정보 분석 정확도',
  disinfo: '허위정보 정정', fiscal: '재정 건전성', cooperation: '국제협력', humanitarian: '인도주의 지원', supply: '공급망 안정성', reconstruction: '장기 재건',
};
const W = (o: Partial<Record<ScoreKey, number>>) => {
  const base: Record<string, number> = Object.fromEntries(SCORE_KEYS.map((k) => [k, 1]));
  Object.assign(base, o);
  const s = Object.values(base).reduce((a, b) => a + b, 0);
  return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, v / s]));
};
export const ROLES: Role[] = [
  { id: 'jcso', ko: '합동정보작전사령부 상황실장', brief: '공개정보 수집·검증·평가를 총괄하고 위기 대응 임무를 배분한다.', tools: ['task', 'mission', 'report', 'diplomacy', 'resilience', 'disclosure'], weights: W({ accuracy: 3, resilience: 2, disinfo: 2 }), intelBonus: { OSINT: 5, 'COUNTER-INTEL': 5 }, budget: 1200 },
  { id: 'nsc', ko: '국가안보실 위기관리 담당관', brief: '부처 간 대응을 조정하고 외교·인도주의 수단을 운용한다.', tools: ['mission', 'diplomacy', 'humanitarian', 'resilience', 'report', 'disclosure'], weights: W({ deescalation: 3, civilian: 2, cooperation: 2 }), intelBonus: { DIPLOMACY: 8 }, budget: 1500 },
  { id: 'cb', ko: '중앙은행 경제분석관', brief: '환율·금리·유동성 위험을 분석하고 가상의 통화정책 대응을 시험한다.', tools: ['monetary', 'swapline', 'report', 'liquidity'], weights: W({ economy: 3, fiscal: 2, supply: 1.5 }), intelBonus: { ECONINT: 10 }, budget: 800 },
  { id: 'trade', ko: '산업통상 정책 담당관', brief: '공급망·수출통제·무역협정 수단으로 산업 충격을 완화한다.', tools: ['tradepolicy', 'stockpile', 'diplomacy', 'report'], weights: W({ supply: 3, economy: 2, cooperation: 1.5 }), intelBonus: { ECONINT: 6, DIPLOMACY: 4 }, budget: 1000 },
  { id: 'risk', ko: '글로벌 투자기관 리스크 분석관', brief: '지정학 충격이 자산 가격·신용위험에 미치는 영향을 평가한다(가상 포트폴리오).', tools: ['hedge', 'report', 'stress'], weights: W({ accuracy: 3, economy: 2, supply: 1.5 }), intelBonus: { ECONINT: 8, OSINT: 3 }, budget: 600 },
  { id: 'io', ko: '국제기구 위기 대응 담당관', brief: '인도주의 지원·휴전 중재·재건 협력을 조정한다.', tools: ['humanitarian', 'mediation', 'reconstruction', 'report'], weights: W({ humanitarian: 3, civilian: 3, reconstruction: 2, cooperation: 2 }), intelBonus: { 'CRISIS RESPONSE': 8, DIPLOMACY: 5 }, budget: 1300 },
  { id: 'defecon', ko: '방위산업 경제분석관', brief: '국방 조달 파이프라인과 기업 실적·산업 파급을 분석한다(공개 재무정보 기반).', tools: ['procurement', 'report', 'stress'], weights: W({ economy: 2, fiscal: 2, accuracy: 2, supply: 1.5 }), intelBonus: { ECONINT: 8 }, budget: 700 },
  { id: 'factcheck', ko: '국제 언론 정보검증 담당관', brief: '원본 출처를 추적하고 허위정보를 검증·정정한다.', tools: ['verify', 'disclosure', 'report'], weights: W({ disinfo: 4, accuracy: 3, civilian: 1 }), intelBonus: { OSINT: 8, 'COUNTER-INTEL': 6 }, budget: 500 },
];
export const ROLE_BY_ID: Record<string, Role> = Object.fromEntries(ROLES.map((r) => [r.id, r]));
