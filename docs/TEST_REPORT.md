# 테스트 보고서 (2026-12-15, 2026-12-26 갱신)

**실제로 실행한 것만** 적었습니다. 원본 출력은 `qa/results/`에 있습니다. 실행 환경: Linux 컨테이너, Node 22, Python 3.13, Chromium(Playwright, SwiftShader WebGL), PostgreSQL 16. 외부 인터넷은 패키지 저장소와 GitHub raw 외 차단.

| # | 명령 | 결과 |
|---|---|---|
| 1 | `cd client && npx tsc --noEmit` | 통과(오류 0) |
| 2 | `cd client && npx vitest run` | **17/17 통과** — 융합·중복 제거·위치, 정제·주입·개인정보, 도시 좌표, 레온티예프 역행렬, 730일 경제 안정성(호르무즈 충격 포함), OLS/AR(1), 방산 파이프라인 지연, 비상장 가격 없음, 작업·임무·저장/불러오기, 재현 정보 차단, 캠페인 분기, 패배 조건, 보고서 3형식, 샌드박스 SIM 사건 |
| 3 | `cd data_build && python3 verify_cities.py` | 63개 도시 모두 GeoNames와 10 km 이내(최대 9.82 km), PROBLEMS: [] |
| 4 | `npm run build:single` / `npm run build` | 성공 (단일 HTML 1.15 MB, gzip 366 KB) |
| 5 | `python3 qa/smoke.py file://…/dist-single/index.html qa/shots` (외부 요청 전부 차단) | LIVE·CAMPAIGN·REPLAY·SANDBOX 각 모드에서 15개 탭 순회, 사건 선택, 3일 진행, 결정 카드 처리 — **페이지 오류 0**(콘솔 오류는 차단된 네트워크 요청뿐). 모바일 390×844 페이지 오류 0 |
| 6 | `cd server && python -m pytest -v tests` (SQLite) | **23/23 통과** (연속 4회 실행 모두 통과) |
| 7 | 같은 테스트를 PostgreSQL 16에서 (`GREYZONE_TEST_DATABASE_URL=postgresql+psycopg://…`) | **23/23 통과** (2회) |
| 8 | `uvicorn app.main:app` 실서버 + `python3 qa/e2e_online.py http://127.0.0.1:8000` | **통과** — 두 개의 독립 브라우저 컨텍스트에서 가입→캐릭터 생성→채팅 수신(B)→개인정보 메시지 차단→A 조직 설립·B 가입(회원 2)→A 보고서 판매·B 구매·수령 확인(A 잔액 3,500→2,785: 설립비 −1,000, 판매 +300−수수료 15)→B 의뢰 계약을 A 수락·B 입금·A 납품·B 승인(A 잔액 3,035) — 페이지 오류 0 |
| 9 | 실서버 공개정보 수집(시작 시 1회) | CISA KEV **LIVE 성공**. USGS·GDACS·NVD·GDELT는 이 환경의 네트워크 정책으로 FAILED(ProxyError 403) — 화면에 사유와 함께 FAILED 표시 확인. 키 필요 출처는 '키 미설정' FAILED |
| 10 | 아티팩트(claude.ai) 게시본 | 게시 완료. 외부 요청이 CSP로 막혀 실시간 출처가 BLOCKED로 표시되는 설계 |
| 11 | `docker compose config -q` | 통과(문법·변수 검증) |
| 12 | GitHub Actions `Deploy demo to GitHub Pages` #1 (커밋 efe34be) | 성공 — tsc·vitest 17/17·단일 HTML 빌드·Pages 배포 |
| 13 | GitHub Actions `Server tests` #1 (커밋 efe34be) | 성공 — pytest SQLite·PostgreSQL 16 |
| 14 | Pages 데모를 데스크톱 앱 브라우저에서 실행(2026-12-26) | LIVE 수집 확인: CISA KEV 1,867건, USGS 88건, GDACS 100건, CelesTrak 594기, World Bank 384개 값. GDELT 시간 초과·TeleGeography 차단은 FAILED로 표시. 폭 1211px에서 HUD가 세로로 늘어나 지구본이 가려지는 레이아웃 결함 발견 → 수정 후 Playwright로 1024·1211·1600px 확인(HUD 높이 101px, 지구본 영역 444~550px) |
| 15 | 실시간 수집 추가 후 `npx vitest run` | **23/23 통과**(스케줄러 테스트 6개 추가: 출처별 주기, 실패 시 지수 백오프·6시간 상한, 건너뜀 처리, 다음 출처, GDELT id 안정성) |
| 16 | `python -m pytest -q tests` | **24/24 통과**(출처별 서버 수집 일정 테스트 추가) |
| 17 | Playwright, 가짜 USGS 피드 + 브라우저 시계 앞당기기 | 시작 시 `4.5_week` 수집 → 75초 뒤 `4.5_day` 자동 재수집 확인, 새 M7.2 사건에 NEW 표시, 30초 더 지나도 1분 주기 전에는 재요청 없음. 페이지 오류 0 |
| 18 | `qa/smoke.py`(오프라인) | 4개 모드 × 15개 탭 + 모바일 페이지 오류 0 |
| 19 | 배포된 Pages 데모(커밋 c5b61f0)를 실제 네트워크로 실행(2026-12-26 16:33Z) | 시작 시 USGS(7일)·GDACS·GDELT·KEV·CelesTrak·World Bank 요청, 약 1분 뒤 USGS 1일 피드 자동 재요청 확인. Actions 배포 #3·서버 테스트 #2 성공 |

