import { useMemo, useState } from 'react';
import { useStore } from '../../store';
import { COMPANIES, COMPANY_BY_ID, SYSTEM_KO } from '../../data/companies';
import { KR_EXPORTS, KR_BACKLOG, KR_BACKLOG_SRC, KR_RESULTS_2025, KR_REAL_CONTRACTS, KR_DEFENSE_BUDGET, KR_RIPPLE } from '../../data/krdefense';
import { COUNTRY_BY_ISO2 } from '../../data/countries';
import { STAGES, projectRevenue, dcfMonteCarlo, krRipple } from '../../engine/defense';
import { ModeTag, Section, Bar, Kv, Note, Ext, Spark, Histo, Empty } from '../components';
import { mulberry32 } from '../../engine/util';

export function DefenseTab() {
  useStore((s) => s.v);
  const g = useStore((s) => s.game)!, sel = useStore((s) => s.sel), select = useStore((s) => s.select);
  const [view, setView] = useState<'kr' | 'global' | 'pipeline'>('kr');
  const cid = sel.companyId || 'hanwha-aero'; const co = COMPANY_BY_ID[cid]; const cs = g.defense.companies[cid];
  const ref = KR_RESULTS_2025.find((r) => r.company === cid);
  const mc = useMemo(() => dcfMonteCarlo(cs, mulberry32(11), 600), [cid, Math.floor(g.econ.day / 7)]);
  const proj = projectRevenue(cs, [{ value: cs.newOrders * 0.3, prob: 0.5, years: 4 }]);
  const simKr = g.defense.contractsSim.filter((c) => COMPANY_BY_ID[c.company]?.country === 'KR');
  const simKrValueTn = simKr.reduce((a, c) => a + c.value * 1.4, 0);
  const rip = krRipple(simKrValueTn);
  return (
    <div className="tabpage">
      <h2>방위산업</h2>
      <div className="chips"><button className={view === 'kr' ? 'on' : ''} onClick={() => setView('kr')}>대한민국 방산 대시보드</button><button className={view === 'global' ? 'on' : ''} onClick={() => setView('global')}>글로벌 기업 DB·가치평가</button><button className={view === 'pipeline' ? 'on' : ''} onClick={() => setView('pipeline')}>조달 파이프라인(SIM)</button></div>
      <Note>산업경제 분석 전용입니다. 특정 무기 공급 최적화나 군사작전 지원 기능은 없습니다. 전쟁이 일어났다고 매출·주가가 자동으로 오르지 않으며, 예산·승인·계약·납품·매출 인식의 시차를 거칩니다.</Note>
      {view === 'kr' && <>
        <div className="grid2">
          <Section title="연도별 방산 수출 수주(억 달러)" right={<ModeTag m="REFERENCE" />}>{KR_EXPORTS.map((x) => <Bar key={x.year} label={`${x.year}`} value={x.usdBn * 10} max={200} unit="억$" tone="var(--live)" note={`${x.src.name} (${x.src.kind})${x.note ? ' · ' + x.note : ''}`} />)}<Note>출처: {KR_EXPORTS.map((x) => x.src.url ? <span key={x.year}><Ext href={x.src.url}>{x.year}</Ext> </span> : <span key={x.year}>{x.year}(URL 미첨부·확인 필요) </span>)}</Note></Section>
          <Section title="국방예산 추이" right={<ModeTag m="REFERENCE" />}>{KR_DEFENSE_BUDGET.map((b) => <Bar key={b.year} label={`${b.year} ${b.kind}`} value={b.krwTn} max={80} unit="조원" tone="var(--live)" note={`${b.src.name} · ${b.src.kind}`} />)}<Note>2차 출처 기준 — 국방부 원문 확인 필요. <Ext href={KR_DEFENSE_BUDGET[0].src.url}>출처</Ext></Note></Section>
        </div>
        <Section title="기업별 수주잔고(2025년 말, 조 원)" right={<ModeTag m="REFERENCE" />}>{KR_BACKLOG.map((b) => <Bar key={b.company} label={COMPANY_BY_ID[b.company].ko} value={b.krwTn} max={40} unit="조" tone="var(--live)" />)}<Note>출처: <Ext href={KR_BACKLOG_SRC.url}>{KR_BACKLOG_SRC.name}</Ext> ({KR_BACKLOG_SRC.date}). OpenDART 키를 서버에 설정하면 공시 원문 기반으로 갱신됩니다.</Note></Section>
        <Section title="기업별 실적 발표(2025 연결, 조 원)" right={<ModeTag m="REFERENCE" />}>{KR_RESULTS_2025.map((r) => <div key={r.company}><Kv k={COMPANY_BY_ID[r.company].ko} v={`매출 ${r.revenue.toFixed(2)} · 영업이익 ${r.op.toFixed(2)} (이익률 ${(r.op / r.revenue * 100).toFixed(1)}%)`} />{r.note && <Note>{r.note}</Note>}</div>)}</Section>
        <Section title="국가별 공개 수출 계약 — 실제(청록) vs 가상(보라)">
          <table className="stack"><thead><tr><th>시기</th><th>구매국</th><th>체계·내용</th><th>기업</th><th>금액</th><th>구분</th></tr></thead><tbody>
            {KR_REAL_CONTRACTS.map((c) => <tr key={c.id} className="real"><td>{c.date}</td><td>{c.buyer.split('·').map((x) => COUNTRY_BY_ISO2[x]?.ko ?? x).join('·')}</td><td>{c.system}{c.qty ? ` (${c.qty})` : ''}</td><td>{COMPANY_BY_ID[c.company]?.ko ?? c.company}</td><td>{c.valueKrwTn ? `약 ${c.valueKrwTn}조 원` : c.valueNote}</td><td><ModeTag m="REFERENCE" /> <Ext href={c.src.url}>출처</Ext></td></tr>)}
            {simKr.slice(-12).map((c) => <tr key={c.id} className="sim"><td>D+{c.day}</td><td>{COUNTRY_BY_ISO2[c.buyer]?.ko ?? c.buyer}</td><td>{SYSTEM_KO[c.system]}</td><td>{COMPANY_BY_ID[c.company].ko}</td><td>{c.value.toFixed(2)}십억$</td><td><ModeTag m="SIM" /></td></tr>)}
          </tbody></table>
          {!simKr.length && <Note>가상 계약은 지정학 위험과 국방비가 함께 오른 뒤 조달 단계(평균 수백 일)를 거쳐야 생깁니다 — 시간을 진행하세요.</Note>}
        </Section>
        <Section title="방산 수출 증감의 국내 파급(가상 계약 기준, 산업연구원 2025 추정 배수로 보정)" right={<ModeTag m="SIM" />}>
          <div className="grid3"><Kv k="가상 신규 수주" v={`${simKrValueTn.toFixed(2)}조 원`} /><Kv k="생산유발" v={`${rip.production.toFixed(2)}조 원`} /><Kv k="부가가치" v={`${rip.valueAdded.toFixed(2)}조 원`} /><Kv k="고용" v={`${rip.employment.toLocaleString()}명`} /><Kv k="무역수지 개선" v={`${rip.tradeBalanceUsdBn.toFixed(2)}십억$`} /><Kv k="원화(SIM 지수)" v={g.econ.countries.KR.fx.toFixed(1)} /></div>
          <Note>배수 근거: 2025년 수주 {KR_RIPPLE.exportKrwTn}조 원 → 생산유발 {KR_RIPPLE.productionInducedTn}조·부가가치 {KR_RIPPLE.valueAddedTn}조·고용 {KR_RIPPLE.employment.toLocaleString()}명 (<Ext href={KR_RIPPLE.src.url}>{KR_RIPPLE.src.name}</Ext>). 수출금융·정부 재정 부담과 원자재(철강·비철, SIM 지수 {g.econ.global.steel.toFixed(0)}/{g.econ.global.nonferrous.toFixed(0)})는 모델 가정입니다.</Note>
        </Section>
      </>}
      {view === 'global' && <div className="tabpage two inner">
        <aside className="list">{COMPANIES.map((c) => <button key={c.id} className={`li ${c.id === cid ? 'on' : ''}`} onClick={() => select({ companyId: c.id })}><b>{c.ko}</b><small>{COUNTRY_BY_ISO2[c.country]?.ko ?? c.country} · {c.listed ? `${c.exchange} ${c.ticker}` : '비상장'}</small></button>)}</aside>
        <article>
          <h3>{co.ko} <small>{co.en}</small></h3>
          <div className="grid2"><Kv k="상장 여부" v={co.listed ? `상장 — ${co.exchange} ${co.ticker}` : '비상장(주가 없음)'} mode="REFERENCE" /><Kv k="지배구조" v={co.ownership} mode="REFERENCE" /><Kv k="사업 부문" v={co.segments.join(', ')} mode="REFERENCE" /><Kv k="공시 경로" v={co.disclosure.type === 'DART' ? `OpenDART 종목코드 ${co.disclosure.code}` : co.disclosure.type === 'SEC' ? `SEC EDGAR CIK ${co.disclosure.code}` : co.disclosure.type === 'IR' ? 'IR 자료' : '공시 의무 없음'} /></div>
          {co.note && <Note>{co.note}</Note>}{co.disclosure.url && <Note><Ext href={co.disclosure.url}>공식 IR·웹사이트</Ext></Note>}
          {ref && <Kv k="2025 실적(기준점)" v={`매출 ${ref.revenue}조 · 영업이익 ${ref.op}조`} mode="REFERENCE" />}
          <Section title={`재무·산업 모델 (${cs.unit})`} right={<ModeTag m="SIM" />}>
            <div className="grid3"><Kv k="연환산 매출" v={cs.revenue.toFixed(2)} /><Kv k="수주잔고" v={cs.backlog.toFixed(2)} /><Kv k="신규 수주(누적)" v={cs.newOrders.toFixed(2)} /><Kv k="생산능력" v={cs.capacity.toFixed(2)} /><Kv k="설비투자 대기" v={cs.capexPipeline.length} /><Kv k="원가 지수" v={cs.costIdx.toFixed(1)} /><Kv k="잉여현금흐름(연)" v={cs.fcf.toFixed(2)} /><Kv k="주가 지수" v={cs.priceIdx === null ? '없음(비상장)' : cs.priceIdx.toFixed(1)} /></div>
            {cs.history.length > 2 && <div className="sparks"><div><small>매출</small><Spark data={cs.history.map((x) => x.rev)} label="매출" /></div><div><small>수주잔고</small><Spark data={cs.history.map((x) => x.bl)} label="잔고" /></div>{cs.priceIdx !== null && <div><small>주가 지수(SIM)</small><Spark data={cs.history.map((x) => x.px ?? 0)} label="주가" /></div>}</div>}
          </Section>
          <Section title="5년 예상 매출 = 기존 계약 + 신규 계약 기간별 인식 + 기타 사업" right={<ModeTag m="SIM" />}><table className="stack"><thead><tr><th>연차</th><th>기존 계약</th><th>신규(확률가중)</th><th>기타</th><th>합계</th></tr></thead><tbody>{proj.map((p) => <tr key={p.y}><td>Y+{p.y}</td><td>{p.existing.toFixed(2)}</td><td>{p.newRec.toFixed(2)}</td><td>{p.other.toFixed(2)}</td><td>{p.total.toFixed(2)}</td></tr>)}</tbody></table></Section>
          <Section title="DCF 기업가치 — 몬테카를로 600회(마진·할인율·수주확률 불확실성)" right={<ModeTag m="SIM" />}><div className="grid3"><Kv k="P10" v={mc.p10.toFixed(1)} /><Kv k="P50" v={mc.p50.toFixed(1)} /><Kv k="P90" v={mc.p90.toFixed(1)} /></div><Histo samples={mc.samples} /><Note>가정: WACC 8.5%±1%, 영구성장 2%, 법인세 22%, FCF 전환 85%. 단위는 위 모델 단위이며 실제 기업가치·투자 판단 아님.</Note></Section>
        </article>
      </div>}
      {view === 'pipeline' && <Section title="국방 조달 11단계 파이프라인(가상 프로그램)" right={<ModeTag m="SIM" />}>
        <div className="kanban scroll">{STAGES.slice(0, 7).map((st, i) => { const ps = g.defense.programs.filter((p) => p.stage === i + 1 && (p.status === 'active' || p.status === 'awarded')); return <div key={st} className="col"><h4>{i + 1}. {st}</h4>{ps.slice(-8).map((p) => <div key={p.id} className="pcard"><b>{COUNTRY_BY_ISO2[p.buyer]?.ko}</b> {SYSTEM_KO[p.system]}<small>{p.valueUsdBn}십억$ {p.awardedTo ? `→ ${COMPANY_BY_ID[p.awardedTo].ko}` : ''}</small></div>)}{!ps.length && <small className="muted">없음</small>}</div>; })}</div>
        <Note>8~11단계(설비투자·납품·매출 인식·현금흐름)는 기업 모델에서 진행됩니다. 중단·유찰: {g.defense.programs.filter((p) => p.status === 'cancelled' || p.status === 'denied').length}건(예산 실패·수출 승인 거부·계약 취소).</Note>
        {!g.defense.programs.length && <Empty>아직 가상 조달 사업이 없습니다. 지정학 위험이 55를 넘고 국방비가 증가해야 생성됩니다.</Empty>}
      </Section>}
    </div>
  );
}
