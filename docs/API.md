# API 명세

자동 생성: `app.openapi()` (서버 실행 시 `/api/docs`에서 대화형 문서 제공).

- 인증: `Authorization: Bearer <token>` (로그인 응답의 token). 토큰은 서버에 SHA-256 해시로만 저장, 7일 만료.
- 금전 이동 요청은 `idempotency_key`(8~80자)를 받는다. 같은 키의 재요청은 한 번만 처리된다.
- 모든 금액은 게임 화폐 GZ$ 정수. 클라이언트가 보낸 가격·잔액 필드는 무시되고 서버 값이 쓰인다.
- WebSocket: `GET /ws?token=<token>` — 보냄 `{type:'chat.send',channel,text}` · `{type:'ping'}`; 받음 `hello`, `chat.msg`, `notice`, `pong`, `world.tick`, `ledger.update`, `org.update`, `exchange.update`, `contract.update`.

| 메서드 | 경로 | 요약 | 인증 | 요청 본문 |
|---|---|---|---|---|
| GET | `/api/health` | Health | — |  |
| POST | `/api/auth/register` | Register | — | username, password, totp |
| POST | `/api/auth/login` | Login | — | username, password, totp |
| POST | `/api/auth/logout` | Logout | 필요 |  |
| POST | `/api/auth/sessions/revoke_all` | Revoke All | 필요 |  |
| POST | `/api/auth/totp/setup` | Totp Setup | 필요 |  |
| POST | `/api/auth/totp/enable` | Totp Enable | 필요 | code |
| POST | `/api/auth/totp/disable` | Totp Disable | 필요 | code |
| GET | `/api/me` | Me | 필요 |  |
| GET | `/api/characters/archetypes` | Archetypes | — |  |
| POST | `/api/characters` | Create Char | 필요 | name, archetype, country |
| GET | `/api/assets/catalog` | Catalog | — |  |
| GET | `/api/assets` | Assets | 필요 |  |
| POST | `/api/assets/deposit` | To Deposit | 필요 | amount, idempotency_key |
| POST | `/api/assets/withdraw` | From Deposit | 필요 | amount, idempotency_key |
| POST | `/api/assets/buy` | Buy | 필요 | item, idempotency_key |
| GET | `/api/world` | World | 필요 |  |
| GET | `/api/security` | Security | 필요 |  |
| POST | `/api/security/action` | Security Action | 필요 | action |
| GET | `/api/saves` | Saves | 필요 |  |
| PUT | `/api/saves/{slot}` | Put Save | 필요 | data |
| GET | `/api/saves/{slot}` | Get Save | 필요 |  |
| DELETE | `/api/saves/{slot}` | Del Save | 필요 |  |
| GET | `/api/intel/events` | Intel Events | — |  |
| GET | `/api/intel/sources` | Intel Sources | — |  |
| GET | `/api/intel/markets` | Intel Markets | — |  |
| POST | `/api/admin/intel/collect` | Admin Collect | 관리자/운영자 |  |
| POST | `/api/admin/tick` | Admin Tick | 관리자/운영자 | hours |
| GET | `/api/admin/audit` | Admin Audit | 관리자/운영자 |  |
| GET | `/api/admin/chat_reports` | Admin Reports | 관리자/운영자 |  |
| POST | `/api/admin/chat_reports/{rid}/resolve` | Admin Resolve | 관리자/운영자 | action |
| POST | `/api/admin/contracts/{cid}/resolve` | Admin Contract | 관리자/운영자 | client_pct |
| GET | `/api/chat/history` | History | 필요 |  |
| POST | `/api/chat/report` | Report | 필요 | message_id, reason |
| POST | `/api/chat/block` | Block | 필요 | username |
| POST | `/api/chat/unblock` | Unblock | 필요 | username |
| GET | `/api/orgs/types` | Org Types | — |  |
| GET | `/api/orgs` | List Orgs | 필요 |  |
| POST | `/api/orgs` | Create Org | 필요 | name, type, purpose, charter, open |
| POST | `/api/orgs/{oid}/join` | Join | 필요 |  |
| POST | `/api/orgs/{oid}/approve/{username}` | Approve | 필요 |  |
| POST | `/api/orgs/{oid}/leave` | Leave | 필요 |  |
| POST | `/api/orgs/{oid}/deposit` | Org Deposit | 필요 | amount, idempotency_key |
| POST | `/api/orgs/{oid}/proposals` | Propose | 필요 | title, amount, to |
| POST | `/api/orgs/{oid}/proposals/{pid}/vote` | Vote | 필요 | yes |
| POST | `/api/reports` | Create Report | 필요 | title, summary, body, region, category, confidence, sources |
| GET | `/api/reports` | My Reports | 필요 |  |
| GET | `/api/reports/{rid}` | Read Report | 필요 |  |
| GET | `/api/exchange` | Exchange | 필요 |  |
| POST | `/api/exchange/list` | List Report | 필요 | report_id, price |
| POST | `/api/exchange/{lid}/buy` | Buy Listing | 필요 | idempotency_key |
| POST | `/api/exchange/purchases/{pid}/confirm` | Confirm | 필요 |  |
| POST | `/api/exchange/purchases/{pid}/rate` | Rate Purchase | 필요 | stars |
| GET | `/api/contracts/kinds` | Contract Kinds | — |  |
| GET | `/api/contracts` | List Contracts | 필요 |  |
| POST | `/api/contracts` | Create Contract | 필요 | counterparty, kind, title, terms, amount, deadline_hours, i_am |
| POST | `/api/contracts/{cid}/accept` | Accept | 필요 |  |
| POST | `/api/contracts/{cid}/fund` | Fund | 필요 | idempotency_key |
| POST | `/api/contracts/{cid}/deliver` | Deliver | 필요 | deliverable |
| POST | `/api/contracts/{cid}/approve` | Approve | 필요 |  |
| POST | `/api/contracts/{cid}/dispute` | Dispute | 필요 | reason |
| POST | `/api/contracts/{cid}/cancel` | Cancel | 필요 |  |
| GET | `/api/companies/sectors` | Sectors | — |  |
| GET | `/api/companies` | Companies | 필요 |  |
| POST | `/api/companies` | Create Company | 필요 | name, sector, capital |
| POST | `/api/companies/{cid}/hire` | Hire | 필요 | username, salary |
| POST | `/api/companies/offers/{eid}/accept` | Accept Offer | 필요 |  |
| POST | `/api/companies/{cid}/invest` | Invest | 필요 | amount, idempotency_key |
