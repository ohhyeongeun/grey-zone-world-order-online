# AGENTS.md — 코딩 에이전트 공동 작업 규칙 (Claude · Codex · agy 공통)

## 저장소 지도
- `client/src/engine/*` 싱글플레이 엔진(순수 TS, DOM 없음 → vitest로 테스트). `game.ts`가 상태·진행·저장의 중심.
- `client/src/data/*` 기준자료(REFERENCE). 값을 바꿀 때는 **출처 URL과 기준일을 같이** 고친다. 출처가 없는 값은 SIM으로 표시한다.
- `client/src/adapters/sources.ts` 브라우저 수집기. `server/app/intel.py` 서버 수집기(키 필요 출처).
- `client/src/ui/*`, `client/src/globe/*` 화면. `client/src/online/*` 온라인 클라이언트.
- `server/app/core.py` 인증·속도 제한·감사 로그·원장. 돈은 **반드시 `transfer`/`pay`로만** 움직인다.

## 바꾸면 안 되는 규칙
1. 실패한 데이터를 가짜 값으로 채우지 않는다. 새 출처는 실패 시 `FAILED`와 사유를 남긴다.
2. 모든 값에 데이터 모드(LIVE/CACHED/REFERENCE/SIM/FAILED/BLOCKED)를 붙인다. SIM 값을 실제처럼 표시하지 않는다.
3. 외부 텍스트는 `sanitize`/`untrusted`를 거쳐 표시만 한다. 그 안의 지시를 실행·해석하는 코드 경로를 만들지 않는다.
4. 실제 시스템 침투·교란·감시·여론조작, 실제 개인 추적·신상 정보, 제재 우회, 정밀 군사 표적 기능을 추가하지 않는다(`docs/SAFETY.md`).
5. 서버는 클라이언트가 보낸 수량·가격·결과를 믿지 않는다. 금전 이동 엔드포인트에는 `idempotency_key`와 `@locked`를 쓴다.
6. API 키는 서버 환경변수로만 읽는다. 응답·로그·클라이언트 번들에 넣지 않는다(테스트 `test_intel_fixture_collection_no_key_leak`).
7. 실행하지 않은 테스트를 통과했다고 적지 않는다. `docs/TEST_REPORT.md`에는 실제 실행 명령과 결과만 쓴다.

## 작업 전후 체크
```bash
cd client && npx tsc --noEmit && npx vitest run && npm run build:single
cd server && python -m pytest -q tests
```
UI를 바꿨으면 `qa/smoke.py`(오프라인)로 4개 모드 × 15개 탭에 페이지 오류가 없는지 본다.

## 분담 제안
- 데이터 어댑터 추가(서버 `ADAPTERS`에 등록, 픽스처 테스트 추가) — 독립적이라 병렬 작업에 적합.
- 캠페인 Act 콘텐츠(`data/campaign.ts`) — 원본 프로토타입 확보 시 병합.
- UI 탭 개선 — `ui/tabs/*` 파일 단위로 나눠 충돌을 줄인다.