## 서버 테스트 항목(23)
health·보안 헤더 / 미인증 401·비관리자 403 / 가입 검증·중복·5회 실패 잠금 / argon2id 저장·로그아웃 후 토큰 무효 / TOTP 2단계 인증 / 로그인 속도 제한 429 / 캐릭터 1개 제한·시작 자금 / 멱등 키 3회 재전송 시 1회 처리·잔액 초과·음수 금액 거부 / **12개 스레드 동시 지출: 7건 성공·5건 거부, 잔액 음수 없음, 전체 원장 합 0** / 품목 중복 구매 거부 / 클라이언트가 보낸 가격·잔액 무시 / **2계정 WebSocket: 전체 채팅 수신, 개인정보·괴롭힘 차단, DM, 차단 후 미수신, 타국·남의 채널 403** / 도배 제한·신고 3건 자동 숨김 / 위조 토큰 WS 거부 / 조직 설립·가입·출자·안건 가결·지급·조직 채널 권한 / 보고서 중복·표절·개인정보 차단, 에스크로 보관·확인 후 지급(수수료 5%), 비구매자 열람 403, 평가 1회 / 계약 전 과정·권한 검사·분쟁 운영자 50% 조정 / 기한 경과 에스크로 자동 환불 / 기업 매출·급여·소득세·생활비 일일 정산 + 원장 불변식 / 가상 보안 조치 / 서버 저장 슬롯·형식 검증·타인 저장 비노출 / **픽스처 수집: API 키 응답 비노출, 지시문 주입 표시·꺾쇠 제거, 픽스처 없는 출처는 FAILED, FRED 값 반영** / 감사 로그 기록

## 실행하지 않은(못 한) 것
- `docker compose up --build` — 이 환경에 Docker 데몬이 없어 이미지 빌드·컨테이너 실행을 하지 못했습니다.
- 서버 쪽 USGS·GDACS·NVD·GDELT 수집기의 실응답 확인(빌드 환경 네트워크 차단). 브라우저 쪽 USGS·GDACS·CelesTrak·World Bank·KEV는 12-26에 확인.
- 실제 WebGL GPU 환경, Safari·Firefox, 실제 휴대폰.
- 부하 테스트(동시 접속 수십 명 이상), 장시간 월드 운영.
- PostGIS 공간 기능(사용하지 않음), Redis(미구현).
