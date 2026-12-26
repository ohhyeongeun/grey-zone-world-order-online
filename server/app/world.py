"""공유 월드 시계와 일 단위 경제 처리(서버 권위). 모든 값은 가상 시뮬레이션(SIM)이다."""
from __future__ import annotations

import random
from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from . import game_data as GD
from .core import _write_lock, account, audit, balance, mint, pay, sink, wallet, LedgerError
from .db import (Character, Company, Contract, Employment, IntelEventRow, OwnedItem, Purchase, Listing, SecurityState,
                 SessionLocal, WorldState, utcnow)
from .hub import hub

START = datetime(2026, 12, 15, 0, 0, 0)


def get_world(db: DB) -> WorldState:
    w = db.get(WorldState, 1)
    if not w:
        w = WorldState(id=1, sim_time=START, hour=0, data={"seed": 20261215, "oil": 72.0, "freight": 1800.0, "gpr": 60.0})
        db.add(w)
        db.flush()
    return w


def world_view(db: DB) -> dict:
    w = get_world(db)
    recent = db.scalar(select(func.count()).select_from(IntelEventRow).where(IntelEventRow.collected_at > utcnow() - timedelta(days=2))) or 0
    return {"sim_time": w.sim_time.isoformat() + "Z", "hour": w.hour, "global": {k: w.data[k] for k in ("oil", "freight", "gpr")},
            "online": hub.online, "recent_events": recent, "mode": "SIM",
            "note": "공유 월드 지표는 가상 시뮬레이션 값입니다. 실제 사건 수는 서버 수집기 결과입니다."}


def default_security() -> dict:
    return {k: 30 for k in GD.SEC_LABELS}


def ensure_security(db: DB, uid: int) -> SecurityState:
    s = db.get(SecurityState, uid)
    if not s:
        s = SecurityState(user_id=uid, scores=default_security(), log=[])
        db.add(s)
        db.flush()
    return s


def tick(hours: int = 1) -> dict:
    """월드를 hours만큼 진행. 24시간마다 일일 정산."""
    out = {"days": 0}
    with _write_lock, SessionLocal() as db:
        w = get_world(db)
        d = dict(w.data)
        rng = random.Random(d["seed"] + w.hour)
        for _ in range(hours):
            w.hour += 1
            w.sim_time = w.sim_time + timedelta(hours=1)
            d["oil"] = max(30.0, min(180.0, d["oil"] * (1 + rng.gauss(0, 0.004)) + (72 - d["oil"]) * 0.002))
            d["freight"] = max(600.0, min(8000.0, d["freight"] * (1 + rng.gauss(0, 0.005)) + (1800 - d["freight"]) * 0.002))
            d["gpr"] = max(5.0, min(100.0, d["gpr"] + rng.gauss(0, 0.6) + (60 - d["gpr"]) * 0.01))
            if w.hour % 24 == 0:
                daily(db, w, d, rng)
                out["days"] += 1
        w.data = d
        expire_contracts(db, w)
        db.commit()
        out["sim_time"] = w.sim_time.isoformat()
    hub.notify(None, {"type": "world.tick", "sim_time": out["sim_time"]})
    return out


