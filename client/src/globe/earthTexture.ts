import * as THREE from 'three';
import { countryShapes } from './geo';

export interface TextureOpts { borders: boolean; selectedNum?: string; highlight?: Record<string, string>; hatch?: Set<string> }
/** 등장방형 캔버스에 국가 폴리곤을 그려 지구본 텍스처를 만든다(외부 이미지 없이 data/blob만 사용). */
export function drawEarth(canvas: HTMLCanvasElement, o: TextureOpts) {
  const W = canvas.width, H = canvas.height, ctx = canvas.getContext('2d')!;
  const X = (lon: number) => ((lon + 180) / 360) * W, Y = (lat: number) => ((90 - lat) / 180) * H;
  const grd = ctx.createLinearGradient(0, 0, 0, H);
  grd.addColorStop(0, '#0a2328'); grd.addColorStop(0.5, '#0d2e34'); grd.addColorStop(1, '#0a2328');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(95,184,172,0.10)'; ctx.lineWidth = Math.max(1, W / 4096);
  for (let lon = -180; lon <= 180; lon += 15) { ctx.beginPath(); ctx.moveTo(X(lon), 0); ctx.lineTo(X(lon), H); ctx.stroke(); }
  for (let lat = -75; lat <= 75; lat += 15) { ctx.beginPath(); ctx.moveTo(0, Y(lat)); ctx.lineTo(W, Y(lat)); ctx.stroke(); }
  const hatch = document.createElement('canvas'); hatch.width = hatch.height = 12;
  const hc = hatch.getContext('2d')!; hc.strokeStyle = 'rgba(255,154,60,0.55)'; hc.lineWidth = 2; hc.beginPath(); hc.moveTo(0, 12); hc.lineTo(12, 0); hc.stroke();
  const hatchPat = ctx.createPattern(hatch, 'repeat');
  for (const s of countryShapes()) {
    ctx.beginPath();
    for (const ring of s.rings) {
      ring.forEach(([lon, lat], i) => { const x = X(lon), y = Y(lat); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
      ctx.closePath();
    }
    ctx.fillStyle = s.id === o.selectedNum ? '#2f7a6f' : o.highlight?.[s.id] || '#1c4649';
    ctx.fill('evenodd');
    if (o.hatch?.has(s.id) && hatchPat) { ctx.fillStyle = hatchPat; ctx.fill('evenodd'); }
    if (o.borders) {
      ctx.strokeStyle = s.id === o.selectedNum ? '#bff3e6' : 'rgba(150,210,200,0.55)'; ctx.lineWidth = s.id === o.selectedNum ? Math.max(2, W / 1400) : Math.max(1, W / 3000);
      for (const ring of s.rings) {
        ctx.beginPath();
        ring.forEach(([lon, lat], i) => { const x = X(lon), y = Y(lat); const prev = ring[i - 1]; if (i === 0 || (prev && Math.abs(prev[0] - lon) > 180)) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        ctx.stroke();
      }
    }
  }
}
export function makeEarthTexture(o: TextureOpts, small: boolean): { tex: THREE.CanvasTexture; canvas: HTMLCanvasElement } {
  const canvas = document.createElement('canvas');
  canvas.width = small ? 2048 : 4096; canvas.height = canvas.width / 2;
  drawEarth(canvas, o);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return { tex, canvas };
}
