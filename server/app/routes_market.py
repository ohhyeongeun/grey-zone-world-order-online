"""분석보고서·정보거래소(에스크로)·플레이어 계약·가상 기업."""
from __future__ import annotations

import hashlib
import re
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from . import game_data as GD
from .core import abuse_hit, account, audit, clean_text, current_user, get_db, locked, pay, rate, reject_pii, sink, wallet
from .db import Character, Company, Contract, Employment, Listing, Purchase, Report, User
from .hub import hub
from .routes_player import Amount, IdemKey, need_char
from .world import get_world, release_purchase

router = APIRouter()
PLAGIARISM_THRESHOLD = 0.85


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", s.lower())).strip()


def shingles(s: str, k: int = 5) -> list[str]:
    t = norm(s).replace(" ", "")
    return sorted({hashlib.md5(t[i:i + k].encode()).hexdigest()[:8] for i in range(max(1, len(t) - k + 1))})[:4000]


def jaccard(a: list[str], b: list[str]) -> float:
    x, y = set(a), set(b)
    return len(x & y) / max(1, len(x | y))


# ---------------- 보고서 ----------------
class NewReport(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    summary: str = Field(min_length=2, max_length=400)
    body: str = Field(min_length=20, max_length=20000)
    region: str = Field(default="KR", max_length=8)
    category: str = Field(default="other", max_length=24)
    confidence: int = Field(ge=0, le=100)
    sources: list[str] = Field(default_factory=list, max_length=20)


@router.post("/reports")
@locked
def create_report(b: NewReport, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    rate(f"report:{u.id}", 30, 86400)
    title, summary, body = clean_text(b.title, 120), clean_text(b.summary, 400), clean_text(b.body, 20000)
    srcs = [clean_text(s, 200) for s in b.sources if clean_text(s, 200)]
    reject_pii(title, summary, body, *srcs)
    if abuse_hit(" ".join([title, summary, body])):
        raise HTTPException(422, "위협·괴롭힘·폭력 선동 표현이 포함되어 있습니다.")
    h = hashlib.sha256(norm(body).encode()).hexdigest()
    if db.scalar(select(Report.id).where(Report.author_id == u.id, Report.content_hash == h)):
        raise HTTPException(409, "같은 내용의 보고서가 이미 있습니다(중복 판매 방지).")
    sh = shingles(body)
    for other in db.scalars(select(Report).where(Report.author_id != u.id).order_by(Report.id.desc()).limit(500)).all():
        if other.content_hash == h or jaccard(sh, other.shingles) >= PLAGIARISM_THRESHOLD:
            audit(db, u.id, "plagiarism_block", similar_to=other.id)
            db.commit()
            raise HTTPException(409, "다른 플레이어의 보고서와 지나치게 유사합니다(표절 차단).")
    r = Report(author_id=u.id, title=title, summary=summary, body=body, region=clean_text(b.region, 8), category=clean_text(b.category, 24),
               confidence=b.confidence, sources=srcs, content_hash=h, shingles=sh)
    db.add(r)
    db.flush()
    audit(db, u.id, "report_create", report=r.id)
    db.commit()
    return {"ok": True, "id": r.id}


@router.get("/reports")
def my_reports(mine: int = 1, db: DB = Depends(get_db), u: User = Depends(current_user)):
    rows = db.scalars(select(Report).where(Report.author_id == u.id).order_by(Report.id.desc())).all()
    listed = set(db.scalars(select(Listing.report_id).where(Listing.seller_id == u.id, Listing.active.is_(True))).all())
    return {"reports": [{"id": r.id, "title": r.title, "summary": r.summary, "confidence": r.confidence, "listed": r.id in listed, "created_at": r.created_at.isoformat()} for r in rows]}


@router.get("/reports/{rid}")
def read_report(rid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    r = db.get(Report, rid)
    if not r:
        raise HTTPException(404, "없음")
    ok = r.author_id == u.id or u.role in ("admin", "moderator")
    if not ok:
        l = db.scalar(select(Listing).where(Listing.report_id == rid))
        ok = bool(l and db.scalar(select(Purchase.id).where(Purchase.listing_id == l.id, Purchase.buyer_id == u.id, Purchase.status != "refunded")))
    if not ok:
        raise HTTPException(403, "구매한 보고서만 열람할 수 있습니다.")
    return {"id": r.id, "title": r.title, "summary": r.summary, "body": r.body, "sources": r.sources, "confidence": r.confidence,
            "author": db.get(User, r.author_id).username, "created_at": r.created_at.isoformat()}


# ---------------- 정보거래소 ----------------
def seller_stats(db: DB, seller_id: int) -> tuple[float | None, int]:
    q = select(func.avg(Purchase.stars), func.count(Purchase.stars)).join(Listing, Listing.id == Purchase.listing_id).where(Listing.seller_id == seller_id, Purchase.stars.is_not(None))
    avg, n = db.execute(q).one()
    return (round(float(avg), 2) if avg is not None else None), n


@router.get("/exchange")
def exchange(db: DB = Depends(get_db), u: User = Depends(current_user)):
    out = []
    for l, r in db.execute(select(Listing, Report).join(Report, Report.id == Listing.report_id).where(Listing.active.is_(True)).order_by(Listing.id.desc()).limit(200)).all():
        avg, n = seller_stats(db, l.seller_id)
        p = db.scalar(select(Purchase).where(Purchase.listing_id == l.id, Purchase.buyer_id == u.id))
        out.append({"id": l.id, "report_id": r.id, "title": r.title, "summary": r.summary, "price": l.price, "confidence": r.confidence,
                    "source_count": len(r.sources), "seller": db.get(User, l.seller_id).username, "seller_rating": avg, "seller_accuracy": f"평가 {n}건" if n else None,
                    "purchased": bool(p), "purchase_id": p.id if p else None, "purchase_status": p.status if p else None, "rated": bool(p and p.stars)})
    return {"listings": out, "fee_pct": GD.EXCHANGE_FEE_PCT, "auto_release_hours": GD.PURCHASE_AUTO_RELEASE_H}


class ListBody(BaseModel):
    report_id: int
    price: int = Field(gt=0, le=100_000)


@router.post("/exchange/list")
@locked
def list_report(b: ListBody, db: DB = Depends(get_db), u: User = Depends(current_user)):
    r = db.get(Report, b.report_id)
    if not r or r.author_id != u.id:
        raise HTTPException(403, "자기 보고서만 판매할 수 있습니다.")
    if db.scalar(select(Listing.id).where(Listing.report_id == r.id)):
        raise HTTPException(409, "이미 등록된 보고서입니다.")
    l = Listing(report_id=r.id, seller_id=u.id, price=b.price)
    db.add(l)
    audit(db, u.id, "listing_create", report=r.id, price=b.price)
    db.commit()
    hub.notify(None, {"type": "exchange.update"})
    return {"ok": True, "id": l.id}


class IdemOnly(BaseModel):
    idempotency_key: str = IdemKey


@router.post("/exchange/{lid}/buy")
@locked
def buy_listing(lid: int, b: IdemOnly, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    l = db.get(Listing, lid)
    if not l or not l.active:
        raise HTTPException(404, "판매 중이 아닙니다.")
    if l.seller_id == u.id:
        raise HTTPException(409, "자기 보고서는 살 수 없습니다.")
    if db.scalar(select(Purchase.id).where(Purchase.listing_id == lid, Purchase.buyer_id == u.id)):
        return {"ok": True, "duplicate": True}
    if wallet(db, u.id).balance < l.price:
        raise HTTPException(409, "잔액이 부족합니다.")
    p = Purchase(listing_id=lid, buyer_id=u.id, price=l.price)
    db.add(p)
    db.flush()
    pay(db, wallet(db, u.id), account(db, "escrow", f"purchase:{p.id}"), l.price, "exchange_escrow", f"보고서 구매 에스크로(#{lid})", u.id, f"buy-l:{u.id}:{b.idempotency_key}")
    audit(db, u.id, "exchange_buy", listing=lid, price=l.price)
    db.commit()
    hub.notify([l.seller_id], {"type": "exchange.update"})
    hub.notify([l.seller_id], {"type": "notice", "text": f"보고서가 판매되었습니다(에스크로 {l.price} GZ$)"})
    return {"ok": True, "purchase_id": p.id}


@router.post("/exchange/purchases/{pid}/confirm")
@locked
def confirm(pid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    p = db.get(Purchase, pid)
    if not p or p.buyer_id != u.id:
        raise HTTPException(404, "구매 기록 없음")
    if p.status != "escrow":
        raise HTTPException(409, "이미 처리된 거래입니다.")
    release_purchase(db, p)
    db.commit()
    return {"ok": True}


class Stars(BaseModel):
    stars: int = Field(ge=1, le=5)


@router.post("/exchange/purchases/{pid}/rate")
@locked
def rate_purchase(pid: int, b: Stars, db: DB = Depends(get_db), u: User = Depends(current_user)):
    p = db.get(Purchase, pid)
    if not p or p.buyer_id != u.id or p.status == "refunded":
        raise HTTPException(404, "평가할 수 있는 구매가 없습니다.")
    if p.stars:
        raise HTTPException(409, "이미 평가했습니다.")
    p.stars = b.stars
    l = db.get(Listing, p.listing_id)
    ch = db.scalar(select(Character).where(Character.user_id == l.seller_id))
    if ch:
        ch.stats = {**ch.stats, "trust": max(0, min(100, ch.stats.get("trust", 50) + (b.stars - 3)))}
    db.commit()
    return {"ok": True}


# ---------------- 계약 ----------------
@router.get("/contracts/kinds")
def contract_kinds():
    return {"kinds": GD.CONTRACT_KINDS}


def contract_view(db: DB, c: Contract) -> dict:
    name = lambda i: db.get(User, i).username  # noqa: E731
    return {"id": c.id, "kind": c.kind, "kind_ko": GD.CONTRACT_KO.get(c.kind, c.kind), "title": c.title, "terms": c.terms, "amount": c.amount,
            "client": name(c.client_id), "provider": name(c.provider_id), "created_by": name(c.created_by), "status": c.status,
            "deadline": c.deadline_at.isoformat() + "Z", "deliverable": c.deliverable, "dispute_reason": c.dispute_reason,
            "escrow": account(db, "escrow", f"contract:{c.id}").balance}


@router.get("/contracts")
def list_contracts(db: DB = Depends(get_db), u: User = Depends(current_user)):
    rows = db.scalars(select(Contract).where((Contract.client_id == u.id) | (Contract.provider_id == u.id)).order_by(Contract.id.desc())).all()
    out = [contract_view(db, c) for c in rows]
    db.commit()
    return {"contracts": out}


class NewContract(BaseModel):
    counterparty: str = Field(min_length=3, max_length=24)
    kind: str
    title: str = Field(min_length=2, max_length=100)
    terms: str = Field(default="", max_length=4000)
    amount: int = Field(gt=0, le=1_000_000)
    deadline_hours: int = Field(ge=1, le=24 * 90)
    i_am: str = Field(pattern=r"^(client|provider)$")


@router.post("/contracts")
@locked
def create_contract(b: NewContract, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    rate(f"contract:{u.id}", 20, 3600)
    if b.kind not in GD.CONTRACT_KO:
        raise HTTPException(422, "알 수 없는 계약 유형")
    other = db.scalar(select(User).where(User.username == b.counterparty))
    if not other or other.id == u.id or not db.scalar(select(Character.id).where(Character.user_id == other.id)):
        raise HTTPException(404, "상대 플레이어를 찾을 수 없습니다.")
    title, terms = clean_text(b.title, 100), clean_text(b.terms, 4000)
    reject_pii(title, terms)
    client, provider = (u.id, other.id) if b.i_am == "client" else (other.id, u.id)
    w = get_world(db)
    c = Contract(client_id=client, provider_id=provider, created_by=u.id, kind=b.kind, title=title, terms=terms, amount=b.amount,
                 deadline_at=w.sim_time + timedelta(hours=b.deadline_hours))
    db.add(c)
    db.flush()
    audit(db, u.id, "contract_create", contract=c.id)
    db.commit()
    hub.notify([other.id], {"type": "contract.update"})
    hub.notify([other.id], {"type": "notice", "text": f"{u.username}님이 계약을 제안했습니다: {title}"})
    return {"ok": True, "id": c.id}


def get_contract(db: DB, cid: int, u: User) -> Contract:
    c = db.get(Contract, cid)
    if not c or u.id not in (c.client_id, c.provider_id):
        raise HTTPException(404, "계약 없음")
    return c


def done(db: DB, c: Contract, u: User, action: str):
    audit(db, u.id, f"contract_{action}", contract=c.id)
    db.commit()
    hub.notify([c.client_id, c.provider_id], {"type": "contract.update"})
    return {"ok": True, "status": c.status}


@router.post("/contracts/{cid}/accept")
@locked
def accept(cid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if c.status != "proposed" or c.created_by == u.id:
        raise HTTPException(409, "수락할 수 없는 상태입니다.")
    c.status = "accepted"
    return done(db, c, u, "accept")


@router.post("/contracts/{cid}/fund")
@locked
def fund(cid: int, b: IdemOnly, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if u.id != c.client_id or c.status != "accepted":
        raise HTTPException(409, "의뢰인만, 수락된 계약에만 입금할 수 있습니다.")
    tx = pay(db, wallet(db, u.id), account(db, "escrow", f"contract:{c.id}"), c.amount, "contract_escrow", f"계약 #{c.id} 에스크로 입금", u.id, f"fund:{c.id}")
    if tx is None:
        return {"ok": True, "duplicate": True}
    c.status = "funded"
    return done(db, c, u, "fund")


class Deliver(BaseModel):
    deliverable: str = Field(min_length=1, max_length=8000)


@router.post("/contracts/{cid}/deliver")
@locked
def deliver(cid: int, b: Deliver, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if u.id != c.provider_id or c.status != "funded":
        raise HTTPException(409, "수행자만, 입금된 계약에만 납품할 수 있습니다.")
    d = clean_text(b.deliverable, 8000)
    reject_pii(d)
    c.deliverable, c.status = d, "delivered"
    return done(db, c, u, "deliver")


@router.post("/contracts/{cid}/approve")
@locked
def approve(cid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if u.id != c.client_id or c.status != "delivered":
        raise HTTPException(409, "의뢰인만, 납품된 계약을 승인할 수 있습니다.")
    esc = account(db, "escrow", f"contract:{c.id}")
    pay(db, esc, wallet(db, c.provider_id), esc.balance, "contract_payout", f"계약 #{c.id} 대금 지급", u.id, f"payout:{c.id}")
    c.status = "completed"
    ch = db.scalar(select(Character).where(Character.user_id == c.provider_id))
    if ch:
        ch.stats = {**ch.stats, "trust": min(100, ch.stats.get("trust", 50) + 1)}
    return done(db, c, u, "approve")


class Dispute(BaseModel):
    reason: str = Field(min_length=2, max_length=300)


@router.post("/contracts/{cid}/dispute")
@locked
def dispute(cid: int, b: Dispute, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if c.status not in ("funded", "delivered"):
        raise HTTPException(409, "입금 이후에만 분쟁을 제기할 수 있습니다.")
    c.status, c.dispute_reason = "disputed", clean_text(b.reason, 300)
    return done(db, c, u, "dispute")


@router.post("/contracts/{cid}/cancel")
@locked
def cancel(cid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = get_contract(db, cid, u)
    if c.status not in ("proposed", "accepted"):
        raise HTTPException(409, "입금 전 계약만 취소할 수 있습니다.")
    c.status = "cancelled"
    return done(db, c, u, "cancel")


# ---------------- 가상 기업 ----------------
@router.get("/companies/sectors")
def sectors():
    return {"sectors": GD.SECTORS, "min_capital": GD.COMPANY_MIN_CAPITAL}


@router.get("/companies")
def companies(db: DB = Depends(get_db), u: User = Depends(current_user)):
    out = []
    for c in db.scalars(select(Company).order_by(Company.id)).all():
        n = db.scalar(select(func.count()).select_from(Employment).where(Employment.company_id == c.id, Employment.status == "active"))
        out.append({"id": c.id, "name": c.name, "sector": c.sector, "sector_ko": GD.SECTOR_BY_ID[c.sector]["ko"], "owner": db.get(User, c.owner_id).username,
                    "treasury": account(db, "company", c.id).balance, "tech": c.tech, "employees": n, "last_revenue": c.last_revenue})
    offers = [{"id": e.id, "company": db.get(Company, e.company_id).name, "salary": e.salary}
              for e in db.scalars(select(Employment).where(Employment.user_id == u.id, Employment.status == "offered")).all()]
    db.commit()
    return {"companies": out, "offers": offers, "note": "매출은 서버 월드의 가상 경기 지표로 계산됩니다(SIM)."}


class NewCompany(BaseModel):
    name: str = Field(min_length=2, max_length=40)
    sector: str
    capital: int = Field(ge=GD.COMPANY_MIN_CAPITAL, le=10_000_000)


@router.post("/companies")
@locked
def create_company(b: NewCompany, db: DB = Depends(get_db), u: User = Depends(current_user)):
    need_char(db, u)
    if b.sector not in GD.SECTOR_BY_ID:
        raise HTTPException(422, "알 수 없는 업종")
    name = clean_text(b.name, 40)
    reject_pii(name)
    if db.scalar(select(func.count()).select_from(Company).where(Company.owner_id == u.id)) >= 3:
        raise HTTPException(409, "기업은 1인당 3개까지입니다.")
    if db.scalar(select(Company.id).where(Company.name == name)):
        raise HTTPException(409, "이미 있는 기업 이름입니다.")
    if wallet(db, u.id).balance < b.capital:
        raise HTTPException(409, "자본금이 부족합니다.")
    c = Company(owner_id=u.id, name=name, sector=b.sector)
    db.add(c)
    db.flush()
    pay(db, wallet(db, u.id), account(db, "company", c.id), b.capital, "company_capital", f"{name} 설립 자본금", u.id)
    audit(db, u.id, "company_create", company=c.id)
    db.commit()
    return {"ok": True, "id": c.id}


class Hire(BaseModel):
    username: str = Field(min_length=3, max_length=24)
    salary: int = Field(ge=10, le=5000)


@router.post("/companies/{cid}/hire")
@locked
def hire(cid: int, b: Hire, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = db.get(Company, cid)
    if not c or c.owner_id != u.id:
        raise HTTPException(403, "대표만 채용할 수 있습니다.")
    t = db.scalar(select(User).where(User.username == b.username))
    if not t or not db.scalar(select(Character.id).where(Character.user_id == t.id)):
        raise HTTPException(404, "플레이어를 찾을 수 없습니다.")
    if db.scalar(select(Employment.id).where(Employment.company_id == cid, Employment.user_id == t.id, Employment.status.in_(["offered", "active"]))):
        raise HTTPException(409, "이미 제안했거나 재직 중입니다.")
    db.add(Employment(company_id=cid, user_id=t.id, salary=b.salary))
    db.commit()
    hub.notify([t.id], {"type": "notice", "text": f"{c.name}에서 고용 제안(일급 {b.salary})"})
    return {"ok": True}


@router.post("/companies/offers/{eid}/accept")
@locked
def accept_offer(eid: int, db: DB = Depends(get_db), u: User = Depends(current_user)):
    e = db.get(Employment, eid)
    if not e or e.user_id != u.id or e.status != "offered":
        raise HTTPException(404, "제안 없음")
    for other in db.scalars(select(Employment).where(Employment.user_id == u.id, Employment.status == "active")).all():
        other.status = "ended"
    e.status = "active"
    audit(db, u.id, "employment_accept", company=e.company_id)
    db.commit()
    return {"ok": True}


@router.post("/companies/{cid}/invest")
@locked
def invest(cid: int, b: Amount, db: DB = Depends(get_db), u: User = Depends(current_user)):
    c = db.get(Company, cid)
    if not c or c.owner_id != u.id:
        raise HTTPException(403, "대표만 투자할 수 있습니다.")
    tx = pay(db, wallet(db, u.id), sink(db), b.amount, "rnd", f"{c.name} R&D 투자", u.id, f"rnd:{u.id}:{b.idempotency_key}")
    if tx:
        c.tech = min(100, c.tech + b.amount // 200)
    db.commit()
    return {"ok": True, "tech": c.tech}

