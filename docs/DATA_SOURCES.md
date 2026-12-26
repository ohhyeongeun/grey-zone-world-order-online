# 데이터 출처

검증 상태 열은 **실제로 응답을 받아 봤는지**입니다. 2026-12-26에 GitHub Pages 데모(https://ohhyeongeun.github.io/grey-zone-world-order-online/)를 브라우저에서 실행해 확인했습니다. '미검증'은 공개 문서 기준으로 작성했지만 실제 응답으로 확인하지 못했다는 뜻이며, 실패 시 화면에 FAILED와 사유가 표시됩니다.

## 브라우저(클라이언트) 수집기 — `client/src/adapters/sources.ts`

| 출처 | 내용 | 주기 | 키 | 검증 상태 |
|---|---|---|---|---|
| USGS Earthquake GeoJSON (첫 수집 4.5+ 주간, 이후 4.5+ 1일) | 지진 | 1분 | 없음 | **LIVE 확인**(2026-12-26, 88건) |
| GDACS event list | 재난 경보 | 5분 | 없음 | **LIVE 확인**(2026-12-26, 100건) |
| ReliefWeb API v2 | 인도주의 보고 | 30분 | 사전 승인 appname | 미검증 — 승인된 appname 없이는 FAILED(설계대로) |
| GDELT DOC 2.0 ArtList | 기사 목록(제목 기반 원천키) | 15분 | 없음 | FAILED — 브라우저에서 시간 초과(2026-12-26) |
| CelesTrak GP (stations, gps-ops, geo) | 위성 궤도(TLE→SGP4, 위치는 매 프레임 계산) | 2시간(CelesTrak 이용 권고) | 없음 | **LIVE 확인**(2026-12-26, 594기) |
| World Bank Indicators (9개 지표) | 국가 경제 기준값 교체 | 24시간 | 없음 | **LIVE 확인**(2026-12-26, 384개 값) |
| TeleGeography Submarine Cable Map | 케이블 경로(실선) | 24시간 | 없음 | FAILED — 브라우저 요청 차단(CORS 추정, 2026-12-26) → 개략 회랑(점선) 표시 |
| CISA KEV (GitHub raw) | 실제 악용 취약점 | 1시간 | 없음 | **LIVE 확인**(2026-12-26, 카탈로그 2026.12.23판 1,867건). 내장 스냅샷은 2026.12.11판(CACHED) |
| 아티팩트 보안 환경 | 외부 요청 차단 | — | — | 모든 실시간 출처가 BLOCKED로 표시되는 것 확인 |

## 실시간 수집 방식

- LIVE 모드에서 10초마다 '때가 된' 출처만 다시 받습니다(`client/src/adapters/live.ts`). 출처별 주기는 위 표의 '주기' 열입니다.
- 실패하면 주기 × 2ⁿ으로 간격을 늘려 재시도합니다(최소 1분, 최대 6시간). 성공하면 원래 주기로 돌아옵니다.
- 브라우저 탭이 보이지 않으면 쉬고, 다시 보이거나 네트워크가 돌아오면 밀린 출처부터 바로 받습니다.
- 이미 한 번 받은 출처에서 새로 들어온 사건에는 15분 동안 NEW 표시가 붙고, RED·ORANGE 경보는 알림으로 띄웁니다.
- 상단 HUD의 실시간 표시로 다음 수집 출처·남은 시간을 보고, 일시정지·즉시 수집을 할 수 있습니다. DATABASE 탭에 출처별 다음 수집 시각이 나옵니다.
- 서버를 함께 실행하면 서버도 출처별 주기로 따로 수집하고(USGS 1분 … ), 새 사건이 들어오면 WebSocket으로 접속자에게 알려 클라이언트가 즉시 받아 갑니다.

## 서버 수집기 — `server/app/intel.py`

| ID | 출처 | 상태 |
|---|---|---|
| usgs, gdacs, nvd, gdelt_events | 정규화 어댑터 구현 | 미검증(접속 차단) · 픽스처 테스트 통과(usgs) |
| kev_srv | CISA KEV | **실서버 실행에서 LIVE 수집 확인** |
| fred | FRED (Brent, 10년물, VIX, 원/달러, S&P500) | 키 필요 · 픽스처 테스트 통과 |
| eia, firms, cloudflare, opendart, ecos, acled, ucdp, comtrade | 키 확인만 구현 | 정규화 어댑터 **미구현** — 키가 있어도 FAILED(미구현)로 표시 |
| imf, ofac, edgar, unhcr, ripe | — | **미구현**(로드맵) |

지시서에 있으나 연결하지 않은 출처: NASA FIRMS 정규화, Cloudflare Radar, RIPE Atlas, IMF, UN Comtrade, OFAC, 각국 정부 RSS, SIPRI, UCDP, ACLED, OCHA, UNHCR, OpenDART, SEC EDGAR, ECOS, KOSIS, KRX. 이들 수치는 게임에서 SIM 또는 REFERENCE(기준일·출처 표시)로만 쓰입니다.

## 내장 기준자료(REFERENCE) — 기준일 2026-12-15

| 파일 | 내용 | 검증 |
|---|---|---|
| `data/cities.ts` | 63개 도시 좌표 | GeoNames(geonamescache)와 교차 검증, 최대 오차 9.82 km(`data_build/verify_cities.py`) |
| `data/countries-110m.json` | 국경 | Natural Earth 1:110m (world-atlas 2.0.2, 퍼블릭 도메인) |
| `data/conflicts.ts` | 10개 분쟁 시나리오 상태·연표 | 웹 공개 보도 기준, 항목별 출처 URL. 스냅샷이며 이후 변화 미반영 |
| `data/orgs.ts` | 14개 국제기구 회원국 | 기준일 회원 현황(예: OPEC 11개국 — UAE 2026-05-01 탈퇴 반영) |
| `data/companies.ts` | 31개 방산기업 상장 여부·거래소·식별자 | 비상장(라파엘·IAI·TAI 등)에는 가격 미부여 |
| `data/krdefense.ts` | 한국 방산 수출·예산·수주잔고·실적 | 일부 항목은 출처 URL 미확보로 '확인 필요' 표시(2022 수출, 2027 예산안 2차 출처) |
| `data/replay.ts` | 위기 재현 6개 | 2027 시나리오는 가상(SIM) |
| `data/countries.ts` 경제 기준값 | 54개국 | **SIM 근사치** — World Bank 연동 시 항목별로 실제값으로 교체 |

## 라이선스 메모
USGS·NVD·CISA·FRED(개별 시리즈 저작권 확인 필요)·World Bank(CC BY 4.0)·Natural Earth(퍼블릭 도메인)·GeoNames(CC BY 4.0)·GDELT(출처 표시 조건 자유 이용)·ReliefWeb(보고서별 저작권). 게임은 원문을 복제하지 않고 제목·메타데이터·링크만 표시합니다.
