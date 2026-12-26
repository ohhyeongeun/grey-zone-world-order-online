/** 정보기관 조직 운영: 10개 부서 × (인력·예산·숙련도·처리시간·정확도·피로도) + 작업 대기열.
 * 모든 정보를 즉시 분석할 수 없다 — 부서 처리 용량을 넘는 작업은 대기열에 쌓인다.
 * SIGINT·HUMINT는 '가상 시나리오' 사건에만 배정할 수 있다(실제 사건은 공개정보만 사용). */
import type { IntelEvent } from '../types';
import { clamp } from './util';

export const DEPT_IDS = ['OSINT', 'GEOINT', 'IMINT', 'SIGINT', 'HUMINT', 'CYBER DEFENSE', 'ECONINT', 'COUNTER-INTEL', 'DIPLOMACY', 'CRISIS RESPONSE'] as const;
export type DeptId = typeof DEPT_IDS[number];
export const DEPT_KO: Record<DeptId, string> = {
  OSINT: '공개정보 수집·검증', GEOINT: '공간정보·지리 영향', IMINT: '공개 위성영상 분석', SIGINT: '신호정보(가상 시나리오 전용)', HUMINT: '인적정보(가상 시나리오 전용)',
  'CYBER DEFENSE': '사이버 위협 분석·방어', ECONINT: '경제·금융정보', 'COUNTER-INTEL': '허위정보·분석오류 탐지', DIPLOMACY: '외교·국제협력', 'CRISIS RESPONSE': '위기대응·인프라 복구',
};
export interface Department { id: DeptId; staff: number; budget: number; skill: number; accuracy: number; fatigue: number; hoursUsed: number }
export type TaskType = 'collect' | 'verify' | 'geolocate' | 'imagery' | 'analyze' | 'econ' | 'cyber' | 'counter' | 'liaison' | 'respond' | 'sigint' | 'humint';
export const TASK_KO: Record<TaskType, string> = { collect: '추가 수집', verify: '교차 검증', geolocate: '위치 검증', imagery: '공개 위성영상 확인', analyze: '종합 분석', econ: '경제 영향 분석', cyber: '취약점 영향 분석', counter: '방첩·오류 검토', liaison: '외교 채널 조회', respond: '대응 조치 지원', sigint: '신호정보(가상)', humint: '인적정보(가상)' };
export const TASK_DEPT: Record<TaskType, DeptId> = { collect: 'OSINT', verify: 'OSINT', geolocate: 'GEOINT', imagery: 'IMINT', analyze: 'OSINT', econ: 'ECONINT', cyber: 'CYBER DEFENSE', counter: 'COUNTER-INTEL', liaison: 'DIPLOMACY', respond: 'CRISIS RESPONSE', sigint: 'SIGINT', humint: 'HUMINT' };
const TASK_HOURS: Record<TaskType, number> = { collect: 10, verify: 14, geolocate: 8, imagery: 16, analyze: 20, econ: 16, cyber: 18, counter: 12, liaison: 12, respond: 24, sigint: 20, humint: 30 };
export interface Task { id: string; type: TaskType; dept: DeptId; eventId?: string; missionId?: string; effort: number; progress: number; createdAt: number; priority: number; status: 'queued' | 'active' | 'done' | 'failed'; result?: string }

export function initDepartments(bonus: Partial<Record<string, number>> = {}): Department[] {
  return DEPT_IDS.map((id) => ({ id, staff: id === 'OSINT' ? 14 : id === 'SIGINT' || id === 'HUMINT' ? 5 : 8, budget: 50, skill: 55 + (bonus[id] || 0), accuracy: 0.82, fatigue: 10, hoursUsed: 0 }));
}
export function canAssign(type: TaskType, ev?: IntelEvent): { ok: boolean; why?: string } {
  if ((type === 'sigint' || type === 'humint') && ev && ev.dataMode !== 'SIM') return { ok: false, why: '실제 사건에는 공개정보 기반 작업만 배정할 수 있습니다(SIGINT/HUMINT는 가상 시나리오 전용).' };
  return { ok: true };
}
export function makeTask(type: TaskType, now: number, eventId?: string, missionId?: string, priority = 2): Task {
  return { id: `T${now.toString(36)}${Math.floor(Math.random() * 1e5).toString(36)}`, type, dept: TASK_DEPT[type], eventId, missionId, effort: TASK_HOURS[type], progress: 0, createdAt: now, priority, status: 'queued' };
}
/** hours 시간만큼 처리. 결과 콜백으로 정확도 판정 결과 전달 */
export function processTasks(depts: Department[], tasks: Task[], hours: number, rand: () => number, onDone: (t: Task, correct: boolean) => void) {
  for (const d of depts) {
    const cap = d.staff * hours * (8 / 24) * clamp(1 - d.fatigue / 150, 0.2, 1) * (0.6 + d.skill / 125);
    let left = cap;
    const q = tasks.filter((t) => t.dept === d.id && (t.status === 'queued' || t.status === 'active')).sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
    for (const t of q) {
      if (left <= 0) break;
      t.status = 'active';
      const use = Math.min(left, t.effort - t.progress);
      t.progress += use; left -= use;
      if (t.progress >= t.effort - 1e-6) {
        const pCorrect = clamp(d.accuracy * (1 - d.fatigue / 220) + (d.skill - 55) / 400, 0.3, 0.99);
        const ok = rand() < pCorrect;
        t.status = ok ? 'done' : 'failed';
        d.skill = clamp(d.skill + (ok ? 0.15 : 0.05), 0, 100);
        onDone(t, ok);
      }
    }
    const util = 1 - left / Math.max(1e-6, cap);
    d.hoursUsed = cap - left;
    d.fatigue = clamp(d.fatigue + (util > 0.8 ? 0.9 : util > 0.5 ? 0.1 : -0.7) * hours / 6, 0, 100);
  }
}
