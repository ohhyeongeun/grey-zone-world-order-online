import { useState } from 'react';
import { useStore } from '../../store';
import { COUNTRIES, COUNTRY_BY_ISO2, LOW_QUALITY, SIM_BASELINE_NOTE } from '../../data/countries';
import { CHOKEPOINTS, ENERGY_FLOWS, SHIPPING_ROUTES } from '../../data/geo_static';
import { ECON_FORMULAS, ECON_PARAMS, SECTORS, ols, ar1 } from '../../engine/econ';
import { WB_INDICATORS } from '../../adapters/sources';
import { ModeTag, Section, Bar, DivBar, Spark, Kv, Note } from '../components';
import { fmtNum } from '../../engine/util';
import type { DataMode } from '../../types';

export function EconomyTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, sel = useStore((s) => s.sel), select = useStore((s) => s.select);
  const iso = sel.iso2 && g.econ.countries[sel.iso2] ? sel.iso2 : 'KR';
  const e = g.econ.countries[iso], c = COUNTRY_BY_ISO2[iso];
  const md = (f: string): DataMode => (e.live[f] ? 'LIVE' : 'SIM');
  const yr = (f: string) => (e.live[f] ? ` (${e.live[f].year})` : '');
  const h = g.econ.history;
  return (
    <div className="tabpage two">
      <aside className="list">{COUNTRIES.map((x) => <button key={x.iso2} className={`li ${x.iso2 === iso ? 'on' : ''}`} onClick={() => select({ iso2: x.iso2 })}><b>{x.ko}</b><small>{x.region}{LOW_QUALITY.has(x.iso2) ? ' · 자료 품질 낮음' : ''}</small></button>)}</aside>
      <article>
        <h2>{c.ko} 국가경제</h2>
        <Note>{SIM_BASELINE_NOTE}</Note>
        {LOW_QUALITY.has(iso) && <Note>이 국가는 공식 통계가 부족하거나 전쟁 등으로 신뢰도가 낮습니다 — 값은 매우 불확실한 추정입니다.</Note>}
        <div className="grid3">
          <Kv k="명목 GDP(십억$)" v={fmtNum(e.gdp, 0) + yr('gdp')} mode={md('gdp')} /><Kv k="실질 GDP 성장률" v={`${e.growth.toFixed(2)}%${yr('growth')}`} mode={md('growth')} /><Kv k="소비자물가" v={`${e.cpi.toFixed(2)}%${yr('cpi')}`} mode={md('cpi')} />
          <Kv k="생산자물가" v={`${e.ppi.toFixed(2)}%`} mode="SIM" /><Kv k="기준금리" v={e.rate === null ? '해당 없음' : `${e.rate.toFixed(2)}%`} mode="SIM" /><Kv k="환율(달러 대비 지수)" v={e.fx.toFixed(1)} mode="SIM" />
          <Kv k="국가부채(%GDP)" v={`${e.debt.toFixed(1)}${yr('debt')}`} mode={md('debt')} /><Kv k="재정수지(%GDP)" v={e.fiscal.toFixed(2)} mode="SIM" /><Kv k="국방예산(%GDP)" v={`${e.defense.toFixed(2)}${yr('defense')}`} mode={md('defense')} />
          <Kv k="외환보유액(십억$)" v={fmtNum(e.reserves, 0) + yr('reserves')} mode={md('reserves')} /><Kv k="경상수지(%GDP)" v={`${e.ca.toFixed(2)}${yr('ca')}`} mode={md('ca')} /><Kv k="실업률" v={`${e.unemp.toFixed(2)}%${yr('unemp')}`} mode={md('unemp')} />
          <Kv k="산업생산(지수)" v={e.ip.toFixed(1)} mode="SIM" /><Kv k="수출/수입(십억$)" v={`${fmtNum(e.exports, 0)} / ${fmtNum(e.imports, 0)}`} mode="SIM" /><Kv k="에너지 수입의존도" v={`${e.energyImp.toFixed(0)}%${yr('energyImp')}`} mode={md('energyImp')} />
        </div>
        <Section title="전쟁경제 연쇄 — 기준값 대비 변화(SIM)">
          <DivBar label="지정학 위험(GPR)" value={e.gpr - 50} max={50} unit="p" /><DivBar label="국방비 %GDP" value={e.defense - e.base.defense} max={2} unit="%p" /><DivBar label="물가" value={e.cpi - e.base.cpi} max={5} unit="%p" />
          <DivBar label="금리" value={(e.rate ?? 0) - (e.base.rate ?? 0)} max={3} unit="%p" /><DivBar label="성장률" value={e.growth - e.base.growth} max={3} unit="%p" /><DivBar label="재정수지" value={e.fiscal - e.base.fiscal} max={3} unit="%p" /><DivBar label="사회 안정도" value={e.stability - e.base.stability} max={20} unit="" />
        </Section>
        {iso === 'KR' && h.length > 3 && <Section title="한국 지표 추이(SIM)"><div className="sparks"><div><small>물가</small><Spark data={h.map((x) => x.kcpi)} label="물가" fmt={(v) => v.toFixed(2) + '%'} /></div><div><small>성장률</small><Spark data={h.map((x) => x.kgrowth)} label="성장" fmt={(v) => v.toFixed(2) + '%'} /></div><div><small>원화 지수</small><Spark data={h.map((x) => x.krw)} label="원화" /></div><div><small>국방비 %GDP</small><Spark data={h.map((x) => x.kdef)} label="국방비" fmt={(v) => v.toFixed(2)} /></div></div></Section>}
        <Section title="모델 가정과 계산식(공개)"><ul className="formulas">{ECON_FORMULAS.map((f) => <li key={f.name}><b>{f.name}</b><code>{f.f}</code></li>)}</ul><details><summary>계수 전체</summary><code className="params">{JSON.stringify(ECON_PARAMS)}</code></details><Note>World Bank 연동 지표: {WB_INDICATORS.map((w) => w.ko).join(', ')}. 결과는 조건부 시나리오이며 실제 시장 예측과 다릅니다.</Note></Section>
        <Backtest />
      </article>
    </div>
  );
}
/** 모델 검증: 시뮬레이션 이력에 회귀를 적용해 계수 복원·예측오차를 표시(실데이터 백테스트는 서버+FRED 키 필요) */
function Backtest() {
  const g = useStore((s) => s.game)!; const [res, setRes] = useState<string[] | null>(null);
  return (
    <Section title="계량 분석·모델 검증">
      <button onClick={() => {
        const h = g.econ.history; if (h.length < 40) { setRes(['이력이 40일 이상 필요합니다(+1개월 진행 후 다시 시도).']); return; }
        const y = h.map((x) => x.kcpi), X = h.map((x) => [x.oil, x.freight, x.krw]);
        const r = ols(y, X); const a = ar1(h.map((x) => x.oil), 30);
        const n = h.length, split = Math.floor(n * 0.7), fit = ols(y.slice(0, split), X.slice(0, split));
        const pred = X.slice(split).map((x) => fit.beta[0] + fit.beta[1] * x[0] + fit.beta[2] * x[1] + fit.beta[3] * x[2]);
        const rmse = Math.sqrt(pred.reduce((s, p, i) => s + (p - y[split + i]) ** 2, 0) / pred.length);
        setRes([`다중회귀(한국 물가 ~ 유가 + 운임 + 원화): R²=${r.r2.toFixed(3)}, 계수=${r.beta.map((b) => b.toFixed(4)).join(', ')}`, `표본 외(후반 30%) 예측 RMSE=${rmse.toFixed(3)}%p`, `유가 AR(1): φ=${a.phi.toFixed(3)}, 30일 후 예측 ${a.forecast[29]?.toFixed(1)}`, '한계: 이것은 SIM 모델이 만든 이력에 대한 내적 검증입니다. 실제 데이터 백테스트는 서버(FRED 키) 연동 후 /api/intel/backtest에서 수행해야 하며, 이 환경에서는 실행·검증되지 않았습니다.']);
      }}>회귀·시계열 검증 실행</button>
      {res && <ul>{res.map((x) => <li key={x}>{x}</li>)}</ul>}
    </Section>
  );
}
export function MarketsTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!; const kinds: [string, string][] = [['index', '주가지수'], ['commodity', '원자재'], ['fx', '외환'], ['rate', '채권·금리'], ['risk', '위험지표']];
  return (
    <div className="tabpage">
      <h2>글로벌 금융시장</h2>
      <Note>실제 가격과 시뮬레이션 가격을 분리합니다. 이 데모에는 실시간 시세 라이선스가 없으므로 기본값은 모두 SIM(가상 시장)입니다. 서버에 FRED API 키를 설정하면 FRED가 제공하는 지표(S&P 500, NASDAQ 100, Dow, Nikkei 225, VIX, 미 국채 2·10년, 주요 환율, WTI·Brent 등)만 LIVE(일간·지연)로 바뀌며, 거래소 휴장일·발표 지연이 그대로 반영됩니다. KOSPI·KOSDAQ·국고채는 한국은행 ECOS 키 연동 대상이고, EURO STOXX 50·DAX·FTSE·Hang Seng·Shanghai·귀금속 실시간 시세는 별도 데이터 이용권이 필요해 미연동입니다.</Note>
      {kinds.map(([k, l]) => <Section key={k} title={l}><div className="mgrid">{g.econ.markets.filter((m) => m.kind === k).map((m) => { const ch = ((m.value / (m.hist[Math.max(0, m.hist.length - 31)] || m.value)) - 1) * 100; return <div key={m.id} className="mcard"><div><b>{m.ko}</b><ModeTag m={m.mode} /></div><strong>{m.value.toFixed(m.kind === 'rate' ? 2 : 1)}</strong><small className={ch >= 0 ? 'up' : 'dn'}>{ch >= 0 ? '+' : ''}{ch.toFixed(2)}% (30틱)</small><Spark data={m.hist.slice(-200)} w={170} h={36} label={m.ko} />{m.asOf && <small>기준 {m.asOf} · {m.source}</small>}</div>; })}</div></Section>)}
    </div>
  );
}
export function SupplyTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, select = useStore((s) => s.select), s = g.econ.sectors!;
  return (
    <div className="tabpage">
      <h2>공급망·물류</h2>
      <div className="grid3"><Kv k="공급망 안정도" v={g.econ.global.supplyChain.toFixed(0)} mode="SIM" /><Kv k="해상운임 지수" v={g.econ.global.freight.toFixed(0)} mode="SIM" /><Kv k="해상보험료 지수" v={g.econ.global.insurance.toFixed(0)} mode="SIM" /></div>
      <Section title="해협·운하별 가상 차질 수준(클릭: 상세·조정)">{CHOKEPOINTS.map((c) => <div key={c.id} className="click" onClick={() => select({ chokeId: c.id })}><Bar label={c.ko} value={(g.econ.chokepoints[c.id] ?? 0) * 100} unit="%" tone={(g.econ.chokepoints[c.id] ?? 0) > 0.5 ? 'var(--r)' : 'var(--y)'} note={c.significance} /></div>)}</Section>
      <Section title="주요 항로">{SHIPPING_ROUTES.map((r) => <Kv key={r.id} k={r.ko} v={r.via.length ? `경유: ${r.via.map((v) => CHOKEPOINTS.find((c) => c.id === v)?.ko).join(' → ')}` : '직항'} />)}</Section>
      <Section title="산업별 지정학적 충격(가상 산업연관 모델: Δx=(I−A)⁻¹Δf, Δp=(I−Aᵀ)⁻¹Δv)" right={<ModeTag m="SIM" />}>
        <div className="grid2"><div><h4>산출 변화</h4>{SECTORS.map((n, i) => <DivBar key={n} label={n} value={s.outputPct[i]} max={Math.max(1, ...s.outputPct.map(Math.abs))} />)}</div><div><h4>가격 변화</h4>{SECTORS.map((n, i) => <DivBar key={n} label={n} value={s.pricePct[i]} max={Math.max(1, ...s.pricePct.map(Math.abs))} />)}</div></div>
        <Note>{s.note}. 방위산업 산출이 늘어도 다른 산업의 비용 상승·수요 감소로 사회 전체 손실이 동시에 발생할 수 있습니다 — 한국 성장률 변화 {(g.econ.countries.KR.growth - g.econ.countries.KR.base.growth).toFixed(2)}%p(SIM).</Note>
      </Section>
    </div>
  );
}
export function EnergyTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, h = g.econ.history;
  const imp = [...COUNTRIES].filter((c) => g.econ.countries[c.iso2]).sort((a, b) => g.econ.countries[b.iso2].energyImp - g.econ.countries[a.iso2].energyImp).slice(0, 14);
  return (
    <div className="tabpage">
      <h2>에너지 안보</h2>
      <div className="grid3"><Kv k="유가(Brent형, SIM)" v={g.econ.global.oil.toFixed(1)} mode="SIM" /><Kv k="가스 지수(SIM)" v={g.econ.global.gas.toFixed(0)} mode="SIM" /><Kv k="에너지 위험도" v={(g.econ.global.energyRisk * 100).toFixed(0)} mode="SIM" /></div>
      {h.length > 3 && <Section title="유가 추이(SIM)"><Spark data={h.map((x) => x.oil)} w={520} h={80} label="유가" /></Section>}
      <Section title="에너지 흐름(개략도)">{ENERGY_FLOWS.map((f) => <Kv key={f.id} k={f.ko} v={f.via.map((v) => `${CHOKEPOINTS.find((c) => c.id === v)?.ko} 차질 ${Math.round((g.econ.chokepoints[v] ?? 0) * 100)}%`).join(' · ') || '해협 경유 없음'} />)}</Section>
      <Section title="에너지 수입 의존도 상위(World Bank 연동 시 실제값)">{imp.map((c) => { const e = g.econ.countries[c.iso2]; return <Bar key={c.iso2} label={`${c.ko}${e.live.energyImp ? ` (${e.live.energyImp.year})` : ''}`} value={Math.max(0, e.energyImp)} unit="%" tone={e.live.energyImp ? 'var(--live)' : 'var(--sea)'} />; })}</Section>
      <Note>서버에 EIA 키를 설정하면 미국 EIA의 원유·천연가스 현물가격(일간)이 수집됩니다(현재 미연동 상태는 DATABASE 탭에서 확인).</Note>
    </div>
  );
}
