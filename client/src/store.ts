import { create } from 'zustand';
import type { Category, IntelEvent, Mode, RoleId, Severity } from './types';
import { initGame, advance, ingest, setAdapterStatus, addLog, serialize, deserialize, type GameState, type LayerId, type SandboxConfig, recomputeMetrics } from './engine/game';
import * as A from './adapters/sources';
import { WB_INDICATORS } from './adapters/sources';
import { newSchedule, dueJobs, markDone, LIVE_JOBS, type LiveJobId, type Schedule } from './adapters/live';
import { COUNTRY_BY_ISO3 } from './data/countries';

export type TabId = 'map' | 'conflicts' | 'intel' | 'economy' | 'defense' | 'markets' | 'supply' | 'energy' | 'diplomacy' | 'humanitarian' | 'recon' | 'reports' | 'sim' | 'db' | 'online';
export const TABS: { id: TabId; en: string; ko: string }[] = [
  { id: 'map', en: 'GLOBAL MAP', ko: '세계 상황 지도' }, { id: 'conflicts', en: 'CONFLICTS', ko: '국제 분쟁' }, { id: 'intel', en: 'INTELLIGENCE', ko: '공개정보 분석' },
  { id: 'economy', en: 'ECONOMY', ko: '국가경제' }, { id: 'defense', en: 'DEFENSE INDUSTRY', ko: '방위산업' }, { id: 'markets', en: 'MARKETS', ko: '금융시장' },
  { id: 'supply', en: 'SUPPLY CHAIN', ko: '공급망' }, { id: 'energy', en: 'ENERGY', ko: '에너지' }, { id: 'diplomacy', en: 'DIPLOMACY', ko: '외교' },
  { id: 'humanitarian', en: 'HUMANITARIAN', ko: '인도주의' }, { id: 'recon', en: 'RECONSTRUCTION', ko: '재건경제' }, { id: 'reports', en: 'REPORTS', ko: '분석보고서' },
  { id: 'sim', en: 'SIMULATION', ko: '가상 시나리오' }, { id: 'db', en: 'DATABASE', ko: '원본 데이터' }, { id: 'online', en: 'ONLINE', ko: '온라인 월드' },
];
export interface Selection { eventId?: string; iso2?: string; cityId?: string; conflictId?: string; companyId?: string; chokeId?: string }
export type Speed = 0 | 1 | 3600;
export interface Modal { kind: 'export' | 'help' | 'save' | 'outcome' | 'decision'; payload?: unknown }
interface Store {
  game: GameState | null; v: number; tab: TabId; sel: Selection; speed: Speed;
  layers: Record<LayerId, boolean>; timeline: { on: boolean; t: number };
  filter: { sev: Severity[]; cat: Category | 'all'; mode: 'all' | 'real' | 'sim'; q: string };
  tle: A.TleRec[] | null; cableLines: [number, number][][] | null; server: boolean; modal: Modal | null; toast: string | null; mobilePane: 'globe' | 'feed' | 'detail' | 'dock';
  bump: () => void; newGame: (mode: Mode, role: RoleId, opts?: { replayId?: string; sandbox?: SandboxConfig }) => void;
  setTab: (t: TabId) => void; select: (s: Selection) => void; toggleLayer: (l: LayerId) => void; setSpeed: (s: Speed) => void;
  step: (hours: number) => void; realtimeTick: (ms: number) => void; refreshLive: () => Promise<void>;
  /** 실시간 수집 상태: 출처별 다음 수집 시각, 처음 본 시각(새 사건 표시용) */
  live: { schedule: Schedule; firstSeen: Record<string, number>; paused: boolean; lastNew: number };
  liveTick: () => Promise<void>; runLive: (ids: LiveJobId[]) => Promise<void>; setLivePaused: (p: boolean) => void;
  setFilter: (f: Partial<Store['filter']>) => void; setModal: (m: Modal | null) => void; notify: (s: string) => void;
  saveLocal: (slot: string) => boolean; loadLocal: (slot: string) => boolean; importSave: (json: string) => void; setTimeline: (t: Partial<Store['timeline']>) => void;
  setMobilePane: (p: Store['mobilePane']) => void;
}
const DEFAULT_LAYERS: Record<LayerId, boolean> = { borders: true, cities: true, conflicts: true, cables: true, satellites: true, internet: true, disasters: true, events: true, sanctions: false, logistics: true, energy: false, finance: false, diplomacy: false, humanitarian: false, reliability: false, chokepoints: true, nodes: false };
const LS = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); return true; } catch { return false; } } };

