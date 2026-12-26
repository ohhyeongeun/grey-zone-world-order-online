"""계정·캐릭터·개인 자산·개인 보안·서버 저장·공개정보·관리자 API."""
from __future__ import annotations

import json
import os
from datetime import timedelta

import pyotp
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session as DB

from . import game_data as GD
from . import intel
from .core import (USERNAME_RE, account, audit, bearer, clean_text, current_user, get_db, hash_password, locked, mint, new_session,
                   pay, rate, reject_pii, require_role, sink, token_hash, transfer, verify_password, wallet)
from .db import (AuditLog, Character, ChatMessage, ChatReport, Contract, LedgerEntry, LedgerTx, Org, OrgMember, OwnedItem,
                 Save, Session, User, utcnow)
from .hub import hub
from .world import ensure_security, tick, world_view

router = APIRouter()
IdemKey = Field(min_length=8, max_length=80, pattern=r"^[A-Za-z0-9_.:-]+$")


def client_ip(req: Request) -> str:
    return req.client.host if req.client else "?"


# ---------------- 인증 ----------------
class Cred(BaseModel):
    username: str = Field(min_length=3, max_length=24)
    password: str = Field(min_length=10, max_length=128)
    totp: str | None = Field(default=None, max_length=8)


@router.post("/auth/register")
@locked
def register(body: Cred, req: Request, db: DB = Depends(get_db)):
    rate(f"reg:{client_ip(req)}", 5, 600)
    if not USERNAME_RE.match(body.username):
        raise HTTPException(422, "아이디는 영문·숫자·밑줄 3~24자입니다.")
    if body.username.lower() == body.password.lower():
        raise HTTPException(422, "비밀번호가 아이디와 같을 수 없습니다.")
    if db.scalar(select(User.id).where(User.username.ilike(body.username))):
        raise HTTPException(409, "이미 사용 중인 아이디입니다.")
    admin = os.environ.get("GREYZONE_ADMIN_USERNAME")
    u = User(username=body.username, pw_hash=hash_password(body.password), role="admin" if admin and admin == body.username else "player")
    db.add(u)
    db.flush()
    audit(db, u.id, "register")
    db.commit()
    return {"ok": True}


@router.post("/auth/login")
@locked
def login(body: Cred, req: Request, db: DB = Depends(get_db)):
    rate(f"login:{client_ip(req)}", 20, 60)
    rate(f"login-u:{body.username.lower()}", 10, 300)
    u = db.scalar(select(User).where(User.username == body.username))
    fail = HTTPException(401, "아이디 또는 비밀번호가 올바르지 않습니다.")
    if not u:
        verify_password(hash_password("dummy-password-x"), body.password)  # 시간차로 계정 존재 여부 노출 방지
        raise fail
    if u.locked_until and u.locked_until > utcnow():
        raise HTTPException(423, "로그인 실패가 반복되어 잠시 잠겼습니다. 15분 후 다시 시도하세요.")
    if not verify_password(u.pw_hash, body.password):
        u.failed_logins += 1
        if u.failed_logins >= 5:
            u.locked_until, u.failed_logins = utcnow() + timedelta(minutes=15), 0
            audit(db, u.id, "lockout")
        db.commit()
        raise fail
    if u.totp_enabled:
        if not body.totp or not pyotp.TOTP(u.totp_secret).verify(body.totp, valid_window=1):
            raise HTTPException(401, "2단계 인증 코드가 필요하거나 올바르지 않습니다.")
    u.failed_logins, u.locked_until = 0, None
    tok = new_session(db, u)
    audit(db, u.id, "login", ip=client_ip(req))
    db.commit()
    return {"token": tok}


@router.post("/auth/logout")
@locked
def logout(req: Request, db: DB = Depends(get_db), u: User = Depends(current_user)):
    db.execute(update(Session).where(Session.token_hash == token_hash(bearer(req) or "")).values(revoked=True))
    db.commit()
    return {"ok": True}


@router.post("/auth/sessions/revoke_all")
@locked
def revoke_all(db: DB = Depends(get_db), u: User = Depends(current_user)):
    db.execute(update(Session).where(Session.user_id == u.id).values(revoked=True))
    audit(db, u.id, "revoke_all_sessions")
    db.commit()
    return {"ok": True}


@router.post("/auth/totp/setup")
@locked
def totp_setup(db: DB = Depends(get_db), u: User = Depends(current_user)):
    if u.totp_enabled:
        raise HTTPException(409, "이미 설정되어 있습니다.")
    u.totp_secret = pyotp.random_base32()
    db.commit()
    return {"secret": u.totp_secret, "uri": pyotp.TOTP(u.totp_secret).provisioning_uri(u.username, issuer_name="GREY ZONE")}


