"""SimulationManager: owns simulation lifecycle, single active worker, and command queue."""

from __future__ import annotations

import logging
import queue
import threading
import uuid
from typing import Any

from app.config import settings
from app.database.db import SessionLocal
from app.database.models import Simulation
from app.intelligence.prediction import CongestionPredictor
from app.simulation.network_graph import NetworkData
from app.simulation.tls_registry import TlsRegistry
from app.simulation.worker import SimCommand, SimulationWorker, check_sumo_availability

logger = logging.getLogger(__name__)


class SimulationManager:
    """Thread-safe coordinator between FastAPI routes and the single SUMO worker thread."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.network = NetworkData()
        self.tls_registry = TlsRegistry()
        self.predictor = CongestionPredictor()

        self._active_worker: SimulationWorker | None = None
        self._command_queue: queue.Queue[SimCommand] | None = None
        self._active_sim_id: str | None = None
        self._snapshots: dict[str, dict[str, Any]] = {}
        self._statuses: dict[str, dict[str, Any]] = {}

    def sumo_status(self) -> tuple[bool, str]:
        return check_sumo_availability()

    @property
    def active_simulation_id(self) -> str | None:
        with self._lock:
            if self._active_worker and self._active_worker.is_alive():
                return self._active_sim_id
            return None

    def create_simulation(
        self,
        name: str | None,
        scenario_id: str,
        control_mode: str,
        random_seed: int,
        vehicle_demand: int,
        duration: int,
        speed_multiplier: float = 1.0,
        comparison_group_id: str | None = None,
    ) -> dict[str, Any]:
        sim_id = f"sim_{uuid.uuid4().hex[:8]}"
        display_name = name or f"{scenario_id.replace('_', ' ').title()} ({control_mode.upper()})"
        with SessionLocal() as db:
            sim = Simulation(
                id=sim_id,
                name=display_name,
                scenario_id=scenario_id,
                control_mode=control_mode,
                status="CREATED",
                random_seed=random_seed,
                vehicle_demand=min(vehicle_demand, settings.MAX_VEHICLES),
                duration=duration,
                simulation_time=0.0,
                speed_multiplier=speed_multiplier,
                comparison_group_id=comparison_group_id,
            )
            db.add(sim)
            db.commit()
            return self._sim_to_dict(sim)

    def start_simulation(self, sim_id: str, headless_batch: bool = False) -> dict[str, Any]:
        ok, info = check_sumo_availability()
        if not ok:
            raise RuntimeError(f"SUMO is unavailable: {info}. Install eclipse-sumo or set SUMO_HOME.")

        with SessionLocal() as db:
            sim = db.get(Simulation, sim_id)
            if not sim:
                raise ValueError(f"Simulation not found: {sim_id}")
            cfg = {
                "scenario_id": sim.scenario_id,
                "control_mode": sim.control_mode,
                "random_seed": sim.random_seed,
                "vehicle_demand": sim.vehicle_demand,
                "duration": sim.duration,
                "speed_multiplier": sim.speed_multiplier,
            }

        # Stop any currently running worker cleanly first (one active SUMO instance for MVP)
        self._stop_active_worker()

        cmd_q: queue.Queue[SimCommand] = queue.Queue()
        worker = SimulationWorker(
            simulation_id=sim_id,
            scenario_id=cfg["scenario_id"],
            control_mode=cfg["control_mode"],
            random_seed=cfg["random_seed"],
            vehicle_demand=cfg["vehicle_demand"],
            duration=cfg["duration"],
            speed_multiplier=cfg["speed_multiplier"],
            network=self.network,
            tls_registry=self.tls_registry,
            predictor=self.predictor,
            command_queue=cmd_q,
            on_snapshot=lambda snap: self._store_snapshot(sim_id, snap),
            on_status=lambda st: self._store_status(sim_id, st),
            headless_batch=headless_batch,
        )
        with self._lock:
            self._active_worker = worker
            self._command_queue = cmd_q
            self._active_sim_id = sim_id

        worker.start()
        return {"simulation_id": sim_id, "status": "STARTING"}

    def send_command(
        self, sim_id: str, cmd_type: str, payload: dict[str, Any] | None = None, timeout: float = 8.0
    ) -> Any:
        with self._lock:
            worker = self._active_worker
            cmd_q = self._command_queue
            active_id = self._active_sim_id

        if worker is None or not worker.is_alive() or active_id != sim_id or cmd_q is None:
            raise RuntimeError(f"Simulation {sim_id} is not currently running.")

        reply_q: queue.Queue = queue.Queue(maxsize=1)
        cmd_q.put(SimCommand(cmd_type=cmd_type, payload=payload or {}, reply_queue=reply_q))
        try:
            res = reply_q.get(timeout=timeout)
        except queue.Empty:
            raise TimeoutError(f"Timed out waiting for simulation worker to execute '{cmd_type}'.")

        if not res.get("ok"):
            raise ValueError(res.get("error", f"Command '{cmd_type}' failed."))
        return res.get("data")

    def reset_simulation(self, sim_id: str) -> dict[str, Any]:
        self._stop_active_worker()
        with self._lock:
            self._snapshots.pop(sim_id, None)
            self._statuses.pop(sim_id, None)
        with SessionLocal() as db:
            sim = db.get(Simulation, sim_id)
            if not sim:
                raise ValueError(f"Simulation not found: {sim_id}")
            sim.status = "CREATED"
            sim.simulation_time = 0.0
            db.commit()
        return self.start_simulation(sim_id)

    def stop_simulation(self, sim_id: str) -> dict[str, Any]:
        with self._lock:
            is_active = self._active_sim_id == sim_id and self._active_worker is not None
        if is_active:
            self._stop_active_worker()
        with SessionLocal() as db:
            sim = db.get(Simulation, sim_id)
            if sim:
                sim.status = "STOPPED"
                db.commit()
        return {"simulation_id": sim_id, "status": "STOPPED"}

    def _stop_active_worker(self) -> None:
        with self._lock:
            worker = self._active_worker
            cmd_q = self._command_queue
        if worker and worker.is_alive():
            if cmd_q is not None:
                cmd_q.put(SimCommand(cmd_type="stop"))
            worker.join(timeout=8.0)
        with self._lock:
            self._active_worker = None
            self._command_queue = None
            self._active_sim_id = None

    def _store_snapshot(self, sim_id: str, snapshot: dict[str, Any]) -> None:
        with self._lock:
            self._snapshots[sim_id] = snapshot

    def _store_status(self, sim_id: str, status: dict[str, Any]) -> None:
        with self._lock:
            self._statuses[sim_id] = status
            # Reconnecting clients need status changes even after the last tick.
            snapshot = self._snapshots.get(sim_id)
            if snapshot is not None:
                self._snapshots[sim_id] = {**snapshot, "status": status["status"]}

    def get_snapshot(self, sim_id: str) -> dict[str, Any] | None:
        with self._lock:
            return self._snapshots.get(sim_id)

    def get_worker_if_active(self, sim_id: str) -> SimulationWorker | None:
        with self._lock:
            if self._active_sim_id == sim_id and self._active_worker and self._active_worker.is_alive():
                return self._active_worker
            return None

    def shutdown(self) -> None:
        self._stop_active_worker()

    def _sim_to_dict(self, sim: Simulation) -> dict[str, Any]:
        snap = self.get_snapshot(sim.id)
        return {
            "id": sim.id,
            "name": sim.name,
            "scenario_id": sim.scenario_id,
            "control_mode": sim.control_mode,
            "status": sim.status,
            "random_seed": sim.random_seed,
            "vehicle_demand": sim.vehicle_demand,
            "duration": sim.duration,
            "simulation_time": sim.simulation_time,
            "speed_multiplier": sim.speed_multiplier,
            "created_at": sim.created_at,
            "started_at": sim.started_at,
            "ended_at": sim.ended_at,
            "comparison_group_id": sim.comparison_group_id,
            "sumo_available": self.sumo_status()[0],
            "active_vehicles": snap["metrics"]["active_vehicles"] if snap else 0,
        }


sim_manager = SimulationManager()
