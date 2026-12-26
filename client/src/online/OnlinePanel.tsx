import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, setToken, getToken, idem, ReconnectingWS, wsUrl, type WsState } from './api';
import { useStore } from '../store';
import { serialize, deserialize } from '../engine/game';
import { SANDBOX } from '../adapters/sources';
import { detectPII } from '../engine/sanitize';
import { Section, Kv, Note, Empty, Bar } from '../ui/components';

type Any = Record<string, any>;
const STAT_KO: Record<string, string> = { analysis: '분석력', osint: '공개정보 수집', economics: '경제 이해', diplomacy: '외교·협상', security: '보안 역량', leadership: '리더십', influence: '영향력', tech: '기술' };
type View = 'home' | 'chat' | 'orgs' | 'exchange' | 'contracts' | 'company' | 'security' | 'saves';
const VIEWS: [View, string][] = [['home', '대시보드'], ['chat', '채팅'], ['orgs', '조직'], ['exchange', '보고서·정보거래소'], ['contracts', '계약'], ['company', '기업'], ['security', '개인 보안'], ['saves', '서버 저장']];

export default function OnlinePanel() {
  const server = useStore((s) => s.server), notify = useStore((s) => s.notify);
  const [me, setMe] = useState<Any | null>(null); const [view, setView] = useState<View>('home'); const [ws, setWs] = useState<WsState>('closed');
  const [chat, setChat] = useState<Any[]>([]); const [tick, setTick] = useState(0); const sock = useRef<ReconnectingWS | null>(null);
  const reload = async () => { try { setMe(await api('/me')); } catch { setMe(null); } };
  useEffect(() => { if (server && getToken()) void reload(); }, [server]);
  useEffect(() => {
    if (!me?.user) return;
    const s = new ReconnectingWS(wsUrl, (m) => {
      if (m.type === 'chat.msg') setChat((c) => [...c.slice(-199), m]);
      else if (m.type === 'intel.new') { const st = useStore.getState(); st.live.schedule.server.nextAt = 0; void st.liveTick(); }
      else if (m.type === 'notice') notify(String(m.text));
      if (['ledger.update', 'contract.update', 'exchange.update', 'org.update', 'world.tick'].includes(m.type)) setTick((t) => t + 1);
    }, setWs);
    sock.current = s; s.connect(); return () => s.close();
  }, [me?.user?.id]);
  if (SANDBOX || !server) return (
    <div className="tabpage"><h2>온라인 월드 (WORLD ORDER ONLINE)</h2>
      <Note>{SANDBOX ? '이 화면은 아티팩트 보안 환경이라 외부 서버에 연결할 수 없습니다.' : '게임 서버(FastAPI)가 감지되지 않았습니다.'} 온라인 기능(회원가입·캐릭터·채팅·조직·정보거래소·계약·기업·개인 보안·서버 저장)은 배포 패키지의 서버를 실행한 뒤 http://localhost:8000 으로 접속하면 사용할 수 있습니다.</Note>
      <pre className="raw">cd server && pip install -r requirements.txt && uvicorn app.main:app --port 8000</pre></div>
  );
  if (!me?.user) return <Auth onDone={reload} />;
  if (!me.character) return <CreateChar onDone={reload} />;
  return (
    <div className="tabpage online">
      <h2>온라인 월드 — {me.character.name} <small>({me.character.archetype_ko}) · WS {ws === 'open' ? '연결됨' : ws === 'reconnecting' ? '재연결 중…' : ws}</small></h2>
      <nav className="chips">{VIEWS.map(([k, l]) => <button key={k} data-testid={`nav-${k}`} className={view === k ? 'on' : ''} onClick={() => setView(k)}>{l}</button>)}<button onClick={async () => { await api('/auth/logout', 'POST').catch(() => {}); setToken(null); setMe(null); }}>로그아웃</button></nav>
      {view === 'home' && <Home me={me} tick={tick} />}
      {view === 'chat' && <Chat me={me} msgs={chat} sock={sock.current} setMsgs={setChat} />}
      {view === 'orgs' && <Orgs me={me} tick={tick} />}
      {view === 'exchange' && <Exchange me={me} tick={tick} />}
      {view === 'contracts' && <Contracts me={me} tick={tick} />}
      {view === 'company' && <Company me={me} tick={tick} />}
      {view === 'security' && <Security tick={tick} />}
      {view === 'saves' && <Saves />}
    </div>
  );
}
function useLoad<T>(path: string, deps: unknown[]): [T | null, () => void, string | null] {
  const [d, setD] = useState<T | null>(null), [err, setErr] = useState<string | null>(null);
  const load = () => { api<T>(path).then((x) => { setD(x); setErr(null); }).catch((e) => setErr(String(e.message || e))); };
  useEffect(load, deps); return [d, load, err];
}
function Auth({ onDone }: { onDone: () => void }) {
  const [u, setU] = useState(''), [p, setP] = useState(''), [t, setT] = useState(''), [mode, setMode] = useState<'login' | 'register'>('login'), [msg, setMsg] = useState('');
  const go = async (e: FormEvent) => { e.preventDefault(); try { if (mode === 'register') { await api('/auth/register', 'POST', { username: u, password: p }); setMsg('가입 완료 — 로그인하세요'); setMode('login'); return; } const r = await api<Any>('/auth/login', 'POST', { username: u, password: p, totp: t || undefined }); setToken(r.token); onDone(); } catch (er: any) { setMsg(er.message); } };
  return <form className="tabpage auth" onSubmit={go}><h2>{mode === 'login' ? '로그인' : '회원가입'}</h2><Note>개인정보 최소 수집: 아이디와 비밀번호만 저장합니다(argon2id 해시). 게임 내 보안과 실제 계정 보안은 분리됩니다.</Note><label>아이디<input data-testid="username" value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" /></label><label>비밀번호(10자 이상)<input data-testid="password" type="password" value={p} onChange={(e) => setP(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /></label>{mode === 'login' && <label>2단계 인증 코드(설정한 경우)<input value={t} onChange={(e) => setT(e.target.value)} inputMode="numeric" /></label>}<button data-testid="auth-submit" className="primary">{mode === 'login' ? '로그인' : '가입'}</button><button type="button" data-testid="auth-switch" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? '회원가입으로' : '로그인으로'}</button>{msg && <p data-testid="auth-msg" className="msg">{msg}</p>}</form>;
}
function CreateChar({ onDone }: { onDone: () => void }) {
  const [types] = useLoad<Any>('/characters/archetypes', []); const [name, setName] = useState(''), [arch, setArch] = useState('citizen'), [cc, setCc] = useState('KR'), [msg, setMsg] = useState('');
  return <div className="tabpage"><h2>캐릭터 생성</h2><p>처음부터 국가 지도자가 될 필요는 없습니다. 일반 시민으로 시작해 지식·자산·신뢰를 쌓아 조직을 만들 수 있습니다.</p>
    <label>캐릭터 이름<input data-testid="char-name" value={name} onChange={(e) => setName(e.target.value)} /></label>
    <label>국가<select value={cc} onChange={(e) => setCc(e.target.value)}>{['KR', 'US', 'JP', 'DE', 'GB', 'FR', 'PL', 'SG', 'IN', 'AU'].map((x) => <option key={x}>{x}</option>)}</select></label>
    <div className="cards">{(types?.archetypes || []).map((a: Any) => <button key={a.id} data-testid={`arch-${a.id}`} className={`card ${arch === a.id ? 'on' : ''}`} onClick={() => setArch(a.id)}><b>{a.ko}</b><small>{a.play}</small><small>시작 자금 {a.cash.toLocaleString()} GZ$</small></button>)}</div>
    <button data-testid="char-create" className="primary" onClick={async () => { try { await api('/characters', 'POST', { name, archetype: arch, country: cc }); onDone(); } catch (e: any) { setMsg(e.message); } }}>생성</button>{msg && <p className="msg">{msg}</p>}</div>;
}
function Home({ me, tick }: { me: Any; tick: number }) {
  const [a, loadA] = useLoad<Any>('/assets', [tick]); const [w] = useLoad<Any>('/world', [tick]); const [cat] = useLoad<Any>('/assets/catalog', []); const notify = useStore((s) => s.notify);
  const [amt, setAmt] = useState('');
  const c = me.character;
  return <div className="grid2">
    <Section title="개인 자산(게임 화폐 GZ$ — 실제 화폐와 무관)"><Kv k="현금" v={<span data-testid="cash">{a?.wallet?.toLocaleString() ?? '—'}</span>} /><Kv k="예금(일 이자)" v={a?.deposit?.toLocaleString() ?? '—'} /><Kv k="보유 품목" v={(a?.items || []).map((i: Any) => i.ko).join(', ') || '없음'} /><Kv k="생활비·세금(일)" v={a ? `${a.living_cost} / 소득세 ${a.tax_rate}%` : '—'} />
      <div className="btnrow"><input value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="금액" inputMode="numeric" /><button onClick={async () => { try { await api('/assets/deposit', 'POST', { amount: +amt, idempotency_key: idem() }); loadA(); } catch (e: any) { notify(e.message); } }}>예금</button><button onClick={async () => { try { await api('/assets/withdraw', 'POST', { amount: +amt, idempotency_key: idem() }); loadA(); } catch (e: any) { notify(e.message); } }}>인출</button></div>
      <h4>구매(컴퓨터·서버·교육·보험·부동산 등)</h4><div className="btnrow wrap">{(cat?.items || []).map((i: Any) => <button key={i.id} title={i.effect} onClick={async () => { try { await api('/assets/buy', 'POST', { item: i.id, idempotency_key: idem() }); loadA(); notify(`${i.ko} 구매`); } catch (e: any) { notify(e.message); } }}>{i.ko}<small> {i.price.toLocaleString()}</small></button>)}</div>
      <h4>최근 원장</h4><ul className="mini">{(a?.ledger || []).slice(0, 8).map((l: Any) => <li key={l.id}>{l.amount > 0 ? '+' : ''}{l.amount.toLocaleString()} · {l.memo}</li>)}</ul></Section>
    <Section title="캐릭터·월드"><Kv k="유형" v={c.archetype_ko} /><Kv k="국가" v={c.country} /><Kv k="평판(사회적 신뢰)" v={c.stats.trust} /><Kv k="피로도" v={c.stats.fatigue} />{Object.entries(c.stats).filter(([k]) => !['trust', 'fatigue'].includes(k)).map(([k, v]) => <Bar key={k} label={STAT_KO[k] ?? k} value={v as number} />)}
      {w && <><h4>공유 월드(서버 시뮬레이션)</h4><Kv k="월드 시각" v={w.sim_time} /><Kv k="가상 유가/운임/긴장도" v={`${w.global.oil.toFixed(1)} / ${w.global.freight.toFixed(0)} / ${w.global.gpr.toFixed(0)}`} /><Kv k="접속자" v={w.online} /><Kv k="최근 실제 사건(서버 수집)" v={w.recent_events} /></>}</Section>
  </div>;
}
function Chat({ me, msgs, sock, setMsgs }: { me: Any; msgs: Any[]; sock: ReconnectingWS | null; setMsgs: (f: (m: Any[]) => Any[]) => void }) {
  const [ch, setCh] = useState('global'), [txt, setTxt] = useState(''), [to, setTo] = useState(''); const notify = useStore((s) => s.notify);
  const channels = ['global', `country:${me.character.country}`, ...(me.orgs || []).map((o: Any) => `org:${o.id}`)];
  const channel = ch === 'dm' ? `dm:${to}` : ch;
  useEffect(() => { if (ch !== 'dm') api<Any>(`/chat/history?channel=${encodeURIComponent(ch)}`).then((r) => setMsgs((m) => [...m.filter((x) => x.channel !== ch), ...r.messages])).catch(() => {}); }, [ch]);
  const shown = msgs.filter((m) => ch === 'dm' ? String(m.channel).startsWith('dm:') : m.channel === ch);
  return <div className="chat">
    <div className="chips">{channels.map((c) => <button key={c} className={ch === c ? 'on' : ''} onClick={() => setCh(c)}>{c.startsWith('org:') ? `조직 ${(me.orgs || []).find((o: Any) => `org:${o.id}` === c)?.name}` : c === 'global' ? '글로벌' : '국가'}</button>)}<button className={ch === 'dm' ? 'on' : ''} onClick={() => setCh('dm')}>개인 메시지</button>{ch === 'dm' && <input placeholder="상대 아이디" value={to} onChange={(e) => setTo(e.target.value)} />}</div>
    <ul className="msgs" data-testid="chat-list">{shown.map((m) => <li key={m.id}><b>{m.from}</b> {m.text} <small>{String(m.at).slice(11, 16)}</small>{m.from !== me.user.username && <><button className="link small" onClick={() => api('/chat/report', 'POST', { message_id: m.id, reason: '부적절' }).then(() => notify('신고 접수'))}>신고</button><button className="link small" onClick={() => api('/chat/block', 'POST', { username: m.from }).then(() => notify('차단됨'))}>차단</button></>}</li>)}{!shown.length && <Empty>메시지 없음</Empty>}</ul>
    <form onSubmit={(e) => { e.preventDefault(); if (!txt.trim()) return; const pii = detectPII(txt); if (pii.length) { notify(`개인정보로 보이는 내용(${pii.join(', ')})은 보낼 수 없습니다`); return; } if (!sock?.send({ type: 'chat.send', channel, text: txt })) notify('연결 대기 중'); setTxt(''); }}><input data-testid="chat-input" value={txt} onChange={(e) => setTxt(e.target.value)} maxLength={500} placeholder="메시지(괴롭힘·개인정보 공개·폭력 선동 금지)" /><button data-testid="chat-send">전송</button></form>
  </div>;
}
function Orgs({ me, tick }: { me: Any; tick: number }) {
  const [list, load] = useLoad<Any>('/orgs', [tick]); const [types] = useLoad<Any>('/orgs/types', []); const notify = useStore((s) => s.notify);
  const [f, setF] = useState({ name: '', type: 'research', purpose: '', charter: '', open: true }); const [amt, setAmt] = useState('');
  const act = async (p: string, b?: unknown) => { try { await api(p, 'POST', b); load(); } catch (e: any) { notify(e.message); } };
  return <div className="grid2">
    <Section title="조직 목록">{(list?.orgs || []).map((o: Any) => <div key={o.id} className="card" data-testid={`org-${o.name}`}><b>{o.name}</b> <small>{o.type_ko} · 회원 {o.members} · 금고 {o.treasury.toLocaleString()}</small><p>{o.purpose}</p>{o.is_member ? <div className="btnrow wrap"><span className="chip">회원({o.my_role})</span><input value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="출자액" /><button onClick={() => act(`/orgs/${o.id}/deposit`, { amount: +amt, idempotency_key: idem() })}>금고 출자</button><button onClick={() => act(`/orgs/${o.id}/proposals`, { title: '운영비 집행', amount: Math.max(1, +amt || 100), to: me.user.username })}>지출 안건 발의</button><button onClick={() => act(`/orgs/${o.id}/leave`)}>탈퇴</button></div> : <button data-testid={`join-${o.name}`} onClick={() => act(`/orgs/${o.id}/join`)}>{o.open ? '가입' : '가입 신청'}</button>}
      {(o.proposals || []).filter((p: Any) => p.status === 'open').map((p: Any) => <div key={p.id} className="row">안건: {p.title} {p.amount} → {p.to} (찬 {p.yes}/반 {p.no}) {o.is_member && <><button onClick={() => act(`/orgs/${o.id}/proposals/${p.id}/vote`, { yes: true })}>찬성</button><button onClick={() => act(`/orgs/${o.id}/proposals/${p.id}/vote`, { yes: false })}>반대</button></>}</div>)}</div>)}</Section>
    <Section title="조직 설립(설립비 1,000 GZ$)"><label>조직명<input data-testid="org-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label><label>유형<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{(types?.types || []).map((t: Any) => <option key={t.id} value={t.id}>{t.ko}</option>)}</select></label><label>설립 목적<input value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} /></label><label>정관<textarea value={f.charter} onChange={(e) => setF({ ...f, charter: e.target.value })} /></label><label className="chk"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, open: e.target.checked })} /> 자유 가입</label><button data-testid="org-create" className="primary" onClick={() => act('/orgs', f)}>설립</button><Note>가상 비국가 행위자·정치조직 유형은 추상화된 영향력 경쟁만 다룹니다. 폭력 조직의 결성·모집·공격 준비 기능은 없습니다.</Note></Section>
  </div>;
}
function Exchange({ me, tick }: { me: Any; tick: number }) {
  const [list, load] = useLoad<Any>('/exchange', [tick]); const [mine, loadMine] = useLoad<Any>('/reports?mine=1', [tick]); const notify = useStore((s) => s.notify);
  const [r, setR] = useState({ title: '', summary: '', body: '', region: 'KR', category: 'economy', confidence: 60, sources: '' }); const [price, setPrice] = useState('300'); const [view, setView] = useState<Any | null>(null);
  const act = async (p: string, b?: unknown) => { try { const x = await api<Any>(p, 'POST', b); load(); loadMine(); return x; } catch (e: any) { notify(e.message); } };
  return <div className="grid2">
    <Section title="정보거래소(에스크로 보호)">{(list?.listings || []).map((l: Any) => <div key={l.id} className="card" data-testid={`listing-${l.title}`}><b>{l.title}</b> <small>{l.seller} · 평판 {l.seller_rating ?? '—'} · 정확도 기록 {l.seller_accuracy ?? '—'} · {l.price} GZ$</small><p>{l.summary}</p><small>출처 {l.source_count}개 · 신뢰도 {l.confidence}</small>{l.seller !== me.user.username && !l.purchased && <button data-testid={`buy-${l.title}`} onClick={() => act(`/exchange/${l.id}/buy`, { idempotency_key: idem() })}>구매</button>}{l.purchased && <><button onClick={async () => setView(await api(`/reports/${l.report_id}`))}>열람</button>{l.purchase_status === 'escrow' && <button data-testid={`confirm-${l.title}`} onClick={() => act(`/exchange/purchases/${l.purchase_id}/confirm`)}>수령 확인(에스크로 해제)</button>}{!l.rated && <span>{[1, 2, 3, 4, 5].map((s) => <button key={s} className="link small" onClick={() => act(`/exchange/purchases/${l.purchase_id}/rate`, { stars: s })}>★{s}</button>)}</span>}</>}</div>)}{!list?.listings?.length && <Empty>판매 중인 보고서 없음</Empty>}
      {view && <div className="card"><h4>{view.title}</h4><pre className="raw">{view.body}</pre><small>출처: {(view.sources || []).join(', ')}</small><button onClick={() => setView(null)}>닫기</button></div>}</Section>
    <Section title="분석보고서 작성·판매"><label>제목<input data-testid="rep-title" value={r.title} onChange={(e) => setR({ ...r, title: e.target.value })} /></label><label>요약<input data-testid="rep-summary" value={r.summary} onChange={(e) => setR({ ...r, summary: e.target.value })} /></label><label>본문<textarea data-testid="rep-body" value={r.body} onChange={(e) => setR({ ...r, body: e.target.value })} /></label><label>출처(쉼표 구분, 실제 개인정보·탈취 데이터 금지)<input value={r.sources} onChange={(e) => setR({ ...r, sources: e.target.value })} /></label><label>신뢰도 {r.confidence}<input type="range" min={0} max={100} value={r.confidence} onChange={(e) => setR({ ...r, confidence: +e.target.value })} /></label>
      <button data-testid="rep-create" onClick={() => act('/reports', { ...r, sources: r.sources.split(',').map((s) => s.trim()).filter(Boolean) })}>저장</button>
      <h4>내 보고서</h4>{(mine?.reports || []).map((x: Any) => <div key={x.id} className="row">{x.title} {x.listed ? <span className="chip">판매 중</span> : <><input value={price} onChange={(e) => setPrice(e.target.value)} style={{ width: 80 }} /><button data-testid={`list-${x.title}`} onClick={() => act('/exchange/list', { report_id: x.id, price: +price })}>판매 등록</button></>}</div>)}
      <Note>표절(유사도 85% 이상)·동일 내용 중복 판매는 서버에서 거부됩니다. 평가는 구매자만 1회 가능합니다.</Note></Section>
  </div>;
}
function Contracts({ me, tick }: { me: Any; tick: number }) {
  const [list, load] = useLoad<Any>('/contracts', [tick]); const [kinds] = useLoad<Any>('/contracts/kinds', []); const notify = useStore((s) => s.notify);
  const [f, setF] = useState({ counterparty: '', kind: 'research', title: '', terms: '', amount: 500, deadline_hours: 72, i_am: 'client' }); const [deliv, setDeliv] = useState('');
  const act = async (p: string, b?: unknown) => { try { await api(p, 'POST', b); load(); } catch (e: any) { notify(e.message); } };
  return <div className="grid2">
    <Section title="내 계약">{(list?.contracts || []).map((c: Any) => { const client = c.client === me.user.username; return <div key={c.id} className="card" data-testid={`contract-${c.title}`}><b>{c.title}</b> <small>{c.kind_ko} · {c.amount} GZ$ · 의뢰인 {c.client} → 수행자 {c.provider} · 상태 <span data-testid={`cstatus-${c.title}`}>{c.status}</span> · 기한 {c.deadline}</small><p>{c.terms}</p>
      <div className="btnrow wrap">{c.status === 'proposed' && c.created_by !== me.user.username && <button data-testid={`accept-${c.title}`} onClick={() => act(`/contracts/${c.id}/accept`)}>수락</button>}{c.status === 'accepted' && client && <button data-testid={`fund-${c.title}`} onClick={() => act(`/contracts/${c.id}/fund`, { idempotency_key: idem() })}>에스크로 입금</button>}{c.status === 'funded' && !client && <><input value={deliv} onChange={(e) => setDeliv(e.target.value)} placeholder="납품 내용" /><button data-testid={`deliver-${c.title}`} onClick={() => act(`/contracts/${c.id}/deliver`, { deliverable: deliv || '납품' })}>납품</button></>}{c.status === 'delivered' && client && <button data-testid={`approve-${c.title}`} onClick={() => act(`/contracts/${c.id}/approve`)}>승인·대금 지급</button>}{['funded', 'delivered'].includes(c.status) && <button onClick={() => act(`/contracts/${c.id}/dispute`, { reason: '이행 조건 분쟁' })}>분쟁 제기</button>}</div>{c.deliverable && <small>납품물: {c.deliverable}</small>}</div>; })}{!list?.contracts?.length && <Empty>계약 없음</Empty>}</Section>
    <Section title="계약 제안"><label>상대 아이디<input data-testid="c-counterparty" value={f.counterparty} onChange={(e) => setF({ ...f, counterparty: e.target.value })} /></label><label>유형<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{(kinds?.kinds || []).map((k: Any) => <option key={k.id} value={k.id}>{k.ko}</option>)}</select></label><label>제목<input data-testid="c-title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label><label>이행 조건<textarea value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></label><label>금액<input data-testid="c-amount" type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: +e.target.value })} /></label><label>기한(게임 시간)<input type="number" value={f.deadline_hours} onChange={(e) => setF({ ...f, deadline_hours: +e.target.value })} /></label><label>나의 역할<select value={f.i_am} onChange={(e) => setF({ ...f, i_am: e.target.value })}><option value="client">의뢰인(대금 지급)</option><option value="provider">수행자(대금 수령)</option></select></label><button data-testid="c-create" className="primary" onClick={() => act('/contracts', f)}>제안</button><Note>분쟁은 운영자가 조정합니다(환불·지급·분할). 기한 내 미납품 시 에스크로가 자동 환불됩니다.</Note></Section>
  </div>;
}
function Company({ me, tick }: { me: Any; tick: number }) {
  const [list, load] = useLoad<Any>('/companies', [tick]); const [sectors] = useLoad<Any>('/companies/sectors', []); const notify = useStore((s) => s.notify);
  const [f, setF] = useState({ name: '', sector: 'software', capital: 5000 }); const [hire, setHire] = useState({ username: '', salary: 100 }); const [amt, setAmt] = useState('500');
  const act = async (p: string, b?: unknown) => { try { await api(p, 'POST', b); load(); } catch (e: any) { notify(e.message); } };
  return <div className="grid2">
    <Section title="기업">{(list?.companies || []).map((c: Any) => <div key={c.id} className="card"><b>{c.name}</b> <small>{c.sector_ko} · 대표 {c.owner} · 금고 {c.treasury.toLocaleString()} · 기술 {c.tech} · 직원 {c.employees} · 최근 일매출 {c.last_revenue}</small>{c.owner === me.user.username && <div className="btnrow wrap"><input value={hire.username} onChange={(e) => setHire({ ...hire, username: e.target.value })} placeholder="채용할 아이디" /><input type="number" value={hire.salary} onChange={(e) => setHire({ ...hire, salary: +e.target.value })} style={{ width: 80 }} /><button onClick={() => act(`/companies/${c.id}/hire`, hire)}>고용 제안</button><input value={amt} onChange={(e) => setAmt(e.target.value)} style={{ width: 80 }} /><button onClick={() => act(`/companies/${c.id}/invest`, { amount: +amt, idempotency_key: idem() })}>R&D 투자</button></div>}</div>)}
      <h4>받은 고용 제안</h4>{(list?.offers || []).map((o: Any) => <div key={o.id} className="row">{o.company} · 일급 {o.salary} <button onClick={() => act(`/companies/offers/${o.id}/accept`)}>수락</button></div>)}</Section>
    <Section title="기업 설립"><label>기업명<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label><label>업종<select value={f.sector} onChange={(e) => setF({ ...f, sector: e.target.value })}>{(sectors?.sectors || []).map((s: Any) => <option key={s.id} value={s.id}>{s.ko}</option>)}</select></label><label>자본금(최소 5,000)<input type="number" value={f.capital} onChange={(e) => setF({ ...f, capital: +e.target.value })} /></label><button className="primary" onClick={() => act('/companies', f)}>설립</button><Note>매출은 서버 월드의 업종 경기·직원 역량·기술 수준으로 계산되며, 급여는 일 단위로 기업 금고에서 지급됩니다.</Note></Section>
  </div>;
}
function Security({ tick }: { tick: number }) {
  const [s, load] = useLoad<Any>('/security', [tick]); const notify = useStore((s2) => s2.notify);
  return <div className="grid2"><Section title="개인 디지털 보안(게임 내 가상 환경)"><Note>보안 위협은 게임 내부의 추상 상태 변화로만 발생합니다. 실제 기기·계정·네트워크는 공격 대상이 될 수 없습니다.</Note>{s && Object.entries(s.scores).map(([k, v]) => <Bar key={k} label={s.labels[k]} value={v as number} />)}<Kv k="종합 보안 점수" v={s?.total} /><Kv k="사고 대응 준비도" v={s?.scores?.ir_readiness} /></Section>
    <Section title="조치">{(s?.actions || []).map((a: Any) => <button key={a.id} className="tool" onClick={async () => { try { await api('/security/action', 'POST', { action: a.id }); load(); } catch (e: any) { notify(e.message); } }}>{a.ko}<small>비용 {a.cost}</small></button>)}<h4>보안 로그</h4><ul className="mini">{(s?.log || []).slice(0, 12).map((l: Any, i: number) => <li key={i}>{l.at.slice(0, 16)} {l.text}</li>)}</ul></Section></div>;
}
function Saves() {
  const [list, load] = useLoad<Any>('/saves', []); const notify = useStore((s) => s.notify); const g = useStore((s) => s.game);
  return <Section title="서버 저장(싱글플레이 상황실 상태, 슬롯 5개·512KB)"><div className="btnrow wrap">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={async () => { if (!g) return; try { await api(`/saves/${n}`, 'PUT', { data: serialize(g) }); load(); notify(`서버 슬롯 ${n} 저장`); } catch (e: any) { notify(e.message); } }}>슬롯 {n}에 저장</button>)}</div>
    {(list?.saves || []).map((s: Any) => <div key={s.slot} className="row">슬롯 {s.slot} · {s.updated_at} · {(s.size / 1024).toFixed(0)}KB <button onClick={async () => { try { const r = await api<Any>(`/saves/${s.slot}`); useStore.setState({ game: deserialize(r.data), v: useStore.getState().v + 1 }); notify('불러오기 완료'); } catch (e: any) { notify(e.message); } }}>불러오기</button><button onClick={async () => { await api(`/saves/${s.slot}`, 'DELETE'); load(); }}>삭제</button></div>)}</Section>;
}
