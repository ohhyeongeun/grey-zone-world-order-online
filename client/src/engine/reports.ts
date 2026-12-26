/** 정보 분석 보고서 생성·내보내기(Markdown / JSON / CSV).
 * 모든 보고서는 출처·작성 시각·신뢰도·분석 한계·추가 확인 필요 사항을 포함하고, 실제/가상 데이터를 구분 표기한다. */
import type { IntelEvent, DataMode } from '../types';
import { CATEGORY_KO, SEVERITY_KO } from '../types';
import { independentClusters } from './fusion';
import type { FinalReport } from './analysts';
import type { EconState } from './econ';
import { fmtUTC } from './util';

export const REPORT_TYPES = ['SITREP', 'INTREP', 'INTSUM', 'FLASH', 'ECONREP', 'RISK ASSESSMENT', 'DAILY BRIEF'] as const;
export type ReportType = typeof REPORT_TYPES[number];
export const REPORT_KO: Record<ReportType, string> = { SITREP: '상황보고서', INTREP: '정보보고서', INTSUM: '정보종합보고서', FLASH: '긴급경보', ECONREP: '경제정보보고서', 'RISK ASSESSMENT': '위험평가', 'DAILY BRIEF': '일일 종합 브리핑' };
export interface ReportSection { h: string; lines: string[] }
export interface GeneratedReport {
  id: string; type: ReportType; title: string; createdAt: string; simTime: string; author: string; confidence: number | null;
  dataModes: DataMode[]; sections: ReportSection[]; sources: { publisher: string; title: string; url?: string; mode: DataMode; reliability: string; credibility: number; retrievedAt: string }[];
  limits: string[]; followUps: string[]; eventIds: string[];
}
const BANNER = 'UNCLASSIFIED // 게임 내 문서 // 공개정보 + 가상 시뮬레이션';
const modeLine = (ms: DataMode[]) => `데이터 모드: ${[...new Set(ms)].join(', ')} (SIM=가상 계산값, REFERENCE=검증된 기준자료, LIVE/CACHED=실제 수집)`;

