/** 온라인 서버 API·WebSocket 클라이언트. 서버가 권위(authoritative)를 가지며 클라이언트는 수량·결과를 결정하지 않는다. */
export class ApiError extends Error { constructor(public status: number, msg: string) { super(msg); } }
let token: string | null = null;
try { token = sessionStorage.getItem('gz.token'); } catch { token = null; }
export const getToken = () => token;
export function setToken(t: string | null) { token = t; try { if (t) sessionStorage.setItem('gz.token', t); else sessionStorage.removeItem('gz.token'); } catch { /* 세션 저장 불가 */ } }
export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const txt = await r.text(); let j: unknown = null; try { j = txt ? JSON.parse(txt) : null; } catch { j = { detail: txt }; }
  if (!r.ok) throw new ApiError(r.status, (j as { detail?: string })?.detail ? String((j as { detail: unknown }).detail) : `HTTP ${r.status}`);
  return j as T;
}
export const idem = () => (crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
export type WsState = 'connecting' | 'open' | 'closed' | 'reconnecting';
/** 지수 백오프 재연결 WebSocket. 테스트를 위해 WebSocket 생성자를 주입할 수 있다. */
export class ReconnectingWS {
  ws: WebSocket | null = null; state: WsState = 'closed'; attempts = 0; private stopped = false; private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private url: () => string, private onMsg: (m: { type: string; [k: string]: unknown }) => void, private onState: (s: WsState) => void, private Ctor: typeof WebSocket = WebSocket, private baseDelay = 500, private maxDelay = 15000) {}
  connect() {
    this.stopped = false; this.set(this.attempts ? 'reconnecting' : 'connecting');
    const ws = new this.Ctor(this.url()); this.ws = ws;
    ws.onopen = () => { this.attempts = 0; this.set('open'); };
    ws.onmessage = (e) => { try { this.onMsg(JSON.parse(String(e.data))); } catch { /* 형식 오류 무시 */ } };
    ws.onclose = () => { this.ws = null; if (this.stopped) { this.set('closed'); return; } this.attempts++; const d = this.nextDelay(); this.set('reconnecting'); this.timer = setTimeout(() => this.connect(), d); };
    ws.onerror = () => { try { ws.close(); } catch { /* 무시 */ } };
  }
  nextDelay() { return Math.min(this.maxDelay, this.baseDelay * 2 ** Math.min(6, this.attempts - 1)); }
  send(o: unknown) { if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; } return false; }
  close() { this.stopped = true; if (this.timer) clearTimeout(this.timer); this.ws?.close(); this.set('closed'); }
  private set(s: WsState) { this.state = s; this.onState(s); }
}
export function wsUrl() { const p = location.protocol === 'https:' ? 'wss' : 'ws'; return `${p}://${location.host}/ws?token=${encodeURIComponent(token || '')}`; }
