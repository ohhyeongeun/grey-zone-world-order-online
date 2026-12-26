import { useState } from 'react';
import { useStore } from '../store';
import type { Mode, RoleId } from '../types';
import { ROLES, ROLE_BY_ID, SCORE_KEYS, SCORE_KO } from '../data/roles';
import { REPLAYS, REPLAY_BY_ID } from '../data/replay';
import { ACTS } from '../data/campaign';
import { decideCampaign, decideReplay, defaultSandbox, serialize, compositeScore } from '../engine/game';
import { toMarkdown, toJSON, toCSV, type GeneratedReport } from '../engine/reports';
import { Note, Kv, Bar } from './components';

const MODES: { id: Mode; en: string; ko: string; d: string }[] = [
  { id: 'LIVE', en: 'LIVE INTELLIGENCE', ko: '실시간 정보', d: '공개 출처에서 실제 사건을 수집해 상황실을 운영합니다. 연결에 실패한 출처는 실패로 표시하고 가상 데이터로 채우지 않습니다.' },
  { id: 'CAMPAIGN', en: 'CAMPAIGN', ko: '캠페인 Act 1~6', d: '유령 신호 → 거울의 방 → 데드맨 스위치 → 금융전쟁 → 침묵의 궤도 → 새로운 국제질서. 전부 가상 시나리오이며 선택에 따라 전개가 달라집니다.' },
  { id: 'SANDBOX', en: 'SANDBOX', ko: '샌드박스', d: '분쟁 강도·해협 차질·에너지 의존도 등 초기 조건을 직접 정하고 결과를 관찰합니다(가상 시뮬레이션 탭에서 조정).' },
  { id: 'REPLAY', en: 'CRISIS REPLAY', ko: '위기 재현', d: '과거 위기를 당시 공개된 정보만으로 다시 판단합니다. 사후에 밝혀진 정보는 종료 후 검토에서만 공개됩니다.' },
];
export function StartScreen() {
  const newGame = useStore((s) => s.newGame);
  const [mode, setMode] = useState<Mode>('LIVE'), [role, setRole] = useState<RoleId>(ROLES[0].id), [rep, setRep] = useState(REPLAYS[0].id);
  return (
    <div className="start">
      <div className="start-in">
        <header><h1>GREY ZONE</h1><p className="sub">GLOBAL INTELLIGENCE COMMAND · STRATEGIC COMMAND · WORLD ORDER ONLINE</p>
          <p className="disc">이 게임은 실제 공개 데이터와 가상 시뮬레이션을 결합한 디지털 트윈입니다. 실제 정부·군·기업의 비공개 의도를 아는 것처럼 표현하지 않으며, 모든 AI 국가 행동과 예측은 가상 모델의 결과입니다. 화면의 모든 수치에는 LIVE / CACHED / REFERENCE / SIM / FAILED 표시가 붙습니다.</p></header>
        <h3>1 · 모드</h3>
        <div className="cards">{MODES.map((m) => <button key={m.id} data-testid={`mode-${m.id}`} className={`card ${mode === m.id ? 'on' : ''}`} onClick={() => setMode(m.id)}><b>{m.en}</b><small className="ko">{m.ko}</small><small>{m.d}</small></button>)}</div>
        {mode === 'REPLAY' && <><h3>재현할 위기</h3><div className="cards">{REPLAYS.map((r) => <button key={r.id} className={`card ${rep === r.id ? 'on' : ''}`} onClick={() => setRep(r.id)}><b>{r.ko}</b><small>{r.start.slice(0, 10)} ~ {r.end.slice(0, 10)}{r.fictional ? ' · 가상' : ''}</small><small>{r.brief}</small></button>)}</div></>}
        <h3>2 · 역할</h3>
        <div className="cards">{ROLES.map((r) => <button key={r.id} data-testid={`role-${r.id}`} className={`card ${role === r.id ? 'on' : ''}`} onClick={() => setRole(r.id)}><b>{r.ko}</b><small>{r.brief}</small><small>시작 예산 {r.budget}</small></button>)}</div>
        <div className="btnrow"><button data-testid="start" className="primary big" onClick={() => newGame(mode, role, mode === 'REPLAY' ? { replayId: rep } : mode === 'SANDBOX' ? { sandbox: defaultSandbox() } : {})}>상황실 입장</button></div>
        <Note>실제 외부 시스템에 대한 침투·교란·공격·감시·여론 조작 기능은 없습니다. 게임 내 작전은 게임 상태에만 영향을 줍니다.</Note>
      </div>
    </div>
  );
}
function copy(text: string, notify: (s: string) => void) {
  const fallback = () => { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); notify(ok ? '복사했습니다' : '복사할 수 없어 아래 텍스트를 직접 선택하세요'); };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => notify('복사했습니다'), fallback); else fallback();
}
function download(name: string, text: string, type: string, notify: (s: string) => void) {
  const cl = (window as unknown as { claude?: { use?: (n: string) => Promise<{ save: (o: { filename: string; data: string }) => Promise<unknown> } | null> } }).claude;
  if (cl?.use) { void cl.use('downloads').then((d) => { if (!d) { notify('이 화면에서는 파일 저장을 쓸 수 없습니다 — 복사를 사용하세요'); return; } d.save({ filename: name, data: text }).then(() => notify('파일 저장 요청 완료'), () => notify('파일 저장이 취소되었거나 실패했습니다 — 복사를 사용하세요')); }); return; }
  try { const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); }
  catch { notify('이 환경에서는 다운로드가 막혀 있습니다 — 복사를 사용하세요'); }
}
function ExportBody({ payload }: { payload: GeneratedReport | { raw: string; name: string } }) {
  const notify = useStore((s) => s.notify);
  const isRaw = 'raw' in payload;
  const [fmt, setFmt] = useState<'md' | 'json' | 'csv'>(isRaw ? 'csv' : 'md');
  const text = isRaw ? payload.raw : fmt === 'md' ? toMarkdown(payload) : fmt === 'json' ? toJSON(payload) : toCSV(payload);
  const name = isRaw ? payload.name : `${payload.type.replace(/\s+/g, '_')}_${payload.createdAt.slice(0, 10)}.${fmt}`;
  return <>
    <h2>{isRaw ? '내보내기' : `${payload.type} — ${payload.title}`}</h2>
    {!isRaw && <div className="chips">{(['md', 'json', 'csv'] as const).map((f) => <button key={f} className={fmt === f ? 'on' : ''} onClick={() => setFmt(f)}>{f === 'md' ? 'Markdown' : f.toUpperCase()}</button>)}</div>}
    <textarea className="exp" readOnly value={text} data-testid="export-text" />
    <div className="btnrow"><button className="primary" onClick={() => copy(text, notify)}>복사</button><button onClick={() => download(name, text, fmt === 'json' ? 'application/json' : fmt === 'csv' ? 'text/csv' : 'text/markdown', notify)}>파일로 저장</button></div>
  </>;
}
function SaveBody() {
  const save = useStore((s) => s.saveLocal), load = useStore((s) => s.loadLocal), imp = useStore((s) => s.importSave), g = useStore((s) => s.game), notify = useStore((s) => s.notify), setModal = useStore((s) => s.setModal), reset = () => useStore.setState({ game: null, modal: null });
  const [txt, setTxt] = useState('');
  const peek = (n: number) => { try { const s = localStorage.getItem(`gz.save.${n}`); if (!s) return '비어 있음'; const j = JSON.parse(s); return `${j.savedAt?.slice(0, 16).replace('T', ' ')} · ${j.game?.mode} · ${ROLE_BY_ID[j.game?.role]?.ko ?? ''}`; } catch { return '저장소 사용 불가'; } };
  return <>
    <h2>저장 · 불러오기</h2>
    <table className="stack"><tbody>{[1, 2, 3].map((n) => <tr key={n}><td>슬롯 {n}</td><td>{peek(n)}</td><td><button onClick={() => { save(String(n)); setModal({ kind: 'save' }); }}>저장</button><button onClick={() => { if (load(String(n))) setModal(null); }}>불러오기</button></td></tr>)}</tbody></table>
    <h3>파일로 옮기기</h3>
    <div className="btnrow wrap"><button onClick={() => g && copy(serialize(g), notify)}>현재 상태 JSON 복사</button><button onClick={() => g && download(`greyzone_save_${new Date().toISOString().slice(0, 10)}.json`, serialize(g), 'application/json', notify)}>JSON 파일로 저장</button></div>
    <textarea className="exp small" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="저장 JSON을 붙여넣고 가져오기" />
    <div className="btnrow"><button onClick={() => { imp(txt); setModal(null); }} disabled={!txt.trim()}>가져오기</button><button onClick={reset}>처음 화면으로</button></div>
  </>;
}
function OutcomeBody() {
  const g = useStore((s) => s.game)!, setModal = useStore((s) => s.setModal), newGame = useStore((s) => s.newGame);
  const o = g.outcome; if (!o) return null;
  return <>
    <h2>{o.kind === 'win' ? '임무 완수' : o.kind === 'lose' ? '작전 실패' : '사후 검토(AAR)'}</h2>
    <p>{o.reason}</p><Kv k="종합 평가" v={`${o.score.toFixed(1)} / 100`} /><Kv k="게임 시각" v={o.at.slice(0, 16).replace('T', ' ')} />
    {SCORE_KEYS.map((k) => <Bar key={k} label={SCORE_KO[k]} value={g.metrics[k]} />)}
    {g.campaign?.debriefs.map((d, i) => <p key={i} className="note">{d}</p>)}
    <div className="btnrow"><button className="primary" onClick={() => newGame(g.mode, g.role, g.replay ? { replayId: g.replay.id } : g.mode === 'SANDBOX' ? { sandbox: defaultSandbox() } : {})}>다시 시작</button>{o.kind !== 'lose' && <button onClick={() => { g.outcome = { ...o, kind: 'review' }; setModal(null); useStore.setState({ speed: 0 }); }}>계속 검토</button>}<button onClick={() => useStore.setState({ game: null, modal: null })}>처음 화면</button></div>
  </>;
}
function HelpBody() {
  return <>
    <h2>도움말</h2>
    <ul>
      <li><b>데이터 표시</b>: LIVE(실시간 수집) · CACHED(수집 시각이 있는 과거 실제 데이터) · REFERENCE(기준일 있는 검증 자료) · SIM(가상 계산) · FAILED/BLOCKED(수집 실패·차단).</li>
      <li><b>사건 피드</b>(왼쪽): WHITE 참고 → BLUE 관찰 → YELLOW 주의 → ORANGE 경계 → RED 심각. 클릭하면 오른쪽에 사실·미확인 주장·출처·가설·대안 가설·정보 공백·대응 선택지가 나옵니다.</li>
      <li><b>대응</b>: 부서에 수집·분석 작업을 배정하거나(시간·예산 소모), 위기 대응 임무를 시작하거나, 정책 수단을 씁니다. 근거 없이 행위자를 지목하면 정확도·외교 신뢰도 점수가 깎입니다.</li>
      <li><b>시간</b>: 아래 독의 재생 버튼으로 실시간·1시간·1일·1주·1개월·1년 단위로 진행합니다. 캠페인·재현의 결정 지점에서는 시계가 멈춥니다.</li>
      <li><b>단축키</b>: Space 일시정지/재생 · 1~9 탭 이동 · Esc 창 닫기.</li>
      <li><b>패배 조건</b>: 사회 안정도 20 미만 3일, 예산 −300 이하 7일, 글로벌 긴장도 95 이상 7일, 외교 신뢰도 10 미만.</li>
    </ul>
    <Note>경제·방산 계산식은 국가경제 탭의 '모델 공식'에서 공개합니다. 모든 예측은 조건부 시나리오이며 실제 투자·정책 판단에 쓰면 안 됩니다.</Note>
  </>;
}
export function Modals() {
  const modal = useStore((s) => s.modal), setModal = useStore((s) => s.setModal);
  if (!modal) return null;
  const close = modal.kind !== 'outcome';
  return <div className="modal-bg" onClick={(e) => { if (close && e.target === e.currentTarget) setModal(null); }}>
    <div className="modal" role="dialog" aria-modal="true">
      {close && <button className="x" aria-label="닫기" onClick={() => setModal(null)}>×</button>}
      {modal.kind === 'export' && <ExportBody payload={modal.payload as GeneratedReport} />}
      {modal.kind === 'save' && <SaveBody />}
      {modal.kind === 'outcome' && <OutcomeBody />}
      {modal.kind === 'help' && <HelpBody />}
    </div>
  </div>;
}
/** 캠페인/재현 결정 카드 — 결정 전에는 해당 시나리오 시계가 멈춘다 */
export function DecisionCard() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game), bump = useStore((s) => s.bump);
  if (!g) return null;
  if (g.campaign?.pending) {
    const act = ACTS[g.campaign.pending.act]; const d = act.decisions[g.campaign.pending.idx];
    return <div className="decision" data-testid="decision"><small>{act.title} · {act.codename} · 결정 지점(가상)</small><h3>{d.prompt}</h3>
      <div className="choices">{d.choices.map((c) => <button key={c.id} onClick={() => { decideCampaign(g, c.id); bump(); }}><b>{c.label}</b><small>{c.desc}</small>{c.cost ? <small>비용 {c.cost}</small> : null}</button>)}</div></div>;
  }
  if (g.replay?.pending) {
    const sc = REPLAY_BY_ID[g.replay.id]; const d = sc.decisions.find((x) => x.id === g.replay!.pending)!;
    return <div className="decision" data-testid="decision"><small>{sc.ko} · {d.at.slice(0, 10)} 시점 · 가상 대안 정책</small><h3>{d.prompt}</h3>
      <div className="choices">{d.options.map((o) => <button key={o.id} onClick={() => { decideReplay(g, o.id); bump(); }}><b>{o.label}</b><small>{o.note}</small></button>)}</div></div>;
  }
  if (g.replay && !g.outcome && g.replay.revealed.length === 0) { const sc = REPLAY_BY_ID[g.replay.id]; return <div className="decision brief"><small>CRISIS REPLAY · {sc.ko} · {sc.start.slice(0, 10)} 시작</small><p>{sc.brief}</p><small>당시 공개된 정보만 시각 순서대로 들어옵니다. 시간을 진행하세요(+1일·+1주). 현재(2026년) 분쟁·위성 레이어는 이 모드에서 꺼져 있습니다.</small></div>; }
  if (g.campaign && !g.outcome) { const act = ACTS[g.campaign.act]; if (act && g.campaign.hour < 2) return <div className="decision brief"><small>{act.title} · {act.codename}</small><p>{act.brief}</p><small>목표: {act.objectives.map((o) => o.text).join(' · ')}</small></div>; }
  return null;
}
export const scoreNow = (g: Parameters<typeof compositeScore>[0]) => compositeScore(g);