export function buildReport(type: ReportType, events: IntelEvent[], ctx: { author: string; simTime: number; econ?: EconState; final?: FinalReport; title?: string }): GeneratedReport {
  const now = new Date().toISOString();
  const ev = events.slice(0, type === 'FLASH' ? 1 : 25);
  const sources = ev.flatMap((e) => e.sources.map((s) => ({ publisher: s.publisher, title: s.name, url: s.url, mode: s.mode, reliability: s.reliability, credibility: s.credibility, retrievedAt: s.retrievedAt })));
  const confs = ev.map((e) => e.confidence ?? 0).filter((x) => x > 0);
  const conf = confs.length ? Math.round((confs.reduce((a, b) => a + b, 0) / confs.length) * 100) / 100 : null;
  const sections: ReportSection[] = [];
  const evLine = (e: IntelEvent) => `[${e.severity ?? '—'}·${CATEGORY_KO[e.category]}·${e.dataMode}] ${e.title} — 신뢰도 ${e.confidence ?? '—'}, 독립출처 ${independentClusters(e.sources).size}, ${e.verificationStatus}`;
  if (type === 'FLASH') {
    const e = ev[0];
    if (e) sections.push({ h: '긴급 사항', lines: [evLine(e), `위치: ${e.location.place ?? ''} ${e.location.latitude?.toFixed(2) ?? '—'}, ${e.location.longitude?.toFixed(2) ?? '—'} (${e.location.precision})`, `발생: ${e.occurredAt ? fmtUTC(e.occurredAt) : '미상'} / 수집: ${fmtUTC(e.collectedAt)}`] });
  } else {
    sections.push({ h: '핵심 판단', lines: ctx.final ? [ctx.final.majority, ...ctx.final.minority.map((m) => '소수 의견 — ' + m)] : [`대상 사건 ${ev.length}건. 중대(RED/ORANGE) ${ev.filter((e) => e.severity === 'RED' || e.severity === 'ORANGE').length}건.`] });
    sections.push({ h: '확인된 사실', lines: ev.flatMap((e) => e.observedFacts.length ? e.observedFacts.map((f) => `${e.title}: ${f}`) : [evLine(e)]).slice(0, 30) });
    const claims = ev.flatMap((e) => e.unverifiedClaims.map((c) => `${e.title}: ${c}`));
    if (claims.length) sections.push({ h: '확인되지 않은 주장', lines: claims });
    sections.push({ h: '분석 가설 / 대안 가설', lines: ev.slice(0, 6).flatMap((e) => [...e.analyticalHypotheses.map((h) => `가설 — ${h}`), ...e.alternativeExplanations.map((h) => `대안 — ${h}`)]) });
  }
  if ((type === 'ECONREP' || type === 'RISK ASSESSMENT' || type === 'DAILY BRIEF') && ctx.econ) {
    const g = ctx.econ.global, k = ctx.econ.countries.KR;
    sections.push({ h: '경제 지표(SIM 모델 — 실제 시장 예측 아님)', lines: [`유가(SIM) ${g.oil.toFixed(1)} · 운임지수 ${g.freight.toFixed(0)} · 변동성 ${g.vol.toFixed(1)} · GPR ${g.gpr.toFixed(0)}`, `한국(SIM): 성장 ${k.growth.toFixed(2)}% · 물가 ${k.cpi.toFixed(2)}% · 기준금리 ${k.rate?.toFixed(2)}% · 원화지수 ${k.fx.toFixed(1)} · 국방비 ${k.defense.toFixed(2)}%GDP`] });
  }
  if (type === 'RISK ASSESSMENT') sections.push({ h: '위험 매트릭스', lines: ev.slice(0, 10).map((e) => `${e.title}: 가능성 ${(e.confidence ?? 0) >= 0.6 ? '높음' : '보통/낮음'} × 영향 ${e.economicImpact?.level ?? 0}/5(경제)·${e.infrastructureImpact?.level ?? 0}/5(인프라)`) });
  if (ctx.final) sections.push({ h: '레드팀 검토', lines: [...ctx.final.red.issues, ...ctx.final.red.biasFlags.map((b) => '편향 경고: ' + b), ...ctx.final.red.alternatives.map((a) => '대안: ' + a)] });
  const limits = [
    modeLine(ev.map((e) => e.dataMode)), '공개정보만 사용 — 비공개 정보·현장 확인 없음', '경제·산업 수치는 게임 모델(SIM) 계산값이며 실제 예측이 아님',
    ...(ev.some((e) => e.dataMode === 'REFERENCE') ? ['REFERENCE 항목은 기준일 스냅샷 — 이후 변화 미반영 가능'] : []),
  ];
  const followUps = [...new Set(ev.flatMap((e) => e.intelligenceGaps))].slice(0, 12);
  return { id: `R-${Date.now().toString(36)}`, type, title: ctx.title || `${type} ${REPORT_KO[type]}`, createdAt: now, simTime: new Date(ctx.simTime).toISOString(), author: ctx.author, confidence: conf, dataModes: [...new Set(ev.map((e) => e.dataMode))], sections, sources, limits, followUps, eventIds: ev.map((e) => e.id) };
}
export function toMarkdown(r: GeneratedReport): string {
  const L: string[] = [`> ${BANNER}`, '', `# ${r.title}`, '', `- 유형: ${r.type} (${REPORT_KO[r.type]})`, `- 작성 시각(UTC): ${fmtUTC(r.createdAt)} / 시뮬레이션 시각: ${fmtUTC(r.simTime)}`, `- 작성자: ${r.author}`, `- 종합 신뢰도: ${r.confidence ?? '—'}`, `- ${modeLine(r.dataModes)}`, ''];
  for (const s of r.sections) { L.push(`## ${s.h}`, ''); s.lines.forEach((l) => L.push(`- ${l}`)); L.push(''); }
  L.push('## 출처', '');
  r.sources.forEach((s, i) => L.push(`${i + 1}. [${s.mode}·${s.reliability}${s.credibility}] ${s.publisher} — ${s.title}${s.url ? ` <${s.url}>` : ''} (수집 ${fmtUTC(s.retrievedAt)})`));
  L.push('', '## 분석 한계', '', ...r.limits.map((l) => `- ${l}`), '', '## 추가 확인 필요 사항', '', ...r.followUps.map((l) => `- ${l}`), '', `> ${BANNER}`);
  return L.join('\n');
}
export const toJSON = (r: GeneratedReport) => JSON.stringify({ banner: BANNER, ...r }, null, 2);
const csvCell = (v: unknown) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function toCSV(r: GeneratedReport): string {
  const head = ['report_id', 'type', 'created_at', 'source_no', 'publisher', 'title', 'url', 'mode', 'reliability', 'credibility', 'retrieved_at'];
  const rows = r.sources.map((s, i) => [r.id, r.type, r.createdAt, i + 1, s.publisher, s.title, s.url, s.mode, s.reliability, s.credibility, s.retrievedAt]);
  return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}
export function eventsToCSV(events: IntelEvent[]): string {
  const head = ['id', 'title', 'category', 'severity', 'confidence', 'verification', 'data_mode', 'lat', 'lon', 'occurred_at', 'collected_at', 'independent_sources', 'sources'];
  const rows = events.map((e) => [e.id, e.title, e.category, e.severity, e.confidence, e.verificationStatus, e.dataMode, e.location.latitude, e.location.longitude, e.occurredAt, e.collectedAt, independentClusters(e.sources).size, e.sources.map((s) => s.publisher).join(' | ')]);
  return [head, ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}
export { SEVERITY_KO };
