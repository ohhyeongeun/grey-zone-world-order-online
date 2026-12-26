import { useState } from 'react';
import { useStore, visibleEvents } from '../../store';
import { DEPT_KO } from '../../engine/departments';
import { ANALYSTS } from '../../engine/analysts';
import { CONFIDENCE_FORMULA, REL_W, CRED_W } from '../../engine/fusion';
import { REPORT_TYPES, REPORT_KO, buildReport, eventsToCSV } from '../../engine/reports';
import { ROLE_BY_ID } from '../../data/roles';
import { CONFLICTS } from '../../data/conflicts';
import { CHOKEPOINTS } from '../../data/geo_static';
import { CITIES, CITY_SOURCE } from '../../data/cities';
import { COUNTRIES } from '../../data/countries';
import { ORGS } from '../../data/orgs';
import { COMPANIES } from '../../data/companies';
import { KEV_META, KEV_SNAPSHOT } from '../../data/kev_snapshot';
import { REPLAYS } from '../../data/replay';
import { stressTest } from '../../engine/econ';
import { addLog, rand } from '../../engine/game';
import { ModeTag, Section, Bar, Kv, Note, Ext, Empty, Sev } from '../components';
import { fmtUTC, ago } from '../../engine/util';
import { SERVER_ONLY } from '../../adapters/sources';
import { LIVE_JOBS, type LiveJobId } from '../../adapters/live';

