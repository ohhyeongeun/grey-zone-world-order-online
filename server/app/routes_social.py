"""채팅(REST 부분)과 조직(설립·가입·금고·안건·투표)."""
from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from . import game_data as GD
from .core import abuse_hit, account, audit, clean_text, current_user, get_db, locked, pay, rate, reject_pii, sink, wallet
from .db import Block, Character, ChatMessage, ChatReport, Org, OrgMember, Proposal, User, Vote, utcnow
from .hub import hub
from .routes_player import Amount, need_char

router = APIRouter()
AUTO_HIDE_REPORTS = 3


# ---------------- 채팅 접근 규칙(WS와 공유) ----------------
def dm_channel(a: str, b: str) -> str:
    x, y = sorted([a, b])
    return f"dm:{x}|{y}"


def blocked_ids(db: DB, uid: int) -> set[int]:
    """uid가 차단한 사용자"""
    return set(db.scalars(select(Block.blocked_id).where(Block.user_id == uid)).all())


def blockers_of(db: DB, uid: int) -> set[int]:
    """uid를 차단한 사용자"""
    return set(db.scalars(select(Block.user_id).where(Block.blocked_id == uid)).all())


def can_access(db: DB, u: User, ch: Character | None, channel: str) -> bool:
    if channel == "global":
        return True
    if channel.startswith("country:"):
        return bool(ch) and channel == f"country:{ch.country}"
    if channel.startswith("org:"):
        try:
            oid = int(channel[4:])
        except ValueError:
            return False
        return bool(db.scalar(select(OrgMember.id).where(OrgMember.org_id == oid, OrgMember.user_id == u.id, OrgMember.status == "member")))
    if channel.startswith("dm:"):
        return u.username in channel[3:].split("|")
    return False


def recipients(db: DB, channel: str) -> set[int]:
    if channel == "global":
        return set(hub.conns.keys())
    if channel.startswith("country:"):
        cc = channel[8:]
        return set(db.scalars(select(Character.user_id).where(Character.country == cc)).all()) & set(hub.conns.keys())
    if channel.startswith("org:"):
        return set(db.scalars(select(OrgMember.user_id).where(OrgMember.org_id == int(channel[4:]), OrgMember.status == "member")).all())
    if channel.startswith("dm:"):
        names = channel[3:].split("|")
        return set(db.scalars(select(User.id).where(User.username.in_(names))).all())
    return set()


def msg_payload(m: ChatMessage, viewer: str | None = None) -> dict:
    ch = m.channel
    if ch.startswith("dm:") and viewer:
        other = [n for n in ch[3:].split("|") if n != viewer]
        ch = f"dm:{other[0] if other else viewer}"
    return {"type": "chat.msg", "id": m.id, "channel": ch, "from": m.username, "text": m.text, "at": m.created_at.isoformat()}


def post_message(db: DB, u: User, channel: str, text: str) -> tuple[ChatMessage | None, str | None]:
    """WS chat.send 처리. (메시지, 거부 사유) 반환. 거부 시 아무것도 저장하지 않는다."""
    if not rate_ok(f"chat:{u.id}", 5, 5):
        return None, "메시지를 너무 빨리 보내고 있습니다."
    if u.muted_until and u.muted_until > utcnow():
        return None, "채팅이 일시 제한된 상태입니다."
    ch = db.scalar(select(Character).where(Character.user_id == u.id))
    if not ch:
        return None, "캐릭터를 먼저 만드세요."
    text = clean_text(text, 500)
    if not text:
        return None, "빈 메시지"
    if channel.startswith("dm:") and "|" not in channel:
        to = channel[3:]
        if not db.scalar(select(User.id).where(User.username == to)) or to == u.username:
            return None, "받는 사람을 찾을 수 없습니다."
        channel = dm_channel(u.username, to)
    if not can_access(db, u, ch, channel):
        return None, "이 채널에 보낼 권한이 없습니다."
    from .core import pii_hits
    hits = pii_hits(text)
    if hits:
        return None, f"개인정보로 보이는 내용({', '.join(hits)})은 보낼 수 없습니다."
    if abuse_hit(text):
        return None, "괴롭힘·위협·폭력 선동으로 보이는 표현은 보낼 수 없습니다."
    if channel.startswith("dm:"):
        other = [n for n in channel[3:].split("|") if n != u.username][0]
        oid = db.scalar(select(User.id).where(User.username == other))
        if u.id in blocked_ids(db, oid):
            return None, "상대가 메시지를 받지 않습니다."
    m = ChatMessage(channel=channel, user_id=u.id, username=u.username, text=text)
    db.add(m)
    db.commit()
    return m, None


