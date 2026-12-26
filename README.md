# GREY ZONE: WORLD ORDER ONLINE

[![Deploy demo](https://github.com/ohhyeongeun/grey-zone-world-order-online/actions/workflows/pages.yml/badge.svg)](https://github.com/ohhyeongeun/grey-zone-world-order-online/actions/workflows/pages.yml) [![Server tests](https://github.com/ohhyeongeun/grey-zone-world-order-online/actions/workflows/server-tests.yml/badge.svg)](https://github.com/ohhyeongeun/grey-zone-world-order-online/actions/workflows/server-tests.yml) ![License: MIT](https://img.shields.io/badge/license-MIT-green)

**▶ 브라우저 데모(DEMO MODE): https://ohhyeongeun.github.io/grey-zone-world-order-online/** — 설치 없이 상황실을 플레이할 수 있습니다. 온라인 월드(계정·채팅·거래)는 서버를 직접 실행해야 합니다.

공개정보(OSINT)와 가상 시뮬레이션을 **구분해서** 보여 주는 국제 위기·정보 분석 전략 게임입니다.
3D 지구본 상황실(싱글플레이)과, 계정·채팅·조직·정보거래소·계약·기업이 있는 온라인 월드(멀티플레이)로 구성됩니다.

> 이 게임은 실제 공개 데이터와 가상 시뮬레이션을 결합한 디지털 트윈입니다. 실제 정부·군·기업의 비공개 의도를 아는 것처럼 표현하지 않으며, 모든 AI 국가 행동과 경제 예측은 가상 모델의 결과입니다. 실제 외부 시스템에 대한 침투·교란·공격·감시·여론 조작 기능은 없습니다.

모든 수치에는 데이터 모드가 붙습니다: **LIVE**(실시간 수집) · **CACHED**(수집 시각이 있는 과거 실제 데이터) · **REFERENCE**(기준일이 있는 검증 자료) · **SIM**(게임 계산값) · **FAILED/BLOCKED**(수집 실패·차단). 실패한 출처를 가짜 데이터로 채우지 않습니다.

## 구성

```
client/   React 18 + TypeScript + Vite + Three.js 상황실(싱글플레이 엔진 전체가 브라우저에서 동작)
server/   FastAPI + SQLAlchemy 2 + WebSocket + APScheduler 온라인 월드(서버 권위)
docs/     API·DB 스키마·데이터 출처·경제 모델·안전 정책·단계별 구현 현황·테스트 보고서
qa/       Playwright 스모크·2계정 E2E 스크립트
Dockerfile, docker-compose.yml (PostgreSQL)
```

## 빠른 실행

### 1) DEMO MODE (단일 HTML, 서버 없이)
```bash
cd client && npm ci && npm run build:single     # → client/dist-single/index.html
```
파일을 브라우저로 열면 됩니다. 브라우저에서 직접 호출 가능한 공개 API(USGS·GDACS·ReliefWeb·GDELT·CelesTrak·World Bank·CISA KEV)는 시도하고, 실패하면 FAILED로 표시합니다. CISA KEV는 수집 시각이 표시된 내장 스냅샷(CACHED)이 있습니다.

### 2) 개발 모드 (클라이언트 + 서버)
```bash
# 서버
cd server
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
GREYZONE_ADMIN_USERNAME=myadmin uvicorn app.main:app --port 8000
# 클라이언트(다른 터미널) — /api, /ws 는 8000으로 프록시
cd client && npm ci && npm run dev          # http://localhost:5173
```
또는 `cd client && npm run build` 후 서버만 실행하면 서버가 `client/dist`를 함께 제공합니다(http://localhost:8000).

### 3) Docker Compose (PostgreSQL)
```bash
cp .env.example .env        # 비밀번호·API 키 입력
docker compose up --build   # http://localhost:8000
```

## 환경변수 (서버 전용 — 프런트엔드로 전달되지 않음)

| 변수 | 설명 |
|---|---|
| `DATABASE_URL` | 기본 `sqlite:///./greyzone.db`. PostgreSQL: `postgresql+psycopg://user:pw@host/db` (`pip install -r requirements-postgres.txt`) |
| `GREYZONE_ADMIN_USERNAME` | 이 아이디로 가입하면 관리자 권한 |
| `GREYZONE_TICK_SECONDS` | 월드 1시간 진행 주기(초, 기본 60, 0=끔) |
| `GREYZONE_COLLECT_MINUTES` | 출처별 수집 간격의 하한(분, 기본 1, 0=끔). 각 출처는 자기 주기로 수집(USGS 1분, GDACS 5분, GDELT 15분, KEV 1시간 …)하고 새 사건이 들어오면 WebSocket으로 `intel.new`를 알림 |
| `GREYZONE_STATIC` | 클라이언트 빌드 폴더(기본 `../client/dist`) |
| `FRED_API_KEY`, `EIA_API_KEY`, `FIRMS_MAP_KEY`, `CLOUDFLARE_API_TOKEN`, `NVD_API_KEY`, `OPENDART_API_KEY`, `ECOS_API_KEY`, `ACLED_KEY`, `UCDP_TOKEN`, `COMTRADE_KEY` | 선택. 없으면 해당 출처는 'FAILED — 키 미설정' |

API 키 발급처는 `docs/DATA_SOURCES.md`에 있습니다. ReliefWeb은 사전 승인된 appname이 필요하며 DATABASE 탭에서 입력합니다.

## 테스트

```bash
cd client && npx tsc --noEmit && npx vitest run
cd server && python -m pytest -q tests
# PostgreSQL로: GREYZONE_TEST_DATABASE_URL=postgresql+psycopg://... python -m pytest -q tests
# 브라우저(Playwright, 서버 실행 후): python qa/e2e_online.py http://127.0.0.1:8000 qa/shots
```
실제로 실행한 테스트와 결과는 `docs/TEST_REPORT.md`에만 기록합니다.

## 배포

- `main`에 푸시하면 GitHub Actions가 타입 검사·단위 테스트 후 단일 HTML을 빌드해 GitHub Pages에 올립니다(`.github/workflows/pages.yml`).
- 서버 테스트는 SQLite와 PostgreSQL 16에서 각각 실행됩니다(`.github/workflows/server-tests.yml`).
- Pages 데모에서는 브라우저가 공개 API(USGS·GDACS·GDELT·CelesTrak·World Bank·CISA KEV 등)를 직접 호출합니다. CORS를 막는 출처는 FAILED로 표시됩니다.

## 라이선스

코드는 MIT 라이선스입니다(`LICENSE`). 내장 데이터는 각 출처의 조건을 따릅니다(`docs/DATA_SOURCES.md`).

## 문서
- `docs/PHASE_STATUS.md` — 지시서 항목별 작동/부분/미구현
- `docs/API.md`, `docs/DB_SCHEMA.md` — 코드에서 생성
- `docs/DATA_SOURCES.md` — 출처·주기·키·라이선스·검증 상태
- `docs/ECON_MODEL.md` — 공개 계산식
- `docs/SAFETY.md` — 금지 기능과 보호 장치
- `AGENTS.md` — Codex·agy 등 다른 코딩 에이전트와 협업 규칙
