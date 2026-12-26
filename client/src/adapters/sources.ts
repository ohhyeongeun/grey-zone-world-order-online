/** 공개 데이터 어댑터(클라이언트 직접 호출용). 각 출처는 독립 모듈처럼 동작하며 상태(LIVE/FAILED/BLOCKED)를 보고한다.
 * - API 키가 필요한 출처(FRED, EIA, FIRMS, Cloudflare Radar, NVD, Comtrade, OpenDART 등)는 서버 어댑터에서만 호출한다(키를 프런트엔드에 두지 않음).
 * - 호출 실패 시 임의 데이터를 실제처럼 만들지 않는다. FAILED/BLOCKED로 표시하고 캐시(수집 시각 명시) 또는 SIM으로만 대체한다.
 * - 수집된 텍스트는 sanitize 후 데이터로만 취급한다. */
import type { AdapterStatus, Category, IntelEvent, Severity } from '../types';
import { makeEvent } from '../engine/fusion';
import { untrusted } from '../engine/sanitize';
import { COUNTRIES } from '../data/countries';
import { KEV_SNAPSHOT, KEV_META } from '../data/kev_snapshot';

export interface AdapterResult { events: IntelEvent[]; extra?: unknown; status: AdapterStatus }
export interface AdapterCtx { reliefwebAppname?: string; now: number }
export const SANDBOX = typeof window !== 'undefined' && /claudeusercontent|claude\.ai|anthropic/i.test(window.location.hostname);
let cspBlocked = false;
if (typeof document !== 'undefined') document.addEventListener('securitypolicyviolation', () => { cspBlocked = true; });

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 12000): Promise<Response> {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); }
}
function status(id: string, name: string, cadence: string, extra: Partial<AdapterStatus>): AdapterStatus { return { id, name, cadence, mode: 'FAILED', lastTry: new Date().toISOString(), ...extra }; }
function blocked(id: string, name: string, cadence: string): AdapterResult {
  return { events: [], status: status(id, name, cadence, { mode: 'BLOCKED', note: '실행 환경의 보안정책(CSP)이 외부 접속을 차단 — 로컬 실행 또는 서버 연결 시 LIVE' }) };
}
async function guarded(id: string, name: string, cadence: string, fn: () => Promise<AdapterResult>): Promise<AdapterResult> {
  if (SANDBOX || cspBlocked) return blocked(id, name, cadence);
  try { return await fn(); } catch (e) {
    const msg = e instanceof Error ? (e.name === 'AbortError' ? '시간 초과' : e.message) : String(e);
    return { events: [], status: status(id, name, cadence, { mode: cspBlocked ? 'BLOCKED' : 'FAILED', error: `${msg} (네트워크·CORS·서비스 중단 가능)` }) };
  }
}
const sev = (s: Severity) => s;
/** 문자열 → 짧은 안정 해시(FNV-1a). 같은 기사가 다시 수집돼도 같은 id가 되게 한다. */
export function hashStr(x: string): string { let h = 0x811c9dc5; for (let i = 0; i < x.length; i++) { h ^= x.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }

// ---------- USGS 지진 (CORS 허용 GeoJSON 피드, 키 불필요) ----------
/** feed: 첫 수집은 지난 7일(4.5_week), 이후 1분 간격 갱신은 가벼운 지난 1일(4.5_day) 피드 */
export function usgs(feed: '4.5_week' | '4.5_day' = '4.5_week'): Promise<AdapterResult> {
  return guarded('usgs', 'USGS 지진', '1분', async () => {
    const r = await fetchWithTimeout(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${feed}.geojson`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const events = (j.features || []).slice(0, 120).map((f: any) => {
      const p = f.properties || {}; const [lon, lat, depth] = f.geometry?.coordinates || [];
      const mag = Number(p.mag); const t = untrusted(p.title || p.place, 200);
      const alert = String(p.alert || '');
      let s: Severity = mag >= 7 ? 'RED' : mag >= 6 ? 'ORANGE' : mag >= 5.5 ? 'YELLOW' : 'BLUE';
      if (alert === 'red') s = 'RED'; else if (alert === 'orange' && s !== 'RED') s = 'ORANGE';
      return makeEvent({
        id: `usgs-${f.id}`, title: `규모 ${mag.toFixed(1)} 지진 — ${t.text}`, category: 'disaster', dataMode: 'LIVE', magnitude: mag, severity: sev(s),
        location: { latitude: lat, longitude: lon, precision: 'exact', place: untrusted(p.place, 120).text }, occurredAt: new Date(p.time).toISOString(), publishedAt: new Date(p.updated).toISOString(), collectedAt: now,
        sources: [{ id: `usgs-${f.id}`, name: t.text, publisher: 'USGS', url: p.url, publishedAt: new Date(p.updated).toISOString(), retrievedAt: now, reliability: 'A', credibility: 2, originKey: 'usgs', official: true, mode: 'LIVE' }],
        observedFacts: [`규모 ${mag} (USGS 자동/검토 해 — 이후 수정 가능)`, `깊이 ${depth ?? '—'} km`, ...(p.tsunami ? ['쓰나미 정보 플래그 표시(USGS)'] : []), ...(alert ? [`PAGER 경보 ${alert}`] : [])],
        tags: ['earthquake'], externalIds: [`usgs:${f.id}`], injectionFlag: t.flagged,
      });
    });
    return { events, status: status('usgs', 'USGS 지진', '1분', { mode: 'LIVE', lastOk: now, count: events.length }) };
  });
}
// ---------- GDACS 재난 경보 ----------
const GDACS_TAG: Record<string, string> = { EQ: 'earthquake', TC: 'cyclone', FL: 'flood', VO: 'volcano', DR: 'drought', WF: 'wildfire', TS: 'tsunami' };
export function gdacs(): Promise<AdapterResult> {
  return guarded('gdacs', 'GDACS 재난 경보', '5분', async () => {
    const to = new Date(), from = new Date(Date.now() - 7 * 864e5);
    const d = (x: Date) => x.toISOString().slice(0, 10);
    const r = await fetchWithTimeout(`https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&fromdate=${d(from)}&todate=${d(to)}&alertlevel=green;orange;red`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const events = (j.features || []).slice(0, 120).map((f: any) => {
      const p = f.properties || {}; const [lon, lat] = f.geometry?.coordinates || [];
      const lvl = String(p.alertlevel || '').toLowerCase(); const name = untrusted(p.name || p.eventname || p.description, 200);
      const s: Severity = lvl === 'red' ? 'RED' : lvl === 'orange' ? 'ORANGE' : 'BLUE';
      const mag = p.eventtype === 'EQ' ? Number(p.severitydata?.severity) : undefined;
      return makeEvent({
        id: `gdacs-${p.eventtype}-${p.eventid}`, title: `[GDACS ${p.eventtype}] ${name.text}`, category: 'disaster', dataMode: 'LIVE', severity: s, magnitude: isFinite(mag as number) ? mag : undefined,
        location: { latitude: lat, longitude: lon, precision: 'exact', country: undefined, place: untrusted(p.country, 80).text }, occurredAt: p.fromdate ? new Date(p.fromdate).toISOString() : null, publishedAt: p.datemodified ? new Date(p.datemodified).toISOString() : null, collectedAt: now,
        sources: [{ id: `gdacs-${p.eventid}`, name: name.text, publisher: 'GDACS (EC JRC·UN OCHA)', url: p.url?.report, retrievedAt: now, reliability: 'A', credibility: 2, originKey: 'gdacs', official: true, mode: 'LIVE' }],
        observedFacts: [`GDACS 경보 수준 ${p.alertlevel}`, ...(p.severitydata?.severitytext ? [untrusted(p.severitydata.severitytext, 160).text] : [])],
        tags: [GDACS_TAG[p.eventtype] || 'hazard'], externalIds: [`gdacs:${p.eventtype}:${p.eventid}`], injectionFlag: name.flagged,
      });
    });
    return { events, status: status('gdacs', 'GDACS 재난 경보', '5분', { mode: 'LIVE', lastOk: now, count: events.length }) };
  });
}
// ---------- ReliefWeb (사전 승인된 appname 필요 — 2025.11부터 강제) ----------
export function reliefweb(ctx: AdapterCtx): Promise<AdapterResult> {
  const name = 'ReliefWeb 인도주의 보고서';
  if (!ctx.reliefwebAppname) return Promise.resolve({ events: [], status: status('reliefweb', name, '30분', { mode: 'FAILED', needsKey: true, note: '사전 승인된 appname 필요(설정에서 입력). 2025-11-01부터 미승인 appname 차단' }) });
  return guarded('reliefweb', name, '30분', async () => {
    const r = await fetchWithTimeout(`https://api.reliefweb.int/v2/reports?appname=${encodeURIComponent(ctx.reliefwebAppname!)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit: 40, sort: ['date.created:desc'], fields: { include: ['title', 'date.created', 'source.name', 'source.shortname', 'primary_country.name', 'primary_country.iso3', 'primary_country.location', 'url_alias', 'disaster_type.name', 'theme.name'] } }),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const events = (j.data || []).map((d: any) => {
      const f = d.fields || {}; const t = untrusted(f.title, 220); const loc = f.primary_country?.location;
      const iso3 = f.primary_country?.iso3?.toUpperCase(); const c = COUNTRIES.find((x) => x.iso3 === iso3);
      const src = (f.source || []).map((s: any) => untrusted(s.shortname || s.name, 80).text);
      return makeEvent({
        id: `rw-${d.id}`, title: t.text, category: f.disaster_type ? 'disaster' : 'humanitarian', dataMode: 'LIVE', severity: 'BLUE',
        location: loc ? { latitude: loc.lat, longitude: loc.lon, precision: 'country', country: c?.iso2, place: f.primary_country?.name } : { latitude: null, longitude: null, precision: 'unknown' },
        occurredAt: null, publishedAt: f.date?.created ?? null, collectedAt: now,
        sources: [{ id: `rw-${d.id}`, name: t.text, publisher: `ReliefWeb / ${src.join(', ') || '출처 미상'}`, url: f.url_alias, publishedAt: f.date?.created, retrievedAt: now, reliability: 'B', credibility: 2, originKey: `rw-src:${src[0] || d.id}`, mode: 'LIVE' }],
        observedFacts: [`보고 기관: ${src.join(', ')}`], tags: (f.theme || []).slice(0, 3).map((x: any) => untrusted(x.name, 40).text), externalIds: [`reliefweb:${d.id}`], injectionFlag: t.flagged,
      });
    });
    return { events, status: status('reliefweb', name, '30분', { mode: 'LIVE', lastOk: now, count: events.length }) };
  });
}
// ---------- CelesTrak 공개 궤도 데이터(TLE) ----------
export interface TleRec { name: string; l1: string; l2: string; group: string }
export function celestrak(): Promise<AdapterResult> {
  return guarded('celestrak', 'CelesTrak 위성 궤도', '2시간', async () => {
    const recs: TleRec[] = [];
    for (const group of ['stations', 'gps-ops', 'geo']) {
      const r = await fetchWithTimeout(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const lines = (await r.text()).split(/\r?\n/).map((s) => s.trimEnd()).filter(Boolean);
      for (let i = 0; i + 2 < lines.length; i += 3) if (lines[i + 1].startsWith('1 ') && lines[i + 2].startsWith('2 ')) recs.push({ name: untrusted(lines[i], 40).text, l1: lines[i + 1], l2: lines[i + 2], group });
    }
    const now = new Date().toISOString();
    return { events: [], extra: recs.slice(0, 160), status: status('celestrak', 'CelesTrak 위성 궤도', '2시간', { mode: 'LIVE', lastOk: now, count: recs.length }) };
  });
}
// ---------- World Bank 지표 ----------
export const WB_INDICATORS: { code: string; field: string; ko: string }[] = [
  { code: 'NY.GDP.MKTP.CD', field: 'gdp', ko: '명목 GDP(US$)' }, { code: 'NY.GDP.MKTP.KD.ZG', field: 'growth', ko: '실질 GDP 성장률' },
  { code: 'FP.CPI.TOTL.ZG', field: 'cpi', ko: '소비자물가 상승률' }, { code: 'SL.UEM.TOTL.ZS', field: 'unemp', ko: '실업률(ILO 추정)' },
  { code: 'GC.DOD.TOTL.GD.ZS', field: 'debt', ko: '중앙정부 부채(%GDP)' }, { code: 'BN.CAB.XOKA.GD.ZS', field: 'ca', ko: '경상수지(%GDP)' },
  { code: 'MS.MIL.XPND.GD.ZS', field: 'defense', ko: '군사비(%GDP, SIPRI)' }, { code: 'EG.IMP.CONS.ZS', field: 'energyImp', ko: '에너지 순수입(% 사용량)' },
  { code: 'FI.RES.TOTL.CD', field: 'reserves', ko: '총 외환보유액(US$)' },
];
export function worldbank(): Promise<AdapterResult> {
  return guarded('worldbank', 'World Bank 지표', '24시간', async () => {
    const codes = COUNTRIES.map((c) => c.iso3).filter((x) => x !== 'TWN').join(';');
    const out: Record<string, Record<string, { value: number; year: string }>> = {};
    let n = 0;
    for (const ind of WB_INDICATORS) {
      const r = await fetchWithTimeout(`https://api.worldbank.org/v2/country/${codes}/indicator/${ind.code}?format=json&mrv=1&per_page=500`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      for (const row of (j?.[1] || [])) {
        if (row.value === null || row.value === undefined) continue;
        const iso3 = row.countryiso3code; (out[iso3] ||= {})[ind.field] = { value: Number(row.value), year: String(row.date) }; n++;
      }
    }
    const now = new Date().toISOString();
    return { events: [], extra: out, status: status('worldbank', 'World Bank 지표', '24시간', { mode: 'LIVE', lastOk: now, count: n }) };
  });
}
// ---------- CISA KEV (GitHub 공개 미러) ----------
export function kevToEvents(items: typeof KEV_SNAPSHOT, mode: 'LIVE' | 'CACHED', retrievedAt: string): IntelEvent[] {
  return items.slice(0, 60).map((k) => makeEvent({
    id: `kev-${k.cve}`, title: `[KEV] ${k.vendor} ${k.product} — ${k.name}`, category: 'cyber', dataMode: mode, severity: k.ransomware === 'Known' ? 'ORANGE' : 'YELLOW',
    occurredAt: null, publishedAt: `${k.added}T00:00:00Z`, collectedAt: retrievedAt,
    sources: [{ id: `kev-${k.cve}`, name: `${k.cve}: ${k.name}`, publisher: 'CISA KEV', url: `https://nvd.nist.gov/vuln/detail/${k.cve}`, publishedAt: `${k.added}T00:00:00Z`, retrievedAt, reliability: 'A', credibility: 1, originKey: 'cisa-kev', official: true, mode }],
    observedFacts: [`CISA KEV 등재(실제 악용 확인) ${k.added}`, `조치 기한(미 연방기관) ${k.due}`, `랜섬웨어 연계: ${k.ransomware === 'Known' ? '알려짐' : '미확인'}`, k.desc],
    tags: ['kev', k.vendor.toLowerCase(), ...(k.cwes || [])], externalIds: [`kev:${k.cve}`],
  }));
}
export function kevCached(): AdapterResult {
  return { events: kevToEvents(KEV_SNAPSHOT, 'CACHED', KEV_META.retrievedAt), status: { id: 'kev', name: 'CISA KEV(취약점)', cadence: '1시간', mode: 'CACHED', lastOk: KEV_META.retrievedAt, count: KEV_SNAPSHOT.length, note: `스냅샷 카탈로그 ${KEV_META.catalogVersion} (총 ${KEV_META.count}건 중 최근 150건 내장)` } };
}
export function kevLive(): Promise<AdapterResult> {
  return guarded('kev', 'CISA KEV(취약점)', '1시간', async () => {
    const r = await fetchWithTimeout('https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json', {}, 20000);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const v = (j.vulnerabilities || []).sort((a: any, b: any) => (a.dateAdded < b.dateAdded ? 1 : -1)).slice(0, 150).map((x: any) => ({ cve: x.cveID, vendor: untrusted(x.vendorProject, 60).text, product: untrusted(x.product, 60).text, name: untrusted(x.vulnerabilityName, 120).text, added: x.dateAdded, due: x.dueDate, ransomware: x.knownRansomwareCampaignUse, desc: untrusted(x.shortDescription, 240).text, cwes: (x.cwes || []).slice(0, 3) }));
    return { events: kevToEvents(v, 'LIVE', now), status: { id: 'kev', name: 'CISA KEV(취약점)', cadence: '1시간', mode: 'LIVE', lastOk: now, count: j.count, note: `카탈로그 ${j.catalogVersion}` } };
  });
}
// ---------- GDELT DOC 2.0 (언론 보도 — 좌표 없음, 제목 기반 지명 추정) ----------
const GDELT_CAT: [RegExp, Category][] = [[/sanction/i, 'sanctions'], [/cable|subsea/i, 'cable'], [/outage|internet shutdown|blackout/i, 'internet'], [/cyber|ransomware|hack/i, 'cyber'], [/ceasefire|talks|summit|diplomat/i, 'diplomacy'], [/missile|strike|attack|troops|war/i, 'conflict'], [/oil|lng|gas price|opec/i, 'energy'], [/shipping|port|canal|freight/i, 'logistics'], [/central bank|rate hike|rate cut/i, 'monetary'], [/satellite|orbit|gps jamming/i, 'space']];
export function gdelt(): Promise<AdapterResult> {
  return guarded('gdelt', 'GDELT 국제 보도', '15분', async () => {
    const q = encodeURIComponent('(sanctions OR ceasefire OR "undersea cable" OR "internet outage" OR missile OR "shipping disruption") sourcelang:english');
    const r = await fetchWithTimeout(`https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=artlist&format=json&maxrecords=75&timespan=24h&sort=datedesc`, {}, 30000);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const events = (j.articles || []).map((a: any, i: number) => {
      const t = untrusted(a.title, 220); const cat = GDELT_CAT.find(([re]) => re.test(t.text))?.[1] || 'media';
      const norm = t.text.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 80);
      const seen = a.seendate ? `${a.seendate.slice(0, 4)}-${a.seendate.slice(4, 6)}-${a.seendate.slice(6, 8)}T${a.seendate.slice(9, 11)}:${a.seendate.slice(11, 13)}:00Z` : now;
      return makeEvent({
        id: `gdelt-${hashStr(String(a.url || norm))}`, title: t.text, category: cat, dataMode: 'LIVE', severity: 'WHITE', publishedAt: seen, collectedAt: now,
        sources: [{ id: a.url, name: t.text, publisher: untrusted(a.domain, 60).text, url: a.url, publishedAt: seen, retrievedAt: now, reliability: 'C', credibility: 4, originKey: `title:${norm}`, mode: 'LIVE' }],
        unverifiedClaims: ['언론 보도 제목 — 본문·원 출처 확인 전'], tags: ['gdelt'], externalIds: [], injectionFlag: t.flagged,
      });
    });
    return { events, status: status('gdelt', 'GDELT 국제 보도', '15분', { mode: 'LIVE', lastOk: now, count: events.length }) };
  });
}
// ---------- TeleGeography 해저케이블(공개 지도 API, 라이선스 CC BY-NC-SA) ----------
export function cables(): Promise<AdapterResult> {
  return guarded('cables', 'TeleGeography 해저케이블', '24시간', async () => {
    const r = await fetchWithTimeout('https://www.submarinecablemap.com/api/v3/cable/cable-geo.json', {}, 20000);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); const now = new Date().toISOString();
    const lines: [number, number][][] = [];
    for (const f of (j.features || []).slice(0, 600)) {
      const g = f.geometry; const parts = g?.type === 'MultiLineString' ? g.coordinates : g?.type === 'LineString' ? [g.coordinates] : [];
      for (const p of parts) lines.push(p.filter((_: any, i: number) => i % 2 === 0 || i === p.length - 1).map(([lon, lat]: number[]) => [lat, lon]));
    }
    return { events: [], extra: lines, status: status('cables', 'TeleGeography 해저케이블', '24시간', { mode: 'LIVE', lastOk: now, count: lines.length, note: '© TeleGeography, CC BY-NC-SA 3.0' }) };
  });
}
// ---------- 서버(FastAPI) 연동 ----------
export async function detectServer(): Promise<boolean> {
  if (SANDBOX || typeof window === 'undefined' || window.location.protocol === 'file:') return false;
  try { const r = await fetchWithTimeout('/api/health', {}, 2500); return r.ok && (await r.json()).app === 'greyzone'; } catch { return false; }
}
export async function serverIntel(token?: string): Promise<{ events: IntelEvent[]; statuses: AdapterStatus[]; markets?: any; econ?: any }> {
  const h: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
  const [e, s, m] = await Promise.all([fetchWithTimeout('/api/intel/events?limit=300', { headers: h }), fetchWithTimeout('/api/intel/sources', { headers: h }), fetchWithTimeout('/api/intel/markets', { headers: h })]);
  const events = e.ok ? ((await e.json()).events as IntelEvent[]) : [];
  const statuses = s.ok ? ((await s.json()).sources as AdapterStatus[]).map((x) => ({ ...x, viaServer: true })) : [];
  const markets = m.ok ? await m.json() : undefined;
  return { events, statuses, markets };
}
/** 서버 전용 어댑터 목록(키 필요/CORS 불가) — UI 상태 표시용 */
export const SERVER_ONLY: { id: string; name: string; needsKey: boolean; cadence: string }[] = [
  { id: 'fred', name: 'FRED 거시·금융', needsKey: true, cadence: '6시간' }, { id: 'eia', name: 'EIA 에너지', needsKey: true, cadence: '12시간' },
  { id: 'firms', name: 'NASA FIRMS 화재', needsKey: true, cadence: '3시간' }, { id: 'cloudflare', name: 'Cloudflare Radar 장애', needsKey: true, cadence: '30분' },
  { id: 'nvd', name: 'NVD 취약점', needsKey: false, cadence: '2시간' }, { id: 'imf', name: 'IMF DataMapper', needsKey: false, cadence: '24시간' },
  { id: 'comtrade', name: 'UN Comtrade', needsKey: true, cadence: '7일' }, { id: 'ofac', name: 'OFAC 제재 목록', needsKey: false, cadence: '24시간' },
  { id: 'opendart', name: 'OpenDART 공시', needsKey: true, cadence: '24시간' }, { id: 'edgar', name: 'SEC EDGAR 공시', needsKey: false, cadence: '24시간' },
  { id: 'ecos', name: '한국은행 ECOS', needsKey: true, cadence: '24시간' }, { id: 'ucdp', name: 'UCDP 분쟁 데이터', needsKey: true, cadence: '24시간' },
  { id: 'acled', name: 'ACLED 분쟁 사건', needsKey: true, cadence: '24시간' }, { id: 'unhcr', name: 'UNHCR 난민 통계', needsKey: false, cadence: '7일' },
  { id: 'ripe', name: 'RIPE Atlas 연결성', needsKey: false, cadence: '1시간' }, { id: 'gdelt_events', name: 'GDELT 2.0 이벤트(좌표)', needsKey: false, cadence: '15분' },
];
