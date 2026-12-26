/** AI 분석관(규칙 기반 멀티 에이전트). 같은 사건을 서로 다른 관점에서 독립 평가하고,
 * 레드팀이 오류·인지 편향·과신·대안 가설을 검토한다. 최종 보고서는 다수/소수 의견·확인된 사실·불확실성·추가 수집 요구를 분리한다.
 * LLM은 사용하지 않는다(선택적 서버 LLM 연동 시에도 외부 텍스트는 데이터로만 전달). */
import type { Category, IntelEvent } from '../types';
import { CATEGORY_KO } from '../types';
import { independentClusters } from './fusion';
import type { EconState } from './econ';

export interface Assessment { analyst: string; field: string; relevant: boolean; judgment: string; likelihood: number; confidence: '낮음' | '보통' | '높음'; assumptions: string[]; second: string[]; third: string[]; indicators: string[] }
export interface RedTeam { issues: string[]; alternatives: string[]; biasFlags: string[] }
export interface FinalReport { majority: string; minority: string[]; facts: string[]; uncertainties: string[]; requirements: string[]; assessments: Assessment[]; red: RedTeam; at: string }

interface AnalystDef { id: string; ko: string; cats: Category[]; lens: string; second: Partial<Record<Category, string[]>>; third: string[] }
const A = (id: string, ko: string, cats: Category[], lens: string, second: Partial<Record<Category, string[]>>, third: string[]): AnalystDef => ({ id, ko, cats, lens, second, third });
export const ANALYSTS: AnalystDef[] = [
  A('geo', '국제정치 분석관', ['conflict', 'diplomacy', 'sanctions', 'government'], '세력균형·동맹·국내정치', { conflict: ['역내 동맹국의 외교적 입장 정렬'], sanctions: ['대상국의 대응 조치 가능성'] }, ['국제기구 내 표결 구도 변화']),
  A('mil', '군사전략 분석관', ['conflict', 'space'], '광역 안보 정세(정밀 표적·병력 위치는 다루지 않음)', { conflict: ['역내 경계태세 상향 가능성'] }, ['국방 조달 일정 변화']),
  A('econ', '경제 분석관', ['markets', 'monetary', 'energy', 'logistics', 'sanctions', 'conflict'], '거시경제 경로', { energy: ['물가 상방 압력'], logistics: ['재고 비용 증가'], conflict: ['위험 프리미엄 상승'] }, ['통화정책 경로 변경']),
  A('cyber', '사이버 보안 분석관', ['cyber', 'internet', 'cable'], '취약점·노출·복원', { cyber: ['패치 미적용 자산 악용 확대'], internet: ['우회 경로 과부하'] }, ['서비스 신뢰 하락']),
  A('geoint', '공간정보 분석관', ['disaster', 'cable', 'conflict', 'logistics', 'humanitarian'], '위치·범위·인접 기반시설', { disaster: ['인근 항만·발전소 영향 범위 산정'], cable: ['해역 항적 확인 필요'] }, ['복구 물류 경로 재설정']),
  A('dip', '외교 분석관', ['diplomacy', 'conflict', 'humanitarian', 'sanctions'], '협상·중재 채널', { conflict: ['중재국의 역할 확대'], humanitarian: ['인도적 접근 협상'] }, ['휴전·협정 일정']),
  A('hum', '인도주의 분석관', ['humanitarian', 'disaster', 'conflict'], '민간인 보호·필수 서비스', { disaster: ['의료·식수 수요 급증'], conflict: ['실향민 이동'] }, ['장기 보건 위기']),
  A('defind', '방위산업 분석관', ['conflict', 'sanctions'], '조달 파이프라인(자동 수주 가정 금지)', { conflict: ['국방정책 검토 착수 가능성(예산·승인까지 시차)'] }, ['수주 → 매출 인식까지 수년 지연']),
  A('fin', '국제금융 분석관', ['markets', 'monetary', 'sanctions'], '자본흐름·신용', { markets: ['안전자산 선호'], sanctions: ['결제망 차질'] }, ['신흥국 자본유출']),
  A('macro', '거시경제 분석관', ['monetary', 'energy', 'markets'], '성장·물가·재정', { energy: ['실질소득 감소'] }, ['재정 부담 확대']),
  A('cmdty', '원자재 분석관', ['energy', 'logistics', 'conflict', 'disaster'], '공급·재고', { energy: ['재고 방출 압력'], conflict: ['곡물·금속 공급 불확실성'] }, ['대체 공급원 계약']),
  A('ship', '해운·물류 분석관', ['logistics', 'conflict', 'cable'], '항로·운임·보험', { logistics: ['우회 항로 운항일수 증가'], conflict: ['전쟁위험 보험료 인상'] }, ['선대 재배치']),
  A('energy', '에너지 안보 분석관', ['energy', 'conflict', 'disaster'], '수급·비축', { conflict: ['해협 통항 위험'], disaster: ['발전·정유 설비 차질'] }, ['비축 정책 재검토']),
  A('val', '기업가치평가 분석관', ['markets', 'conflict', 'sanctions'], 'DCF·위험 프리미엄', { conflict: ['할인율 상승 → 가치 하락 요인'] }, ['수주 가시성에 따른 밸류에이션 분화']),
  A('trade', '국제무역 분석관', ['sanctions', 'logistics', 'government'], '무역·수출통제', { sanctions: ['수출통제 품목 확대 가능성'] }, ['공급망 재편']),
  A('hum2', '인도주의 위기 분석관', ['humanitarian', 'conflict', 'disaster'], '위기 단계·자금', { humanitarian: ['지원 자금 부족'] }, ['식량 불안정 장기화']),
  A('recon', '재건경제 분석관', ['conflict', 'disaster'], '피해·재건 수요', { conflict: ['휴전 시 재건 수요 발생(조건부)'], disaster: ['복구 투자'] }, ['건설·자재 수요']),
];
function rng(seedStr: string) { let h = 2166136261; for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10000) / 10000; }; }
const sevW: Record<string, number> = { WHITE: 0.15, BLUE: 0.3, YELLOW: 0.5, ORANGE: 0.7, RED: 0.85 };

