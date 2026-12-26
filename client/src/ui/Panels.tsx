import { useEffect, useState } from 'react';
import { useStore, visibleEvents, TABS } from '../store';
import { hud, compositeScore, assignTask, startMission, runMissionStep, addLog, usePolicy, POLICY_TOOLS, LAYER_KO, deptAction } from '../engine/game';
import { ROLE_BY_ID, SCORE_KEYS, SCORE_KO } from '../data/roles';
import { CATEGORY_KO, SEVERITY_KO, SEVERITY_ORDER, type Category, type IntelEvent, type Severity } from '../types';
import { COUNTRY_BY_ISO2 } from '../data/countries';
import { CITIES } from '../data/cities';
import { CONFLICT_BY_ID } from '../data/conflicts';
import { CHOKEPOINTS } from '../data/geo_static';
import { independentClusters, CONFIDENCE_FORMULA } from '../engine/fusion';
import { assessEvent } from '../engine/analysts';
import { MISSION_TEMPLATES, stepReady } from '../engine/missions';
import { nextUp } from '../adapters/live';
import { TASK_KO, type TaskType, DEPT_KO } from '../engine/departments';
import { buildReport } from '../engine/reports';
import { ModeTag, Sev, Section, Kv, Bar, Spark, Empty, Ext, Note } from './components';
import { fmtUTC, fmtLocal, ago, fmtNum } from '../engine/util';

