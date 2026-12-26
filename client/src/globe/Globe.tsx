import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import * as satellite from 'satellite.js';
import { useStore, visibleEvents } from '../store';
import { llToVec3, vec3ToLL, pathPoints, geoCircle, countryAt, greatCircle } from './geo';
import { makeEarthTexture, drawEarth } from './earthTexture';
import { CITIES } from '../data/cities';
import { CONFLICTS } from '../data/conflicts';
import { CHOKEPOINTS, CABLE_CORRIDORS, SHIPPING_ROUTES, ENERGY_FLOWS, FINANCE_HUBS } from '../data/geo_static';
import { COUNTRY_BY_NUM, COUNTRY_BY_ISO2 } from '../data/countries';
import { STRATEGIC_NODES } from '../data/campaign';
import { AGENT_ISO } from '../engine/agents';
import type { IntelEvent, Severity } from '../types';

export const SEV_COLOR: Record<Severity, number> = { WHITE: 0xeef3f2, BLUE: 0x4ea4ff, YELLOW: 0xffd34d, ORANGE: 0xff9a3c, RED: 0xff4b4b };
const SIM_COLOR = 0xd38cff, REF_COLOR = 0x8fd8c8;
type PickKind = 'event' | 'city' | 'choke' | 'node' | 'hub' | 'conflict';
interface Pick { mesh: THREE.InstancedMesh; kind: PickKind; ids: string[]; labels: string[] }
interface Eng {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; earth: THREE.Mesh;
  tex: THREE.CanvasTexture; canvas: HTMLCanvasElement; groups: Record<string, THREE.Group>; picks: Pick[]; satMesh: THREE.InstancedMesh | null;
  sats: { rec?: satellite.SatRec; sim?: { inc: number; raan: number; alt: number; phase: number; period: number }; name: string }[];
  fly: { from: THREE.Vector3; to: THREE.Vector3; t: number } | null; raf: number; lastSat: number; ray: THREE.Raycaster; pointer: THREE.Vector2; small: boolean;
}
const mat = (c: number, o = 1, extra: THREE.MeshBasicMaterialParameters = {}) => new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, ...extra });
function lineFrom(pts: THREE.Vector3[], color: number, opacity = 0.8, dashed = false): THREE.Line {
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  const m = dashed ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: 0.012, gapSize: 0.008 }) : new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const l = new THREE.Line(g, m); if (dashed) l.computeLineDistances(); return l;
}
function instanced(geo: THREE.BufferGeometry, material: THREE.Material, items: { pos: THREE.Vector3; color: number; scale?: number }[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, material, Math.max(1, items.length)); m.count = items.length;
  const o = new THREE.Object3D(), c = new THREE.Color();
  items.forEach((it, i) => { o.position.copy(it.pos); o.lookAt(it.pos.clone().multiplyScalar(2)); o.scale.setScalar(it.scale ?? 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setHex(it.color)); });
  m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; return m;
}
const clear = (g: THREE.Group) => { g.children.slice().forEach((c) => { g.remove(c); (c as THREE.Mesh).geometry?.dispose?.(); }); };