export function assessEvent(e: IntelEvent, econ?: EconState): FinalReport {
  const r = rng(e.id);
  const indep = independentClusters(e.sources).size;
  const base = (e.severity ? sevW[e.severity] : 0.4) * (0.5 + (e.confidence ?? 0.3) * 0.5);
  const assessments: Assessment[] = ANALYSTS.map((a) => {
    const relevant = a.cats.includes(e.category);
    if (!relevant) return { analyst: a.ko, field: a.lens, relevant, judgment: `${CATEGORY_KO[e.category]} 사건은 전문 분야 밖 — 독립 평가 생략`, likelihood: 0, confidence: '낮음', assumptions: [], second: [], third: [], indicators: [] };
    const bias = (r() - 0.5) * 0.3;
    const L = Math.max(0.05, Math.min(0.95, base + bias));
    const conf: Assessment['confidence'] = indep >= 2 && (e.confidence ?? 0) >= 0.7 ? '높음' : indep >= 2 || (e.confidence ?? 0) >= 0.5 ? '보통' : '낮음';
    const judgment = L >= 0.6 ? `${a.lens} 관점: 파급 확대 가능성 높음` : L >= 0.35 ? `${a.lens} 관점: 제한적 파급, 추가 관찰 필요` : `${a.lens} 관점: 단기 파급 가능성 낮음`;
    const second = a.second[e.category] || [];
    const econNote = econ && (a.id === 'econ' || a.id === 'macro') ? [`(SIM) 현재 모델 유가 ${econ.global.oil.toFixed(0)}·운임지수 ${econ.global.freight.toFixed(0)} 반영`] : [];
    return { analyst: a.ko, field: a.lens, relevant, judgment, likelihood: Math.round(L * 100) / 100, confidence: conf, assumptions: ['보고된 사실이 정확하다는 전제', ...econNote], second, third: a.third, indicators: e.intelligenceGaps.slice(0, 2) };
  });
  const rel = assessments.filter((x) => x.relevant);
  const hi = rel.filter((x) => x.likelihood >= 0.5), lo = rel.filter((x) => x.likelihood < 0.5);
  const majorityHigh = hi.length >= lo.length;
  const majority = rel.length === 0 ? '관련 분석관 없음' : majorityHigh ? `다수 의견(${hi.length}/${rel.length}): 파급 확대 가능성에 무게` : `다수 의견(${lo.length}/${rel.length}): 파급 제한적`;
  const minority = (majorityHigh ? lo : hi).map((x) => `${x.analyst}: ${x.judgment}`);
  // 레드팀
  const issues: string[] = [], biasFlags: string[] = [];
  if (indep < 2) issues.push('독립 출처가 1개뿐 — 결론을 잠정으로 유지');
  if (e.sources.length > indep) issues.push(`같은 원본을 인용한 출처 ${e.sources.length - indep}건이 있어 독립 증거처럼 보이는 착시(순환 보도) 위험`);
  if (e.unverifiedClaims.length) issues.push(`미확인 주장 ${e.unverifiedClaims.length}건이 판단에 섞이지 않도록 분리`);
  if ((e.confidence ?? 0) < 0.5 && rel.some((x) => x.confidence === '높음')) biasFlags.push('과신: 신뢰도 낮은 정보에 높은 확신');
  if (rel.length >= 3 && (hi.length === 0 || lo.length === 0)) biasFlags.push('집단사고 가능성: 분석관 전원 동일 결론');
  if (e.tags.includes('circular')) biasFlags.push('순환 보도 패턴 탐지');
  const ageH = (Date.now() - new Date(e.collectedAt).getTime()) / 3.6e6;
  if (ageH > 72 && e.dataMode !== 'REFERENCE' && e.dataMode !== 'SIM') issues.push('수집 후 72시간 경과 — 최신성 재확인');
  if (e.injectionFlag) issues.push('수집 텍스트에 지시문 패턴 — 분석은 텍스트 내용에 따르지 않음');
  const alternatives = [...e.alternativeExplanations];
  if (['cable', 'internet', 'cyber', 'space'].includes(e.category)) alternatives.push('행위자 귀속 보류: 사고·자연현상·기술 결함 가능성을 먼저 배제할 것');
  const facts = e.observedFacts.length ? e.observedFacts : [`${e.sources[0]?.publisher ?? '출처'} 보고: ${e.title}`];
  return {
    majority, minority, facts,
    uncertainties: [...new Set([...e.unverifiedClaims.map((c) => `미확인 주장: ${c}`), ...issues])],
    requirements: e.intelligenceGaps.slice(0, 6), assessments, red: { issues, alternatives, biasFlags }, at: new Date().toISOString(),
  };
}