const SPEED_KO: Record<number, string> = { 0: '일시정지', 1: '실시간', 3600: '1초=1시간' };
export function Hud() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const speed = useStore((s) => s.speed); const setSpeed = useStore((s) => s.setSpeed); const step = useStore((s) => s.step); const setModal = useStore((s) => s.setModal); const server = useStore((s) => s.server);
  const h = hud(g); const t = g.simTime + g.hourAcc; const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const lvl = (x: number, inv = false) => { const y = inv ? 100 - x : x; return y >= 70 ? 'good' : y >= 45 ? 'mid' : 'bad'; };
  return (
    <header className="hud">
      <div className="brand"><b>GREY ZONE</b><span>{g.mode === 'LIVE' ? 'LIVE INTELLIGENCE' : g.mode === 'CAMPAIGN' ? 'CAMPAIGN' : g.mode === 'REPLAY' ? 'CRISIS REPLAY' : 'SANDBOX'} · {ROLE_BY_ID[g.role].ko}</span></div>
      <div className="hud-m">
        <div className={`m ${g.budget < 0 ? 'bad' : ''}`}><small>작전 예산</small><b>{fmtNum(h.budget, 0)}<i>억</i></b></div>
        <div className={`m ${lvl(h.intelReliability)}`} title="실제(비SIM) 사건 평균 신뢰도"><small>정보 신뢰도</small><b>{h.intelReliability}</b></div>
        <div className={`m ${lvl(h.globalTension, true)}`} title="GPR(SIM 모델)"><small>글로벌 긴장도</small><b>{h.globalTension}</b></div>
        <div className={`m ${lvl(h.socialStability)}`} title="한국 사회 안정도(SIM)"><small>사회 안정도</small><b>{h.socialStability}</b></div>
        <div className={`m ${lvl(h.economicStability)}`}><small>경제 안정도</small><b>{h.economicStability}</b></div>
        <div className={`m ${lvl(h.infraResilience)}`}><small>인프라 복원력</small><b>{h.infraResilience}</b></div>
        <div className={`m ${lvl(h.diplomaticCredibility)}`}><small>외교적 신뢰도</small><b>{h.diplomaticCredibility}</b></div>
        <button className="m link" onClick={() => useStore.getState().setTab('db')} title="출처별 연결 상태(DATABASE 탭)"><small>데이터 연결</small><b><span className="dot live" />{h.live} <span className="dot cache" />{h.cached} <span className="dot fail" />{h.failed}{server && <em> · 서버</em>}</b></button>
        <div className="m clock"><small>UTC · 현지</small><b>{fmtUTC(now).slice(11)} · {fmtLocal(now).slice(11)}</b>{Math.abs(t - now) > 90e3 && <small className="simt" title="시뮬레이션 시각(현실과 다름)">SIM {fmtUTC(t)}</small>}</div>
      </div>
      <div className="hud-t">
        {[0, 1, 3600].map((s) => <button key={s} className={speed === s ? 'on' : ''} onClick={() => setSpeed(s as 0 | 1 | 3600)}>{SPEED_KO[s]}</button>)}
        {[[1, '+1시간'], [24, '+1일'], [168, '+1주'], [720, '+1개월'], [8760, '+1년']].map(([hh, l]) => <button key={l} onClick={() => step(hh as number)}>{l}</button>)}
        <button onClick={() => setModal({ kind: 'save' })}>저장·불러오기</button>
        <button onClick={() => setModal({ kind: 'help' })} aria-label="도움말">?</button>
        {g.mode === 'LIVE' && <LiveBadge />}
        <span className="score" title="역할별 가중 종합 평가">평가 {compositeScore(g)}</span>
      </div>
    </header>
  );
}
export function TabBar() {
  const tab = useStore((s) => s.tab), setTab = useStore((s) => s.setTab);
  return <nav className="tabs scroll" aria-label="상황실 탭">{TABS.map((t) => <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} title={t.ko}>{t.en}</button>)}</nav>;
}
export function Feed() {
  const firstSeen = useStore((st) => st.live.firstSeen); const isNew = (id: string) => (firstSeen[id] ?? 0) > Date.now() - 15 * 60_000;
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const f = useStore((s) => s.filter), setFilter = useStore((s) => s.setFilter), sel = useStore((s) => s.sel), select = useStore((s) => s.select), timeline = useStore((s) => s.timeline);
  const evs = visibleEvents(g, f, timeline);
  const counts = Object.fromEntries(SEVERITY_ORDER.map((s) => [s, evs.filter((e) => e.severity === s).length]));
  const sorted = [...evs].sort((a, b) => SEVERITY_ORDER.indexOf(b.severity || 'WHITE') - SEVERITY_ORDER.indexOf(a.severity || 'WHITE') || (b.publishedAt || b.collectedAt).localeCompare(a.publishedAt || a.collectedAt)).slice(0, 250);
  return (
    <div className="feed">
      <div className="feed-h"><h2>사건·경보 피드</h2><span>{evs.length}건</span></div>
      <div className="sevrow">{[...SEVERITY_ORDER].reverse().map((s) => <button key={s} className={`sevf sev-${s} ${f.sev.includes(s) ? 'on' : ''}`} onClick={() => setFilter({ sev: f.sev.includes(s) ? f.sev.filter((x) => x !== s) : [...f.sev, s] })} title={SEVERITY_KO[s]}>{s} {counts[s]}</button>)}</div>
      <div className="frow">
        <select value={f.mode} onChange={(e) => setFilter({ mode: e.target.value as 'all' })} aria-label="데이터 구분"><option value="all">실제+가상</option><option value="real">실제만</option><option value="sim">가상(SIM)만</option></select>
        <select value={f.cat} onChange={(e) => setFilter({ cat: e.target.value as Category | 'all' })} aria-label="범주"><option value="all">전체 범주</option>{Object.entries(CATEGORY_KO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <input className="q" placeholder="제목 검색" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
      {!g.showSim && g.mode === 'LIVE' && <button className="link small" onClick={() => { g.showSim = true; useStore.getState().bump(); }}>가상(SIM) 세계 사건도 표시</button>}
      <ul className="evlist">
        {sorted.map((e) => (
          <li key={e.id} className={`ev ${sel.eventId === e.id ? 'sel' : ''} ${e.dataMode === 'SIM' ? 'simrow' : ''}`} onClick={() => select({ eventId: e.id, iso2: e.location.country, conflictId: e.scenarioId })}>
            <div className="ev1"><Sev s={e.severity} /><ModeTag m={e.dataMode} /><span className="cat">{CATEGORY_KO[e.category]}</span>{isNew(e.id) && <span className="new" title="최근 15분 안에 새로 수집됨">NEW</span>}{e.analysisError && <span className="err" title="분석 오류 — 방첩 검토 필요">오류</span>}{e.injectionFlag && <span className="err" title="지시문 패턴 탐지">주의</span>}</div>
            <div className="ev2">{e.title}</div>
            <div className="ev3">{ago(e.publishedAt || e.collectedAt, g.mode === 'LIVE' ? Date.now() : g.simTime)} · {e.sources[0]?.publisher ?? '—'} · 신뢰 {e.confidence ?? '—'} · {e.verificationStatus === 'verified' ? '검증' : e.verificationStatus === 'partially_verified' ? '부분검증' : e.verificationStatus === 'disputed' ? '논란' : '미검증'}</div>
          </li>
        ))}
        {!sorted.length && <Empty>표시할 사건이 없습니다. 필터를 바꾸거나 시간을 진행하세요.</Empty>}
      </ul>
    </div>
  );
}
const TASKS_FOR: Record<string, TaskType[]> = { default: ['verify', 'collect', 'geolocate', 'imagery', 'analyze', 'econ', 'counter', 'liaison'], cyber: ['verify', 'cyber', 'analyze', 'counter'], disinfo: ['verify', 'collect', 'counter', 'analyze'] };
export function Detail() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, sel = useStore((s) => s.sel), select = useStore((s) => s.select), notify = useStore((s) => s.notify), setModal = useStore((s) => s.setModal);
  const ev = sel.eventId ? g.events.find((e) => e.id === sel.eventId) : undefined;
  if (ev) return <EventDetail ev={ev} />;
  if (sel.chokeId) { const c = CHOKEPOINTS.find((x) => x.id === sel.chokeId)!; return <div className="detail"><h2>{c.ko}</h2><p className="sub">{c.en}</p><Kv k="주요 물동" v={c.flows.join(', ')} /><Kv k="차질 수준" v={`${Math.round((g.econ.chokepoints[c.id] ?? 0) * 100)}%`} mode="SIM" /><p>{c.significance}</p>{c.source && <Note>출처: <Ext href={c.source.url}>{c.source.name}</Ext></Note>}<label className="slider">가상 차질 수준 조정(샌드박스·시뮬레이션)<input type="range" min={0} max={100} value={Math.round((g.econ.chokepoints[c.id] ?? 0) * 100)} onChange={(e) => { g.econ.chokepoints[c.id] = +e.target.value / 100; addLog(g, 'decision', `[SIM] ${c.ko} 차질 수준을 ${e.target.value}%로 설정`); useStore.getState().bump(); }} /></label>{c.conflict && <button onClick={() => select({ conflictId: c.conflict })}>관련 분쟁 보기</button>}</div>; }
  if (sel.conflictId) { const c = CONFLICT_BY_ID[sel.conflictId]; return <div className="detail"><h2>{c.ko}</h2><p className="sub">{c.statusKo} <ModeTag m="REFERENCE" title="기준 스냅샷" /></p><p>{c.summary}</p><button onClick={() => useStore.getState().setTab('conflicts')}>CONFLICTS 탭에서 전체 보기</button></div>; }
  const city = sel.cityId ? CITIES.find((c) => c.id === sel.cityId) : undefined;
  const iso = sel.iso2 && !sel.iso2.startsWith('#') ? sel.iso2 : city?.cc;
  if (iso) {
    const c = COUNTRY_BY_ISO2[iso]; const e = g.econ.countries[iso];
    const related = g.events.filter((x) => x.location.country === iso).slice(0, 8);
    return (
      <div className="detail">
        {city && <><h2>{city.ko}</h2><p className="sub">{city.en} · {city.regionKo}</p><Kv k="좌표" v={`${city.lat.toFixed(3)}, ${city.lon.toFixed(3)}`} mode="REFERENCE" /><Kv k="인구(GeoNames)" v={fmtNum(city.pop, 0)} mode="REFERENCE" />{city.flags.map((f) => <Note key={f}>{f}</Note>)}<CityState g={g} iso={iso} /></>}
        {c ? <>
          <h2 className={city ? 'h2b' : ''}>{c.ko}</h2><p className="sub">{c.en} · {c.region}</p>
          {e && <><Kv k="실질성장률" v={`${e.growth.toFixed(2)}%`} mode={e.live.growth ? 'LIVE' : 'SIM'} /><Kv k="소비자물가" v={`${e.cpi.toFixed(2)}%`} mode={e.live.cpi ? 'LIVE' : 'SIM'} /><Kv k="기준금리" v={e.rate === null ? '—' : `${e.rate.toFixed(2)}%`} mode="SIM" /><Kv k="국방비" v={`${e.defense.toFixed(2)}%GDP`} mode={e.live.defense ? 'LIVE' : 'SIM'} /><Kv k="지정학 위험(GPR)" v={e.gpr.toFixed(0)} mode="SIM" /><Kv k="사회 안정도" v={e.stability.toFixed(0)} mode="SIM" /></>}
          <div className="btnrow"><button onClick={() => useStore.getState().setTab('economy')}>경제</button><button onClick={() => useStore.getState().setTab('diplomacy')}>외교</button><button onClick={() => useStore.getState().setTab('defense')}>방산</button><button onClick={() => useStore.getState().setTab('supply')}>공급망</button></div>
          <h4>관련 사건</h4>{related.length ? <ul className="mini">{related.map((x) => <li key={x.id} onClick={() => select({ eventId: x.id, iso2: iso })}><Sev s={x.severity} /> {x.title}</li>)}</ul> : <Empty>이 국가 좌표의 사건 없음</Empty>}
        </> : <Note>이 국가는 경제 모델 대상이 아닙니다(지도 표시만).</Note>}
      </div>
    );
  }
  if (sel.iso2?.startsWith('#')) return <div className="detail"><h2>{sel.iso2.split(':')[1]}</h2><Note>경제 모델 대상 국가가 아닙니다. 국경 데이터: Natural Earth(world-atlas).</Note></div>;
  return (
    <div className="detail">
      <h2>상세 분석</h2><p className="sub">지도나 피드에서 사건·국가·도시·해협을 선택하세요.</p>
      <Section title="정책 수단(역할별)">{ROLE_BY_ID[g.role].tools.filter((t) => POLICY_TOOLS[t]).map((t) => <button key={t} className="tool" onClick={() => { const r = usePolicy(g, t); notify(r.ok ? `${POLICY_TOOLS[t].ko} 실행` : r.why!); useStore.getState().bump(); }}>{POLICY_TOOLS[t].ko}<small>비용 {POLICY_TOOLS[t].cost}</small></button>)}</Section>
      <Section title="평가 지표">{SCORE_KEYS.map((k) => <Bar key={k} label={SCORE_KO[k]} value={g.metrics[k]} />)}</Section>
      <button onClick={() => setModal({ kind: 'export', payload: buildReport('DAILY BRIEF', visibleEvents(g, useStore.getState().filter).slice(0, 20), { author: ROLE_BY_ID[g.role].ko, simTime: g.simTime, econ: g.econ }) })}>일일 종합 브리핑 생성</button>
    </div>
  );
}
function CityState({ g, iso }: { g: NonNullable<ReturnType<typeof useStore.getState>['game']>; iso: string }) {
  const e = g.econ.countries[iso]; if (!e) return null; const s = e.stability, gpr = e.gpr;
  const v = (x: number) => Math.max(0, Math.min(100, x));
  const rows: [string, number][] = [['전력 공급 안정도', v(s * 1.1 - gpr * 0.3 + 20)], ['통신 안정도', v(s * 1.05 - gpr * 0.25 + 22)], ['교통 인프라 복원력', v(s - gpr * 0.2 + 25)], ['의료 서비스 가용성', v(s * 1.1 - gpr * 0.35 + 15)], ['식량 공급 안정도', v(s - (g.econ.global.grain - 100) * 0.3 + 15)], ['민간인 안전 지표', v(100 - gpr * 0.9)], ['인도주의 위기 수준', v(gpr * 0.9 - s * 0.4 + 20)]];
  return <Section title="도시 위기 상태(SIM 모델 추정)" right={<ModeTag m="SIM" />}><Note>실제 도시 상황은 공식 발표로만 확인됩니다 — 아래는 국가 지표에서 유도한 게임 모델 값이며, 실제 상태는 '미확인'입니다. 난민·실향민·재건비용 통계는 공식 출처 연동 시 표시.</Note>{rows.map(([k, x]) => <Bar key={k} label={k} value={x} />)}</Section>;
}
function EventDetail({ ev }: { ev: IntelEvent }) {
  const g = useStore((s) => s.game)!, notify = useStore((s) => s.notify), bump = useStore((s) => s.bump), select = useStore((s) => s.select), setModal = useStore((s) => s.setModal);
  const [showAnalysts, setShow] = useState(false);
  const fin = showAnalysts ? assessEvent(ev, g.econ) : null; const indep = independentClusters(ev.sources).size;
  const mission = g.missions.find((m) => m.eventId === ev.id && !m.closed); const tpl = mission && MISSION_TEMPLATES.find((t) => t.id === mission.templateId);
  const taskTypes = TASKS_FOR[ev.category] || TASKS_FOR.default;
  return (
    <div className="detail">
      <div className="ev1"><Sev s={ev.severity} /><ModeTag m={ev.dataMode} /><span className="cat">{CATEGORY_KO[ev.category]}</span><span className="ver">{ev.verificationStatus}</span></div>
      <h2>{ev.title}</h2>
      {ev.dataMode === 'SIM' && <Note>가상 시나리오 사건입니다 — 현실에서 일어난 일이 아닙니다.</Note>}
      {ev.dataMode === 'REFERENCE' && <Note>기준 스냅샷(검색 정리) 사건입니다 — 이후 변화는 LIVE 피드로 확인하세요.</Note>}
      <div className="grid2">
        <Kv k="발생" v={ev.occurredAt ? fmtUTC(ev.occurredAt) : '미상'} /><Kv k="공개" v={ev.publishedAt ? fmtUTC(ev.publishedAt) : '—'} />
        <Kv k="수집" v={fmtUTC(ev.collectedAt)} /><Kv k="위치" v={ev.location.latitude !== null ? `${ev.location.latitude.toFixed(2)}, ${ev.location.longitude!.toFixed(2)} (${ev.location.precision})` : '미상'} />
        <Kv k="신뢰도" v={`${ev.confidence ?? '—'} · 독립 출처 ${indep}/${ev.sources.length}`} /><Kv k="심각도" v={ev.severity ? SEVERITY_KO[ev.severity as Severity] : '—'} />
      </div>
      <details><summary>신뢰도 계산식</summary><Note>{CONFIDENCE_FORMULA}</Note></details>
      <Section title="확인된 사실">{ev.observedFacts.length ? <ul>{ev.observedFacts.map((x) => <li key={x}>{x}</li>)}</ul> : <Empty>확인된 사실 없음</Empty>}</Section>
      {ev.unverifiedClaims.length > 0 && <Section title="확인되지 않은 주장"><ul className="claims">{ev.unverifiedClaims.map((x) => <li key={x}>{x}</li>)}</ul></Section>}
      <Section title={`출처 목록 (${ev.sources.length})`}><ul className="srcs">{ev.sources.map((s) => <li key={s.id}><ModeTag m={s.mode} /> <b title="신뢰도(A~F)·신빙성(1~6)">{s.reliability}{s.credibility}</b> <Ext href={s.url}>{s.publisher}</Ext> — {s.name.slice(0, 80)} <small>원천:{s.originKey}{s.official ? ' · 공식' : ''}</small></li>)}</ul></Section>
      <Section title="분석 가설"><ul>{ev.analyticalHypotheses.map((x) => <li key={x}>{x}</li>)}</ul></Section>
      <Section title="대안 가설"><ul>{ev.alternativeExplanations.map((x) => <li key={x}>{x}</li>)}</ul></Section>
      <Section title="정보 공백"><ul>{ev.intelligenceGaps.map((x) => <li key={x}>{x}</li>)}</ul></Section>
      <Section title="잠재적 파급효과(SIM 규칙)">{[['경제', ev.economicImpact], ['외교', ev.diplomaticImpact], ['인프라', ev.infrastructureImpact]].map(([k, im]) => im && <Bar key={k as string} label={k as string} value={(im as { level: number }).level} max={5} note={(im as { channels: string[] }).channels.join(', ')} />)}</Section>
      {ev.relatedEvents.length > 0 && <Section title="관련 사건(시공간 상관 — 인과 아님)"><ul className="mini">{ev.relatedEvents.slice(0, 6).map((id) => { const r = g.events.find((x) => x.id === id); return r ? <li key={id} onClick={() => select({ eventId: id })}><Sev s={r.severity} /> {r.title}</li> : null; })}</ul></Section>}
      <Section title="대응 선택지">
        <div className="btnrow wrap">{taskTypes.map((t) => <button key={t} onClick={() => { const r = assignTask(g, t, ev.id); notify(r.ok ? `작업 배정: ${TASK_KO[t]}` : r.why!); bump(); }}>{TASK_KO[t]}</button>)}{ev.dataMode === 'SIM' && <><button onClick={() => { const r = assignTask(g, 'sigint', ev.id); notify(r.ok ? 'SIGINT(가상) 배정' : r.why!); bump(); }}>SIGINT(가상)</button><button onClick={() => { const r = assignTask(g, 'humint', ev.id); notify(r.ok ? 'HUMINT(가상) 배정' : r.why!); bump(); }}>HUMINT(가상)</button></>}</div>
        {!mission ? <button className="primary" onClick={() => { const r = startMission(g, ev.id); notify(r.ok ? '가상 대응 임무 생성' : r.why!); bump(); }}>가상 대응 임무 생성</button> :
          <div className="mission"><b>{mission.ko}</b>{tpl!.steps.map((s) => { const st = mission.steps.find((x) => x.id === s.id)!; const ready = stepReady(mission, tpl!, s.id); return <div key={s.id} className={`mstep ${st.status}`}><span>{s.ko}<small> · {DEPT_KO[s.dept]} · {s.hours}h · 비용 {s.cost}</small></span>{st.status === 'todo' ? <button disabled={!ready} onClick={() => { const r = runMissionStep(g, mission.id, s.id); notify(r.ok ? `${s.ko} 착수` : r.why!); bump(); }}>{ready ? '실행' : '선행 필요'}</button> : <em>{st.status === 'running' ? '진행 중' : '완료'}</em>}</div>; })}</div>}
      </Section>
      <button onClick={() => setShow(!showAnalysts)}>{showAnalysts ? 'AI 분석관 평가 닫기' : 'AI 분석관 17명 + 레드팀 독립 평가'}</button>
      {fin && <div className="analysts">
        <Kv k="다수 의견" v={fin.majority} />{fin.minority.length > 0 && <Section title="소수 의견"><ul>{fin.minority.map((m) => <li key={m}>{m}</li>)}</ul></Section>}
        <Section title="레드팀 검토"><ul>{[...fin.red.issues, ...fin.red.biasFlags.map((b) => `편향 경고: ${b}`)].map((x) => <li key={x}>{x}</li>)}</ul><ul>{fin.red.alternatives.map((x) => <li key={x}>대안: {x}</li>)}</ul></Section>
        <details><summary>분석관별 독립 평가</summary>{fin.assessments.map((a) => <div key={a.analyst} className={`asmt ${a.relevant ? '' : 'dim'}`}><b>{a.analyst}</b> <small>{a.field}</small><p>{a.judgment}{a.relevant && ` · 가능성 ${a.likelihood} · 확신 ${a.confidence}`}</p>{a.second.length > 0 && <small>2차: {a.second.join(' / ')} · 3차: {a.third.join(' / ')}</small>}</div>)}</details>
        <button onClick={() => setModal({ kind: 'export', payload: buildReport('INTREP', [ev], { author: ROLE_BY_ID[g.role].ko, simTime: g.simTime, econ: g.econ, final: fin }) })}>이 평가로 INTREP 작성</button>
      </div>}
      <div className="btnrow"><button onClick={() => setModal({ kind: 'export', payload: buildReport('FLASH', [ev], { author: ROLE_BY_ID[g.role].ko, simTime: g.simTime }) })}>FLASH 긴급경보</button><button onClick={() => setModal({ kind: 'export', payload: buildReport('SITREP', [ev, ...g.events.filter((x) => ev.relatedEvents.includes(x.id))], { author: ROLE_BY_ID[g.role].ko, simTime: g.simTime, econ: g.econ }) })}>SITREP</button></div>
    </div>
  );
}
type DockTab = 'term' | 'mkt' | 'ind' | 'time' | 'tasks' | 'log';
export function Dock() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const [t, setT] = useState<DockTab>('term'); const [cmd, setCmd] = useState(''); const [out, setOut] = useState<string[]>(['GREY ZONE 분석 터미널 — help 입력']);
  const tl = useStore((s) => s.timeline), setTl = useStore((s) => s.setTimeline), select = useStore((s) => s.select);
  const run = (c: string) => {
    const [a, ...rest] = c.trim().split(/\s+/); const arg = rest.join(' '); let r: string[] = [];
    const evs = visibleEvents(g, useStore.getState().filter);
    if (a === 'help') r = ['help · status · events [범주] · find <단어> · country <ISO2> · sources · layers · fusion · score'];
    else if (a === 'status') { const h = hud(g); r = [`모드 ${g.mode} · 시뮬레이션 ${fmtUTC(g.simTime)} · 예산 ${h.budget} · 긴장도 ${h.globalTension} · LIVE ${h.live}/${h.total}`]; }
    else if (a === 'events') r = evs.filter((e) => !arg || e.category === arg).slice(0, 12).map((e) => `[${e.severity}/${e.dataMode}] ${e.title.slice(0, 90)}`);
    else if (a === 'find') r = evs.filter((e) => e.title.toLowerCase().includes(arg.toLowerCase())).slice(0, 12).map((e) => `${e.id}: ${e.title.slice(0, 80)}`);
    else if (a === 'country') { const e = g.econ.countries[arg.toUpperCase()]; r = e ? [`${arg.toUpperCase()} 성장 ${e.growth.toFixed(2)} 물가 ${e.cpi.toFixed(2)} 금리 ${e.rate?.toFixed(2)} 국방 ${e.defense.toFixed(2)} GPR ${e.gpr.toFixed(0)} (SIM${Object.keys(e.live).length ? ' + World Bank LIVE 일부' : ''})`] : ['국가 없음']; if (e) select({ iso2: arg.toUpperCase() }); }
    else if (a === 'sources') r = Object.values(g.adapters).map((s) => `${s.mode.padEnd(9)} ${s.name}${s.error ? ' — ' + s.error : ''}`);
    else if (a === 'fusion') r = g.fusion ? [`수집 ${g.fusion.collected} → 중복제거 후 ${g.fusion.afterDedup} (병합 ${g.fusion.merged}) · 위치 ${g.fusion.geolocated} · 상관 쌍 ${g.fusion.correlatedPairs} · 검증 ${g.fusion.verified}`] : ['융합 기록 없음'];
    else if (a === 'layers') r = Object.entries(useStore.getState().layers).map(([k, v]) => `${v ? '■' : '□'} ${LAYER_KO[k as keyof typeof LAYER_KO]}`);
    else if (a === 'score') r = SCORE_KEYS.map((k) => `${SCORE_KO[k]} ${g.metrics[k]}`).concat([`종합 ${compositeScore(g)}`]);
    else r = [`알 수 없는 명령: ${a} (외부 시스템 명령은 지원하지 않음)`];
    setOut([...out.slice(-80), `> ${c}`, ...r]);
  };
  const m = g.econ.markets.filter((x) => ['KOSPI', 'SP500', 'BRENT', 'USDKRW', 'UST10Y', 'VIX', 'GOLD', 'WHEAT'].includes(x.id));
  const tmin = Math.min(...g.events.map((e) => new Date(e.occurredAt || e.collectedAt).getTime()).filter(Number.isFinite), g.simTime - 30 * 864e5);
  return (
    <footer className="dock">
      <nav className="dock-t">{([['term', '정보 분석 터미널'], ['mkt', '금융시장'], ['ind', '외교·경제 지표'], ['time', '사건 타임라인'], ['tasks', `수집·분석 작업(${g.tasks.filter((x) => x.status === 'queued' || x.status === 'active').length})`], ['log', '의사결정 기록']] as [DockTab, string][]).map(([k, l]) => <button key={k} className={t === k ? 'on' : ''} onClick={() => setT(k)}>{l}</button>)}</nav>
      <div className="dock-b">
        {t === 'term' && <div className="term"><pre>{out.join('\n')}</pre><form onSubmit={(e) => { e.preventDefault(); if (cmd.trim()) run(cmd); setCmd(''); }}><input value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="명령 입력 (help)" aria-label="터미널 명령" /></form></div>}
        {t === 'mkt' && <div className="mkts">{m.map((x) => <div key={x.id} className="mk"><span>{x.ko} <ModeTag m={x.mode} /></span><b>{x.value.toFixed(x.kind === 'rate' ? 2 : 1)}</b><Spark data={x.hist.slice(-120)} w={140} h={34} label={x.ko} /></div>)}<Note>SIM 값은 가상 시장이며 실제 가격이 아닙니다. 서버+FRED 키 연결 시 해당 지표가 LIVE(지연)로 교체됩니다.</Note></div>}
        {t === 'ind' && <div className="mkts">{['KR', 'US', 'CN', 'JP', 'DE', 'RU', 'UA', 'IL', 'IR'].map((iso) => { const e = g.econ.countries[iso]; return <div key={iso} className="mk"><span>{COUNTRY_BY_ISO2[iso].ko}</span><small>성장 {e.growth.toFixed(1)} · 물가 {e.cpi.toFixed(1)} · GPR {e.gpr.toFixed(0)}</small></div>; })}<div className="mk"><span>유가(SIM)</span><b>{g.econ.global.oil.toFixed(1)}</b></div><div className="mk"><span>해상운임(SIM)</span><b>{g.econ.global.freight.toFixed(0)}</b></div></div>}
        {t === 'time' && <div className="timeline"><label><input type="checkbox" checked={tl.on} onChange={(e) => setTl({ on: e.target.checked, t: g.simTime })} /> 시간 슬라이더로 과거 전개 보기</label><input type="range" min={tmin} max={g.simTime} step={3.6e6} value={Math.min(tl.t, g.simTime)} disabled={!tl.on} onChange={(e) => setTl({ t: +e.target.value })} aria-label="시점" /><span>{fmtUTC(tl.on ? tl.t : g.simTime)}</span><ul className="mini">{[...g.events].filter((e) => e.occurredAt).sort((a, b) => b.occurredAt!.localeCompare(a.occurredAt!)).filter((e) => !tl.on || new Date(e.occurredAt!).getTime() <= tl.t).slice(0, 30).map((e) => <li key={e.id} onClick={() => select({ eventId: e.id })}><code>{e.occurredAt!.slice(0, 10)}</code> <ModeTag m={e.dataMode} /> {e.title}</li>)}</ul></div>}
        {t === 'tasks' && <TaskTable />}
        {t === 'log' && <ul className="log">{g.log.slice(0, 120).map((l, i) => <li key={i} className={`lg-${l.kind}`}><code>{fmtUTC(l.simT).slice(0, 16)}</code> <ModeTag m={l.mode} /> {l.text}</li>)}</ul>}
      </div>
    </footer>
  );
}
function TaskTable() {
  const g = useStore((s) => s.game)!; const notify = useStore((s) => s.notify), bump = useStore((s) => s.bump);
  return (
    <div className="tasks">
      <div className="depts">{g.departments.map((d) => <div key={d.id} className="dept" title={DEPT_KO[d.id]}><b>{d.id}</b><small>인력 {d.staff} · 숙련 {d.skill.toFixed(0)} · 정확도 {(d.accuracy * 100).toFixed(0)}% · 피로 {d.fatigue.toFixed(0)}</small><span className="bar-t"><i style={{ width: `${d.fatigue}%`, background: d.fatigue > 70 ? 'var(--r)' : 'var(--y)' }} /></span><div className="btnrow">{(['hire', 'train', 'rest'] as const).map((a) => <button key={a} onClick={() => { const r = deptAction(g, d.id, a); notify(r.ok ? '처리됨' : r.why || '실패'); bump(); }}>{a === 'hire' ? '+인력' : a === 'train' ? '훈련' : '휴식'}</button>)}</div></div>)}</div>
      <table className="stack"><thead><tr><th>작업</th><th>부서</th><th>진행</th><th>상태</th></tr></thead><tbody>{g.tasks.slice(-40).reverse().map((t) => <tr key={t.id}><td>{TASK_KO[t.type]}{t.eventId ? ` — ${(g.events.find((e) => e.id === t.eventId)?.title || '').slice(0, 30)}` : ''}</td><td>{t.dept}</td><td>{Math.round((t.progress / t.effort) * 100)}%</td><td>{t.status === 'queued' ? '대기' : t.status === 'active' ? '처리 중' : t.status === 'done' ? '완료' : '실패(오류)'}</td></tr>)}</tbody></table>
    </div>
  );
}