export default function Globe({ visible }: { visible: boolean }) {
  const host = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), eng = useRef<Eng | null>(null);
  const v = useStore((s) => s.v), layers = useStore((s) => s.layers), sel = useStore((s) => s.sel), tle = useStore((s) => s.tle), cableLines = useStore((s) => s.cableLines), filter = useStore((s) => s.filter), timeline = useStore((s) => s.timeline);
  const lastBuild = useRef(0), lastKey = useRef('');

  useEffect(() => {
    const el = host.current!; const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch { el.innerHTML = '<div class="nowebgl">WebGL을 사용할 수 없어 3D 지구본을 표시하지 못했습니다. 다른 탭의 데이터는 정상 동작합니다.</div>'; return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); renderer.setSize(el.clientWidth, el.clientHeight); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, el.clientWidth / Math.max(1, el.clientHeight), 0.01, 100);
    camera.position.copy(llToVec3(30, 115, 3.1));
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 1.25; controls.maxDistance = 6; controls.rotateSpeed = 0.5; controls.enablePan = false;
    scene.add(new THREE.AmbientLight(0xffffff, 1.6)); const sun = new THREE.DirectionalLight(0xdff7f0, 1.2); sun.position.set(5, 3, 5); scene.add(sun);
    const { tex, canvas } = makeEarthTexture({ borders: true }, small);
    const earth = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), new THREE.MeshPhongMaterial({ map: tex, shininess: 8, specular: 0x0d3a3a }));
    scene.add(earth);
    const atm = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 48), new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 n; void main(){ n = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 n; void main(){ float i = pow(0.72 - dot(n, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(0.37,0.72,0.67,1.0)*i; }',
    }));
    scene.add(atm);
    const groups: Record<string, THREE.Group> = {};
    for (const k of ['cities', 'conflicts', 'cables', 'satellites', 'events', 'chokepoints', 'logistics', 'energy', 'finance', 'diplomacy', 'sanctions', 'humanitarian', 'nodes']) { groups[k] = new THREE.Group(); scene.add(groups[k]); }
    const e: Eng = { renderer, scene, camera, controls, earth, tex, canvas, groups, picks: [], satMesh: null, sats: [], fly: null, raf: 0, lastSat: 0, ray: new THREE.Raycaster(), pointer: new THREE.Vector2(), small };
    eng.current = e;
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); });
    ro.observe(el);
    let down: { x: number; y: number } | null = null; let hoverT = 0;
    const pickAt = (cx: number, cy: number) => {
      const r = renderer.domElement.getBoundingClientRect();
      e.pointer.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); e.ray.setFromCamera(e.pointer, camera);
      const objs = e.picks.filter((p) => p.mesh.visible && p.mesh.parent?.visible).map((p) => p.mesh);
      const hits = e.ray.intersectObjects(objs, false);
      const earthHit = e.ray.intersectObject(earth, false)[0];
      for (const h of hits) { if (earthHit && h.distance > earthHit.distance + 0.02) continue; const p = e.picks.find((x) => x.mesh === h.object); if (p && h.instanceId !== undefined) return { p, i: h.instanceId, point: h.point }; }
      return earthHit ? { p: null, i: -1, point: earthHit.point } : null;
    };
    const onDown = (ev: PointerEvent) => { down = { x: ev.clientX, y: ev.clientY }; };
    const onUp = (ev: PointerEvent) => {
      if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) { down = null; return; } down = null;
      const hit = pickAt(ev.clientX, ev.clientY); if (!hit) return;
      const st = useStore.getState();
      if (hit.p) {
        const id = hit.p.ids[hit.i];
        if (hit.p.kind === 'event') { const ev2 = st.game?.events.find((x) => x.id === id); st.select({ eventId: id, iso2: ev2?.location.country, conflictId: ev2?.scenarioId }); }
        else if (hit.p.kind === 'city') { const c = CITIES.find((x) => x.id === id); st.select({ cityId: id, iso2: c?.cc }); }
        else if (hit.p.kind === 'choke') st.select({ chokeId: id });
        else if (hit.p.kind === 'conflict') st.select({ conflictId: id });
        else if (hit.p.kind === 'node') { const n = STRATEGIC_NODES.find((x) => x.id === id); const c = CITIES.find((x) => x.id === n?.city); st.select({ cityId: c?.id, iso2: c?.cc }); }
        else if (hit.p.kind === 'hub') st.setTab('markets');
        return;
      }
      const [lat, lon] = vec3ToLL(hit.point); const shape = countryAt(lat, lon);
      if (shape) { const c = COUNTRY_BY_NUM[shape.id]; st.select({ iso2: c?.iso2 ?? `#${shape.id}:${shape.name}` }); }
    };
    const onMove = (ev: PointerEvent) => {
      const now = performance.now(); if (now - hoverT < 60) return; hoverT = now;
      const hit = pickAt(ev.clientX, ev.clientY); const t = tip.current!;
      if (hit?.p) { t.textContent = hit.p.labels[hit.i]; t.style.display = 'block'; const r = el.getBoundingClientRect(); t.style.left = `${ev.clientX - r.left + 12}px`; t.style.top = `${ev.clientY - r.top + 12}px`; renderer.domElement.style.cursor = 'pointer'; }
      else { t.style.display = 'none'; renderer.domElement.style.cursor = 'grab'; }
    };
    renderer.domElement.addEventListener('pointerdown', onDown); renderer.domElement.addEventListener('pointerup', onUp); renderer.domElement.addEventListener('pointermove', onMove);
    const loop = (ts: number) => {
      e.raf = requestAnimationFrame(loop);
      if (!el.offsetParent || document.hidden) return;
      if (e.fly) { e.fly.t = Math.min(1, e.fly.t + 0.025); const k = 1 - Math.pow(1 - e.fly.t, 3); camera.position.copy(e.fly.from.clone().lerp(e.fly.to, k).normalize().multiplyScalar(e.fly.from.length() * (1 - k) + e.fly.to.length() * k)); if (e.fly.t >= 1) e.fly = null; }
      if (ts - e.lastSat > 2000) { updateSats(e); e.lastSat = ts; }
      const pulse = 1 + 0.25 * Math.sin(ts / 300); groups.events.children.forEach((c) => { if ((c as THREE.Object3D).userData.pulse) c.scale.setScalar(pulse); });
      controls.update(); renderer.render(scene, camera);
    };
    e.raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(e.raf); ro.disconnect(); renderer.dispose(); el.removeChild(renderer.domElement); eng.current = null; };
  }, []);

  // 텍스처(국경·선택 국가·제재 해칭)
  useEffect(() => {
    const e = eng.current; if (!e) return; const g = useStore.getState().game;
    const selNum = sel.iso2 && COUNTRY_BY_ISO2[sel.iso2]?.num;
    const hatch = new Set<string>();
    if (layers.sanctions && g) for (const s of g.agents.sanctions) { const n = COUNTRY_BY_ISO2[s.on]?.num; if (n) hatch.add(n); }
    const highlight: Record<string, string> = {};
    if (layers.humanitarian && g) for (const c of CONFLICTS) for (const iso of c.countries) { const n = COUNTRY_BY_ISO2[iso]?.num; const st = g.econ.countries[iso]?.stability ?? 50; if (n && st < 45) highlight[n] = st < 25 ? '#5a2b2b' : '#4a3a2a'; }
    drawEarth(e.canvas, { borders: layers.borders, selectedNum: selNum || undefined, hatch, highlight }); e.tex.needsUpdate = true;
  }, [sel.iso2, layers.borders, layers.sanctions, layers.humanitarian, v]);

  // 레이어 재구성(스로틀 1.5초 또는 키 변경 시)
  useEffect(() => {
    const e = eng.current; const g = useStore.getState().game; if (!e || !g) return;
    const evs = visibleEvents(g, filter, timeline);
    const key = `${evs.length}|${evs[0]?.id}|${JSON.stringify(layers)}|${filter.mode}|${tle?.length}|${cableLines?.length}|${timeline.on}|${Math.floor(timeline.t / 3.6e6)}|${g.econ.day}|${g.mode}`;
    const now = performance.now();
    if (key === lastKey.current && now - lastBuild.current < 15000) return;
    lastKey.current = key; lastBuild.current = now;
    buildLayers(e, g, evs, layers);
    buildSats(e, tle, layers.satellites);
    buildCables(e, cableLines, layers.cables);
    for (const [k, grp] of Object.entries(e.groups)) grp.visible = k === 'events' ? true : (layers as Record<string, boolean>)[k] ?? true;
  }, [v, layers, filter, tle, cableLines, timeline]);

  // 선택 시 카메라 이동
  useEffect(() => {
    const e = eng.current; const g = useStore.getState().game; if (!e) return;
    let ll: [number, number] | null = null;
    if (sel.eventId) { const ev = g?.events.find((x) => x.id === sel.eventId); if (ev?.location.latitude != null) ll = [ev.location.latitude, ev.location.longitude!]; }
    else if (sel.cityId) { const c = CITIES.find((x) => x.id === sel.cityId); if (c) ll = [c.lat, c.lon]; }
    else if (sel.conflictId) { const c = CONFLICTS.find((x) => x.id === sel.conflictId); if (c) ll = c.center; }
    else if (sel.chokeId) { const c = CHOKEPOINTS.find((x) => x.id === sel.chokeId); if (c) ll = [c.lat, c.lon]; }
    else if (sel.iso2 && COUNTRY_BY_ISO2[sel.iso2]) { const c = COUNTRY_BY_ISO2[sel.iso2]; ll = [c.lat, c.lon]; }
    if (ll) { const d = Math.max(2.2, Math.min(3.2, e.camera.position.length())); e.fly = { from: e.camera.position.clone(), to: llToVec3(ll[0], ll[1], d), t: 0 }; }
  }, [sel.eventId, sel.cityId, sel.conflictId, sel.chokeId, sel.iso2]);

  return (
    <div className="globe" style={{ display: visible ? 'block' : 'none' }}>
      <div ref={host} className="globe-host" aria-label="3D 글로벌 전술 지도" />
      <div ref={tip} className="globe-tip" role="tooltip" />
    </div>
  );
}