export function IntelTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const f = g.fusion;
  const stages = ['Collection', 'Normalization', 'Deduplication', 'Geolocation', 'Correlation', 'Verification', 'Assessment', 'Decision', 'Review'];
  const ko = ['수집', '정규화', '중복 제거', '위치 확인', '상관 분석', '검증', '평가', '결정', '사후 검토'];
  const vals = f ? [f.collected, f.collected, Math.max(0, f.collected - f.merged), f.geolocated, f.correlatedPairs, f.verified, g.events.length, g.log.filter((l) => l.kind === 'decision').length, g.reports.length] : [];
  const byVer = ['verified', 'partially_verified', 'unverified', 'disputed'].map((k) => [k, g.events.filter((e) => e.verificationStatus === k).length] as const);
  return (
    <div className="tabpage">
      <h2>공개정보 분석 · 정보 융합 엔진</h2>
      <div className="pipeline scroll">{stages.map((s, i) => <div key={s} className="stage"><small>{s}</small><b>{ko[i]}</b><span>{vals[i] ?? '—'}</span></div>)}</div>
      {f && <Note>최근 융합 {fmtUTC(f.at)}: 수집 {f.collected}건 → 병합 {f.merged}건 → 사건 {f.afterDedup}건. 같은 원본을 인용한 기사는 독립 증거로 세지 않습니다.</Note>}
      <div className="grid2">
        <Section title="검증 상태">{byVer.map(([k, n]) => <Bar key={k} label={k === 'verified' ? '검증됨' : k === 'partially_verified' ? '부분 검증' : k === 'unverified' ? '미검증' : '논란'} value={n} max={Math.max(1, g.events.length)} unit="건" />)}</Section>
        <Section title="신뢰도 산정 방식(NATO/Admiralty)"><Note>{CONFIDENCE_FORMULA}</Note><Kv k="출처 신뢰도 R" v={Object.entries(REL_W).map(([k, v]) => `${k}=${v}`).join(' ')} /><Kv k="정보 신빙성 C" v={Object.entries(CRED_W).map(([k, v]) => `${k}=${v}`).join(' ')} /></Section>
      </div>
      <Section title="정보기관 부서(인력·숙련·정확도·피로도)">
        <div className="depts big">{g.departments.map((d) => <div key={d.id} className="dept"><b>{d.id}</b><small>{DEPT_KO[d.id]}</small><Bar label="숙련도" value={d.skill} /><Bar label="정확도" value={d.accuracy * 100} /><Bar label="피로도" value={d.fatigue} tone={d.fatigue > 70 ? 'var(--r)' : 'var(--y)'} /><small>인력 {d.staff} · 대기 {g.tasks.filter((t) => t.dept === d.id && (t.status === 'queued' || t.status === 'active')).length}건 · 최근 처리 {d.hoursUsed.toFixed(0)}h</small></div>)}</div>
        <Note>작업 배정은 사건 상세(오른쪽 패널) → 대응 선택지에서 합니다. 부서 처리 용량을 넘으면 대기열에 쌓이고, 피로도가 높으면 정확도가 떨어져 분석 오류가 생깁니다(방첩 검토로 정정).</Note>
      </Section>
      <Section title="AI 분석관 구성(규칙 기반, 독립 평가)"><div className="chips">{ANALYSTS.map((a) => <span key={a.id} className="chip">{a.ko}</span>)}<span className="chip red">레드팀 분석관</span></div><Note>사건을 선택하고 'AI 분석관 독립 평가'를 누르면 다수·소수 의견, 확인된 사실, 불확실성, 추가 수집 요구가 분리된 최종 평가가 생성됩니다. 외부 텍스트는 분석 지시로 해석하지 않습니다.</Note></Section>
    </div>
  );
}
export function ReportsTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, setModal = useStore((s) => s.setModal), filter = useStore((s) => s.filter);
  const [type, setType] = useState<typeof REPORT_TYPES[number]>('INTSUM');
  const evs = visibleEvents(g, filter);
  return (
    <div className="tabpage">
      <h2>분석보고서</h2>
      <div className="chips">{REPORT_TYPES.map((t) => <button key={t} className={t === type ? 'on' : ''} onClick={() => setType(t)}>{t}<small> {REPORT_KO[t]}</small></button>)}</div>
      <p>현재 피드 필터 기준 사건 {evs.length}건으로 <b>{type}</b>를 생성합니다. 모든 보고서에는 출처·작성 시각·신뢰도·분석 한계·추가 확인 사항이 포함되고 Markdown/JSON/CSV로 내보낼 수 있습니다.</p>
      <button className="primary" onClick={() => { const r = buildReport(type, type === 'FLASH' ? evs.filter((e) => e.severity === 'RED' || e.severity === 'ORANGE').slice(0, 1).concat(evs.slice(0, 1)).slice(0, 1) : evs, { author: ROLE_BY_ID[g.role].ko, simTime: g.simTime, econ: g.econ }); g.reports.unshift(r); addLog(g, 'report', `${r.type} 작성: ${r.title}`); setModal({ kind: 'export', payload: r }); }}>{type} 생성</button>
      <button onClick={() => setModal({ kind: 'export', payload: { raw: eventsToCSV(evs), name: 'events.csv' } })}>사건 목록 CSV</button>
      <Section title={`작성한 보고서 ${g.reports.length}건`}>{g.reports.map((r) => <div key={r.id} className="row click" onClick={() => setModal({ kind: 'export', payload: r })}><b>{r.type}</b> {r.title} <small>{fmtUTC(r.createdAt)} · 신뢰도 {r.confidence ?? '—'} · {r.dataModes.join('/')}</small></div>)}{!g.reports.length && <Empty>아직 없음</Empty>}</Section>
    </div>
  );
}
export function SimTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, newGame = useStore((s) => s.newGame), bump = useStore((s) => s.bump);
  const [res, setRes] = useState<string[] | null>(null);
  const preset = (label: string, shocks: Parameters<typeof stressTest>[1]) => {
    const s = stressTest(g.econ, shocks, 180, () => rand(g)); const k = s.countries.KR, b = g.econ.countries.KR;
    setRes([`[${label}] 180일 후(SIM): 유가 ${g.econ.global.oil.toFixed(1)}→${s.global.oil.toFixed(1)}, 운임 ${g.econ.global.freight.toFixed(0)}→${s.global.freight.toFixed(0)}`, `한국 물가 ${b.cpi.toFixed(2)}→${k.cpi.toFixed(2)}%, 성장 ${b.growth.toFixed(2)}→${k.growth.toFixed(2)}%, 원화지수 ${b.fx.toFixed(1)}→${k.fx.toFixed(1)}, 안정도 ${b.stability.toFixed(0)}→${k.stability.toFixed(0)}`, '조건부 시나리오 결과이며 실제 예측이 아닙니다.']);
  };
  return (
    <div className="tabpage">
      <h2>가상 시나리오 · 시뮬레이션</h2>
      <Section title="모드 전환(새 게임)">
        <div className="btnrow wrap">
          <button onClick={() => newGame('LIVE', g.role)}>LIVE INTELLIGENCE</button><button onClick={() => newGame('CAMPAIGN', g.role)}>CAMPAIGN Act 1~6</button><button onClick={() => newGame('SANDBOX', g.role)}>SANDBOX</button>
          {REPLAYS.map((r) => <button key={r.id} onClick={() => newGame('REPLAY', g.role, { replayId: r.id })}>재현: {r.ko}</button>)}
        </div>
      </Section>
      <Section title="샌드박스 초기 조건(현재 세계에 즉시 적용)" right={<ModeTag m="SIM" />}>
        {CONFLICTS.map((c) => <label key={c.id} className="slider">{c.ko} 가상 강도 {Math.round((g.econ.intensity[c.id] ?? 0) * 100)}%<input type="range" min={0} max={100} value={Math.round((g.econ.intensity[c.id] ?? 0) * 100)} onChange={(e) => { g.econ.intensity[c.id] = +e.target.value / 100; bump(); }} /></label>)}
        {CHOKEPOINTS.map((c) => <label key={c.id} className="slider">{c.ko} 차질 {Math.round((g.econ.chokepoints[c.id] ?? 0) * 100)}%<input type="range" min={0} max={100} value={Math.round((g.econ.chokepoints[c.id] ?? 0) * 100)} onChange={(e) => { g.econ.chokepoints[c.id] = +e.target.value / 100; bump(); }} /></label>)}
        <label className="slider">한국 에너지 수입 의존도 {g.econ.countries.KR.energyImp.toFixed(0)}%<input type="range" min={0} max={100} value={g.econ.countries.KR.energyImp} onChange={(e) => { g.econ.countries.KR.energyImp = +e.target.value; bump(); }} /></label>
        <label className="slider">한국 국내 정치 안정성(기준) {g.econ.countries.KR.base.stability.toFixed(0)}<input type="range" min={10} max={95} value={g.econ.countries.KR.base.stability} onChange={(e) => { g.econ.countries.KR.base.stability = +e.target.value; bump(); }} /></label>
        <label className="chk"><input type="checkbox" checked={g.showSim} onChange={(e) => { g.showSim = e.target.checked; bump(); }} /> 가상 사건 생성기 켜기</label>
      </Section>
      <Section title="스트레스 테스트(현재 상태 복사본에서 180일)">
        <div className="btnrow wrap">
          <button onClick={() => preset('호르무즈 장기 봉쇄', [{ label: 'hormuz', kind: 'oil', size: 0.6, halfLifeDays: 120, mode: 'SIM' }, { label: 'ins', kind: 'freight', size: 0.3, halfLifeDays: 120, mode: 'SIM' }])}>호르무즈 장기 봉쇄</button>
          <button onClick={() => preset('홍해·수에즈 전면 우회', [{ label: 'red', kind: 'freight', size: 0.9, halfLifeDays: 150, mode: 'SIM' }])}>홍해·수에즈 전면 우회</button>
          <button onClick={() => preset('대만해협 물류 차질', [{ label: 'tw', kind: 'supply', size: 0.5, halfLifeDays: 120, mode: 'SIM' }, { label: 'v', kind: 'vol', size: 0.5, halfLifeDays: 60, mode: 'SIM' }])}>대만해협 물류 차질</button>
          <button onClick={() => preset('글로벌 신용경색', [{ label: 'c', kind: 'credit', size: 0.6, halfLifeDays: 90, mode: 'SIM' }])}>글로벌 신용경색</button>
          <button onClick={() => preset('휴전·평화협정(위험 프리미엄 하락)', [{ label: 'p', kind: 'oil', size: -0.15, halfLifeDays: 120, mode: 'SIM' }, { label: 'd', kind: 'demand', size: 0.02, halfLifeDays: 180, mode: 'SIM' }])}>휴전·평화협정</button>
        </div>
        {res && <ul>{res.map((x) => <li key={x}>{x}</li>)}</ul>}
      </Section>
      <Section title="활성 가상 충격">{g.econ.shocks.slice(-20).map((s) => <Kv key={s.id} k={s.label} v={`${s.kind} ${s.size.toFixed(3)} (반감기 ${s.halfLifeDays}일)`} mode={s.mode} />)}{!g.econ.shocks.length && <Empty>없음</Empty>}</Section>
    </div>
  );
}
export function DbTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, refresh = useStore((s) => s.refreshLive), server = useStore((s) => s.server), sch = useStore((s) => s.live.schedule);
  const nextOf = (id: string) => { const j = LIVE_JOBS.find((x) => x.id === id); if (!j || g.mode !== 'LIVE') return '—'; const st = sch[id as LiveJobId]; if (st.running) return '수집 중'; const sec = Math.max(0, Math.round((st.nextAt - Date.now()) / 1000)); return `${sec >= 3600 ? `${Math.floor(sec / 3600)}시간 ${Math.floor((sec % 3600) / 60)}분` : `${Math.floor(sec / 60)}분 ${sec % 60}초`} 후${st.failures ? ` (재시도 ${st.failures}회째)` : ''}`; };
  const [appname, setApp] = useState(g.settings.reliefwebAppname);
  const st = Object.values(g.adapters);
  return (
    <div className="tabpage">
      <h2>원본 데이터 · 출처 연결 상태</h2>
      <Note>실시간 데이터를 확보하지 못한 출처는 FAILED/BLOCKED로 표시하며 임의의 데이터를 실제처럼 만들지 않습니다. CACHED는 수집 시각이 표시된 과거 실제 데이터, REFERENCE는 기준일이 있는 검증 자료, SIM은 게임 계산값입니다. LIVE 모드에서는 출처별 주기(USGS 1분, GDACS 5분, GDELT 15분, ReliefWeb 30분, KEV 1시간, CelesTrak 2시간, World Bank·해저케이블 24시간, 게임 서버 1분)에 맞춰 자동으로 다시 수집하고, 실패하면 간격을 늘려 재시도합니다. 탭이 보이지 않을 때는 쉬었다가 돌아오면 바로 받습니다.</Note>
      <div className="btnrow wrap"><button className="primary" onClick={() => void refresh()}>지금 모두 다시 수집</button><label className="inline">ReliefWeb appname(사전 승인 필요)<input value={appname} onChange={(e) => setApp(e.target.value)} onBlur={() => { g.settings.reliefwebAppname = appname.trim(); try { localStorage.setItem('gz.settings', JSON.stringify(g.settings)); } catch { /* 저장 불가 */ } }} placeholder="예: myorg-greyzone-xxxx" /></label><span>서버 연결: {server ? '연결됨' : '없음(단독 실행)'}</span></div>
      <table className="stack"><thead><tr><th>출처</th><th>상태</th><th>주기</th><th>다음 수집</th><th>마지막 성공</th><th>건수</th><th>비고</th></tr></thead><tbody>
        {st.sort((a, b) => a.mode.localeCompare(b.mode)).map((s) => <tr key={s.id}><td>{s.name}{s.viaServer ? ' (서버)' : ''}</td><td><ModeTag m={s.mode} /></td><td>{s.cadence}</td><td>{s.viaServer ? '서버' : nextOf(s.id)}</td><td>{s.lastOk ? `${fmtUTC(s.lastOk)} (${ago(s.lastOk)})` : '—'}</td><td>{s.count ?? '—'}</td><td>{s.needsKey ? 'API 키/승인 필요 · ' : ''}{s.error || s.note || ''}</td></tr>)}
      </tbody></table>
      <Note>서버 전용 출처 {SERVER_ONLY.length}개: API 키는 서버 환경변수로만 관리하며 이 화면(프런트엔드)에는 전달되지 않습니다.</Note>
      <Section title="내장 기준자료 카탈로그(REFERENCE)">
        <Kv k="도시 좌표" v={<>{CITIES.length}개 · {CITY_SOURCE.method} · 검증일 {CITY_SOURCE.verifiedAt} · <Ext href={CITY_SOURCE.url}>GeoNames</Ext></>} />
        <Kv k="국경 폴리곤" v="Natural Earth 1:110m (world-atlas 2.0.2, 퍼블릭 도메인)" />
        <Kv k="분쟁 스냅샷" v={`${CONFLICTS.length}개 시나리오 · 기준일 2026-12-15 · 출처 ${CONFLICTS.reduce((a, c) => a + c.sources.length, 0)}개`} />
        <Kv k="국제기구" v={`${ORGS.length}개 · 회원국 기준일 2026-12-15`} /><Kv k="방산기업" v={`${COMPANIES.length}개(상장 ${COMPANIES.filter((c) => c.listed).length} · 비상장 ${COMPANIES.filter((c) => !c.listed).length})`} />
        <Kv k="CISA KEV 스냅샷" v={<>{KEV_SNAPSHOT.length}건 / 카탈로그 {KEV_META.catalogVersion}(총 {KEV_META.count}건) · 수집 {fmtUTC(KEV_META.retrievedAt)} · <Ext href={KEV_META.url}>원본</Ext></>} />
        <Kv k="국가 경제 기준값" v={`${COUNTRIES.length}개국 — SIM 근사치(World Bank 연동 시 실제값으로 교체)`} />
      </Section>
      <Section title="최근 원본 사건(정규화 후 JSON)"><pre className="raw">{JSON.stringify(g.events.slice(0, 3), null, 1).slice(0, 6000)}</pre></Section>
      <Section title="수집 사건 표">{g.events.slice(0, 60).map((e) => <div key={e.id} className="row"><Sev s={e.severity} /><ModeTag m={e.dataMode} /> <code>{e.id.slice(0, 28)}</code> {e.title.slice(0, 80)}</div>)}</Section>
    </div>
  );
}
