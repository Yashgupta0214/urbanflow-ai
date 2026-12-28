"""WebSocket broadcast hub with sequence numbers and multi-client cleanup."""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class WebSocketHub:
    """Manages active WebSocket subscribers per simulation ID."""

    def __init__(self) -> None:
        self._connections: dict[str, set[WebSocket]] = {}
        self._sequences: dict[str, int] = {}
        self._loop: asyncio.AbstractEventLoop | None = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def next_sequence(self, simulation_id: str) -> int:
        seq = self._sequences.get(simulation_id, 0) + 1
        self._sequences[simulation_id] = seq
        return seq

    async def connect(self, simulation_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self._connections.setdefault(simulation_id, set()).add(websocket)

    def disconnect(self, simulation_id: str, websocket: WebSocket) -> None:
        conns = self._connections.get(simulation_id)
        if conns:
            conns.discard(websocket)
            if not conns:
                self._connections.pop(simulation_id, None)

    async def broadcast(self, simulation_id: str, event_type: str, data: dict[str, Any], sim_time: float = 0.0) -> None:
        conns = list(self._connections.get(simulation_id, set()))
        if not conns:
            return
        payload = {
            "type": event_type,
            "simulation_id": simulation_id,
            "sim_time": round(sim_time, 1),
            "sequence": self.next_sequence(simulation_id),
            "data": data,
        }
        dead: list[WebSocket] = []
        for ws in conns:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(simulation_id, ws)

    def broadcast_threadsafe(
        self,
        simulation_id: str,
        event_type: str,
        data: dict[str, Any],
        sim_time: float = 0.0,
    ) -> None:
        """Called from the dedicated SUMO worker thread to emit events cleanly."""
        if self._loop is None or self._loop.is_closed():
            return
        if not self._connections.get(simulation_id):
            return
        try:
            asyncio.run_coroutine_threadsafe(
                self.broadcast(simulation_id, event_type, data, sim_time=sim_time),
                self._loop,
            )
        except Exception as exc:
            logger.debug("WebSocket threadsafe broadcast skipped: %s", exc)


ws_hub = WebSocketHub()