/** 실시간 수집 표시: 다음 수집 출처·남은 시간, 클릭하면 일시정지/재개, 길게 보면 출처별 일정 */
function LiveBadge() {
  const live = useStore((s) => s.live), setPaused = useStore((s) => s.setLivePaused), refresh = useStore((s) => s.refreshLive);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  const n = nextUp(live.schedule); const running = Object.values(live.schedule).some((j) => j.running);
  const left = n ? Math.max(0, Math.round((n.at - Date.now()) / 1000)) : 0;
  const fmt = (sec: number) => sec >= 3600 ? `${Math.floor(sec / 3600)}시간` : `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const fresh = live.lastNew && Date.now() - live.lastNew < 60_000;
  return (
    <span className={`livebadge ${live.paused ? 'paused' : ''} ${fresh ? 'fresh' : ''}`} data-testid="livebadge">
      <button onClick={() => setPaused(!live.paused)} title={live.paused ? '실시간 수집 재개' : '실시간 수집 일시정지'}>
        <i className="pulse" />{live.paused ? '수집 정지' : running ? '수집 중…' : n ? `다음 ${n.ko} ${fmt(left)}` : '실시간'}
      </button>
      <button onClick={() => void refresh()} title="모든 출처 지금 다시 수집" aria-label="지금 수집">↻</button>
    </span>
  );
}
