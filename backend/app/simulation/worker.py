"""Dedicated single-threaded SUMO + TraCI worker.

CRITICAL CONCURRENCY RULE:
Only this worker thread owns and calls TraCI. FastAPI routes and WebSocket handlers
never touch TraCI directly; they submit commands via a thread-safe queue and read
immutable snapshot dicts published by this worker.
"""

from __future__ import annotations

import json
import logging
import os
import queue
import subprocess
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import PROJECT_ROOT, settings
from app.database.db import SessionLocal
from app.database.models import (
    EmergencyMission,
    Incident,
    MetricSnapshot,
    SignalDecision,
    Simulation,
    TrafficSample,
)
from app.intelligence.congestion import classify_congestion, compute_congestion_score
from app.intelligence.emergency_priority import ActiveEmergencyMission, EmergencyCoordinator
from app.intelligence.prediction import CongestionPredictor
from app.intelligence.route_optimizer import RouteOptimizer
from app.intelligence.signal_optimizer import SignalOptimizer
from app.intelligence.spillover import compute_spillover_index
from app.services.anomaly import AnomalyDetector
from app.services.scenarios import get_scenario
from app.services.ws_hub import ws_hub
from app.simulation.network_graph import NetworkData
from app.simulation.tls_registry import TlsRegistry

logger = logging.getLogger(__name__)

# Ensure scripts/ is importable for sumo_env and generate_demand
SCRIPTS_DIR = PROJECT_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))


def check_sumo_availability() -> tuple[bool, str]:
    """Check whether Eclipse SUMO and TraCI are usable in this environment."""
    try:
        from sumo_env import find_binary

        sumo_bin = find_binary("sumo")
        import traci  # noqa: F401

        return True, sumo_bin
    except Exception as exc:
        return False, str(exc)


@dataclass
class SimCommand:
    cmd_type: str
    payload: dict[str, Any] = field(default_factory=dict)
    reply_queue: queue.Queue | None = None


