"""WebSocket endpoint for live simulation snapshots and events."""

from __future__ import annotations

import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.services.ws_hub import ws_hub
from app.simulation.manager import sim_manager

logger = logging.getLogger(__name__)
ws_router = APIRouter()


@ws_router.websocket("/api/v1/simulations/{simulation_id}/stream")
async def simulation_stream(websocket: WebSocket, simulation_id: str) -> None:
    await ws_hub.connect(simulation_id, websocket)
    try:
        # Send immediate initial snapshot if available
        snap = sim_manager.get_snapshot(simulation_id)
        if snap:
            await websocket.send_json(
                {
                    "type": "simulation_snapshot",
                    "simulation_id": simulation_id,
                    "sim_time": snap.get("sim_time", 0.0),
                    "sequence": ws_hub.next_sequence(simulation_id),
                    "data": snap,
                }
            )
        else:
            await websocket.send_json(
                {
                    "type": "simulation_status",
                    "simulation_id": simulation_id,
                    "sim_time": 0.0,
                    "sequence": ws_hub.next_sequence(simulation_id),
                    "data": {"status": "IDLE", "message": "Waiting for simulation to start."},
                }
            )

        # Keep connection alive; handle simple ping/resync messages from frontend
        while True:
            msg = await websocket.receive_json()
            if isinstance(msg, dict) and msg.get("type") == "resync":
                latest = sim_manager.get_snapshot(simulation_id)
                if latest:
                    await websocket.send_json(
                        {
                            "type": "simulation_snapshot",
                            "simulation_id": simulation_id,
                            "sim_time": latest.get("sim_time", 0.0),
                            "sequence": ws_hub.next_sequence(simulation_id),
                            "data": latest,
                        }
                    )
            elif isinstance(msg, dict) and msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("WebSocket error for %s: %s", simulation_id, exc)
    finally:
        ws_hub.disconnect(simulation_id, websocket)
