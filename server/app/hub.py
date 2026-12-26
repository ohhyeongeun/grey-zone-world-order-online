"""WebSocket 연결 허브. 서버가 권위를 가지며, 클라이언트에는 결과 알림만 보낸다."""
from __future__ import annotations

import asyncio
import json
from collections import defaultdict

from fastapi import WebSocket


class Hub:
    def __init__(self):
        self.conns: dict[int, set[WebSocket]] = defaultdict(set)
        self.loop: asyncio.AbstractEventLoop | None = None

    def bind(self, loop):
        self.loop = loop

    def add(self, uid: int, ws: WebSocket):
        self.conns[uid].add(ws)

    def remove(self, uid: int, ws: WebSocket):
        self.conns[uid].discard(ws)
        if not self.conns[uid]:
            self.conns.pop(uid, None)

    @property
    def online(self) -> int:
        return len(self.conns)

    async def _send(self, ws: WebSocket, msg: str):
        try:
            await ws.send_text(msg)
        except Exception:  # noqa: BLE001 — 끊긴 연결은 receive 루프가 정리한다
            pass

    async def send_users(self, uids, payload: dict):
        msg = json.dumps(payload, ensure_ascii=False, default=str)
        await asyncio.gather(*[self._send(ws, msg) for u in set(uids) for ws in list(self.conns.get(u, ()))])

    async def broadcast(self, payload: dict, exclude: set[int] | None = None):
        await self.send_users([u for u in self.conns if not exclude or u not in exclude], payload)

    def notify(self, uids, payload: dict):
        """동기 코드(엔드포인트 스레드·스케줄러)에서 호출 가능."""
        if not self.loop:
            return
        coro = self.send_users(list(uids), payload) if uids is not None else self.broadcast(payload)
        try:
            asyncio.run_coroutine_threadsafe(coro, self.loop)
        except RuntimeError:
            coro.close()


hub = Hub()
