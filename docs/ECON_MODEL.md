# 경제·방산 모델 (모든 결과는 SIM 조건부 시나리오)

게임 내 경제 계산은 **실제 예측이 아닙니다.** 공개 기준값(일부는 World Bank 연동 시 실제 지표로 교체)에서 출발해, 아래 공개 공식으로 하루 단위로 갱신되는 축약 모델입니다. 같은 공식이 게임 안 ECONOMY 탭의 '모델 공식'에도 표시됩니다.

## 일 단위 갱신식 (`client/src/engine/econ.ts`)

| 변수 | 공식 |
|---|---|
| 유가 | `oil* = oil₀ × (1 + 0.6·energyRisk + 0.15·(GPR−50)/50 + Σshock_oil);  oil ← oil + 0.15·(oil* − oil)` |
| 해상운임 | `freight* = 100 × (1 + 1.6·shippingRisk + Σshock_freight);  속도 0.1/일` |
| 변동성(VIX형) | `vol* = 15 + 20·(GPR−50)/50 + 30·Σshock_vol + 25·Σshock_credit` |
| 소비자물가 | `π* = π₀ + 0.04·m_e·Δoil% + 0.02·open·Δfreight% + 0.03·Δgrain% + 0.1·Δfx%  (m_e: 에너지 수입의존도, open: 무역/GDP)` |
| 기준금리(테일러형) | `r* = r₀ + 0.5·(π − π₀) + 0.5·(g − g₀),  r ← r + 0.02·(r* − r)` |
| 성장률 | `g* = g₀ − 0.3·Δr − 0.02·GPR_gap − 0.02·m_e·Δoil%·0.5 + 0.4·Δdefense%GDP − 0.009·open·Δfreight% − 0.02·(공급망 손실)` |
| 국방비(지연) | `def* = def₀ + 1.5·max(0, GPR_c − 55)/45;  반감기 180일로 접근(편성·승인 지연 근사)` |
| 정부부채 | `d ← d·(1 + (0.6·r − (g+π))/100/365) − fiscal/365` |
| 환율(달러 대비 지수) | `fx* = 100·(1 + 0.004·(π−π_US) + 0.01·(GPR_c−50)/10 − 0.002·(r−r_US) − 0.003·CA)` |
| 실업률(오쿤) | `u* = u₀ − 0.4·(g − g₀)` |
| 사회 안정도 | `s* = s₀ − 0.5·max(0, π−π₀) − 0.8·max(0, u−u₀) − 0.15·(GPR_c − 50)` |
| 산업 산출(레온티예프) | `Δx = (I − A)⁻¹ Δf` |
| 산업 가격(비용 전가) | `Δp = (I − Aᵀ)⁻¹ Δv  (Δv: 원유·가스·운임·보험료·원자재 비용 충격)` |

## 파라미터(`ECON_PARAMS`)

```
oilElasticityEnergyRisk: 0.6, oilElasticityGpr: 0.15, oilSpeed: 0.15, freightElasticity: 1.6, freightSpeed: 0.1,
  volBase: 15, volGpr: 20, volSpeed: 0.2, cpiPassOil: 0.04, cpiPassFreight: 0.02, cpiPassGrain: 0.03, cpiPassFx: 0.1, cpiSpeed: 0.05,
  taylorInfl: 0.5, taylorGap: 0.5, rateSpeed: 0.02, growthRate: 0.3, growthGpr: 0.04, growthOil: 0.02, growthDefenseMult: 0.4, growthTrade: 0.03, growthSpeed: 0.03,
  defenseSens: 1.5, defenseHalfLifeDays: 180, okun: 0.4, stabCpi: 0.5, stabUnemp: 0.8, stabGpr: 0.15, stabSpeed: 0.05,
```

## 기타 분석 도구

- **산업연관(레온티예프)**: 12개 산업 투입계수행렬 A(가상 근사)로 (I−A)⁻¹를 계산, 최종수요 충격의 파급을 계산. 가격모형은 (I−Aᵀ)⁻¹.
- **회귀·시계열**: OLS(정규방정식), AR(1) 추정, 사건연구(추정창 대비 비정상수익률·누적 CAR) — 게임 내 SIM 시계열 대상.
- **스트레스 테스트**: 현재 상태 복사본에 가상 충격을 넣고 180일 진행, 원 상태는 바뀌지 않음.
- **백테스트**: 과거 재현 시나리오에서 모델 방향성과 실제(기준자료) 방향을 비교하고 오차를 그대로 표시.
- **방산**: 11단계 조달 파이프라인(위협 인식→…→매출 인식). 분쟁 발생만으로 매출·주가가 오르지 않고 예산·승인·계약·납품 단계의 지연을 거친다. DCF는 매출 경로×마진에 대해 몬테카를로(600회)로 할인율·마진·성장 불확실성을 반영. 비상장기업에는 가격을 부여하지 않음.
- **한국 방산 파급효과**: 공개된 산업연관 승수(기준자료)로 생산·부가가치·고용 유발을 근사.

## 한계

- 계수는 문헌의 일반적 크기를 참고한 근사치이며 국가별 추정이 아닙니다.
- 실제 투자·정책 판단에 사용하면 안 됩니다.
- 온라인 월드(서버)의 유가·운임·긴장도는 별도의 단순 랜덤워크(평균회귀) 모델입니다(`server/app/world.py`).
