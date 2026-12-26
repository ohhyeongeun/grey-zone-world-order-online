// 공통 유틸리티 — 결정적 난수, 지리 계산, 시간 포맷
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** 상태에 저장 가능한 난수: seed를 갱신하며 [0,1) 반환 */
export function nextRand(state: { seed: number }): number {
  const r = mulberry32(state.seed)();
  state.seed = (state.seed * 1664525 + 1013904223) >>> 0;
  return r;
}
export function gaussian(rand: () => number): number {
  const u = Math.max(1e-9, rand()), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371, p1 = (lat1 * Math.PI) / 180, p2 = (lat2 * Math.PI) / 180;
  const dp = p2 - p1, dl = ((lon2 - lon1) * Math.PI) / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
let idc = 0;
export function uid(prefix = 'id'): string {
  idc = (idc + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}-${idc.toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}
export const iso = (t: number | Date) => new Date(t).toISOString();
export function fmtUTC(t: number | string): string {
  const d = new Date(t);
  if (isNaN(d.getTime())) return '—';
  return d.toISOString().replace('T', ' ').slice(0, 16) + 'Z';
}
export function fmtLocal(t: number | string): string {
  const d = new Date(t);
  if (isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fmtNum(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || !isFinite(n)) return '—';
  return n.toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}
export function ago(t: string | number | null | undefined, now = Date.now()): string {
  if (!t) return '—';
  const s = (now - new Date(t).getTime()) / 1000;
  if (!isFinite(s)) return '—';
  if (s < 0) return '미래 시각';
  if (s < 90) return `${Math.round(s)}초 전`;
  if (s < 5400) return `${Math.round(s / 60)}분 전`;
  if (s < 172800) return `${Math.round(s / 3600)}시간 전`;
  return `${Math.round(s / 86400)}일 전`;
}
export function tokenize(s: string): Set<string> {
  return new Set(
    s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 1),
  );
}
export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let i = 0;
  for (const x of a) if (b.has(x)) i++;
  return i / (a.size + b.size - i);
}
export function canonicalUrl(u?: string): string | null {
  if (!u) return null;
  try {
    const x = new URL(u);
    [...x.searchParams.keys()].forEach((k) => { if (/^utm_|^fbclid$|^gclid$|^ref$/.test(k)) x.searchParams.delete(k); });
    return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/$/, '') + (x.search || '')).toLowerCase();
  } catch { return null; }
}
export function sum(a: number[]) { return a.reduce((x, y) => x + y, 0); }
export function mean(a: number[]) { return a.length ? sum(a) / a.length : 0; }
export function quantile(a: number[], q: number) {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y);
  const p = (s.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return s[lo] + (s[hi] - s[lo]) * (p - lo);
}
export function deepClone<T>(x: T): T { return JSON.parse(JSON.stringify(x)); }