function buildLayers(e: Eng, g: NonNullable<ReturnType<typeof useStore.getState>['game']>, evs: IntelEvent[], layers: Record<string, boolean>) {
  const G = e.groups; e.picks = [];
  for (const k of ['cities', 'conflicts', 'events', 'chokepoints', 'logistics', 'energy', 'finance', 'diplomacy', 'sanctions', 'humanitarian', 'nodes']) clear(G[k]);
  const reg = (mesh: THREE.InstancedMesh, kind: PickKind, ids: string[], labels: string[], grp: THREE.Group) => { grp.add(mesh); e.picks.push({ mesh, kind, ids, labels }); };
  // 도시(크기: 인구, 색: SIM 위기 수준)
  const cityItems = CITIES.map((c) => { const st = g.econ.countries[c.cc]?.stability ?? 60; return { pos: llToVec3(c.lat, c.lon, 1.003), color: st < 30 ? 0xff7a5c : st < 50 ? 0xffc76b : 0xcfe9e3, scale: 0.7 + Math.min(1.2, Math.log10((c.pop || 1e5) / 1e5 + 1)) }; });
  reg(instanced(new THREE.CircleGeometry(0.0055, 14), mat(0xffffff, 0.95), cityItems), 'city', CITIES.map((c) => c.id), CITIES.map((c) => `${c.ko} · ${c.en} (${c.cc}) — 좌표: GeoNames`), G.cities);
  // 분쟁 관측 구역(테두리: REFERENCE 상태 / 채움 농도: SIM 강도)
  const cHits: { pos: THREE.Vector3; color: number; scale: number }[] = [];
  for (const c of CONFLICTS) {
    if (c.id === 'other') continue;
    const I = g.econ.intensity[c.id] ?? c.simIntensity; const col = c.status === 'active_war' ? 0xff4b4b : c.status === 'unstable' ? 0xff9a3c : c.status === 'ceasefire_fragile' ? 0xffd34d : 0x4ea4ff;
    G.conflicts.add(lineFrom(geoCircle(c.center[0], c.center[1], c.radiusKm, 72, 1.004), col, 0.9));
    const disc = new THREE.Mesh(new THREE.CircleGeometry(c.radiusKm / 6371, 48), mat(col, 0.06 + I * 0.16, { side: THREE.DoubleSide, depthWrite: false }));
    const p = llToVec3(c.center[0], c.center[1], 1.0035); disc.position.copy(p); disc.lookAt(p.clone().multiplyScalar(2)); G.conflicts.add(disc);
    cHits.push({ pos: llToVec3(c.center[0], c.center[1], 1.006), color: col, scale: 1 });
  }
  reg(instanced(new THREE.RingGeometry(0.008, 0.013, 20), mat(0xffffff, 0.95, { side: THREE.DoubleSide }), cHits), 'conflict', CONFLICTS.filter((c) => c.id !== 'other').map((c) => c.id), CONFLICTS.filter((c) => c.id !== 'other').map((c) => `${c.ko} — ${c.statusKo}`), G.conflicts);
  // 해협·운하
  reg(instanced(new THREE.OctahedronGeometry(0.009), mat(0xffffff), CHOKEPOINTS.map((c) => { const d = g.econ.chokepoints[c.id] ?? 0; return { pos: llToVec3(c.lat, c.lon, 1.008), color: d > 0.6 ? 0xff4b4b : d > 0.3 ? 0xff9a3c : d > 0.1 ? 0xffd34d : 0x7fe0cf }; })),
    'choke', CHOKEPOINTS.map((c) => c.id), CHOKEPOINTS.map((c) => `${c.ko} — 차질 수준(SIM) ${Math.round((g.econ.chokepoints[c.id] ?? 0) * 100)}%`), G.chokepoints);
  // 물류·에너지 흐름(SIM 차질 수준 → 색)
  const routeColor = (via: string[]) => { const d = Math.max(0, ...via.map((x) => g.econ.chokepoints[x] ?? 0)); return d > 0.6 ? 0xff4b4b : d > 0.3 ? 0xff9a3c : d > 0.1 ? 0xffd34d : 0x5fb8ac; };
  for (const r of SHIPPING_ROUTES) G.logistics.add(lineFrom(pathPoints(r.path, 1.006, 0.02), routeColor(r.via), 0.85, true));
  for (const r of ENERGY_FLOWS) G.energy.add(lineFrom(pathPoints(r.path, 1.008, 0.05), routeColor(r.via) === 0x5fb8ac ? 0xffb347 : routeColor(r.via), 0.9, true));
  // 금융 허브(SIM 지수 변화)
  reg(instanced(new THREE.BoxGeometry(0.012, 0.012, 0.012), mat(0xffffff), FINANCE_HUBS.map((h) => ({ pos: llToVec3(h.lat, h.lon, 1.01), color: g.econ.global.vol > 25 ? 0xff9a3c : 0x9fd8ff }))), 'hub', FINANCE_HUBS.map((h) => h.id), FINANCE_HUBS.map((h) => `${h.ko} — ${h.index} (MARKETS 탭)`), G.finance);
  // 외교 관계(가상 에이전트 관계 |r|≥50)
  const seen = new Set<string>();
  for (const a of AGENT_ISO) for (const b of AGENT_ISO) {
    if (a >= b || seen.has(a + b)) continue; seen.add(a + b);
    const r = g.agents.rel[a]?.[b] ?? 0; if (Math.abs(r) < 50) continue;
    const ca = COUNTRY_BY_ISO2[a], cb = COUNTRY_BY_ISO2[b]; if (!ca || !cb) continue;
    G.diplomacy.add(lineFrom(greatCircle([ca.lat, ca.lon], [cb.lat, cb.lon], 40, 1.005, 0.12), r > 0 ? 0x4fe3a5 : 0xff5d5d, 0.5, true));
  }
  // 제재(가상 에이전트 결정)
  for (const s of g.agents.sanctions.slice(-30)) { const a = COUNTRY_BY_ISO2[s.by], b = COUNTRY_BY_ISO2[s.on]; if (a && b) G.sanctions.add(lineFrom(greatCircle([a.lat, a.lon], [b.lat, b.lon], 40, 1.005, 0.08), 0xff9a3c, 0.7, true)); }
  // 인도주의(분쟁국 안정도 — 텍스처 채색 + 표지)
  reg(instanced(new THREE.TorusGeometry(0.012, 0.002, 6, 24), mat(0xffffff), CONFLICTS.filter((c) => c.humanitarianLinks.length).map((c) => ({ pos: llToVec3(c.center[0] + 1.5, c.center[1] + 1.5, 1.01), color: 0xffb3c7, scale: 1 }))), 'conflict', CONFLICTS.filter((c) => c.humanitarianLinks.length).map((c) => c.id), CONFLICTS.filter((c) => c.humanitarianLinks.length).map((c) => `${c.ko} — 인도주의 출처 ${c.humanitarianLinks.length}개`), G.humanitarian);
  // 전략 거점(캠페인 재구성)
  reg(instanced(new THREE.CylinderGeometry(0.009, 0.009, 0.003, 6), mat(0xffffff), STRATEGIC_NODES.map((n) => { const c = CITIES.find((x) => x.id === n.city)!; return { pos: llToVec3(c.lat, c.lon, 1.012), color: 0x5fffd8 }; })), 'node', STRATEGIC_NODES.map((n) => n.id), STRATEGIC_NODES.map((n) => `${n.ko} (재구성된 거점)`), G.nodes);
  // 사건(모양: 실제=구, REFERENCE=팔면체, SIM=고리 / 색: 심각도 또는 신뢰도)
  const catOn = (x: IntelEvent) => (x.category === 'internet' || x.category === 'cable' ? layers.internet : x.category === 'disaster' ? layers.disasters : layers.events);
  const located = evs.filter((x) => x.location.latitude !== null && !x.location.suspect && catOn(x)).slice(0, 600);
  const colorOf = (x: IntelEvent) => layers.reliability ? new THREE.Color().setHSL(0.33 * (x.confidence ?? 0), 0.8, 0.55).getHex() : x.severity ? SEV_COLOR[x.severity] : 0xcccccc;
  const sz = (x: IntelEvent) => ({ WHITE: 0.8, BLUE: 0.9, YELLOW: 1.05, ORANGE: 1.25, RED: 1.5 } as Record<string, number>)[x.severity || 'WHITE'];
  const groupsBy = { real: located.filter((x) => x.dataMode === 'LIVE' || x.dataMode === 'CACHED'), ref: located.filter((x) => x.dataMode === 'REFERENCE'), sim: located.filter((x) => x.dataMode === 'SIM') };
  const jitter = (x: IntelEvent, r: number) => { const h = [...x.id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7); return llToVec3(x.location.latitude! + ((h % 100) / 100 - 0.5) * (x.location.precision === 'region' ? 3 : 0.3), x.location.longitude! + (((h >> 7) % 100) / 100 - 0.5) * (x.location.precision === 'region' ? 3 : 0.3), r); };
  const label = (x: IntelEvent) => `[${x.dataMode}] ${x.severity ?? ''} ${x.title.slice(0, 90)}`;
  if (groupsBy.real.length) reg(instanced(new THREE.SphereGeometry(0.0075, 12, 10), mat(0xffffff), groupsBy.real.map((x) => ({ pos: jitter(x, 1.006), color: colorOf(x), scale: sz(x) }))), 'event', groupsBy.real.map((x) => x.id), groupsBy.real.map(label), G.events);
  if (groupsBy.ref.length) reg(instanced(new THREE.OctahedronGeometry(0.0085), mat(0xffffff), groupsBy.ref.map((x) => ({ pos: jitter(x, 1.007), color: layers.reliability ? colorOf(x) : x.severity ? SEV_COLOR[x.severity] : REF_COLOR, scale: sz(x) }))), 'event', groupsBy.ref.map((x) => x.id), groupsBy.ref.map(label), G.events);
  if (groupsBy.sim.length) reg(instanced(new THREE.RingGeometry(0.006, 0.0095, 16), mat(SIM_COLOR, 1, { side: THREE.DoubleSide }), groupsBy.sim.map((x) => ({ pos: jitter(x, 1.007), color: x.severity ? SEV_COLOR[x.severity] : SIM_COLOR, scale: sz(x) }))), 'event', groupsBy.sim.map((x) => x.id), groupsBy.sim.map(label), G.events);
  const red = located.filter((x) => x.severity === 'RED' && x.dataMode !== 'SIM').slice(0, 40);
  for (const x of red) { const ring = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.015, 24), mat(0xff4b4b, 0.6, { side: THREE.DoubleSide })); const p = jitter(x, 1.0065); ring.position.copy(p); ring.lookAt(p.clone().multiplyScalar(2)); ring.userData.pulse = true; G.events.add(ring); }
}
function buildCables(e: Eng, live: [number, number][][] | null, on: boolean) {
  const G = e.groups.cables; clear(G); if (!on) return;
  if (live && live.length) { for (const l of live.slice(0, 500)) if (l.length > 1) G.add(lineFrom(l.map(([la, lo]) => llToVec3(la, lo, 1.0025)), 0x4fd8c4, 0.55)); return; }
  for (const c of CABLE_CORRIDORS) G.add(lineFrom(pathPoints(c.path, 1.0025), 0x5fb8ac, 0.75, true));
}
function buildSats(e: Eng, tle: { name: string; l1: string; l2: string }[] | null, on: boolean) {
  const G = e.groups.satellites; clear(G); e.satMesh = null; e.sats = [];
  if (!on) return;
  if (tle && tle.length) { for (const t of tle) { try { e.sats.push({ rec: satellite.twoline2satrec(t.l1, t.l2), name: t.name }); } catch { /* 잘못된 TLE 무시 */ } } }
  else {
    const shells = [{ inc: 51.6, alt: 420, n: 4 }, { inc: 53, alt: 550, n: 10 }, { inc: 97.6, alt: 700, n: 6 }, { inc: 55, alt: 20200, n: 6 }, { inc: 0.05, alt: 35786, n: 5 }];
    let k = 0;
    for (const s of shells) for (let i = 0; i < s.n; i++) { const a = 6371 + s.alt; e.sats.push({ name: `SIM-${++k}`, sim: { inc: (s.inc * Math.PI) / 180, raan: (i / s.n) * 2 * Math.PI + k, alt: s.alt, phase: (i * 2.39) % (2 * Math.PI), period: 2 * Math.PI * Math.sqrt((a * a * a) / 398600.4418) } }); }
  }
  const m = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 8, 6), mat(tle && tle.length ? 0xbff9ff : SIM_COLOR), Math.max(1, e.sats.length));
  m.count = e.sats.length; G.add(m); e.satMesh = m;
  e.picks.push({ mesh: m, kind: 'hub', ids: e.sats.map((s) => s.name), labels: e.sats.map((s) => (s.rec ? `${s.name} — CelesTrak 공개 궤도(LIVE, 고도 로그 스케일)` : `${s.name} — 가상 궤도(SIM)`)) });
  updateSats(e);
}
const altR = (km: number) => 1 + 0.12 * Math.log10(1 + Math.max(0, km) / 400);
function updateSats(e: Eng) {
  const m = e.satMesh; if (!m) return; const now = new Date(); const o = new THREE.Object3D();
  const gmst = satellite.gstime(now);
  e.sats.forEach((s, i) => {
    let lat = 0, lon = 0, alt = 0;
    if (s.rec) {
      const pv = satellite.propagate(s.rec, now); const p = pv.position as satellite.EciVec3<number> | boolean;
      if (!p || typeof p === 'boolean') return;
      const gd = satellite.eciToGeodetic(p, gmst); lat = satellite.degreesLat(gd.latitude); lon = satellite.degreesLong(gd.longitude); alt = gd.height;
    } else if (s.sim) {
      const t = now.getTime() / 1000; const u = s.sim.phase + (2 * Math.PI * t) / s.sim.period;
      const x = Math.cos(u), y = Math.sin(u) * Math.cos(s.sim.inc), z = Math.sin(u) * Math.sin(s.sim.inc);
      const ra = s.sim.raan - gmst; const X = x * Math.cos(ra) - y * Math.sin(ra), Y = x * Math.sin(ra) + y * Math.cos(ra);
      lat = (Math.asin(z) * 180) / Math.PI; lon = (Math.atan2(Y, X) * 180) / Math.PI; alt = s.sim.alt;
    }
    o.position.copy(llToVec3(lat, lon, altR(alt))); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
  });
  m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere();
}
