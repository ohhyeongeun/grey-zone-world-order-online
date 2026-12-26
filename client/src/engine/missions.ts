/** 실시간 위기 대응: 실제·가상 사건을 근거로 '가상의 대응 임무'를 생성한다.
 * 모든 대응 액션은 게임 내부 상태에만 영향을 준다. 실제 외부 시스템에 대한 침투·교란·공격·감시·여론 조작 기능은 없다. */
import type { Category, IntelEvent } from '../types';
import type { DeptId } from './departments';

export interface MissionStep { id: string; ko: string; dept: DeptId; hours: number; cost: number; effects: Record<string, number>; requires?: string[] }
export interface MissionTemplate { id: string; ko: string; cats: Category[]; steps: MissionStep[] }
export interface MissionInstance { id: string; templateId: string; ko: string; eventId: string; created: number; steps: { id: string; status: 'todo' | 'running' | 'done'; taskId?: string }[]; closed: boolean; mode: 'SIM' }

const S = (id: string, ko: string, dept: DeptId, hours: number, cost: number, effects: Record<string, number>, requires?: string[]): MissionStep => ({ id, ko, dept, hours, cost, effects, requires });
export const MISSION_TEMPLATES: MissionTemplate[] = [
  { id: 'cable', ko: '해저케이블 장애 대응', cats: ['cable', 'internet'], steps: [
    S('reports', '공개 장애 보고서 수집', 'OSINT', 8, 5, { accuracy: 1 }), S('conn', '통신 연결성 변화 분석', 'CYBER DEFENSE', 12, 8, { resilience: 1 }, ['reports']),
    S('econ', '경제적 영향 평가', 'ECONINT', 12, 6, { economy: 1 }, ['conn']), S('alt', '대체 통신망 검토', 'CRISIS RESPONSE', 16, 15, { resilience: 3 }, ['conn']),
    S('joint', '국제 공동조사 요청', 'DIPLOMACY', 12, 6, { cooperation: 2, accuracy: 1 }, ['reports']), S('repair', '복구 자원 배분', 'CRISIS RESPONSE', 24, 30, { resilience: 4 }, ['alt']),
  ] },
  { id: 'cyber', ko: '사이버 보안 위기 대응', cats: ['cyber'], steps: [
    S('intel', '공개 위협 정보 확인', 'CYBER DEFENSE', 8, 4, { accuracy: 1 }), S('scope', '영향받는 가상 시스템 식별', 'CYBER DEFENSE', 12, 8, { resilience: 1 }, ['intel']),
    S('alloc', '방어 자원 배분', 'CRISIS RESPONSE', 8, 12, { resilience: 2 }, ['scope']), S('patch', '취약점 패치 우선순위 결정', 'CYBER DEFENSE', 10, 10, { resilience: 3 }, ['scope']),
    S('isolate', '가상 네트워크 격리', 'CYBER DEFENSE', 6, 6, { resilience: 2, economy: -0.5 }, ['scope']), S('recover', '서비스 복구 및 피해 평가', 'CRISIS RESPONSE', 16, 14, { resilience: 3, economy: 1 }, ['patch']),
  ] },
  { id: 'disinfo', ko: '허위정보 확산 대응', cats: ['disinfo', 'media'], steps: [
    S('origin', '원본 출처 확인', 'OSINT', 8, 3, { disinfo: 2 }), S('evidence', '독립적인 증거 수집', 'OSINT', 14, 6, { disinfo: 2, accuracy: 1 }, ['origin']),
    S('factcheck', '사실 검증', 'COUNTER-INTEL', 12, 5, { disinfo: 3, accuracy: 2 }, ['evidence']), S('publish', '공식 정보 공개(근거·한계 포함)', 'DIPLOMACY', 6, 4, { disinfo: 3, civilian: 1 }, ['factcheck']),
    S('trust', '사회적 신뢰도 변화 분석', 'COUNTER-INTEL', 8, 3, { disinfo: 1 }, ['publish']),
  ] },
  { id: 'finance', ko: '국제 금융 위기 대응', cats: ['markets', 'monetary', 'sanctions'], steps: [
    S('fxrate', '환율 및 금리 변화 분석', 'ECONINT', 10, 4, { economy: 1 }), S('vuln', '국가별 금융 취약성 평가', 'ECONINT', 14, 6, { economy: 1, accuracy: 1 }, ['fxrate']),
    S('liq', '유동성 위험 분석', 'ECONINT', 12, 5, { economy: 2 }, ['vuln']), S('supply', '공급망 파급효과 시뮬레이션', 'ECONINT', 16, 6, { supply: 2 }, ['vuln']),
    S('policy', '가상의 정책 대응(협의 채널 가동)', 'DIPLOMACY', 12, 10, { economy: 3, cooperation: 2, fiscal: -1 }, ['liq']),
  ] },
  { id: 'disaster', ko: '자연재해 대응 지원', cats: ['disaster', 'humanitarian'], steps: [
    S('scope', '피해 범위 추정(공개 자료)', 'GEOINT', 8, 4, { accuracy: 1 }), S('imagery', '공개 위성영상 확인', 'IMINT', 12, 8, { accuracy: 1 }, ['scope']),
    S('aid', '인도주의 지원 조정', 'CRISIS RESPONSE', 16, 20, { humanitarian: 4, civilian: 2 }, ['scope']), S('infra', '인프라 복구 우선순위', 'CRISIS RESPONSE', 16, 15, { resilience: 3 }, ['imagery']),
    S('intl', '국제 지원 요청·협력', 'DIPLOMACY', 8, 4, { cooperation: 2 }, ['scope']),
  ] },
  { id: 'conflict', ko: '분쟁 파급 관리', cats: ['conflict', 'diplomacy', 'humanitarian'], steps: [
    S('brief', '공개정보 기반 상황 정리', 'OSINT', 10, 4, { accuracy: 1 }), S('civ', '민간인 보호 우선순위(인도주의 협력)', 'CRISIS RESPONSE', 16, 18, { civilian: 3, humanitarian: 2 }, ['brief']),
    S('energy', '에너지·물류 파급 점검', 'ECONINT', 12, 5, { supply: 2, economy: 1 }, ['brief']), S('mediate', '휴전 중재 지원(외교)', 'DIPLOMACY', 24, 12, { deescalation: 3, cooperation: 2 }, ['brief']),
    S('sanction', '제재 영향 평가', 'ECONINT', 10, 4, { economy: 1, accuracy: 1 }, ['brief']),
  ] },
  { id: 'logistics', ko: '물류·에너지 차질 대응', cats: ['logistics', 'energy', 'space'], steps: [
    S('flows', '물동량·운임 변화 분석', 'ECONINT', 10, 4, { supply: 1 }), S('reroute', '대체 항로·조달처 검토', 'CRISIS RESPONSE', 14, 10, { supply: 3 }, ['flows']),
    S('stock', '비축 방출 계획(가상)', 'CRISIS RESPONSE', 10, 20, { supply: 3, fiscal: -1 }, ['flows']), S('coop', '국제 협력 요청', 'DIPLOMACY', 8, 4, { cooperation: 2 }, ['flows']),
  ] },
];
export function templateFor(e: IntelEvent): MissionTemplate | undefined {
  return MISSION_TEMPLATES.find((t) => t.cats.includes(e.category));
}
export function stepReady(inst: MissionInstance, tpl: MissionTemplate, stepId: string): boolean {
  const step = tpl.steps.find((s) => s.id === stepId)!;
  return (step.requires || []).every((r) => inst.steps.find((x) => x.id === r)?.status === 'done');
}