def rate_ok(key, limit, window):
    from .core import limiter
    return limiter.check(key, limit, window)


@router.get("/chat/history")
def history(channel: str, db: DB = Depends(get_db), u: User = Depends(current_user)):
    ch = db.scalar(select(Character).where(Character.user_id == u.id))
    if channel.startswith("dm:") and "|" not in channel:
        channel = dm_channel(u.username, channel[3:])
    if not can_access(db, u, ch, channel):
        raise HTTPException(403, "접근 권한 없음")
    hide = blocked_ids(db, u.id)
    rows = db.scalars(select(ChatMessage).where(ChatMessage.channel == channel, ChatMessage.hidden.is_(False))
                      .order_by(ChatMessage.id.desc()).limit(100)).all()
    return {"messages": [msg_payload(m, u.username) for m in reversed(rows) if m.user_id not in hide]}


class ReportMsg(BaseModel):
    message_id: int
    reason: str = Field(min_length=1, max_length=200)


@router.post("/chat/report")
@locked
def report(body: ReportMsg, db: DB = Depends(get_db), u: User = Depends(current_user)):
    m = db.get(ChatMessage, body.message_id)
    if not m or m.user_id == u.id:
        raise HTTPException(404, "신고할 메시지가 없습니다.")
    if db.scalar(select(ChatReport.id).where(ChatReport.message_id == m.id, ChatReport.reporter_id == u.id)):
        return {"ok": True, "duplicate": True}
    db.add(ChatReport(message_id=m.id, reporter_id=u.id, reason=clean_text(body.reason, 200)))
    db.flush()
    n = db.scalar(select(func.count()).select_from(ChatReport).where(ChatReport.message_id == m.id))
    if n >= AUTO_HIDE_REPORTS and not m.hidden:
        m.hidden = True
        sender = db.get(User, m.user_id)
        sender.muted_until = utcnow() + timedelta(hours=1)
        audit(db, None, "auto_moderation", message=m.id, reports=n)
    audit(db, u.id, "chat_report", message=m.id)
    db.commit()
    return {"ok": True}


class Who(BaseModel):
    username: str = Field(min_length=3, max_length=24)


@router.post("/chat/block")
@locked
def block(body: Who, db: DB = Depends(get_db), u: User = Depends(current_user)):
    t = db.scalar(select(User).where(User.username == body.username))
    if not t or t.id == u.id:
        raise HTTPException(404, "사용자를 찾을 수 없습니다.")
    if not db.scalar(select(Block.id).where(Block.user_id == u.id, Block.blocked_id == t.id)):
        db.add(Block(user_id=u.id, blocked_id=t.id))
        db.commit()
    return {"ok": True}


@router.post("/chat/unblock")
@locked
def unblock(body: Who, db: DB = Depends(get_db), u: User = Depends(current_user)):
    t = db.scalar(select(User).where(User.username == body.username))
    if t:
        b = db.scalar(select(Block).where(Block.user_id == u.id, Block.blocked_id == t.id))
        if b:
            db.delete(b)
            db.commit()
    return {"ok": True}


# ---------------- 조직 ----------------
@router.get("/orgs/types")
def org_types():
    return {"types": GD.ORG_TYPES, "found_cost": GD.ORG_FOUND_COST}


def members(db: DB, oid: int) -> list[OrgMember]:
    return db.scalars(select(OrgMember).where(OrgMember.org_id == oid, OrgMember.status == "member")).all()


