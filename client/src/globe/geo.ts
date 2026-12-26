import * as THREE from 'three';
import { feature } from 'topojson-client';
import world from '../data/countries-110m.json';

export function llToVec3(lat: number, lon: number, r = 1): THREE.Vector3 {
  const phi = ((90 - lat) * Math.PI) / 180, theta = ((lon + 180) * Math.PI) / 180;
  return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}
export function vec3ToLL(v: THREE.Vector3): [number, number] {
  const r = v.length(); const lat = 90 - (Math.acos(v.y / r) * 180) / Math.PI;
  let lon = (Math.atan2(v.z, -v.x) * 180) / Math.PI - 180; if (lon < -180) lon += 360;
  return [lat, lon];
}
/** 대원(great circle) 보간 경로 — 고도 리프트(arc) 옵션 */
export function greatCircle(a: [number, number], b: [number, number], n = 32, r = 1.003, lift = 0): THREE.Vector3[] {
  const va = llToVec3(a[0], a[1], 1).normalize(), vb = llToVec3(b[0], b[1], 1).normalize();
  const ang = va.angleTo(vb); const out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n; const s = Math.sin(ang);
    const v = s < 1e-6 ? va.clone() : va.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).add(vb.clone().multiplyScalar(Math.sin(t * ang) / s));
    out.push(v.normalize().multiplyScalar(r + lift * Math.sin(Math.PI * t)));
  }
  return out;
}
export function pathPoints(path: [number, number][], r = 1.003, lift = 0): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < path.length - 1; i++) { const seg = greatCircle(path[i], path[i + 1], 16, r, lift * 0.5); pts.push(...(i ? seg.slice(1) : seg)); }
  return pts;
}
/** 구면 위 원(반경 km) */
export function geoCircle(lat: number, lon: number, km: number, n = 64, r = 1.002): THREE.Vector3[] {
  const d = km / 6371, la = (lat * Math.PI) / 180, lo = (lon * Math.PI) / 180, out: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const b = (i / n) * 2 * Math.PI;
    const lat2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
    const lon2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat2));
    out.push(llToVec3((lat2 * 180) / Math.PI, (lon2 * 180) / Math.PI, r));
  }
  return out;
}
export interface CountryShape { id: string; name: string; rings: [number, number][][]; bbox: [number, number, number, number] }
let shapes: CountryShape[] | null = null;
export function countryShapes(): CountryShape[] {
  if (shapes) return shapes;
  const fc = feature(world as never, (world as never as { objects: { countries: never } }).objects.countries) as unknown as GeoJSON.FeatureCollection;
  shapes = fc.features.map((f) => {
    const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    const rings = polys.flatMap((p) => p.map((ring) => ring.map(([x, y]) => [x, y] as [number, number])));
    let minx = 180, miny = 90, maxx = -180, maxy = -90;
    for (const r of rings) for (const [x, y] of r) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    return { id: String(f.id ?? ''), name: String(f.properties?.name ?? ''), rings, bbox: [minx, miny, maxx, maxy] };
  });
  return shapes;
}
function inRing(lon: number, lat: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (((yi > lat) !== (yj > lat)) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}
/** 경위도 → 국가(ISO 숫자코드) */
export function countryAt(lat: number, lon: number): CountryShape | null {
  for (const s of countryShapes()) {
    const [a, b, c, d] = s.bbox; if (lon < a || lon > c || lat < b || lat > d) continue;
    let n = 0; for (const r of s.rings) if (inRing(lon, lat, r)) n++;
    if (n % 2 === 1) return s;
  }
  return null;
}