class Code(BaseModel):
    code: str = Field(min_length=6, max_length=8)


@router.post("/auth/totp/enable")
@locked
def totp_enable(body: Code, db: DB = Depends(get_db), u: User = Depends(current_user)):
    if not u.totp_secret or not pyotp.TOTP(u.totp_secret).verify(body.code, valid_window=1):
        raise HTTPException(422, "코드가 올바르지 않습니다.")
    u.totp_enabled = True
    audit(db, u.id, "totp_enable")
    db.commit()
    return {"ok": True}


@router.post("/auth/totp/disable")
@locked
def totp_disable(body: Code, db: DB = Depends(get_db), u: User = Depends(current_user)):
    if not u.totp_enabled or not pyotp.TOTP(u.totp_secret).verify(body.code, valid_window=1):
        raise HTTPException(422, "코드가 올바르지 않습니다.")
    u.totp_enabled, u.totp_secret = False, None
    audit(db, u.id, "totp_disable")
    db.commit()
    return {"ok": True}


def char_view(ch: Character) -> dict:
    return {"id": ch.id, "name": ch.name, "archetype": ch.archetype, "archetype_ko": GD.ARCH_BY_ID[ch.archetype]["ko"], "country": ch.country, "stats": ch.stats}


@router.get("/me")
def me(db: DB = Depends(get_db), u: User = Depends(current_user)):
    ch = db.scalar(select(Character).where(Character.user_id == u.id))
    orgs = db.execute(select(Org.id, Org.name).join(OrgMember, OrgMember.org_id == Org.id)
                      .where(OrgMember.user_id == u.id, OrgMember.status == "member")).all()
    return {"user": {"id": u.id, "username": u.username, "role": u.role, "totp_enabled": u.totp_enabled},
            "character": char_view(ch) if ch else None, "orgs": [{"id": o.id, "name": o.name} for o in orgs]}


# ---------------- 캐릭터 ----------------
@router.get("/characters/archetypes")
def archetypes():
    return {"archetypes": GD.ARCHETYPES, "stats": GD.STAT_KO}


class NewChar(BaseModel):
    name: str = Field(min_length=2, max_length=24)
    archetype: str
    country: str = Field(pattern=r"^[A-Z]{2}$")


@router.post("/characters")
@locked
def create_char(body: NewChar, db: DB = Depends(get_db), u: User = Depends(current_user)):
    name = clean_text(body.name, 24)
    if len(name) < 2:
        raise HTTPException(422, "이름이 너무 짧습니다.")
    reject_pii(name)
    a = GD.ARCH_BY_ID.get(body.archetype)
    if not a:
        raise HTTPException(422, "알 수 없는 시작 유형")
    if db.scalar(select(Character.id).where(Character.user_id == u.id)):
        raise HTTPException(409, "캐릭터는 계정당 1개입니다.")
    if db.scalar(select(Character.id).where(Character.name == name)):
        raise HTTPException(409, "이미 있는 캐릭터 이름입니다.")
    stats = {k: 20 + a["bonus"].get(k, 0) for k in GD.STAT_KEYS} | {"trust": 50, "fatigue": 0}
    db.add(Character(user_id=u.id, name=name, archetype=a["id"], country=body.country, stats=stats))
    pay(db, mint(db), wallet(db, u.id), a["cash"], "start_cash", f"시작 자금({a['ko']})", u.id, f"start:{u.id}")
    ensure_security(db, u.id)
    audit(db, u.id, "character_create", archetype=a["id"])
    db.commit()
    return {"ok": True}


def need_char(db: DB, u: User) -> Character:
    ch = db.scalar(select(Character).where(Character.user_id == u.id))
    if not ch:
        raise HTTPException(409, "먼저 캐릭터를 만드세요.")
    return ch


# ---------------- 개인 자산 ----------------
@router.get("/assets/catalog")
def catalog():
    return {"items": GD.ITEMS}


