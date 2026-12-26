# DB 스키마

SQLAlchemy 모델(`server/app/db.py`)에서 PostgreSQL 방언으로 생성한 DDL. SQLite에서도 같은 모델을 사용한다.
원장 규칙: `accounts.balance`는 system 계정 외 음수 불가(CHECK). 모든 이체는 `ledger_tx` 1건 + 합계 0인 `ledger_entries`로 기록된다.

```sql
CREATE TABLE accounts (
	id SERIAL NOT NULL, 
	kind VARCHAR(16) NOT NULL, 
	ref VARCHAR(64) NOT NULL, 
	balance INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (kind, ref), 
	CONSTRAINT ck_nonneg CHECK (kind = 'system' OR balance >= 0)
);

CREATE TABLE audit_log (
	id SERIAL NOT NULL, 
	at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	user_id INTEGER, 
	action VARCHAR(48) NOT NULL, 
	detail JSON NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE intel_events (
	id VARCHAR(160) NOT NULL, 
	source VARCHAR(32) NOT NULL, 
	data JSON NOT NULL, 
	collected_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE ledger_tx (
	id SERIAL NOT NULL, 
	idem_key VARCHAR(80), 
	kind VARCHAR(32) NOT NULL, 
	memo VARCHAR(200) NOT NULL, 
	actor_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (idem_key)
);

CREATE TABLE source_status (
	id VARCHAR(32) NOT NULL, 
	data JSON NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	username VARCHAR(24) NOT NULL, 
	pw_hash VARCHAR(200) NOT NULL, 
	role VARCHAR(16) NOT NULL, 
	totp_secret VARCHAR(64), 
	totp_enabled BOOLEAN NOT NULL, 
	failed_logins INTEGER NOT NULL, 
	locked_until TIMESTAMP WITHOUT TIME ZONE, 
	muted_until TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE world_state (
	id SERIAL NOT NULL, 
	sim_time TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	hour INTEGER NOT NULL, 
	data JSON NOT NULL, 
	PRIMARY KEY (id)
);

CREATE TABLE blocks (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	blocked_id INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id, blocked_id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(blocked_id) REFERENCES users (id)
);

CREATE TABLE characters (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	name VARCHAR(24) NOT NULL, 
	archetype VARCHAR(24) NOT NULL, 
	country VARCHAR(2) NOT NULL, 
	stats JSON NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	UNIQUE (name)
);

CREATE TABLE chat_messages (
	id SERIAL NOT NULL, 
	channel VARCHAR(64) NOT NULL, 
	user_id INTEGER NOT NULL, 
	username VARCHAR(24) NOT NULL, 
	text VARCHAR(500) NOT NULL, 
	hidden BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE companies (
	id SERIAL NOT NULL, 
	owner_id INTEGER NOT NULL, 
	name VARCHAR(40) NOT NULL, 
	sector VARCHAR(24) NOT NULL, 
	tech INTEGER NOT NULL, 
	last_revenue INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(owner_id) REFERENCES users (id), 
	UNIQUE (name)
);

CREATE TABLE contracts (
	id SERIAL NOT NULL, 
	client_id INTEGER NOT NULL, 
	provider_id INTEGER NOT NULL, 
	created_by INTEGER NOT NULL, 
	kind VARCHAR(24) NOT NULL, 
	title VARCHAR(100) NOT NULL, 
	terms TEXT NOT NULL, 
	amount INTEGER NOT NULL, 
	deadline_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	deliverable TEXT, 
	dispute_reason VARCHAR(300), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(client_id) REFERENCES users (id), 
	FOREIGN KEY(provider_id) REFERENCES users (id), 
	FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE TABLE ledger_entries (
	id SERIAL NOT NULL, 
	tx_id INTEGER NOT NULL, 
	account_id INTEGER NOT NULL, 
	amount INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(tx_id) REFERENCES ledger_tx (id), 
	FOREIGN KEY(account_id) REFERENCES accounts (id)
);

CREATE TABLE orgs (
	id SERIAL NOT NULL, 
	name VARCHAR(40) NOT NULL, 
	type VARCHAR(24) NOT NULL, 
	purpose VARCHAR(300) NOT NULL, 
	charter TEXT NOT NULL, 
	open BOOLEAN NOT NULL, 
	founder_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name), 
	FOREIGN KEY(founder_id) REFERENCES users (id)
);

CREATE TABLE owned_items (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	item VARCHAR(32) NOT NULL, 
	acquired_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE reports (
	id SERIAL NOT NULL, 
	author_id INTEGER NOT NULL, 
	title VARCHAR(120) NOT NULL, 
	summary VARCHAR(400) NOT NULL, 
	body TEXT NOT NULL, 
	region VARCHAR(8) NOT NULL, 
	category VARCHAR(24) NOT NULL, 
	confidence INTEGER NOT NULL, 
	sources JSON NOT NULL, 
	content_hash VARCHAR(64) NOT NULL, 
	shingles JSON NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(author_id) REFERENCES users (id)
);

CREATE TABLE saves (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	slot INTEGER NOT NULL, 
	data TEXT NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (user_id, slot), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE security_state (
	user_id INTEGER NOT NULL, 
	scores JSON NOT NULL, 
	log JSON NOT NULL, 
	PRIMARY KEY (user_id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE sessions (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	token_hash VARCHAR(64) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	revoked BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE chat_reports (
	id SERIAL NOT NULL, 
	message_id INTEGER NOT NULL, 
	reporter_id INTEGER NOT NULL, 
	reason VARCHAR(200) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (message_id, reporter_id), 
	FOREIGN KEY(message_id) REFERENCES chat_messages (id), 
	FOREIGN KEY(reporter_id) REFERENCES users (id)
);

CREATE TABLE employment (
	id SERIAL NOT NULL, 
	company_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	salary INTEGER NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(company_id) REFERENCES companies (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE listings (
	id SERIAL NOT NULL, 
	report_id INTEGER NOT NULL, 
	seller_id INTEGER NOT NULL, 
	price INTEGER NOT NULL, 
	active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (report_id), 
	FOREIGN KEY(report_id) REFERENCES reports (id), 
	FOREIGN KEY(seller_id) REFERENCES users (id)
);

CREATE TABLE org_members (
	id SERIAL NOT NULL, 
	org_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	role VARCHAR(16) NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (org_id, user_id), 
	FOREIGN KEY(org_id) REFERENCES orgs (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE proposals (
	id SERIAL NOT NULL, 
	org_id INTEGER NOT NULL, 
	title VARCHAR(100) NOT NULL, 
	amount INTEGER NOT NULL, 
	to_user_id INTEGER NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	created_by INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(org_id) REFERENCES orgs (id), 
	FOREIGN KEY(to_user_id) REFERENCES users (id), 
	FOREIGN KEY(created_by) REFERENCES users (id)
);

CREATE TABLE purchases (
	id SERIAL NOT NULL, 
	listing_id INTEGER NOT NULL, 
	buyer_id INTEGER NOT NULL, 
	price INTEGER NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	stars INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (listing_id, buyer_id), 
	FOREIGN KEY(listing_id) REFERENCES listings (id), 
	FOREIGN KEY(buyer_id) REFERENCES users (id)
);

CREATE TABLE votes (
	id SERIAL NOT NULL, 
	proposal_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	yes BOOLEAN NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (proposal_id, user_id), 
	FOREIGN KEY(proposal_id) REFERENCES proposals (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

```
