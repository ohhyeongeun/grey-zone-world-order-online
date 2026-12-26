/** 실시간 수집 스케줄러 — 출처마다 갱신 주기를 따로 두고, 실패하면 간격을 늘려 다시 시도한다.
 * 주기는 각 출처의 실제 갱신 빈도와 이용 권고에 맞췄다.
 *  - USGS 요약 피드: 1분마다 갱신됨 → 1분
 *  - GDACS: 수분 단위 갱신 → 5분
 *  - GDELT DOC 2.0: 15분 단위 갱신 → 15분
 *  - ReliefWeb: 30분
 *  - CISA KEV: 하루 수 차례 → 1시간
 *  - CelesTrak: 같은 데이터를 2시간 안에 다시 받지 말라는 이용 권고 → 2시간(위성 위치는 SGP4로 매 프레임 계산)
 *  - World Bank·해저케이블: 연·월 단위 데이터 → 24시간
 *  - 게임 서버(FastAPI): 1분
 * 탭이 숨겨져 있으면 쉬고, 다시 보이면 밀린 출처부터 즉시 받는다. */

export type LiveJobId = 'usgs' | 'gdacs' | 'gdelt' | 'reliefweb' | 'kev' | 'celestrak' | 'worldbank' | 'cables' | 'server';
export interface LiveJobDef { id: LiveJobId; ko: string; everyMs: number }
export const MIN = 60_000, HOUR = 3_600_000;
export const LIVE_JOBS: LiveJobDef[] = [
  { id: 'usgs', ko: 'USGS 지진', everyMs: 1 * MIN },
  { id: 'gdacs', ko: 'GDACS 재난', everyMs: 5 * MIN },
  { id: 'gdelt', ko: 'GDELT 보도', everyMs: 15 * MIN },
  { id: 'reliefweb', ko: 'ReliefWeb', everyMs: 30 * MIN },
  { id: 'kev', ko: 'CISA KEV', everyMs: 1 * HOUR },
  { id: 'celestrak', ko: 'CelesTrak', everyMs: 2 * HOUR },
  { id: 'worldbank', ko: 'World Bank', everyMs: 24 * HOUR },
  { id: 'cables', ko: '해저케이블', everyMs: 24 * HOUR },
  { id: 'server', ko: '게임 서버', everyMs: 1 * MIN },
];
export const MAX_BACKOFF = 6 * HOUR;

export interface JobState { nextAt: number; lastRun: number | null; lastOk: number | null; failures: number; running: boolean }
export type Schedule = Record<LiveJobId, JobState>;

export function newSchedule(now: number): Schedule {
  return Object.fromEntries(LIVE_JOBS.map((j) => [j.id, { nextAt: now, lastRun: null, lastOk: null, failures: 0, running: false }])) as Schedule;
}
/** 지금 실행해야 할 출처들 */
export function dueJobs(s: Schedule, now: number): LiveJobId[] {
  return LIVE_JOBS.filter((j) => !s[j.id].running && s[j.id].nextAt <= now).map((j) => j.id);
}
/** 실행 결과 반영. 실패하면 주기 × 2^실패횟수(최소 1분, 최대 6시간)로 늦춘다. 'skip'은 실패가 아닌 미적용(예: 서버 없음). */
export function markDone(s: Schedule, id: LiveJobId, ok: boolean | 'skip', now: number): void {
  const def = LIVE_JOBS.find((j) => j.id === id)!; const st = s[id];
  st.running = false; st.lastRun = now;
  if (ok === true) { st.failures = 0; st.lastOk = now; st.nextAt = now + def.everyMs; return; }
  if (ok === 'skip') { st.nextAt = now + Math.max(def.everyMs, 5 * MIN); return; }
  st.failures += 1;
  st.nextAt = now + Math.min(MAX_BACKOFF, Math.max(MIN, def.everyMs * 2 ** (st.failures - 1)));
}
/** 가장 빨리 돌아오는 출처(HUD 표시용) */
export function nextUp(s: Schedule): { id: LiveJobId; ko: string; at: number } | null {
  let best: { id: LiveJobId; ko: string; at: number } | null = null;
  for (const j of LIVE_JOBS) { const st = s[j.id]; if (st.running) continue; if (!best || st.nextAt < best.at) best = { id: j.id, ko: j.ko, at: st.nextAt }; }
  return best;
}