@router.get("/orgs")
def list_orgs(db: DB = Depends(get_db), u: User = Depends(current_user)):
    out = []
    for o in db.scalars(select(Org).order_by(Org.id)).all():
        ms = members(db, o.id)
        mine = db.scalar(select(OrgMember).where(OrgMember.org_id == o.id, OrgMember.user_id == u.id))
        is_member = bool(mine and mine.status == "member")
        props = []
        if is_member:
            for p in db.scalars(select(Proposal).where(Proposal.org_id == o.id).order_by(Proposal.id.desc()).limit(10)).all():
                yes = db.scalar(select(func.count()).select_from(Vote).where(Vote.proposal_id == p.id, Vote.yes.is_(True)))
                no = db.scalar(select(func.count()).select_from(Vote).where(Vote.proposal_id == p.id, Vote.yes.is_(False)))
                props.append({"id": p.id, "title": p.title, "amount": p.amount, "to": db.get(User, p.to_user_id).username, "status": p.status, "yes": yes, "no": no})
        pending = []
        if mine and mine.role in ("founder", "officer"):
            pending = [db.get(User, m.user_id).username for m in db.scalars(select(OrgMember).where(OrgMember.org_id == o.id, OrgMember.status == "pending")).all()]
        out.append({"id": o.id, "name": o.name, "type": o.type, "type_ko": GD.ORG_TYPE_KO[o.type], "purpose": o.purpose, "charter": o.charter,
                    "open": o.open, "members": len(ms), "treasury": account(db, "org", o.id).balance, "is_member": is_member,
                    "pending_me": bool(mine and mine.status == "pending"), "my_role": mine.role if is_member else None, "proposals": props, "pending": pending})
    db.commit()
    return {"orgs": out}


