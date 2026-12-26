"""인증·세션·권한·속도 제한·감사 로그·복식부기 원장·입력 검증."""
from __future__ import annotations

import hashlib
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from datetime import timedelta
from typing import Iterable

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import Depends, HTTPException, Request
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session as DB

from .db import Account, AuditLog, LedgerEntry, LedgerTx, SessionLocal, User, Session, utcnow

PH = PasswordHasher()  # argon2id 기본값
SESSION_TTL = timedelta(days=7)
USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,24}$")
_write_lock = threading.RLock()  # SQLite 단일 작성자 보장(PostgreSQL에서도 무해)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ---------- 감사 로그 ----------
def audit(db: DB, user_id: int | None, action: str, **detail) -> None:
    db.add(AuditLog(user_id=user_id, action=action, detail=detail))


# ---------- 속도 제한(메모리 토큰 창) ----------
class RateLimiter:
    def __init__(self):
        self.hits: dict[str, deque] = defaultdict(deque)
        self.lock = threading.Lock()

    def check(self, key: str, limit: int, window_s: float) -> bool:
        now = time.monotonic()
        with self.lock:
            q = self.hits[key]
            while q and now - q[0] > window_s:
                q.popleft()
            if len(q) >= limit:
                return False
            q.append(now)
            return True

    def reset(self):
        with self.lock:
            self.hits.clear()


limiter = RateLimiter()


def rate(key: str, limit: int, window_s: float):
    if not limiter.check(key, limit, window_s):
        raise HTTPException(429, "요청이 너무 많습니다. 잠시 후 다시 시도하세요.")


# ---------- 비밀번호·세션 ----------
def hash_password(pw: str) -> str:
    return PH.hash(pw)


def verify_password(h: str, pw: str) -> bool:
    try:
        return PH.verify(h, pw)
    except (VerifyMismatchError, InvalidHashError):
        return False


def token_hash(tok: str) -> str:
    return hashlib.sha256(tok.encode()).hexdigest()


def new_session(db: DB, user: User) -> str:
    tok = secrets.token_urlsafe(32)
    db.add(Session(user_id=user.id, token_hash=token_hash(tok), expires_at=utcnow() + SESSION_TTL))
    return tok


def user_from_token(db: DB, tok: str | None) -> User | None:
    if not tok:
        return None
    s = db.scalar(select(Session).where(Session.token_hash == token_hash(tok)))
    if not s or s.revoked or s.expires_at < utcnow():
        return None
    return db.get(User, s.user_id)


def bearer(request: Request) -> str | None:
    h = request.headers.get("authorization", "")
    return h[7:] if h.lower().startswith("bearer ") else None


def current_user(request: Request, db: DB = Depends(get_db)) -> User:
    u = user_from_token(db, bearer(request))
    if not u:
        raise HTTPException(401, "로그인이 필요합니다.")
    return u


def require_role(*roles: str):
    def dep(u: User = Depends(current_user)) -> User:
        if u.role not in roles:
            raise HTTPException(403, "권한이 없습니다.")
        return u
    return dep


# ---------- 입력 검증 ----------
PII_PATTERNS = [
    (re.compile(r"\b\d{6}\s*-\s*[1-4]\d{6}\b"), "주민등록번호 형식"),
    (re.compile(r"\b01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}\b"), "휴대전화번호 형식"),
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "이메일 주소"),
    (re.compile(r"\b(?:\d[ -]?){15,16}\b"), "카드번호 형식"),
    (re.compile(r"\b\d{3}-\d{2,6}-\d{2,6}(?:-\d{1,6})?\b"), "계좌번호 형식"),
]
ABUSE_PATTERNS = [re.compile(p, re.I) for p in [r"죽여\s*버", r"죽어\s*라", r"kill\s+your?self", r"신상\s*털", r"주소\s*까", r"테러\s*하자"]]
CTRL_RE = re.compile(r"[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f‪-‮⁦-⁩]")


