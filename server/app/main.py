"""GREY ZONE: WORLD ORDER ONLINE — FastAPI 게임 서버.
실행: uvicorn app.main:app --port 8000   (server 폴더에서)"""
from __future__ import annotations

import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import select, text
from starlette.concurrency import run_in_threadpool

from . import intel
from .core import _write_lock, user_from_token
from .db import Character, SessionLocal, User, init_db
from .hub import hub
from .routes_market import router as market_router
from .routes_player import router as player_router
from .routes_social import blockers_of, msg_payload, post_message, recipients, router as social_router
from .world import tick

VERSION = "0.1.0"
log = logging.getLogger("greyzone")


def _collect_one(sid: str):
    r = asyncio.run(intel.collect_all(only=[sid]))
    if r.get("new_events"):
        hub.notify(None, {"type": "intel.new", "source": sid, "count": r["new_events"]})


def start_scheduler():
    secs = int(os.environ.get("GREYZONE_TICK_SECONDS", "60"))
    collect_min = int(os.environ.get("GREYZONE_COLLECT_MINUTES", "1"))
    if secs <= 0 and collect_min <= 0:
        return None
    from apscheduler.schedulers.background import BackgroundScheduler
    sch = BackgroundScheduler(timezone="UTC")
    if secs > 0:
        sch.add_job(lambda: tick(1), "interval", seconds=secs, id="world_tick", max_instances=1, coalesce=True)
    if collect_min > 0:
        # 출처별 주기로 따로 돌린다(USGS 1분, GDACS 5분, GDELT 15분 …). GREYZONE_COLLECT_MINUTES는 가장 짧은 간격의 하한(분).
        floor = collect_min * 60
        now = __import__("datetime").datetime.now(__import__("datetime").timezone.utc)
        for sid, _name, cad, _k, _fn in intel.ADAPTERS:
            sch.add_job(_collect_one, "interval", args=[sid], seconds=max(floor, intel.cadence_seconds(cad)), id=f"intel_{sid}",
                        max_instances=1, coalesce=True, next_run_time=now)
    sch.start()
    return sch


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    hub.bind(asyncio.get_running_loop())
    sch = start_scheduler()
    yield
    if sch:
        sch.shutdown(wait=False)


app = FastAPI(title="GREY ZONE: WORLD ORDER ONLINE", version=VERSION, lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "no-referrer"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api"):
        resp.headers["Cache-Control"] = "no-store"
    return resp


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error on %s", request.url.path)
    return JSONResponse({"detail": "서버 내부 오류가 발생했습니다."}, status_code=500)


@app.get("/api/health")
def health():
    with SessionLocal() as db:
        db.execute(text("SELECT 1"))
    return {"app": "greyzone", "version": VERSION, "db": "ok"}


for r in (player_router, social_router, market_router):
    app.include_router(r, prefix="/api")


def _post(uid: int, channel: str, txt: str):
    with _write_lock, SessionLocal() as db:
        u = db.get(User, uid)
        m, err = post_message(db, u, channel, txt)
        if err:
            return None, err, set(), set()
        rcpt = recipients(db, m.channel) | {uid}
        blockers = blockers_of(db, uid)
        names = {i: db.get(User, i).username for i in rcpt}
        return m, None, rcpt - blockers, names


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    token = ws.query_params.get("token")
    with SessionLocal() as db:
        u = user_from_token(db, token)
        uid = u.id if u else None
    if not uid:
        await ws.close(code=4401)
        return
    await ws.accept()
    hub.add(uid, ws)
    try:
        await ws.send_text(json.dumps({"type": "hello", "online": hub.online}))
        while True:
            raw = await ws.receive_text()
            if len(raw) > 4000:
                await ws.send_text(json.dumps({"type": "notice", "text": "메시지가 너무 깁니다."}, ensure_ascii=False))
                continue
            try:
                msg = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if not isinstance(msg, dict):
                continue
            if msg.get("type") == "ping":
                await ws.send_text('{"type":"pong"}')
            elif msg.get("type") == "chat.send":
                m, err, rcpt, names = await run_in_threadpool(_post, uid, str(msg.get("channel", ""))[:80], str(msg.get("text", "")))
                if err:
                    await ws.send_text(json.dumps({"type": "notice", "text": err}, ensure_ascii=False))
                    continue
                await asyncio.gather(*[hub.send_users([r], msg_payload(m, names.get(r))) for r in rcpt])
    except WebSocketDisconnect:
        pass
    finally:
        hub.remove(uid, ws)


def _static_dir() -> Path | None:
    p = Path(os.environ.get("GREYZONE_STATIC", Path(__file__).resolve().parents[2] / "client" / "dist"))
    return p if (p / "index.html").exists() else None


if _static_dir():
    app.mount("/", StaticFiles(directory=_static_dir(), html=True), name="client")
