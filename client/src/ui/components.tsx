import { useRef, useState, type ReactNode } from 'react';
import type { DataMode, Severity } from '../types';
import { SEVERITY_KO } from '../types';

const MODE_KO: Record<DataMode, string> = { LIVE: '실시간', CACHED: '캐시', REFERENCE: '기준자료', SIM: '가상', FAILED: '실패', BLOCKED: '차단' };
export function ModeTag({ m, title }: { m: DataMode; title?: string }) {
  return <span className={`mode mode-${m}`} title={title || MODE_KO[m]}>{m === 'SIM' ? 'SIM·가상' : m}</span>;
}
export function Sev({ s }: { s: Severity | null }) {
  if (!s) return <span className="sev">—</span>;
  return <span className={`sev sev-${s}`} title={SEVERITY_KO[s]}>{s}</span>;
}
export function Section({ title, right, children, id }: { title: string; right?: ReactNode; children: ReactNode; id?: string }) {
  return <section className="sec" id={id}><header><h3>{title}</h3>{right}</header>{children}</section>;
}
export function Kv({ k, v, mode }: { k: string; v: ReactNode; mode?: DataMode }) {
  return <div className="kv"><span>{k}</span><b>{v}{mode && <ModeTag m={mode} />}</b></div>;
}
/** 0~max 막대(HTML 행) */
export function Bar({ label, value, max = 100, unit = '', tone, note }: { label: string; value: number; max?: number; unit?: string; tone?: string; note?: string }) {
  const pct = Math.max(0, Math.min(100, (Math.abs(value) / max) * 100));
  return (
    <div className="bar" title={note}>
      <span className="bar-l">{label}</span>
      <span className="bar-t"><i style={{ width: `${pct}%`, background: tone || 'var(--sea)' }} /></span>
      <span className="bar-v">{Number.isFinite(value) ? value.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) : '—'}{unit}</span>
    </div>
  );
}
/** 양/음 막대(중앙 0) */
export function DivBar({ label, value, max, unit = '%' }: { label: string; value: number; max: number; unit?: string }) {
  const w = Math.min(50, (Math.abs(value) / (max || 1)) * 50);
  return (
    <div className="bar">
      <span className="bar-l">{label}</span>
      <span className="bar-t div"><i style={{ left: value >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, background: value >= 0 ? 'var(--sea)' : 'var(--o)' }} /><em /></span>
      <span className="bar-v">{value > 0 ? '+' : ''}{value.toFixed(2)}{unit}</span>
    </div>
  );
}
/** 단일 계열 스파크라인(호버 툴팁 포함) */
export function Spark({ data, w = 220, h = 48, color = 'var(--sea)', fmt = (v: number) => v.toFixed(1), label }: { data: number[]; w?: number; h?: number; color?: string; fmt?: (v: number) => string; label?: string }) {
  const [hi, setHi] = useState<number | null>(null); const ref = useRef<SVGSVGElement>(null);
  if (data.length < 2) return <svg width={w} height={h} className="spark" aria-label="데이터 부족" />;
  const min = Math.min(...data), max = Math.max(...data), sp = max - min || 1;
  const X = (i: number) => (i / (data.length - 1)) * (w - 4) + 2, Y = (v: number) => h - 4 - ((v - min) / sp) * (h - 8);
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join('');
  return (
    <svg ref={ref} width={w} height={h} className="spark" role="img" aria-label={`${label ?? ''} 최근 ${fmt(data[data.length - 1])}`}
      onPointerMove={(e) => { const r = ref.current!.getBoundingClientRect(); setHi(Math.round(((e.clientX - r.left) / r.width) * (data.length - 1))); }} onPointerLeave={() => setHi(null)}>
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />
      <circle cx={X(data.length - 1)} cy={Y(data[data.length - 1])} r={3} fill={color} />
      {hi !== null && hi >= 0 && hi < data.length && <g><line x1={X(hi)} x2={X(hi)} y1={0} y2={h} stroke="var(--ink3)" strokeWidth={1} /><text x={Math.min(w - 60, X(hi) + 4)} y={12} className="spark-tip">{fmt(data[hi])}</text></g>}
    </svg>
  );
}
/** 히스토그램(몬테카를로 분포) */
export function Histo({ samples, bins = 24, w = 300, h = 90, fmt = (v: number) => v.toFixed(1) }: { samples: number[]; bins?: number; w?: number; h?: number; fmt?: (v: number) => string }) {
  const [hi, setHi] = useState<number | null>(null);
  if (!samples.length) return null;
  const min = Math.min(...samples), max = Math.max(...samples), bw = (max - min) / bins || 1;
  const c = Array(bins).fill(0); samples.forEach((s) => c[Math.min(bins - 1, Math.floor((s - min) / bw))]++);
  const mx = Math.max(...c); const cw = w / bins;
  return (
    <svg width={w} height={h + 16} className="histo" role="img" aria-label="분포 히스토그램">
      {c.map((n, i) => <rect key={i} x={i * cw + 1} y={h - (n / mx) * h} width={cw - 2} height={(n / mx) * h} rx={2} fill={hi === i ? 'var(--acc)' : 'var(--sea)'} onPointerEnter={() => setHi(i)} onPointerLeave={() => setHi(null)} />)}
      <text x={0} y={h + 13} className="axis">{fmt(min)}</text><text x={w} y={h + 13} textAnchor="end" className="axis">{fmt(max)}</text>
      {hi !== null && <text x={w / 2} y={11} textAnchor="middle" className="spark-tip">{fmt(min + hi * bw)}~{fmt(min + (hi + 1) * bw)}: {c[hi]}회</text>}
    </svg>
  );
}
export function Empty({ children }: { children: ReactNode }) { return <p className="empty">{children}</p>; }
export function Ext({ href, children }: { href?: string; children: ReactNode }) {
  if (!href) return <>{children}</>;
  return <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
export function Note({ children }: { children: ReactNode }) { return <p className="note">{children}</p>; }