def clean_text(s: str, max_len: int) -> str:
    s = CTRL_RE.sub("", s or "").strip()
    return s[:max_len]


def pii_hits(s: str) -> list[str]:
    return [label for rx, label in PII_PATTERNS if rx.search(s or "")]


def abuse_hit(s: str) -> bool:
    return any(rx.search(s or "") for rx in ABUSE_PATTERNS)


def reject_pii(*texts: str) -> None:
    hits = sorted({h for t in texts for h in pii_hits(t)})
    if hits:
        raise HTTPException(422, f"개인정보로 보이는 내용({', '.join(hits)})은 게임에 올릴 수 없습니다.")


# ---------- 원장 ----------
class LedgerError(HTTPException):
    def __init__(self, msg: str, code: int = 409):
        super().__init__(code, msg)


def account(db: DB, kind: str, ref: str | int) -> Account:
    ref = str(ref)
    a = db.scalar(select(Account).where(Account.kind == kind, Account.ref == ref))
    if a:
        return a
    a = Account(kind=kind, ref=ref, balance=0)
    db.add(a)
    db.flush()
    return a


def balance(db: DB, kind: str, ref: str | int) -> int:
    a = db.scalar(select(Account).where(Account.kind == kind, Account.ref == str(ref)))
    return a.balance if a else 0


def transfer(db: DB, legs: Iterable[tuple[Account, int]], kind: str, memo: str, actor_id: int | None = None,
             idem_key: str | None = None) -> LedgerTx | None:
    """복식부기 이체. legs 금액 합은 0이어야 한다. 출금은 원자적 조건부 UPDATE로 잔액 부족·이중 지출을 막는다.
    idem_key가 이미 처리됐으면 None을 반환하고 아무것도 바꾸지 않는다(중복 요청 방지).
    호출자는 같은 트랜잭션에서 commit한다."""
    legs = [(a, int(x)) for a, x in legs if int(x) != 0]
    if sum(x for _, x in legs) != 0:
        raise LedgerError("원장 불균형", 500)
    if idem_key:
        if db.scalar(select(LedgerTx.id).where(LedgerTx.idem_key == idem_key)):
            return None
    tx = LedgerTx(idem_key=idem_key, kind=kind, memo=memo[:200], actor_id=actor_id)
    db.add(tx)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        return None
    for acc, amt in sorted(legs, key=lambda l: l[1]):  # 출금 먼저
        if amt < 0 and acc.kind != "system":
            res = db.execute(update(Account).where(Account.id == acc.id, Account.balance >= -amt)
                             .values(balance=Account.balance + amt))
            if res.rowcount != 1:
                db.rollback()
                raise LedgerError("잔액이 부족합니다.")
        else:
            db.execute(update(Account).where(Account.id == acc.id).values(balance=Account.balance + amt))
        db.add(LedgerEntry(tx_id=tx.id, account_id=acc.id, amount=amt))
    db.flush()
    for acc, _ in legs:
        db.refresh(acc)
    return tx


def pay(db: DB, src: Account, dst: Account, amount: int, kind: str, memo: str, actor_id=None, idem_key=None):
    if amount <= 0:
        raise LedgerError("금액은 1 이상이어야 합니다.", 422)
    return transfer(db, [(src, -amount), (dst, amount)], kind, memo, actor_id, idem_key)


def mint(db: DB) -> Account:
    return account(db, "system", "mint")


def sink(db: DB) -> Account:
    return account(db, "system", "sink")


def wallet(db: DB, user_id: int) -> Account:
    return account(db, "wallet", user_id)


def write_lock():
    return _write_lock


def locked(fn):
    """쓰기 엔드포인트 직렬화(SQLite 단일 작성자). 동기 함수에만 사용한다."""
    import functools

    @functools.wraps(fn)
    def wrapper(*a, **kw):
        with _write_lock:
            return fn(*a, **kw)
    return wrapper
