import { describe, it, expect } from 'vitest';
import { newSchedule, dueJobs, markDone, nextUp, LIVE_JOBS, MIN, HOUR, MAX_BACKOFF } from '../src/adapters/live';
import { hashStr } from '../src/adapters/sources';

describe('실시간 수집 스케줄러', () => {
  const t0 = Date.UTC(2026, 11, 27, 0, 0, 0);
  it('처음에는 모든 출처가 즉시 수집 대상이고, 실행 중인 출처는 다시 고르지 않는다', () => {
    const s = newSchedule(t0);
    expect(dueJobs(s, t0).sort()).toEqual(LIVE_JOBS.map((j) => j.id).sort());
    s.usgs.running = true;
    expect(dueJobs(s, t0)).not.toContain('usgs');
  });
  it('성공하면 출처별 주기(USGS 1분, GDACS 5분, CelesTrak 2시간)를 지킨다', () => {
    const s = newSchedule(t0);
    markDone(s, 'usgs', true, t0); markDone(s, 'gdacs', true, t0); markDone(s, 'celestrak', true, t0);
    expect(s.usgs.nextAt - t0).toBe(1 * MIN);
    expect(s.gdacs.nextAt - t0).toBe(5 * MIN);
    expect(s.celestrak.nextAt - t0).toBe(2 * HOUR);
    expect(dueJobs(s, t0 + 59_000)).not.toContain('usgs');
    expect(dueJobs(s, t0 + 60_000)).toContain('usgs');
    expect(dueJobs(s, t0 + 60_000)).not.toContain('gdacs');
  });
  it('실패하면 간격을 두 배씩 늘리되 6시간을 넘지 않고, 성공하면 원래 주기로 돌아온다', () => {
    const s = newSchedule(t0);
    const gaps: number[] = [];
    for (let i = 0; i < 10; i++) { markDone(s, 'gdelt', false, t0); gaps.push(s.gdelt.nextAt - t0); }
    expect(gaps.slice(0, 3)).toEqual([15 * MIN, 30 * MIN, 60 * MIN]);
    expect(Math.max(...gaps)).toBe(MAX_BACKOFF);
    expect(s.gdelt.failures).toBe(10);
    markDone(s, 'gdelt', true, t0);
    expect(s.gdelt.failures).toBe(0);
    expect(s.gdelt.nextAt - t0).toBe(15 * MIN);
  });
  it('USGS처럼 짧은 주기도 실패 시 최소 1분 간격, 건너뜀(서버 없음)은 실패로 세지 않는다', () => {
    const s = newSchedule(t0);
    markDone(s, 'usgs', false, t0); expect(s.usgs.nextAt - t0).toBe(MIN);
    markDone(s, 'server', 'skip', t0); expect(s.server.failures).toBe(0); expect(s.server.nextAt - t0).toBe(5 * MIN);
  });
  it('nextUp은 가장 먼저 돌아오는 출처를 알려 준다', () => {
    const s = newSchedule(t0);
    for (const j of LIVE_JOBS) markDone(s, j.id, true, t0);
    expect(nextUp(s)?.at).toBe(t0 + MIN);
    expect(['usgs', 'server']).toContain(nextUp(s)?.id);
  });
  it('GDELT 기사 id는 다시 수집해도 같다(중복 누적 방지)', () => {
    expect(hashStr('https://example.org/a')).toBe(hashStr('https://example.org/a'));
    expect(hashStr('https://example.org/a')).not.toBe(hashStr('https://example.org/b'));
  });
});
