import { useStore, visibleEvents } from '../../store';
import { CONFLICTS, CONFLICT_BY_ID, SNAPSHOT_DATE, STATUS_KO } from '../../data/conflicts';
import { CITIES } from '../../data/cities';
import { COUNTRY_BY_ISO2 } from '../../data/countries';
import { ORGS } from '../../data/orgs';
import { AGENT_ISO, POLICY_KO } from '../../engine/agents';
import { LAYER_KO, type LayerId, addLog, applyEffects } from '../../engine/game';
import { ModeTag, Section, Bar, Ext, Note, Empty, Kv, Sev } from '../components';
import { clamp } from '../../engine/util';

export function MapTab() {
  const layers = useStore((s) => s.layers), toggle = useStore((s) => s.toggleLayer);
  return (
    <div className="maplayers">
      <h3>레이어</h3>
      {(Object.keys(LAYER_KO) as LayerId[]).map((k) => <label key={k} className="chk"><input type="checkbox" checked={layers[k]} onChange={() => toggle(k)} /> {LAYER_KO[k]}</label>)}
      <h3>범례</h3>
      <ul className="legend">
        <li><i className="lg sphere" /> 실제 수집 사건(LIVE·CACHED) — 구</li><li><i className="lg octa" /> 기준 스냅샷(REFERENCE) — 팔면체</li><li><i className="lg ring" /> 가상 사건(SIM) — 고리</li>
        <li><i className="lg dash" /> 점선 = 개략도·가상 모델 값(케이블 회랑, 항로, 관계)</li><li><i className="lg solid" /> 실선 = 실제 데이터(TeleGeography 연결 시 케이블)</li>
        <li>색: <span className="sev sev-RED">RED</span><span className="sev sev-ORANGE">ORANGE</span><span className="sev sev-YELLOW">YELLOW</span><span className="sev sev-BLUE">BLUE</span><span className="sev sev-WHITE">WHITE</span></li>
      </ul>
      <Note>분쟁 구역은 광역 관측 범위입니다. 정밀 군사 표적이나 실시간 병력 위치는 표시하지 않습니다.</Note>
    </div>
  );
}
export function ConflictsTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, sel = useStore((s) => s.sel), select = useStore((s) => s.select);
  const c = CONFLICT_BY_ID[sel.conflictId || 'ru-ua'];
  const evs = g.events.filter((e) => e.scenarioId === c.id && e.dataMode !== 'SIM');
  return (
    <div className="tabpage two">
      <aside className="list">{CONFLICTS.map((x) => <button key={x.id} className={`li ${x.id === c.id ? 'on' : ''}`} onClick={() => select({ conflictId: x.id })}><b>{x.ko}</b><small>{STATUS_KO[x.status]} · {x.region}</small></button>)}</aside>
      <article>
        <h2>{c.ko}</h2><p className="sub">{c.statusKo} <ModeTag m="REFERENCE" title={`기준 스냅샷 ${SNAPSHOT_DATE}`} /> 기준일 {SNAPSHOT_DATE}</p>
        <p className="lead">{c.summary}</p>
        <div className="grid2"><Kv k="관련 국가·조직" v={c.parties.join(' · ')} /><Kv k="외교적 경과" v={c.diplomacy} /><Kv k="휴전·협상 상황" v={c.ceasefire} /><Kv k="국제 제재" v={c.sanctionsNote} /><Kv k="재건 수요" v={c.reconstruction} /><Kv k="경제적 파급 경로" v={c.econChannels.join(', ')} /></div>
        <Section title="사건 발생 시각(타임라인)"><ol className="tl">{c.timeline.map((t, i) => <li key={i}><code>{t.date}</code> {t.claim && <span className="claim">주장·발표</span>} {t.text} <small>{t.src.map((k) => c.sources[k]?.publisher).join(', ')}</small></li>)}</ol></Section>
        <Section title="민간인 피해·인도주의 공개 통계(공식 출처)">{c.humanitarianLinks.length ? <ul>{c.humanitarianLinks.map((h) => <li key={h.url}><Ext href={h.url}>{h.name}</Ext></li>)}</ul> : <Empty>해당 없음</Empty>}<Note>피해 수치는 게임에 하드코딩하지 않습니다. 위 기관의 최신 발표를 확인하세요(발표 기관을 밝힌 '주장'은 타임라인에 표시).</Note></Section>
        <Section title="정보 출처 및 신뢰도"><ul className="srcs">{c.sources.map((s) => <li key={s.url}><b>{s.reliability}</b> <Ext href={s.url}>{s.publisher}</Ext> — {s.title} <small>{s.date}{s.note ? ` · ${s.note}` : ''}</small></li>)}</ul></Section>
        <Section title="관측 도시"><div className="chips">{c.cities.map((id) => { const ct = CITIES.find((x) => x.id === id); return ct ? <button key={id} onClick={() => { select({ cityId: id, iso2: ct.cc }); useStore.getState().setTab('map'); }}>{ct.ko}</button> : null; })}</div></Section>
        <Section title="가상 분쟁 강도(SIM — 게임 계산용, 현실 평가 아님)" right={<ModeTag m="SIM" />}>
          <Bar label="현재 강도" value={(g.econ.intensity[c.id] ?? 0) * 100} />
          <label className="slider">강도 조정(시뮬레이션)<input type="range" min={0} max={100} value={Math.round((g.econ.intensity[c.id] ?? 0) * 100)} onChange={(e) => { g.econ.intensity[c.id] = +e.target.value / 100; addLog(g, 'decision', `[SIM] ${c.ko} 가상 강도 ${e.target.value}%`); useStore.getState().bump(); }} /></label>
        </Section>
        <Section title={`수집 사건(실제·기준) ${evs.length}건`}>{evs.slice(0, 15).map((e) => <div key={e.id} className="row click" onClick={() => select({ eventId: e.id, conflictId: c.id })}><Sev s={e.severity} /><ModeTag m={e.dataMode} /> {e.title}</div>)}</Section>
      </article>
    </div>
  );
}
export function DiplomacyTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, sel = useStore((s) => s.sel), select = useStore((s) => s.select);
  const focus = sel.iso2 && g.agents.agents[sel.iso2] ? sel.iso2 : 'KR';
  const rel = g.agents.rel[focus];
  return (
    <div className="tabpage">
      <h2>외교 관계 · 국가별 AI 에이전트 <ModeTag m="SIM" /></h2>
      <Note>국가 에이전트와 관계 수치는 모두 가상 모델링 결과입니다. 실제 정부의 의도를 알고 있는 것처럼 해석하지 마세요.</Note>
      <div className="chips">{AGENT_ISO.map((i) => <button key={i} className={i === focus ? 'on' : ''} onClick={() => select({ iso2: i })}>{COUNTRY_BY_ISO2[i]?.ko ?? i}</button>)}</div>
      <div className="grid2">
        <Section title={`${COUNTRY_BY_ISO2[focus]?.ko}(모델)과의 관계`}>{Object.entries(rel).filter(([k]) => k !== focus).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="bar"><span className="bar-l">{COUNTRY_BY_ISO2[k]?.ko ?? k}</span><span className="bar-t div"><i style={{ left: v >= 0 ? '50%' : `${50 + v / 2}%`, width: `${Math.abs(v) / 2}%`, background: v >= 0 ? 'var(--sea)' : 'var(--o)' }} /><em /></span><span className="bar-v">{v.toFixed(0)}</span></div>)}</Section>
        <Section title="에이전트 상태·최근 결정">{(() => { const a = g.agents.agents[focus]; return <><Kv k="경제력" v={a.power.toFixed(0)} /><Kv k="에너지 안보" v={a.energySecurity.toFixed(0)} /><Kv k="기술 경쟁력" v={a.tech.toFixed(0)} /><Kv k="인프라 복원력" v={a.resilience.toFixed(0)} /><Kv k="국내 안정성" v={(g.econ.countries[focus]?.stability ?? a.domestic).toFixed(0)} /><Kv k="위험 감수 성향" v={a.risk.toFixed(1)} /><Kv k="국제적 신뢰도" v={a.credibility.toFixed(0)} /><Kv k="정책 목표 가중치" v={Object.entries(a.goals).map(([k, v]) => `${k} ${v}`).join(' · ')} />{a.last ? <Note>최근(가상): {POLICY_KO[a.last.policy]}{a.last.target ? ` → ${COUNTRY_BY_ISO2[a.last.target]?.ko}` : ''} — {a.last.why}</Note> : <Note>아직 결정 없음(주 1회 결정 — 시간을 진행하세요).</Note>}</>; })()}</Section>
      </div>
      <Section title="국제기구·협력체(회원국·의사결정 구조, REFERENCE)">
        <div className="orgs">{ORGS.map((o) => <details key={o.id}><summary><b>{o.ko}</b> {o.en} · {o.count ?? '목록 참조'}{o.members?.includes(focus) && <span className="mem"> 회원</span>}</summary><p>{o.decision}</p><p>권한: {o.powers.join(', ')}</p>{o.notes && <Note>{o.notes}</Note>}{o.members && <p className="small">{o.members.map((m) => COUNTRY_BY_ISO2[m]?.ko ?? m).join(', ')}</p>}{o.partners && <p className="small">파트너국: {o.partners.join(', ')}</p>}<small>기준일 {o.asOf} · <Ext href={o.url}>공식 자료</Ext></small></details>)}</div>
      </Section>
      <Section title="가상 외교 결정(국제기구 무대)">
        <div className="btnrow wrap">{[['UN 안보리 긴급회의 소집 요청', { cooperation: 2, deescalation: 2 }, 20], ['국제 공동조사단 제안', { cooperation: 3, accuracy: 1 }, 15], ['휴전 중재 지원', { deescalation: 3 }, 30], ['인도주의 회랑 협상 지원', { humanitarian: 3, civilian: 2 }, 25], ['다자 경제지원 패키지', { economy: 1, reconstruction: 2, fiscal: -1 }, 40]].map(([k, eff, cost]) => <button key={k as string} onClick={() => { if (g.budget < (cost as number)) return useStore.getState().notify('예산 부족'); g.budget -= cost as number; applyEffects(g, eff as Record<string, number>, `[가상 외교] ${k}`); useStore.getState().bump(); }}>{k as string}<small> · {cost as number}</small></button>)}</div>
      </Section>
    </div>
  );
}
export function HumanitarianTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const select = useStore((s) => s.select);
  const hum = visibleEvents(g, { sev: [], cat: 'humanitarian', mode: 'all', q: '' });
  return (
    <div className="tabpage">
      <h2>인도주의 상황</h2>
      <div className="cards">{CONFLICTS.filter((c) => c.humanitarianLinks.length).map((c) => { const worst = Math.min(...c.countries.map((i) => g.econ.countries[i]?.stability ?? 60)); return <div key={c.id} className="card"><h4>{c.ko}</h4><Bar label="가상 위기 수준" value={clamp(100 - worst, 0, 100)} tone="var(--o)" /><ul>{c.humanitarianLinks.map((h) => <li key={h.url}><Ext href={h.url}>{h.name}</Ext></li>)}</ul></div>; })}</div>
      <Note>위기 수준 막대는 국가 안정도(SIM)에서 유도한 게임 값입니다. 난민·국내실향민 수치는 UNHCR/OCHA 공식 통계(서버 연동 시 UNHCR API)로만 표시합니다.</Note>
      <Section title={`인도주의 관련 수집 사건 ${hum.length}건`}>{hum.slice(0, 25).map((e) => <div key={e.id} className="row click" onClick={() => select({ eventId: e.id })}><Sev s={e.severity} /><ModeTag m={e.dataMode} /> {e.title}</div>)}{!hum.length && <Empty>ReliefWeb(appname 필요)·서버 연동 시 수집됩니다.</Empty>}</Section>
    </div>
  );
}
export function ReconTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!;
  const s = g.econ.sectors;
  return (
    <div className="tabpage">
      <h2>재건경제 <ModeTag m="SIM" /></h2>
      <Note>재건 수요는 '휴전·종전'이라는 조건이 충족될 때 발생하는 조건부 시나리오로만 모델링합니다. 실제 재건 비용은 World Bank·UN 공동 평가(RDNA 등) 공식 발표를 참조하세요.</Note>
      <div className="cards">{CONFLICTS.filter((c) => ['ru-ua', 'il-ps', 'sudan', 'me-escalation'].includes(c.id)).map((c) => { const I = g.econ.intensity[c.id] ?? 0; const cond = I < 0.3; return <div key={c.id} className="card"><h4>{c.ko}</h4><Kv k="가상 강도" v={`${Math.round(I * 100)}%`} mode="SIM" /><Kv k="재건 국면 조건(강도<30%)" v={cond ? '충족 — 재건 수요 발생(가상)' : '미충족'} /><Bar label="건설 수요 지수(가상)" value={cond ? 60 + (0.3 - I) * 100 : 10} /><Note>{c.reconstruction}</Note></div>; })}</div>
      {s && <Section title="산업 파급(건설·자재)"><Bar label="건설업 산출 변화" value={s.outputPct[7]} max={10} unit="%" /><Bar label="건설업 가격 변화" value={s.pricePct[7]} max={10} unit="%" /></Section>}
      <Kv k="장기 재건 평가 지표" v={g.metrics.reconstruction} />
    </div>
  );
}