def daily(db: DB, w: WorldState, d: dict, rng: random.Random):
    chars = db.scalars(select(Character)).all()
    for ch in chars:
        uid = ch.user_id
        wal = wallet(db, uid)
        cost = GD.LIVING_COST // (2 if db.scalar(select(OwnedItem.id).where(OwnedItem.user_id == uid, OwnedItem.item == "apartment")) else 1)
        take = min(cost, wal.balance)
        stats = dict(ch.stats)
        if take:
            pay(db, wal, sink(db), take, "living", "일 생활비")
        if take < cost:
            stats["fatigue"] = min(100, stats.get("fatigue", 0) + 10)
        else:
            stats["fatigue"] = max(0, stats.get("fatigue", 0) - 5)
        dep = account(db, "deposit", uid)
        interest = dep.balance * GD.DEPOSIT_RATE_BP // 10000
        if interest:
            pay(db, mint(db), dep, interest, "interest", "예금 이자")
        ch.stats = stats
        # 게임 내 추상 보안 위협
        sec = ensure_security(db, uid)
        if rng.random() < 0.15:
            k, text = rng.choice(GD.SEC_THREATS)
            sc = dict(sec.scores)
            lost = 0
            if sc[k] < 50:
                lost = min(wal.balance, rng.randint(20, 120))
                if lost:
                    pay(db, wal, sink(db), lost, "security_incident", f"[가상] 보안 사고 손실 — {text}")
            sc[k] = max(0, sc[k] - 5)
            sec.scores = sc
            sec.log = ([{"at": w.sim_time.isoformat(), "text": f"{text}" + (f" — 대비 부족으로 {lost} GZ$ 손실" if lost else " — 대비 수준이 충분해 피해 없음")}] + list(sec.log))[:50]
    # 기업 매출·급여
    for co in db.scalars(select(Company)).all():
        sec = GD.SECTOR_BY_ID[co.sector]
        emps = db.scalars(select(Employment).where(Employment.company_id == co.id, Employment.status == "active")).all()
        macro = 1.0
        for k, b in sec["beta"].items():
            ref = {"oil": 72.0, "freight": 1800.0, "gpr": 60.0}[k]
            macro += b * (d[k] - ref) / ref
        office = 1.15 if db.scalar(select(OwnedItem.id).where(OwnedItem.user_id == co.owner_id, OwnedItem.item == "office")) else 1.0
        rev = int(max(0, sec["base"] * (1 + co.tech / 100) * (1 + 0.25 * len(emps)) * max(0.3, macro) * office * rng.uniform(0.85, 1.15)))
        co.last_revenue = rev
        cacc = account(db, "company", co.id)
        if rev:
            pay(db, mint(db), cacc, rev, "revenue", f"{co.name} 일 매출(SIM)")
        for e in emps:
            if cacc.balance >= e.salary:
                tax = e.salary * GD.INCOME_TAX // 100
                from .core import transfer
                transfer(db, [(cacc, -e.salary), (wallet(db, e.user_id), e.salary - tax), (sink(db), tax)], "salary", f"{co.name} 급여(세금 {tax} 원천징수)")
            else:
                audit(db, None, "salary_unpaid", company=co.id, employee=e.user_id)
    # 정보거래소 에스크로 자동 해제
    for p in db.scalars(select(Purchase).where(Purchase.status == "escrow", Purchase.created_at < utcnow() - timedelta(hours=GD.PURCHASE_AUTO_RELEASE_H))).all():
        release_purchase(db, p, auto=True)


def release_purchase(db: DB, p: Purchase, auto: bool = False):
    l = db.get(Listing, p.listing_id)
    esc = account(db, "escrow", f"purchase:{p.id}")
    fee = p.price * GD.EXCHANGE_FEE_PCT // 100
    from .core import transfer
    transfer(db, [(esc, -p.price), (wallet(db, l.seller_id), p.price - fee), (sink(db), fee)], "exchange_release",
             f"보고서 판매 대금 지급({'자동' if auto else '구매자 확인'}, 수수료 {fee})")
    p.status = "released"
    audit(db, None if auto else p.buyer_id, "exchange_release", purchase=p.id, auto=auto)
    hub.notify([l.seller_id, p.buyer_id], {"type": "exchange.update"})


def expire_contracts(db: DB, w: WorldState):
    for c in db.scalars(select(Contract).where(Contract.status.in_(["proposed", "accepted", "funded"]), Contract.deadline_at < w.sim_time)).all():
        if c.status == "funded":
            esc = account(db, "escrow", f"contract:{c.id}")
            if esc.balance:
                pay(db, esc, wallet(db, c.client_id), esc.balance, "contract_refund", f"계약 #{c.id} 기한 경과 — 에스크로 환불")
        c.status = "expired"
        audit(db, None, "contract_expired", contract=c.id)
        hub.notify([c.client_id, c.provider_id], {"type": "contract.update"})