class SimulationWorker(threading.Thread):
    """Owns one live headless SUMO process and TraCI connection."""

    def __init__(
        self,
        simulation_id: str,
        scenario_id: str,
        control_mode: str,
        random_seed: int,
        vehicle_demand: int,
        duration: int,
        speed_multiplier: float,
        network: NetworkData,
        tls_registry: TlsRegistry,
        predictor: CongestionPredictor,
        command_queue: queue.Queue[SimCommand],
        on_snapshot: Any,
        on_status: Any,
        headless_batch: bool = False,
    ) -> None:
        super().__init__(name=f"sumo-worker-{simulation_id}", daemon=True)
        self.simulation_id = simulation_id
        self.scenario_id = scenario_id
        self.control_mode = control_mode
        self.random_seed = random_seed
        self.vehicle_demand = vehicle_demand
        self.duration = duration
        self.speed_multiplier = max(0.25, min(10.0, speed_multiplier))
        self.network = network
        self.tls_registry = tls_registry
        self.predictor = predictor
        self.command_queue = command_queue
        self.on_snapshot = on_snapshot
        self.on_status = on_status
        self.headless_batch = headless_batch

        downstream_map: dict[str, list[str]] = {}
        for eid, meta in network.roads.items():
            downstream_map[eid] = [
                data["edge_id"] for _, _, data in network.graph.out_edges(meta.to_junction, data=True)
            ]
        self.signal_optimizer = SignalOptimizer(tls_registry, downstream_edges_map=downstream_map)
        self.route_optimizer = RouteOptimizer(network.graph)
        self.emergency_coord = EmergencyCoordinator(tls_registry, network.edge_to_junction)
        self.anomaly_detector = AnomalyDetector()

        self.status = "STARTING"
        self._stop_requested = False
        self._paused = False

        # Runtime state
        self.sim_time: float = 0.0
        self.prev_queues: dict[str, int] = {}
        self.prev_veh_counts: dict[str, int] = {}
        self.road_states: dict[str, dict[str, Any]] = {}
        self.signal_states: dict[str, dict[str, Any]] = {}
        self.active_incidents: dict[str, dict[str, Any]] = {}  # inc_id -> dict
        self.incident_by_edge: dict[str, dict[str, Any]] = {}  # edge_id -> dict
        self.saved_lane_state: dict[str, dict[str, Any]] = {}  # edge_id -> saved permissions/speeds
        self.emergency_missions: dict[str, ActiveEmergencyMission] = {}
        self.recent_decisions: list[dict[str, Any]] = []
        self.recent_anomalies: list[dict[str, Any]] = []
        self.scheduled_incidents: list[dict[str, Any]] = []
        self.scheduled_emergencies: list[dict[str, Any]] = []

        # Metrics accumulation
        self.vehicle_depart_times: dict[str, float] = {}
        self.vehicle_route_lengths: dict[str, float] = {}
        self.vehicle_routes: dict[str, list[str]] = {}
        self.completed_delays: list[float] = []
        self.completed_count: int = 0
        self.emergency_travel_times: list[float] = []
        self.metric_history: list[dict[str, Any]] = []
        self._tls_phase_start: dict[str, float] = {}
        self._tls_last_phase: dict[str, int] = {}
        self._last_ws_emit: float = 0.0

    def _prepare_route_file(self) -> Path:
        from generate_demand import generate_routes

        cache_dir = PROJECT_ROOT / "simulation" / "tmp"
        cache_dir.mkdir(parents=True, exist_ok=True)
        # Cache deterministic (vehicles, seed, duration) route files so Start is instant (<10ms)
        route_path = cache_dir / f"routes_{self.vehicle_demand}_{self.random_seed}_{self.duration}.rou.xml"
        if not route_path.exists() or route_path.stat().st_size < 500:
            generate_routes(
                route_path,
                vehicle_count=self.vehicle_demand,
                seed=self.random_seed,
                duration=self.duration,
            )
        return route_path

    def _load_scenario_schedule(self) -> None:
        sc = get_scenario(self.scenario_id)
        if not sc:
            return
        self.scheduled_incidents = [dict(x) for x in sc.get("incidents", [])]
        self.scheduled_emergencies = [dict(x) for x in sc.get("emergency_dispatches", [])]

    def run(self) -> None:
        import traci
        from sumo_env import configure_sumo_env, find_binary

        configure_sumo_env()
        from sumolib.miscutils import getFreeSocketPort

        process = None
        conn = None

        try:
            sumo_bin = find_binary("sumo")
            route_file = self._prepare_route_file()
            net_file = Path(settings.SUMO_NET_FILE)
            self._load_scenario_schedule()

            cmd = [
                sumo_bin,
                "-n",
                str(net_file),
                "-r",
                str(route_file),
                "--begin",
                "0",
                "--end",
                str(self.duration),
                "--step-length",
                str(settings.SUMO_STEP_LENGTH),
                "--seed",
                str(self.random_seed),
                "--time-to-teleport",
                "45",
                "--time-to-teleport.highways",
                "60",
                "--ignore-route-errors",
                "true",
                "--no-step-log",
                "true",
                "--no-warnings",
                "true",
            ]
            logger.info("Starting SUMO for %s: %s", self.simulation_id, " ".join(cmd))
            # Avoid IPv6 localhost fallback and TraCI's one-second retry delay.
            port = getFreeSocketPort()
            if not port:
                raise RuntimeError("No available SUMO port")
            process = subprocess.Popen(cmd + ["--remote-port", str(port)])
            # A refused connection on Windows can block for two seconds while
            # SUMO opens its listener. Give the process a short head start.
            if sys.platform == "win32":
                time.sleep(0.15)
            conn = traci.connect(
                port, host="127.0.0.1", proc=process, numRetries=200, waitBetweenRetries=0.05
            )

            self._set_status("RUNNING")
            self._update_db_status("RUNNING", started=True)

            # Main simulation loop
            while not self._stop_requested:
                self._drain_commands(conn)
                if self._stop_requested:
                    break

                if self._paused:
                    time.sleep(0.1)
                    continue

                t0 = time.monotonic()
                conn.simulationStep()
                self.sim_time = float(conn.simulation.getTime())

                # Trigger scheduled scenario events
                self._process_scheduled_events(conn)

                # Auto-expire timed incidents
                self._expire_incidents(conn)

                # Collect raw state from SUMO/TraCI
                vehicles_data = self._collect_vehicles(conn)
                self._collect_roads(conn, vehicles_data)
                self._collect_signals(conn)

                # Track arrivals & completed trip delays
                self._track_arrivals(conn)

                # Update emergency vehicle missions
                self._update_emergency_missions(conn)

                # Compute predictions every 5 sim seconds (huge speedup on cloud CPUs, same 45s forecast quality)
                if int(self.sim_time) <= 2 or int(self.sim_time) % 5 == 0:
                    self._run_predictions()

                # Compute network-aware anomaly detection
                if int(self.sim_time) % 5 == 0:
                    alerts = self.anomaly_detector.observe(
                        self.sim_time,
                        self.road_states,
                        set(self.incident_by_edge.keys()),
                    )
                    for alert in alerts:
                        self.recent_anomalies.insert(0, alert)
                    self.recent_anomalies = self.recent_anomalies[:30]

                # Adaptive signal optimization & emergency green corridor
                self._run_signal_control(conn)

                # Compute aggregate KPIs
                metrics = self._compute_metrics(vehicles_data)

                # Build snapshot and publish (throttle WS broadcast to <=4 Hz to prevent browser/proxy lag)
                snapshot = self._build_snapshot(vehicles_data, metrics)
                self.on_snapshot(snapshot)

                now_mono = time.monotonic()
                if not self.headless_batch and (self.sim_time <= 2 * settings.SUMO_STEP_LENGTH or now_mono - self._last_ws_emit >= 0.25):
                    self._last_ws_emit = now_mono
                    ws_hub.broadcast_threadsafe(
                        self.simulation_id,
                        "simulation_snapshot",
                        snapshot,
                        sim_time=self.sim_time,
                    )

                # Periodic SQLite persistence
                save_interval = max(5, int(settings.METRIC_SAVE_INTERVAL))
                if int(self.sim_time) > 0 and int(self.sim_time) % save_interval == 0:
                    self._persist_periodic(metrics)

                # Stop cleanly if duration reached
                if self.sim_time >= self.duration:
                    break

                # Throttle loop to respect requested speed multiplier (skip for batch comparisons)
                if not self.headless_batch:
                    target_dt = max(0.08, (1.0 / max(settings.SIMULATION_UPDATE_HZ, 0.5)) / self.speed_multiplier)
                    elapsed = time.monotonic() - t0
                    sleep_s = target_dt - elapsed
                    # Publish a second position promptly so the first car can move.
                    # Wake on commands instead of delaying stop/restart until the next tick.
                    if self.sim_time <= settings.SUMO_STEP_LENGTH:
                        sleep_s = min(sleep_s, 0.12)
                    if sleep_s > 0.01:
                        self._drain_commands(conn, timeout=sleep_s)

            final_status = "STOPPED" if self._stop_requested else "COMPLETED"
            self._set_status(final_status)
            self._update_db_status(final_status, ended=True)
            self._persist_final_metrics()

        except Exception as exc:
            logger.exception("Simulation worker %s failed: %s", self.simulation_id, exc)
            self._set_status("FAILED", error=str(exc))
            self._update_db_status("FAILED", ended=True)
        finally:
            try:
                if conn is not None:
                    conn.close()
            except Exception:
                logger.debug("TraCI shutdown failed", exc_info=True)
            finally:
                if process is not None and process.poll() is None:
                    process.kill()
                    process.wait()

    def _drain_commands(self, conn: Any, timeout: float = 0.0) -> None:
        while True:
            try:
                cmd = self.command_queue.get(timeout=timeout)
                timeout = 0.0
            except queue.Empty:
                break
            try:
                result = self._handle_command(conn, cmd)
                if cmd.reply_queue is not None:
                    cmd.reply_queue.put({"ok": True, "data": result})
            except Exception as exc:
                logger.warning("Command %s failed: %s", cmd.cmd_type, exc)
                if cmd.reply_queue is not None:
                    cmd.reply_queue.put({"ok": False, "error": str(exc)})

    def _handle_command(self, conn: Any, cmd: SimCommand) -> Any:
        ctype = cmd.cmd_type
        p = cmd.payload

        if ctype == "pause":
            self._paused = True
            self._set_status("PAUSED")
            self._update_db_status("PAUSED")
            return {"status": "PAUSED"}

        if ctype == "resume":
            self._paused = False
            self._set_status("RUNNING")
            self._update_db_status("RUNNING")
            return {"status": "RUNNING"}

        if ctype == "stop":
            self._stop_requested = True
            return {"status": "STOPPING"}

        if ctype == "set_speed":
            self.speed_multiplier = max(0.25, min(10.0, float(p["speed_multiplier"])))
            return {"speed_multiplier": self.speed_multiplier}

        if ctype == "set_optimization":
            mode = p.get("control_mode", self.control_mode)
            self.control_mode = mode
            self.signal_optimizer.update_config(
                min_green=p.get("min_green"),
                max_green=p.get("max_green"),
                decision_interval=p.get("decision_interval"),
            )
            with SessionLocal() as db:
                sim = db.get(Simulation, self.simulation_id)
                if sim:
                    sim.control_mode = mode
                    db.commit()
            return {"control_mode": self.control_mode}

        if ctype == "inject_incident":
            return self._inject_incident(
                conn,
                edge_id=p["edge_id"],
                incident_type=p["incident_type"],
                severity=p.get("severity", "HIGH"),
                duration=p.get("duration", 300.0),
                details=p.get("details", ""),
            )

        if ctype == "resolve_incident":
            return self._resolve_incident(conn, p["incident_id"])

        if ctype == "dispatch_emergency":
            return self._dispatch_emergency(
                conn,
                vehicle_type=p.get("vehicle_type", "ambulance"),
                origin_edge=p["origin_edge"],
                destination_edge=p["destination_edge"],
            )

        if ctype == "cancel_emergency":
            return self._cancel_emergency(conn, p["mission_id"])

        raise ValueError(f"Unknown simulation command: {ctype}")

    def _process_scheduled_events(self, conn: Any) -> None:
        # Incidents
        remaining_inc = []
        for inc in self.scheduled_incidents:
            if self.sim_time >= float(inc.get("start_time", 0)):
                try:
                    self._inject_incident(
                        conn,
                        edge_id=inc["edge_id"],
                        incident_type=inc["incident_type"],
                        severity=inc.get("severity", "HIGH"),
                        duration=inc.get("duration", 300.0),
                        details=inc.get("description", "Scheduled scenario incident."),
                    )
                except Exception as exc:
                    logger.warning("Scheduled incident skipped: %s", exc)
            else:
                remaining_inc.append(inc)
        self.scheduled_incidents = remaining_inc

        # Emergency dispatches
        remaining_em = []
        for em in self.scheduled_emergencies:
            if self.sim_time >= float(em.get("dispatch_time", 30)):
                try:
                    self._dispatch_emergency(
                        conn,
                        vehicle_type=em.get("vehicle_type", "ambulance"),
                        origin_edge=em["origin_edge"],
                        destination_edge=em["destination_edge"],
                    )
                except Exception as exc:
                    logger.warning("Scheduled emergency dispatch skipped: %s", exc)
            else:
                remaining_em.append(em)
        self.scheduled_emergencies = remaining_em

    def _inject_incident(
        self,
        conn: Any,
        edge_id: str,
        incident_type: str,
        severity: str,
        duration: float | None,
        details: str,
    ) -> dict[str, Any]:
        if edge_id not in self.network.roads:
            raise ValueError(f"Unknown edge_id: {edge_id}")

        inc_id = f"inc_{uuid.uuid4().hex[:8]}"
        meta = self.network.roads[edge_id]
        end_time = self.sim_time + float(duration) if duration else None

        # Save original lane permissions and max speeds so resolution restores cleanly
        if edge_id not in self.saved_lane_state:
            saved_lanes = []
            for li in range(meta.lane_count):
                lane_id = f"{edge_id}_{li}"
                try:
                    saved_lanes.append(
                        {
                            "lane_id": lane_id,
                            "allowed": list(conn.lane.getAllowed(lane_id)),
                            "disallowed": list(conn.lane.getDisallowed(lane_id)),
                            "max_speed": float(conn.lane.getMaxSpeed(lane_id)),
                        }
                    )
                except Exception:
                    pass
            self.saved_lane_state[edge_id] = {"lanes": saved_lanes}

        # Apply real SUMO restriction via TraCI
        for li in range(meta.lane_count):
            lane_id = f"{edge_id}_{li}"
            try:
                if incident_type == "FULL_ROAD_CLOSURE":
                    conn.lane.setDisallowed(lane_id, ["passenger", "bus", "truck", "motorcycle", "emergency"])
                    conn.lane.setMaxSpeed(lane_id, 0.5)
                elif incident_type == "ACCIDENT":
                    if li == 0 and meta.lane_count > 1:
                        conn.lane.setDisallowed(lane_id, ["passenger", "bus", "truck", "motorcycle"])
                        conn.lane.setMaxSpeed(lane_id, 1.0)
                    else:
                        conn.lane.setMaxSpeed(lane_id, max(2.0, meta.speed_limit * 0.35))
                elif incident_type in ("PARTIAL_BLOCKAGE", "CONSTRUCTION"):
                    conn.lane.setMaxSpeed(lane_id, max(3.0, meta.speed_limit * 0.45))
            except Exception as exc:
                logger.warning("Failed to apply lane restriction on %s: %s", lane_id, exc)

        inc_dict = {
            "id": inc_id,
            "simulation_id": self.simulation_id,
            "edge_id": edge_id,
            "incident_type": incident_type,
            "severity": severity,
            "status": "ACTIVE",
            "start_time": round(self.sim_time, 1),
            "end_time": round(end_time, 1) if end_time else None,
            "details": details or f"{incident_type.replace('_', ' ').title()} on {meta.name}",
            "affected_vehicles": int(self.road_states.get(edge_id, {}).get("vehicle_count", 0)),
        }
        self.active_incidents[inc_id] = inc_dict
        self.incident_by_edge[edge_id] = inc_dict

        # Persist in SQLite
        with SessionLocal() as db:
            db.add(
                Incident(
                    id=inc_id,
                    simulation_id=self.simulation_id,
                    edge_id=edge_id,
                    incident_type=incident_type,
                    severity=severity,
                    status="ACTIVE",
                    start_time=self.sim_time,
                    end_time=end_time,
                    details=inc_dict["details"],
                )
            )
            db.commit()

        # Reroute affected approaching regular vehicles if optimization is active
        if self.control_mode == "optimized":
            self._reroute_around_incident(conn, edge_id)

        if not self.headless_batch:
            ws_hub.broadcast_threadsafe(
                self.simulation_id, "incident_created", inc_dict, sim_time=self.sim_time
            )
        return inc_dict

    def _resolve_incident(self, conn: Any, incident_id: str) -> dict[str, Any]:
        inc = self.active_incidents.pop(incident_id, None)
        if not inc:
            raise ValueError(f"Active incident not found: {incident_id}")

        edge_id = inc["edge_id"]
        inc["status"] = "RESOLVED"
        inc["end_time"] = round(self.sim_time, 1)

        # Remove edge mapping only if no other active incident on this edge
        still_active = [x for x in self.active_incidents.values() if x["edge_id"] == edge_id]
        if not still_active:
            self.incident_by_edge.pop(edge_id, None)
            saved = self.saved_lane_state.pop(edge_id, None)
            if saved:
                for lane_info in saved.get("lanes", []):
                    lane_id = lane_info["lane_id"]
                    try:
                        if lane_info["allowed"]:
                            conn.lane.setAllowed(lane_id, lane_info["allowed"])
                        else:
                            conn.lane.setDisallowed(lane_id, lane_info["disallowed"])
                        conn.lane.setMaxSpeed(lane_id, lane_info["max_speed"])
                    except Exception:
                        pass

        with SessionLocal() as db:
            db_inc = db.get(Incident, incident_id)
            if db_inc:
                db_inc.status = "RESOLVED"
                db_inc.end_time = self.sim_time
                db.commit()

        if not self.headless_batch:
            ws_hub.broadcast_threadsafe(
                self.simulation_id, "incident_resolved", inc, sim_time=self.sim_time
            )
        return inc

    def _expire_incidents(self, conn: Any) -> None:
        to_resolve = [
            inc_id
            for inc_id, inc in self.active_incidents.items()
            if inc.get("end_time") is not None and self.sim_time >= float(inc["end_time"])
        ]
        for inc_id in to_resolve:
            try:
                self._resolve_incident(conn, inc_id)
            except Exception:
                pass

    def _reroute_around_incident(self, conn: Any, blocked_edge: str) -> None:
        """Network-aware rerouting of approaching vehicles around blocked_edge."""
        try:
            vids = conn.vehicle.getIDList()
        except Exception:
            return
        for vid in vids:
            if vid.startswith("em_"):
                continue
            if not self.route_optimizer.can_reroute(vid, self.sim_time, cooldown=20.0):
                continue
            try:
                route = list(conn.vehicle.getRoute(vid))
                curr_idx = int(conn.vehicle.getRouteIndex(vid))
                if curr_idx < 0 or curr_idx >= len(route) - 1:
                    continue
                remaining = route[curr_idx:]
                if blocked_edge not in remaining[1:]:
                    continue
                curr_edge = route[curr_idx]
                dest_edge = route[-1]
                new_route = self.route_optimizer.find_edge_route(
                    curr_edge,
                    dest_edge,
                    self.road_states,
                    self.incident_by_edge,
                    is_emergency=False,
                )
                if new_route and new_route["edges"] and blocked_edge not in new_route["edges"]:
                    conn.vehicle.setRoute(vid, new_route["edges"])
                    self.route_optimizer.mark_rerouted(vid, self.sim_time)
            except Exception:
                continue

    def _dispatch_emergency(
        self,
        conn: Any,
        vehicle_type: str,
        origin_edge: str,
        destination_edge: str,
    ) -> dict[str, Any]:
        if origin_edge not in self.network.roads:
            raise ValueError(f"Unknown origin edge: {origin_edge}")
        if destination_edge not in self.network.roads:
            raise ValueError(f"Unknown destination edge: {destination_edge}")

        route_info = self.route_optimizer.find_edge_route(
            origin_edge,
            destination_edge,
            self.road_states,
            self.incident_by_edge,
            is_emergency=True,
        )
        if not route_info or not route_info["edges"]:
            raise ValueError(f"No valid route found from {origin_edge} to {destination_edge}")

        mission_id = f"em_{uuid.uuid4().hex[:8]}"
        veh_id = f"em_{vehicle_type}_{uuid.uuid4().hex[:5]}"
        route_id = f"route_{mission_id}"
        edges = route_info["edges"]

        # Inject emergency vehicle directly into live SUMO simulation
        conn.route.add(route_id, edges)
        conn.vehicle.add(
            vehID=veh_id,
            routeID=route_id,
            typeID=vehicle_type if vehicle_type in ("ambulance", "fire_engine") else "ambulance",
            depart="now",
            departLane="best",
            departSpeed="max",
        )
        # Allow emergency vehicle priority lane-changing & speed
        try:
            conn.vehicle.setSpeedMode(veh_id, 31)
        except Exception:
            pass

        eta = round(route_info["estimated_travel_time"], 1)
        avoid_txt = " Selected route avoids an active incident." if route_info["avoids_incident"] else ""
        explanation = (
            f"{vehicle_type.replace('_', ' ').title()} dispatched via network-aware Dijkstra route "
            f"({len(edges)} segments, ETA {eta:.0f}s).{avoid_txt}"
        )

        mission = ActiveEmergencyMission(
            id=mission_id,
            simulation_id=self.simulation_id,
            vehicle_id=veh_id,
            vehicle_type=vehicle_type,
            origin_edge=origin_edge,
            destination_edge=destination_edge,
            route=edges,
            status="DISPATCHED",
            explanation=explanation,
            estimated_arrival=round(self.sim_time + eta, 1),
            dispatched_at=round(self.sim_time, 1),
            current_edge=origin_edge,
            avoids_incident=route_info["avoids_incident"],
        )
        self.emergency_missions[mission_id] = mission

        with SessionLocal() as db:
            db.add(
                EmergencyMission(
                    id=mission_id,
                    simulation_id=self.simulation_id,
                    vehicle_id=veh_id,
                    vehicle_type=vehicle_type,
                    origin_edge=origin_edge,
                    destination_edge=destination_edge,
                    route=json.dumps(edges),
                    status="DISPATCHED",
                    explanation=explanation,
                    estimated_arrival=mission.estimated_arrival,
                    dispatched_at=self.sim_time,
                )
            )
            db.commit()

        payload = self._serialize_mission(mission)
        if not self.headless_batch:
            ws_hub.broadcast_threadsafe(
                self.simulation_id, "emergency_dispatched", payload, sim_time=self.sim_time
            )
        return payload

    def _cancel_emergency(self, conn: Any, mission_id: str) -> dict[str, Any]:
        mission = self.emergency_missions.get(mission_id)
        if not mission:
            raise ValueError(f"Emergency mission not found: {mission_id}")
        mission.status = "CANCELLED"
        mission.upcoming_intersections = []
        mission.explanation = "Mission cancelled by operator; signal priority released."
        try:
            if mission.vehicle_id in conn.vehicle.getIDList():
                conn.vehicle.remove(mission.vehicle_id)
        except Exception:
            pass
        with SessionLocal() as db:
            db_m = db.get(EmergencyMission, mission_id)
            if db_m:
                db_m.status = "CANCELLED"
                db_m.explanation = mission.explanation
                db.commit()
        return self._serialize_mission(mission)

    def _collect_vehicles(self, conn: Any) -> list[dict[str, Any]]:
        import traci.constants as tc

        # SUMO sends subscribed vehicle states with each simulation step.
        fields = (tc.VAR_POSITION, tc.VAR_SPEED, tc.VAR_ANGLE, tc.VAR_ROAD_ID, tc.VAR_TYPE)
        states = conn.vehicle.getAllSubscriptionResults()
        vehicles: list[dict[str, Any]] = []
        vids = conn.vehicle.getIDList()
        for vid in vids:
            try:
                state = states.get(vid)
                if state is None:
                    conn.vehicle.subscribe(vid, fields)
                    state = conn.vehicle.getSubscriptionResults(vid)
                x, y = state[tc.VAR_POSITION]
                lon, lat = self.network.geo.xy_to_lonlat(x, y)
                speed = float(state[tc.VAR_SPEED])
                angle = float(state[tc.VAR_ANGLE])
                edge_id = state[tc.VAR_ROAD_ID]
                vtype = state[tc.VAR_TYPE]
                if vid not in self.vehicle_depart_times:
                    self.vehicle_depart_times[vid] = self.sim_time
                    try:
                        r = [e for e in conn.vehicle.getRoute(vid) if not e.startswith(":")]
                        self.vehicle_routes[vid] = r
                        self.vehicle_route_lengths[vid] = sum(
                            self.network.roads[e].length for e in r if e in self.network.roads
                        )
                    except Exception:
                        self.vehicle_routes[vid] = [edge_id] if edge_id and not edge_id.startswith(":") else []
                        self.vehicle_route_lengths[vid] = 500.0
                vroute = self.vehicle_routes.get(vid, [])
                vehicles.append(
                    {
                        "id": vid,
                        "type": vtype,
                        "lon": lon,
                        "lat": lat,
                        "speed": round(speed, 2),
                        "angle": round(angle, 1),
                        "edge_id": edge_id,
                        "origin_edge": vroute[0] if vroute else edge_id,
                        "destination_edge": vroute[-1] if vroute else edge_id,
                        "route": vroute,
                    }
                )
            except Exception:
                continue
        return vehicles

    def _collect_roads(self, conn: Any, vehicles: list[dict[str, Any]]) -> None:
        # If a vehicle lookup failed, query all roads to avoid missing its traffic.
        complete = len(vehicles) == len(conn.vehicle.getIDList())
        occupied = {v["edge_id"] for v in vehicles}
        new_states: dict[str, dict[str, Any]] = {}
        for eid, meta in self.network.roads.items():
            try:
                veh_count = 0 if complete and eid not in occupied else int(conn.edge.getLastStepVehicleNumber(eid))
                if veh_count == 0:
                    # Fast path: skip 4 extra TraCI socket calls for empty edges (~80% fewer IPC calls!)
                    mean_speed, occupancy, queue_count, wait_time = meta.speed_limit, 0.0, 0, 0.0
                else:
                    mean_speed = float(conn.edge.getLastStepMeanSpeed(eid))
                    occupancy = float(conn.edge.getLastStepOccupancy(eid))
                    queue_count = int(conn.edge.getLastStepHaltingNumber(eid))
                    wait_time = float(conn.edge.getWaitingTime(eid))
            except Exception:
                veh_count, mean_speed, occupancy, queue_count, wait_time = 0, meta.speed_limit, 0.0, 0, 0.0

            # If empty, treat mean speed as free-flow speed
            if veh_count == 0:
                mean_speed = meta.speed_limit
            density = veh_count / max(meta.length / 1000.0, 0.05)

            prev_count = self.prev_veh_counts.get(eid, veh_count)
            inflow = max(0, veh_count - prev_count)
            outflow = max(0, prev_count - veh_count)
            prev_queue = self.prev_queues.get(eid, queue_count)

            cong_score = compute_congestion_score(
                occupancy=occupancy,
                mean_speed=mean_speed,
                speed_limit=meta.speed_limit,
                queue_count=queue_count,
                capacity=meta.capacity,
            )
            status = classify_congestion(cong_score)

            prev_pred = self.road_states.get(eid, {}).get("predicted_congestion", cong_score)
            new_states[eid] = {
                "edge_id": eid,
                "name": meta.name,
                "from_junction": meta.from_junction,
                "to_junction": meta.to_junction,
                "length": meta.length,
                "lane_count": meta.lane_count,
                "speed_limit": meta.speed_limit,
                "capacity": meta.capacity,
                "is_arterial": meta.is_arterial,
                "is_bottleneck": meta.is_bottleneck,
                "vehicle_count": veh_count,
                "mean_speed": round(mean_speed, 2),
                "occupancy": round(occupancy, 4),
                "queue_count": queue_count,
                "prev_queue": prev_queue,
                "inflow": inflow,
                "outflow": outflow,
                "waiting_time": round(wait_time, 1),
                "density": round(density, 2),
                "congestion_score": cong_score,
                "predicted_congestion": prev_pred,
                "status": status,
                "has_incident": eid in self.incident_by_edge,
            }
            self.prev_queues[eid] = queue_count
            self.prev_veh_counts[eid] = veh_count
        self.road_states = new_states

    def _collect_signals(self, conn: Any) -> None:
        states: dict[str, dict[str, Any]] = {}
        for tls_id, prog in self.tls_registry.programs.items():
            try:
                phase_idx = int(conn.trafficlight.getPhase(tls_id))
                state_str = str(conn.trafficlight.getRedYellowGreenState(tls_id))
                next_switch = float(conn.trafficlight.getNextSwitch(tls_id))
            except Exception:
                continue

            prev_p = self._tls_last_phase.get(tls_id)
            if prev_p is None or prev_p != phase_idx:
                self._tls_phase_start[tls_id] = self.sim_time
                self._tls_last_phase[tls_id] = phase_idx

            elapsed = max(0.0, self.sim_time - self._tls_phase_start.get(tls_id, self.sim_time))
            direction = self.tls_registry.describe_phase(tls_id, phase_idx)
            phase_obj = prog.phases[phase_idx] if 0 <= phase_idx < len(prog.phases) else None
            phase_type = "GREEN" if (phase_obj and phase_obj.is_green) else (
                "YELLOW" if (phase_obj and phase_obj.is_yellow) else "ALL_RED"
            )

            states[tls_id] = {
                "tls_id": tls_id,
                "phase": phase_idx,
                "state": state_str,
                "phase_type": phase_type,
                "direction": direction,
                "elapsed": round(elapsed, 1),
                "time_to_switch": round(max(0.0, next_switch - self.sim_time), 1),
                "emergency_priority": False,
                "recommendation": "",
            }
        self.signal_states = states

    def _track_arrivals(self, conn: Any) -> None:
        try:
            arrived = conn.simulation.getArrivedIDList()
        except Exception:
            return
        for vid in arrived:
            self.completed_count += 1
            depart = self.vehicle_depart_times.pop(vid, None)
            rlen = self.vehicle_route_lengths.pop(vid, 500.0)
            self.vehicle_routes.pop(vid, None)
            if depart is not None:
                actual_tt = max(0.0, self.sim_time - depart)
                free_flow_tt = max(1.0, rlen / 13.0)
                delay = max(0.0, actual_tt - free_flow_tt)
                self.completed_delays.append(delay)

    def _update_emergency_missions(self, conn: Any) -> None:
        active_vids = set(conn.vehicle.getIDList())
        arrived_vids = set(conn.simulation.getArrivedIDList())

        for mission in self.emergency_missions.values():
            if mission.status in ("COMPLETED", "CANCELLED", "FAILED"):
                continue

            if mission.vehicle_id in arrived_vids:
                mission.status = "COMPLETED"
                mission.completed_at = round(self.sim_time, 1)
                mission.actual_travel_time = round(
                    self.sim_time - (mission.dispatched_at or self.sim_time), 1
                )
                mission.upcoming_intersections = []
                mission.explanation = (
                    f"Emergency mission completed in {mission.actual_travel_time:.1f}s. "
                    f"Signal priority released; normal operation restored."
                )
                self.emergency_travel_times.append(mission.actual_travel_time)
                with SessionLocal() as db:
                    db_m = db.get(EmergencyMission, mission.id)
                    if db_m:
                        db_m.status = "COMPLETED"
                        db_m.completed_at = self.sim_time
                        db_m.actual_travel_time = mission.actual_travel_time
                        db_m.explanation = mission.explanation
                        db.commit()
                if not self.headless_batch:
                    ws_hub.broadcast_threadsafe(
                        self.simulation_id,
                        "emergency_completed",
                        self._serialize_mission(mission),
                        sim_time=self.sim_time,
                    )
            elif mission.vehicle_id in active_vids:
                try:
                    edge = conn.vehicle.getRoadID(mission.vehicle_id)
                    if edge and not edge.startswith(":"):
                        mission.current_edge = edge
                except Exception:
                    pass
                if mission.status == "DISPATCHED":
                    mission.status = "EN_ROUTE"

    def _run_predictions(self) -> None:
        edges = list(self.road_states.keys())
        if not edges:
            return
        feature_rows: list[dict[str, float]] = []
        demand_ratio = min(1.5, self.vehicle_demand / 120.0)
        for eid in edges:
            rs = self.road_states[eid]
            neighbors = self.network.get_neighbor_edges(eid)
            n_cong = (
                sum(self.road_states[n]["congestion_score"] for n in neighbors if n in self.road_states)
                / max(1, len([n for n in neighbors if n in self.road_states]))
            )
            feature_rows.append(
                {
                    "vehicle_count": float(rs["vehicle_count"]),
                    "mean_speed": float(rs["mean_speed"]),
                    "occupancy": float(rs["occupancy"]),
                    "queue_count": float(rs["queue_count"]),
                    "prev_queue": float(rs["prev_queue"]),
                    "inflow": float(rs["inflow"]),
                    "outflow": float(rs["outflow"]),
                    "neighbor_congestion": float(n_cong),
                    "demand_ratio": demand_ratio,
                    "capacity": float(rs["capacity"]),
                }
            )
        preds = self.predictor.predict_batch(feature_rows)
        for eid, pred in zip(edges, preds):
            self.road_states[eid]["predicted_congestion"] = pred

    def _run_signal_control(self, conn: Any) -> None:
        # Emergency green corridor priority works whenever an emergency mission is active
        em_requests = self.emergency_coord.compute_priority_requests(
            list(self.emergency_missions.values())
        )
        for tls_id in em_requests:
            if tls_id in self.signal_states:
                self.signal_states[tls_id]["emergency_priority"] = True

        # In fixed mode, keep SUMO's native fixed-time signal program untouched
        if self.control_mode != "optimized" and not em_requests:
            return

        # Evaluate signals at configured decision interval (or immediately for emergency requests)
        interval = max(1, self.signal_optimizer.decision_interval)
        run_adaptive = (int(self.sim_time) % interval == 0)

        for tls_id, sig in self.signal_states.items():
            has_em = tls_id in em_requests
            if not run_adaptive and not has_em:
                continue
            if self.control_mode != "optimized" and not has_em:
                continue

            action = self.signal_optimizer.evaluate_tls(
                tls_id=tls_id,
                current_phase=sig["phase"],
                phase_elapsed=sig["elapsed"],
                sim_time=self.sim_time,
                road_states=self.road_states,
                emergency_requests=em_requests,
            )
            if not action:
                continue

            sig["recommendation"] = action["reason"]
            try:
                if action["next_phase"] != sig["phase"]:
                    conn.trafficlight.setPhase(tls_id, action["next_phase"])
                    conn.trafficlight.setPhaseDuration(tls_id, action["duration"])
                else:
                    conn.trafficlight.setPhaseDuration(tls_id, action["duration"])
            except Exception as exc:
                logger.debug("TLS command skipped for %s: %s", tls_id, exc)
                continue

            if action.get("is_decision"):
                dec = {
                    "tls_id": tls_id,
                    "sim_time": round(self.sim_time, 1),
                    "previous_phase": action["previous_phase"],
                    "selected_phase": action["selected_green_phase"],
                    "green_duration": round(action["duration"], 1),
                    "decision_reason": action["reason"],
                    "emergency_priority": bool(action["emergency_priority"]),
                }
                self.recent_decisions.insert(0, dec)
                self.recent_decisions = self.recent_decisions[:60]

                with SessionLocal() as db:
                    db.add(
                        SignalDecision(
                            simulation_id=self.simulation_id,
                            tls_id=tls_id,
                            simulation_time=self.sim_time,
                            previous_phase=dec["previous_phase"],
                            selected_phase=dec["selected_phase"],
                            green_duration=dec["green_duration"],
                            decision_reason=dec["decision_reason"],
                            emergency_priority=dec["emergency_priority"],
                            approach_scores_json=json.dumps(action.get("approach_scores", {})),
                        )
                    )
                    db.commit()

    def _compute_metrics(self, vehicles: list[dict[str, Any]]) -> dict[str, Any]:
        active_count = len(vehicles)
        avg_speed = sum(v["speed"] for v in vehicles) / active_count if active_count else 0.0
        total_queue = sum(int(r["queue_count"]) for r in self.road_states.values())

        # Weighted congestion index across roads (weighted by capacity)
        cap_sum = sum(int(r["capacity"]) for r in self.road_states.values()) or 1
        cong_index = sum(
            float(r["congestion_score"]) * int(r["capacity"]) for r in self.road_states.values()
        ) / cap_sum

        congested_roads = sum(
            1 for r in self.road_states.values() if r["status"] == "CONGESTED"
        )
        spillover_idx = compute_spillover_index(list(self.road_states.values()))
        avg_delay = (
            sum(self.completed_delays) / len(self.completed_delays)
            if self.completed_delays
            else (total_queue * 1.2)
        )
        em_tt = (
            sum(self.emergency_travel_times) / len(self.emergency_travel_times)
            if self.emergency_travel_times
            else None
        )

        metrics = {
            "sim_time": round(self.sim_time, 1),
            "active_vehicles": active_count,
            "average_speed": round(avg_speed, 2),
            "average_delay": round(avg_delay, 2),
            "total_queue": total_queue,
            "throughput": self.completed_count,
            "congestion_index": round(cong_index, 4),
            "congested_roads": congested_roads,
            "spillover_index": round(spillover_idx, 4),
            "active_incidents": len(self.active_incidents),
            "active_emergencies": sum(
                1 for m in self.emergency_missions.values()
                if m.status in ("DISPATCHED", "EN_ROUTE", "PRIORITY_ACTIVE")
            ),
            "emergency_travel_time": round(em_tt, 1) if em_tt is not None else None,
            "prediction_mode": self.predictor.mode,
        }
        return metrics

    def _serialize_mission(self, m: ActiveEmergencyMission) -> dict[str, Any]:
        return {
            "id": m.id,
            "simulation_id": m.simulation_id,
            "vehicle_id": m.vehicle_id,
            "vehicle_type": m.vehicle_type,
            "origin_edge": m.origin_edge,
            "destination_edge": m.destination_edge,
            "route": m.route,
            "route_coords": self.network.route_to_coords(m.route),
            "status": m.status,
            "explanation": m.explanation,
            "estimated_arrival": m.estimated_arrival,
            "actual_travel_time": m.actual_travel_time,
            "dispatched_at": m.dispatched_at,
            "completed_at": m.completed_at,
            "current_edge": m.current_edge,
            "upcoming_intersections": m.upcoming_intersections,
        }

    def _build_snapshot(
        self, vehicles: list[dict[str, Any]], metrics: dict[str, Any]
    ) -> dict[str, Any]:
        return {
            "simulation_id": self.simulation_id,
            "scenario_id": self.scenario_id,
            "control_mode": self.control_mode,
            "status": self.status,
            "sim_time": round(self.sim_time, 1),
            "vehicles": vehicles,
            "roads": list(self.road_states.values()),
            "signals": list(self.signal_states.values()),
            "incidents": list(self.active_incidents.values()),
            "emergency_missions": [
                self._serialize_mission(m) for m in self.emergency_missions.values()
            ],
            "metrics": metrics,
            "recent_decisions": self.recent_decisions[:12],
            "recent_anomalies": self.recent_anomalies[:8],
            "prediction_status": self.predictor.get_status(),
            "data_source": "SUMO_TRACI_LIVE",
        }

    def _persist_periodic(self, metrics: dict[str, Any]) -> None:
        self.metric_history.append(metrics)
        try:
            with SessionLocal() as db:
                db.add(
                    MetricSnapshot(
                        simulation_id=self.simulation_id,
                        simulation_time=self.sim_time,
                        active_vehicles=metrics["active_vehicles"],
                        average_speed=metrics["average_speed"],
                        average_delay=metrics["average_delay"],
                        total_queue=metrics["total_queue"],
                        throughput=metrics["throughput"],
                        congestion_index=metrics["congestion_index"],
                        spillover_index=metrics["spillover_index"],
                        emergency_travel_time=metrics["emergency_travel_time"],
                    )
                )
                samples = [
                    TrafficSample(
                        simulation_id=self.simulation_id,
                        edge_id=r["edge_id"],
                        simulation_time=self.sim_time,
                        vehicle_count=r["vehicle_count"],
                        mean_speed=r["mean_speed"],
                        occupancy=r["occupancy"],
                        queue_count=r["queue_count"],
                        density=r["density"],
                        congestion_score=r["congestion_score"],
                        predicted_congestion=r["predicted_congestion"],
                    )
                    for r in self.road_states.values()
                    if r["vehicle_count"] > 0 or r["congestion_score"] > 0.05
                ]
                if samples:
                    db.bulk_save_objects(samples)
                sim = db.get(Simulation, self.simulation_id)
                if sim:
                    sim.simulation_time = self.sim_time
                db.commit()
        except Exception as exc:
            logger.debug("Periodic DB persist error: %s", exc)

    def _persist_final_metrics(self) -> None:
        try:
            with SessionLocal() as db:
                sim = db.get(Simulation, self.simulation_id)
                if sim:
                    sim.simulation_time = self.sim_time
                    sim.ended_at = datetime.now(timezone.utc)
                    db.commit()
        except Exception:
            pass

    def _set_status(self, status: str, error: str | None = None) -> None:
        self.status = status
        payload: dict[str, Any] = {"status": status, "sim_time": round(self.sim_time, 1)}
        if error:
            payload["error"] = error
        self.on_status(payload)
        if not self.headless_batch:
            ws_hub.broadcast_threadsafe(
                self.simulation_id, "simulation_status", payload, sim_time=self.sim_time
            )

    def _update_db_status(self, status: str, started: bool = False, ended: bool = False) -> None:
        try:
            with SessionLocal() as db:
                sim = db.get(Simulation, self.simulation_id)
                if sim:
                    sim.status = status
                    sim.simulation_time = self.sim_time
                    if started and sim.started_at is None:
                        sim.started_at = datetime.now(timezone.utc)
                    if ended:
                        sim.ended_at = datetime.now(timezone.utc)
                    db.commit()
        except Exception as exc:
            logger.debug("DB status update error: %s", exc)