export const useStore = create<Store>((set, get) => ({
  game: null, v: 0, tab: 'map', sel: {}, speed: 1, layers: DEFAULT_LAYERS, timeline: { on: false, t: Date.now() },
  filter: { sev: [], cat: 'all', mode: 'all', q: '' }, tle: null, cableLines: null, server: false, modal: null, toast: null, mobilePane: 'globe',
  live: { schedule: newSchedule(Date.now()), firstSeen: {}, paused: false, lastNew: 0 },
  bump: () => set({ v: get().v + 1 }),
  newGame: (mode, role, opts = {}) => {
    const g = initGame(mode, role, { replayId: opts.replayId, sandbox: opts.sandbox });
    try { const s = LS.get('gz.settings'); if (s) Object.assign(g.settings, JSON.parse(s)); } catch { /* 설정 손상 무시 */ }
    g.adapters.kev = A.kevCached().status; ingest(g, A.kevCached().events.slice(0, mode === 'LIVE' ? 40 : 0));
    for (const s of A.SERVER_ONLY) g.adapters[s.id] = { id: s.id, name: s.name, cadence: s.cadence, mode: 'FAILED', needsKey: s.needsKey, viaServer: true, note: '서버(FastAPI) 연결 시 수집 — 데모 단독 실행에서는 미연동' };
    set({ game: g, v: get().v + 1, sel: {}, speed: mode === 'LIVE' ? 1 : 0, layers: { ...DEFAULT_LAYERS, nodes: mode === 'CAMPAIGN', conflicts: mode !== 'REPLAY', satellites: mode !== 'REPLAY' }, timeline: { on: false, t: g.simTime } });
    set({ live: { schedule: newSchedule(Date.now()), firstSeen: Object.fromEntries(g.events.map((e) => [e.id, 0])), paused: false, lastNew: 0 }, tle: null, cableLines: null });
    if (mode === 'LIVE' && g.settings.autoLive) void get().liveTick();
  },
  setTab: (tab) => set({ tab }),
  select: (s) => set({ sel: s, v: get().v + 1 }),
  toggleLayer: (l) => set({ layers: { ...get().layers, [l]: !get().layers[l] } }),
  setSpeed: (speed) => set({ speed }),
  step: (hours) => { const g = get().game; if (!g) return; advance(g, hours); set({ v: get().v + 1 }); if (g.outcome && !get().modal) set({ modal: { kind: 'outcome' } }); },
  realtimeTick: (ms) => {
    const g = get().game; if (!g || get().speed === 0 || get().modal) return;
    if (g.campaign?.pending || g.replay?.pending) return;
    const add = ms * get().speed;
    g.hourAcc += add;
    if (g.hourAcc >= 3.6e6) { const h = Math.floor(g.hourAcc / 3.6e6); g.hourAcc -= h * 3.6e6; advance(g, h); if (g.outcome && g.outcome.kind !== 'review') set({ modal: { kind: 'outcome' } }); }
    set({ v: get().v + 1 });
  },
  refreshLive: async () => { const sch = get().live.schedule; for (const j of LIVE_JOBS) if (!sch[j.id].running) sch[j.id].nextAt = 0; await get().liveTick(); },
  setLivePaused: (paused) => set({ live: { ...get().live, paused } }),
  liveTick: async () => {
    const g = get().game; const L = get().live;
    if (!g || g.mode !== 'LIVE' || !g.settings.autoLive || L.paused) return;
    if (typeof document !== 'undefined' && document.hidden) return; // 탭이 안 보이면 쉼 — 돌아오면 밀린 것부터
    const due = dueJobs(L.schedule, Date.now());
    if (due.length) await get().runLive(due);
  },
  runLive: async (ids) => {
    const g0 = get().game; if (!g0) return;
    const sch = get().live.schedule; ids.forEach((id) => { sch[id].running = true; });
    const before = new Set(g0.events.map((e) => e.id));
    const warm = ids.filter((id) => sch[id].lastOk !== null); // 이미 한 번 성공한 출처의 새 항목만 '새 사건'
    const run = async (id: LiveJobId): Promise<boolean | 'skip'> => {
      const g = get().game; if (!g || g !== g0) return 'skip';
      if (id === 'server') {
        const server = await A.detectServer(); if (server !== get().server) set({ server });
        if (!server) return 'skip';
        try {
          const r = await A.serverIntel();
          r.statuses.forEach((s) => setAdapterStatus(g, s)); ingest(g, r.events);
          if (r.markets?.series) for (const s of r.markets.series as { id: string; value: number; asOf: string; source: string }[]) { const m = g.econ.markets.find((x) => x.id === s.id); if (m && Number.isFinite(s.value)) { m.value = s.value; m.mode = 'LIVE'; m.asOf = s.asOf; m.source = s.source; } }
          return true;
        } catch (e) { addLog(g, 'error', `서버 연결 실패: ${String(e)}`, 'FAILED'); return false; }
      }
      const first = sch[id].lastOk === null;
      const r = await (id === 'usgs' ? A.usgs(first ? '4.5_week' : '4.5_day') : id === 'gdacs' ? A.gdacs() : id === 'gdelt' ? A.gdelt()
        : id === 'reliefweb' ? A.reliefweb({ reliefwebAppname: g.settings.reliefwebAppname, now: Date.now() })
        : id === 'kev' ? A.kevLive() : id === 'celestrak' ? A.celestrak() : id === 'worldbank' ? A.worldbank() : A.cables());
      if (get().game !== g) return 'skip';
      if (r.status.id === 'kev' && r.status.mode !== 'LIVE') { if (g.adapters.kev?.mode !== 'LIVE') g.adapters.kev = { ...A.kevCached().status, error: r.status.error, note: `${A.kevCached().status.note} · 실시간 갱신 실패: ${r.status.mode}` }; return false; }
      if (id === 'reliefweb' && !g.settings.reliefwebAppname) { setAdapterStatus(g, r.status); return 'skip'; }
      const prev = g.adapters[r.status.id];
      if (r.status.mode !== 'LIVE' && prev?.lastOk) r.status.lastOk = prev.lastOk; // 마지막 성공 시각 유지
      setAdapterStatus(g, r.status); if (r.events.length) ingest(g, r.events);
      if (id === 'celestrak' && r.extra) set({ tle: r.extra as A.TleRec[] });
      if (id === 'cables' && r.extra) set({ cableLines: r.extra as [number, number][][] });
      if (id === 'worldbank' && r.extra) applyWorldBank(g, r.extra as Record<string, Record<string, { value: number; year: string }>>);
      return r.status.mode === 'LIVE' ? true : r.status.mode === 'BLOCKED' ? 'skip' : false;
    };
    const res = await Promise.all(ids.map(async (id) => { let ok: boolean | 'skip' = false; try { ok = await run(id); } catch { ok = false; } markDone(sch, id, ok, Date.now()); return [id, ok] as const; }));
    const g = get().game; if (!g || g !== g0) return;
    // 새로 들어온 사건 표시·알림 (첫 수집분은 '새 사건'으로 치지 않음)
    const now = Date.now(); const fs = { ...get().live.firstSeen }; const fresh: IntelEvent[] = [];
    const isWarm = (eid: string) => warm.includes('server') || warm.some((id) => eid.startsWith(`${id === 'reliefweb' ? 'rw' : id}-`));
    for (const e of g.events) if (!(e.id in fs)) { if (!before.has(e.id) && isWarm(e.id)) { fs[e.id] = now; fresh.push(e); } else fs[e.id] = 0; }
    const okN = res.filter(([, ok]) => ok === true).length, failN = res.filter(([, ok]) => ok === false).length;
    if (okN || failN) addLog(g, 'system', `실시간 수집: ${res.map(([id, ok]) => `${id} ${ok === true ? '성공' : ok === 'skip' ? '건너뜀' : '실패'}`).join(', ')}${fresh.length ? ` · 새 사건 ${fresh.length}건` : ''}`, okN ? 'LIVE' : 'FAILED');
    set({ live: { ...get().live, firstSeen: fs, lastNew: fresh.length ? now : get().live.lastNew } });
    const alert = fresh.filter((e) => e.dataMode === 'LIVE' && (e.severity === 'RED' || e.severity === 'ORANGE'));
    if (alert.length) get().notify(`새 ${alert[0].severity} 경보: ${alert[0].title.slice(0, 60)}${alert.length > 1 ? ` 외 ${alert.length - 1}건` : ''}`);
    recomputeMetrics(g); set({ v: get().v + 1 });
  },
  setFilter: (f) => set({ filter: { ...get().filter, ...f } }),
  setModal: (modal) => set({ modal }),
  notify: (toast) => { set({ toast }); setTimeout(() => { if (get().toast === toast) set({ toast: null }); }, 3500); },
  saveLocal: (slot) => { const g = get().game; if (!g) return false; const ok = LS.set(`gz.save.${slot}`, serialize(g)); LS.set('gz.settings', JSON.stringify(g.settings)); get().notify(ok ? `저장 완료(슬롯 ${slot})` : '이 브라우저에서는 저장소를 쓸 수 없습니다 — 내보내기(복사)를 사용하세요'); return ok; },
  loadLocal: (slot) => { const s = LS.get(`gz.save.${slot}`); if (!s) { get().notify('저장 데이터 없음'); return false; } try { set({ game: deserialize(s), v: get().v + 1, sel: {}, speed: 0 }); get().notify(`불러오기 완료(슬롯 ${slot})`); return true; } catch (e) { get().notify(String(e)); return false; } },
  importSave: (json) => { try { set({ game: deserialize(json), v: get().v + 1, sel: {}, speed: 0 }); get().notify('가져오기 완료'); } catch (e) { get().notify(`가져오기 실패: ${String(e)}`); } },
  setTimeline: (t) => set({ timeline: { ...get().timeline, ...t } }),
  setMobilePane: (mobilePane) => set({ mobilePane }),
}));
function applyWorldBank(g: GameState, data: Record<string, Record<string, { value: number; year: string }>>) {
  let n = 0;
  for (const [iso3, fields] of Object.entries(data)) {
    const c = COUNTRY_BY_ISO3[iso3]; if (!c) continue; const ce = g.econ.countries[c.iso2]; if (!ce) continue;
    for (const [f, v] of Object.entries(fields)) {
      const val = f === 'gdp' || f === 'reserves' ? v.value / 1e9 : v.value;
      ce.live[f] = { value: val, year: v.year, source: 'World Bank' }; n++;
      if (f in ce.base) (ce.base as Record<string, number | null>)[f] = val;
      if (f in ce) (ce as unknown as Record<string, number | null>)[f] = val;
    }
  }
  addLog(g, 'system', `World Bank 실제 지표 ${n}개로 경제 모델 기준값 교체(항목별 연도 표시)`, 'LIVE');
}
export function visibleEvents(g: GameState, f: Store['filter'], timeline?: { on: boolean; t: number }): IntelEvent[] {
  return g.events.filter((e) => {
    if (g.replay && e.availableAt && new Date(e.availableAt).getTime() > g.simTime) return false;
    if (!g.showSim && e.dataMode === 'SIM') return false;
    if (f.mode === 'real' && e.dataMode === 'SIM') return false;
    if (f.mode === 'sim' && e.dataMode !== 'SIM') return false;
    if (f.cat !== 'all' && e.category !== f.cat) return false;
    if (f.sev.length && (!e.severity || !f.sev.includes(e.severity))) return false;
    if (f.q && !e.title.toLowerCase().includes(f.q.toLowerCase())) return false;
    if (timeline?.on) { const t = new Date(e.occurredAt || e.publishedAt || e.collectedAt).getTime(); if (t > timeline.t) return false; }
    return true;
  });
}
export { WB_INDICATORS };
