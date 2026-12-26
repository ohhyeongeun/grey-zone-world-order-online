import { lazy, Suspense, useEffect } from 'react';
import { useStore, TABS, type TabId } from './store';
import Globe from './globe/Globe';
import { Hud, TabBar, Feed, Detail, Dock } from './ui/Panels';
import { MapTab, ConflictsTab, DiplomacyTab, HumanitarianTab, ReconTab } from './ui/tabs/WorldTabs';
import { EconomyTab, MarketsTab, SupplyTab, EnergyTab } from './ui/tabs/EconTabs';
import { DefenseTab } from './ui/tabs/DefenseTab';
import { IntelTab, ReportsTab, SimTab, DbTab } from './ui/tabs/OpsTabs';
import { StartScreen, Modals, DecisionCard } from './ui/Overlays';
const OnlinePanel = lazy(() => import('./online/OnlinePanel'));

const PAGES: Record<Exclude<TabId, 'map'>, () => JSX.Element> = {
  conflicts: ConflictsTab, intel: IntelTab, economy: EconomyTab, defense: DefenseTab, markets: MarketsTab, supply: SupplyTab, energy: EnergyTab,
  diplomacy: DiplomacyTab, humanitarian: HumanitarianTab, recon: ReconTab, reports: ReportsTab, sim: SimTab, db: DbTab, online: () => <Suspense fallback={<p className="empty">불러오는 중…</p>}><OnlinePanel /></Suspense>,
};
export default function App() {
  const game = useStore((s) => s.game), tab = useStore((s) => s.tab), toast = useStore((s) => s.toast), pane = useStore((s) => s.mobilePane), setPane = useStore((s) => s.setMobilePane);
  useEffect(() => {
    let last = performance.now();
    const i = setInterval(() => { const n = performance.now(); useStore.getState().realtimeTick(n - last); last = n; }, 1000);
    // 실시간 수집: 10초마다 '때가 된' 출처만 받는다(출처별 주기는 adapters/live.ts)
    const live = setInterval(() => { void useStore.getState().liveTick(); }, 10_000);
    const vis = () => { if (!document.hidden) void useStore.getState().liveTick(); };
    document.addEventListener('visibilitychange', vis);
    window.addEventListener('online', vis);
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      const s = useStore.getState(); if (!s.game) return;
      if (e.key === 'Escape') { if (s.modal && s.modal.kind !== 'outcome') s.setModal(null); }
      else if (e.key === ' ') { e.preventDefault(); s.setSpeed(s.speed === 0 ? 1 : 0); }
      else if (/^[1-9]$/.test(e.key)) s.setTab(TABS[+e.key - 1].id);
    };
    window.addEventListener('keydown', key);
    return () => { clearInterval(i); clearInterval(live); window.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', vis); window.removeEventListener('online', vis); };
  }, []);
  if (!game) return <><StartScreen />{toast && <div className="toast" role="status">{toast}</div>}</>;
  const Page = tab === 'map' ? null : PAGES[tab];
  return (
    <div className={`app pane-${pane}`}>
      <Hud />
      <TabBar />
      <aside className="col-feed"><Feed /></aside>
      <main className="col-main">
        <Globe visible={tab === 'map'} />
        {tab === 'map' ? <div className="map-ov"><MapTab /></div> : Page && <div className="page"><Page /></div>}
        <DecisionCard />
      </main>
      <aside className="col-detail"><Detail /></aside>
      <section className="col-dock"><Dock /></section>
      <nav className="mnav" aria-label="화면 전환">{([['globe', '지도·탭'], ['feed', '피드'], ['detail', '상세'], ['dock', '터미널']] as const).map(([k, l]) => <button key={k} className={pane === k ? 'on' : ''} onClick={() => setPane(k)}>{l}</button>)}</nav>
      <Modals />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