class NewOrg(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    type: str
    purpose: str = Field(min_length=2, max_length=300)
    charter: str = Field(default="", max_length=4000)
    open: bool = True


@router.post("/orgs")
@locked
def create_org(body: NewOrg, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    rate(f"org-create:{u.id}", 3, 3600)
    if body.type not in GD.ORG_TYPE_KO:
        raise HTTPException(422, "알 수 없는 조직 유형")
    name, purpose, charter = clean_text(body.name, 40), clean_text(body.purpose, 300), clean_text(body.charter, 4000)
    reject_pii(name, purpose, charter)
    if abuse_hit(" ".join([name, purpose, charter])):
        raise HTTPException(422, "폭력 조장·위협 표현이 포함된 조직은 만들 수 없습니다.")
    if db.scalar(select(Org.id).where(Org.name == name)):
        raise HTTPException(409, "이미 있는 조직 이름입니다.")
    pay(db, wallet(db, u.id), sink(db), GD.ORG_FOUND_COST, "org_found", f"조직 설립비: {name}", u.id)
    o = Org(name=name, type=body.type, purpose=purpose, charter=charter, open=body.open, founder_id=u.id)
    db.add(o)
    db.flush()
    db.add(OrgMember(org_id=o.id, user_id=u.id, role="founder", status="member"))
    audit(db, u.id, "org_create", org=o.id)
    db.commit()
    return {"ok": True, "id": o.id}


def get_org(db: DB, oid: int) -> Org:
    o = db.get(Org, oid)
    if not o:
        raise HTTPException(404, "조직 없음")
    return o


def my_membership(db: DB, oid: int, uid: int) -> OrgMember | None:
    return db.scalar(select(OrgMember).where(OrgMember.org_id == oid, OrgMember.user_id == uid))


@router.post("/orgs/{oid}/join")
@locked
def join(oid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    o = get_org(db, oid)
    if my_membership(db, oid, u.id):
        raise HTTPException(409, "이미 가입했거나 신청 중입니다.")
    db.add(OrgMember(org_id=oid, user_id=u.id, role="member", status="member" if o.open else "pending"))
    audit(db, u.id, "org_join", org=oid, open=o.open)
    db.commit()
    hub.notify([m.user_id for m in members(db, oid)], {"type": "org.update"})
    return {"ok": True, "status": "member" if o.open else "pending"}


@router.post("/orgs/{oid}/approve/{username}")
@locked
def approve(oid: int, username: str, db: DB = Depends(get_db), u: User = Depends(current_user)):
    me = my_membership(db, oid, u.id)
    if not me or me.role not in ("founder", "officer"):
        raise HTTPException(403, "승인 권한이 없습니다.")
    t = db.scalar(select(User).where(User.username == username))
    m = t and my_membership(db, oid, t.id)
    if not m or m.status != "pending":
        raise HTTPException(404, "신청자가 없습니다.")
    m.status = "member"
    db.commit()
    return {"ok": True}


@router.post("/orgs/{oid}/leave")
@locked
def leave(oid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    m = my_membership(db, oid, u.id)
    if not m:
        raise HTTPException(404, "회원이 아닙니다.")
    if m.role == "founder" and len(members(db, oid)) > 1:
        raise HTTPException(409, "다른 회원이 있는 동안 설립자는 탈퇴할 수 없습니다.")
    db.delete(m)
    db.commit()
    return {"ok": True}


@router.post("/orgs/{oid}/deposit")
@locked
def org_deposit(oid: int, body: Amount, db: DB = Depends(get_db), u: User = Depends(current_user)):
    get_org(db, oid)
    m = my_membership(db, oid, u.id)
    if not m or m.status != "member":
        raise HTTPException(403, "회원만 출자할 수 있습니다.")
    pay(db, wallet(db, u.id), account(db, "org", oid), body.amount, "org_deposit", f"조직 #{oid} 금고 출자", u.id, f"orgdep:{u.id}:{body.idempotency_key}")
    db.commit()
    hub.notify([x.user_id for x in members(db, oid)], {"type": "org.update"})
    return {"ok": True}


class NewProposal(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    amount: int = Field(gt=0, le=10_000_000)
    to: str = Field(min_length=3, max_length=24)


@router.post("/orgs/{oid}/proposals")
@locked
def propose(oid: int, body: NewProposal, db: DB = Depends(get_db), u: User = Depends(current_user)):
    m = my_membership(db, oid, u.id)
    if not m or m.status != "member":
        raise HTTPException(403, "회원만 안건을 낼 수 있습니다.")
    t = db.scalar(select(User).where(User.username == body.to))
    tm = t and my_membership(db, oid, t.id)
    if not tm or tm.status != "member":
        raise HTTPException(422, "지급 대상은 조직 회원이어야 합니다.")
    title = clean_text(body.title, 100)
    reject_pii(title)
    p = Proposal(org_id=oid, title=title, amount=body.amount, to_user_id=t.id, created_by=u.id)
    db.add(p)
    audit(db, u.id, "proposal_create", org=oid)
    db.commit()
    hub.notify([x.user_id for x in members(db, oid)], {"type": "org.update"})
    return {"ok": True, "id": p.id}


class VoteBody(BaseModel):
    yes: bool


@router.post("/orgs/{oid}/proposals/{pid}/vote")
@locked
def vote(oid: int, pid: int, body: VoteBody, db: DB = Depends(get_db), u: User = Depends(current_user)):
    m = my_membership(db, oid, u.id)
    if not m or m.status != "member":
        raise HTTPException(403, "회원만 투표할 수 있습니다.")
    p = db.get(Proposal, pid)
    if not p or p.org_id != oid or p.status != "open":
        raise HTTPException(409, "투표할 수 없는 안건입니다.")
    if db.scalar(select(Vote.id).where(Vote.proposal_id == pid, Vote.user_id == u.id)):
        raise HTTPException(409, "이미 투표했습니다.")
    db.add(Vote(proposal_id=pid, user_id=u.id, yes=body.yes))
    db.flush()
    n = len(members(db, oid))
    yes = db.scalar(select(func.count()).select_from(Vote).where(Vote.proposal_id == pid, Vote.yes.is_(True)))
    no = db.scalar(select(func.count()).select_from(Vote).where(Vote.proposal_id == pid, Vote.yes.is_(False)))
    if yes * 2 > n:
        treasury = account(db, "org", oid)
        if treasury.balance >= p.amount:
            pay(db, treasury, wallet(db, p.to_user_id), p.amount, "org_payout", f"조직 #{oid} 안건 집행: {p.title}", u.id, f"proposal:{pid}")
            p.status = "passed"
        else:
            p.status = "failed"  # 가결됐지만 금고 잔액 부족
    elif no * 2 >= n:
        p.status = "rejected"
    audit(db, u.id, "vote", proposal=pid, yes=body.yes)
    db.commit()
    hub.notify([x.user_id for x in members(db, oid)], {"type": "org.update"})
    return {"ok": True, "status": p.status}