@router.get("/assets")
def assets(db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    w, d = wallet(db, u.id), account(db, "deposit", u.id)
    db.commit()
    items = db.scalars(select(OwnedItem).where(OwnedItem.user_id == u.id)).all()
    rows = db.execute(select(LedgerEntry.id, LedgerEntry.amount, LedgerTx.memo, LedgerTx.created_at).join(LedgerTx, LedgerTx.id == LedgerEntry.tx_id)
                      .where(LedgerEntry.account_id.in_([w.id, d.id])).order_by(LedgerEntry.id.desc()).limit(20)).all()
    return {"wallet": w.balance, "deposit": d.balance, "items": [{"id": i.item, "ko": GD.ITEM_BY_ID[i.item]["ko"]} for i in items],
            "ledger": [{"id": r.id, "amount": r.amount, "memo": r.memo, "at": r.created_at.isoformat()} for r in rows],
            "living_cost": GD.LIVING_COST, "tax_rate": GD.INCOME_TAX, "currency": "GZ$ (게임 화폐 — 실제 화폐와 교환 불가)"}


class Amount(BaseModel):
    amount: int = Field(gt=0, le=10_000_000)
    idempotency_key: str = IdemKey


@router.post("/assets/deposit")
@locked
def to_deposit(body: Amount, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    pay(db, wallet(db, u.id), account(db, "deposit", u.id), body.amount, "deposit", "예금 입금", u.id, f"dep:{u.id}:{body.idempotency_key}")
    db.commit()
    return {"ok": True}


@router.post("/assets/withdraw")
@locked
def from_deposit(body: Amount, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    pay(db, account(db, "deposit", u.id), wallet(db, u.id), body.amount, "withdraw", "예금 인출", u.id, f"wd:{u.id}:{body.idempotency_key}")
    db.commit()
    return {"ok": True}


class Buy(BaseModel):
    item: str
    idempotency_key: str = IdemKey


@router.post("/assets/buy")
@locked
def buy(body: Buy, db: DB = Depends(get_db), u: User = Depends(current_user)):
    ch = need_char(db, u)
    it = GD.ITEM_BY_ID.get(body.item)
    if not it:
        raise HTTPException(422, "알 수 없는 품목")
    if db.scalar(select(OwnedItem.id).where(OwnedItem.user_id == u.id, OwnedItem.item == it["id"])):
        raise HTTPException(409, "이미 보유한 품목입니다.")
    tx = pay(db, wallet(db, u.id), sink(db), it["price"], "buy", f"구매: {it['ko']}", u.id, f"buy:{u.id}:{body.idempotency_key}")
    if tx:
        db.add(OwnedItem(user_id=u.id, item=it["id"]))
        st = dict(ch.stats)
        for k, v in it["stat"].items():
            st[k] = min(100, st.get(k, 0) + v)
        ch.stats = st
        if it["id"] == "hw_key":
            sec = ensure_security(db, u.id)
            sec.scores = {**sec.scores, "account": min(100, sec.scores["account"] + 15)}
    db.commit()
    return {"ok": True}


# ---------------- 월드 ----------------
@router.get("/world")
def world(db: DB = Depends(get_db), u: User = Depends(current_user)):
    v = world_view(db)
    db.commit()
    return v


# ---------------- 개인 보안(게임 내 가상) ----------------
@router.get("/security")
def security(db: DB = Depends(get_db), u: User = Depends(current_user)):
    s = ensure_security(db, u.id)
    db.commit()
    return {"scores": s.scores, "labels": GD.SEC_LABELS, "total": round(sum(s.scores.values()) / len(s.scores)), "actions": GD.SEC_ACTIONS, "log": s.log,
            "note": "게임 캐릭터의 가상 보안 상태입니다. 실제 기기·계정·네트워크와 연결되지 않습니다."}


class SecAct(BaseModel):
    action: str


@router.post("/security/action")
@locked
def security_action(body: SecAct, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    a = GD.SEC_ACTION_BY_ID.get(body.action)
    if not a:
        raise HTTPException(422, "알 수 없는 조치")
    rate(f"sec:{u.id}", 20, 60)
    if a["cost"]:
        pay(db, wallet(db, u.id), sink(db), a["cost"], "security", f"보안 조치: {a['ko']}", u.id)
    s = ensure_security(db, u.id)
    sc = dict(s.scores)
    for k, v in a["eff"].items():
        sc[k] = min(100, sc[k] + v)
    s.scores = sc
    s.log = ([{"at": utcnow().isoformat(), "text": f"조치 완료: {a['ko']}"}] + list(s.log))[:50]
    db.commit()
    return {"ok": True}


# ---------------- 서버 저장 ----------------
MAX_SAVE = 512 * 1024


class SaveBody(BaseModel):
    data: str = Field(max_length=MAX_SAVE)


@router.get("/saves")
def saves(db: DB = Depends(get_db), u: User = Depends(current_user)):
    rows = db.scalars(select(Save).where(Save.user_id == u.id).order_by(Save.slot)).all()
    return {"saves": [{"slot": s.slot, "updated_at": s.updated_at.isoformat(), "size": len(s.data)} for s in rows]}


@router.put("/saves/{slot}")
@locked
def put_save(slot: int, body: SaveBody, db: DB = Depends(get_db), u: User = Depends(current_user)):
    if not 1 <= slot <= 5:
        raise HTTPException(422, "슬롯은 1~5입니다.")
    try:
        j = json.loads(body.data)
        assert isinstance(j, dict) and j.get("saveVersion") == 1 and isinstance(j.get("game"), dict)
    except Exception:
        raise HTTPException(422, "저장 형식이 올바르지 않습니다.")
    s = db.scalar(select(Save).where(Save.user_id == u.id, Save.slot == slot))
    if s:
        s.data, s.updated_at = body.data, utcnow()
    else:
        db.add(Save(user_id=u.id, slot=slot, data=body.data))
    db.commit()
    return {"ok": True}


@router.get("/saves/{slot}")
def get_save(slot: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    s = db.scalar(select(Save).where(Save.user_id == u.id, Save.slot == slot))
    if not s:
        raise HTTPException(404, "저장 없음")
    return {"slot": slot, "data": s.data}


@router.delete("/saves/{slot}")
@locked
def del_save(slot: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    s = db.scalar(select(Save).where(Save.user_id == u.id, Save.slot == slot))
    if s:
        db.delete(s)
        db.commit()
    return {"ok": True}


# ---------------- 공개정보(서버 수집 결과) ----------------
@router.get("/intel/events")
def intel_events(limit: int = 300):
    return {"events": intel.list_events(max(1, min(limit, 1000))), "trust": "외부 텍스트는 신뢰할 수 없는 데이터로 표시만 합니다."}


@router.get("/intel/sources")
def intel_sources():
    return {"sources": intel.list_statuses()}


@router.get("/intel/markets")
def intel_markets():
    return {"series": list(intel.MARKETS.values()), "note": "FRED 키가 있을 때만 실제 값이 채워집니다. 없으면 빈 목록입니다."}


# ---------------- 관리자 ----------------
@router.post("/admin/intel/collect")
async def admin_collect(u: User = Depends(require_role("admin"))):
    return await intel.collect_all()


class TickBody(BaseModel):
    hours: int = Field(ge=1, le=24 * 30)


@router.post("/admin/tick")
def admin_tick(body: TickBody, u: User = Depends(require_role("admin"))):
    return tick(body.hours)


@router.get("/admin/audit")
def admin_audit(db: DB = Depends(get_db), u: User = Depends(require_role("admin", "moderator"))):
    rows = db.scalars(select(AuditLog).order_by(AuditLog.id.desc()).limit(200)).all()
    return {"audit": [{"at": r.at.isoformat(), "user_id": r.user_id, "action": r.action, "detail": r.detail} for r in rows]}


@router.get("/admin/chat_reports")
def admin_reports(db: DB = Depends(get_db), u: User = Depends(require_role("admin", "moderator"))):
    rows = db.execute(select(ChatReport, ChatMessage).join(ChatMessage, ChatMessage.id == ChatReport.message_id).where(ChatReport.status == "open")).all()
    return {"reports": [{"id": r.id, "reason": r.reason, "message": {"id": m.id, "from": m.username, "text": m.text, "channel": m.channel}} for r, m in rows]}


class Resolve(BaseModel):
    action: str = Field(pattern=r"^(hide|dismiss|mute_24h)$")


@router.post("/admin/chat_reports/{rid}/resolve")
@locked
def admin_resolve(rid: int, body: Resolve, db: DB = Depends(get_db), u: User = Depends(require_role("admin", "moderator"))):
    r = db.get(ChatReport, rid)
    if not r:
        raise HTTPException(404, "없음")
    m = db.get(ChatMessage, r.message_id)
    if body.action in ("hide", "mute_24h"):
        m.hidden = True
    if body.action == "mute_24h":
        db.get(User, m.user_id).muted_until = utcnow() + timedelta(hours=24)
    db.execute(update(ChatReport).where(ChatReport.message_id == m.id).values(status="resolved"))
    audit(db, u.id, "moderation", report=rid, action=body.action)
    db.commit()
    return {"ok": True}


class Split(BaseModel):
    client_pct: int = Field(ge=0, le=100)


@router.post("/admin/contracts/{cid}/resolve")
@locked
def admin_contract(cid: int, body: Split, db: DB = Depends(get_db), u: User = Depends(require_role("admin", "moderator"))):
    c = db.get(Contract, cid)
    if not c or c.status != "disputed":
        raise HTTPException(409, "분쟁 상태의 계약이 아닙니다.")
    esc = account(db, "escrow", f"contract:{c.id}")
    to_client = esc.balance * body.client_pct // 100
    legs = [(esc, -esc.balance), (wallet(db, c.client_id), to_client), (wallet(db, c.provider_id), esc.balance - to_client)]
    transfer(db, legs, "contract_resolve", f"계약 #{c.id} 분쟁 조정(의뢰인 {body.client_pct}%)", u.id)
    c.status = "resolved"
    audit(db, u.id, "contract_resolve", contract=c.id, client_pct=body.client_pct)
    db.commit()
    hub.notify([c.client_id, c.provider_id], {"type": "contract.update"})
    return {"ok": True}
