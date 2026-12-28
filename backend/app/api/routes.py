"""FastAPI REST API routes under /api/v1."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database.db import get_db
from app.database.models import (
    EmergencyMission,
    Incident,
    MetricSnapshot,
    SignalDecision,
    Simulation,
    TrafficSample,
)
from app.schemas.schemas import (
    ComparisonCreateRequest,
    EmergencyDispatchRequest,
    IncidentCreateRequest,
    OptimizationToggleRequest,
    SettingsUpdateRequest,
    SimulationControlRequest,
    SimulationCreate,
)
from app.services.comparison import get_comparison, list_comparisons, start_comparison
from app.services.scenarios import get_scenario, load_scenarios
from app.simulation.manager import sim_manager

router = APIRouter(prefix="/api/v1")


# ---------------------------------------------------------------------------
# Health / System
# ---------------------------------------------------------------------------
@router.get("/health")
def health() -> dict[str, Any]:
    ok, info = sim_manager.sumo_status()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "sumo_available": ok,
        "sumo_info": info,
        "active_simulation_id": sim_manager.active_simulation_id,
        "prediction_status": sim_manager.predictor.get_status(),
    }


@router.get("/settings")
def get_runtime_settings() -> dict[str, Any]:
    return {
        "default_vehicles": settings.DEFAULT_VEHICLES,
        "max_vehicles": settings.MAX_VEHICLES,
        "sumo_step_length": settings.SUMO_STEP_LENGTH,
        "forecast_horizon": settings.FORECAST_HORIZON,
        "optimization_interval": settings.SIGNAL_DECISION_INTERVAL,
        "congestion_moderate_threshold": settings.CONGESTION_MODERATE_THRESHOLD,
        "congestion_high_threshold": settings.CONGESTION_HIGH_THRESHOLD,
        "signal_min_green": settings.SIGNAL_MIN_GREEN,
        "signal_max_green": settings.SIGNAL_MAX_GREEN,
        "websocket_update_hz": settings.SIMULATION_UPDATE_HZ,
        "prediction_status": sim_manager.predictor.get_status(),
        "simulation_only": True,
    }


@router.post("/settings")
def update_runtime_settings(payload: SettingsUpdateRequest) -> dict[str, Any]:
    if payload.default_vehicles is not None:
        settings.DEFAULT_VEHICLES = payload.default_vehicles
    if payload.forecast_horizon is not None:
        settings.FORECAST_HORIZON = payload.forecast_horizon
    if payload.optimization_interval is not None:
        settings.SIGNAL_DECISION_INTERVAL = payload.optimization_interval
    if payload.congestion_moderate_threshold is not None:
        settings.CONGESTION_MODERATE_THRESHOLD = payload.congestion_moderate_threshold
    if payload.congestion_high_threshold is not None:
        settings.CONGESTION_HIGH_THRESHOLD = payload.congestion_high_threshold
    if payload.signal_min_green is not None:
        settings.SIGNAL_MIN_GREEN = payload.signal_min_green
    if payload.signal_max_green is not None:
        settings.SIGNAL_MAX_GREEN = max(settings.SIGNAL_MIN_GREEN + 5, payload.signal_max_green)
    if payload.websocket_update_hz is not None:
        settings.SIMULATION_UPDATE_HZ = payload.websocket_update_hz

    # Propagate signal settings to active simulation if running
    active_id = sim_manager.active_simulation_id
    if active_id:
        worker = sim_manager.get_worker_if_active(active_id)
        if worker:
            try:
                sim_manager.send_command(
                    active_id,
                    "set_optimization",
                    {
                        "control_mode": worker.control_mode,
                        "min_green": settings.SIGNAL_MIN_GREEN,
                        "max_green": settings.SIGNAL_MAX_GREEN,
                        "decision_interval": settings.SIGNAL_DECISION_INTERVAL,
                    },
                )
            except Exception:
                pass
    return get_runtime_settings()


# ---------------------------------------------------------------------------
# Simulations
# ---------------------------------------------------------------------------
@router.post("/simulations", status_code=201)
def create_simulation(payload: SimulationCreate, start: bool = False) -> dict[str, Any]:
    ok, info = sim_manager.sumo_status()
    if not ok:
        raise HTTPException(
            status_code=503,
            detail=f"SUMO is unavailable: {info}. Install eclipse-sumo or set SUMO_HOME.",
        )
    sc = get_scenario(payload.scenario_id)
    if sc is None:
        raise HTTPException(status_code=404, detail=f"Scenario not found: {payload.scenario_id}")
    created = sim_manager.create_simulation(
        name=payload.name,
        scenario_id=payload.scenario_id,
        control_mode=payload.control_mode,
        random_seed=payload.random_seed,
        vehicle_demand=payload.vehicle_demand,
        duration=payload.duration,
        speed_multiplier=payload.speed_multiplier,
    )
    if start:
        created.update(start_simulation(created['id']))
    return created


@router.get("/simulations")
def list_simulations(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    sims = db.scalars(select(Simulation).order_by(Simulation.created_at.desc()).limit(30)).all()
    return [sim_manager._sim_to_dict(s) for s in sims]


@router.get("/simulations/{sim_id}")
def get_simulation(sim_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    sim = db.get(Simulation, sim_id)
    if not sim:
        raise HTTPException(status_code=404, detail=f"Simulation not found: {sim_id}")
    return sim_manager._sim_to_dict(sim)


@router.post("/simulations/{sim_id}/start")
def start_simulation(sim_id: str) -> dict[str, Any]:
    try:
        return sim_manager.start_simulation(sim_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/simulations/{sim_id}/pause")
def pause_simulation(sim_id: str) -> dict[str, Any]:
    try:
        return sim_manager.send_command(sim_id, "pause")
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/simulations/{sim_id}/resume")
def resume_simulation(sim_id: str) -> dict[str, Any]:
    try:
        return sim_manager.send_command(sim_id, "resume")
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/simulations/{sim_id}/speed")
def set_simulation_speed(sim_id: str, payload: SimulationControlRequest) -> dict[str, Any]:
    if payload.speed_multiplier is None:
        raise HTTPException(status_code=400, detail="speed_multiplier is required")
    try:
        return sim_manager.send_command(
            sim_id, "set_speed", {"speed_multiplier": payload.speed_multiplier}
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))


@router.post("/simulations/{sim_id}/reset")
def reset_simulation(sim_id: str) -> dict[str, Any]:
    try:
        return sim_manager.reset_simulation(sim_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@router.post("/simulations/{sim_id}/stop")
def stop_simulation(sim_id: str) -> dict[str, Any]:
    return sim_manager.stop_simulation(sim_id)


@router.get("/simulations/{sim_id}/snapshot")
def get_snapshot(sim_id: str) -> dict[str, Any]:
    snap = sim_manager.get_snapshot(sim_id)
    if not snap:
        raise HTTPException(status_code=404, detail="No live snapshot available for this simulation yet.")
    return snap


@router.get("/simulations/{sim_id}/metrics")
def get_metrics(sim_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = db.scalars(
        select(MetricSnapshot)
        .where(MetricSnapshot.simulation_id == sim_id)
        .order_by(MetricSnapshot.simulation_time)
    ).all()
    snap = sim_manager.get_snapshot(sim_id)
    return {
        "simulation_id": sim_id,
        "latest": snap["metrics"] if snap else None,
        "history": [
            {
                "sim_time": r.simulation_time,
                "active_vehicles": r.active_vehicles,
                "average_speed": r.average_speed,
                "average_delay": r.average_delay,
                "total_queue": r.total_queue,
                "throughput": r.throughput,
                "congestion_index": r.congestion_index,
                "spillover_index": r.spillover_index,
                "emergency_travel_time": r.emergency_travel_time,
            }
            for r in rows
        ],
    }


# ---------------------------------------------------------------------------
# Network
# ---------------------------------------------------------------------------
@router.get("/network/geojson")
def get_network_geojson() -> dict[str, Any]:
    data_dir = Path(settings.FRONTEND_DATA_DIR)
    roads_path = data_dir / "roads.geojson"
    inters_path = data_dir / "intersections.geojson"
    if not roads_path.exists() or not inters_path.exists():
        raise HTTPException(status_code=404, detail="GeoJSON files not generated. Run scripts/export_geojson.py.")
    return {
        "roads": json.loads(roads_path.read_text(encoding="utf-8")),
        "intersections": json.loads(inters_path.read_text(encoding="utf-8")),
    }


@router.get("/network/roads")
def list_roads() -> list[dict[str, Any]]:
    return [
        {
            "edge_id": r.edge_id,
            "name": r.name,
            "from_junction": r.from_junction,
            "to_junction": r.to_junction,
            "length": r.length,
            "lane_count": r.lane_count,
            "speed_limit": r.speed_limit,
            "capacity": r.capacity,
            "is_arterial": r.is_arterial,
            "is_bottleneck": r.is_bottleneck,
            "is_entry": r.edge_id in sim_manager.network.entry_edges,
            "is_exit": r.edge_id in sim_manager.network.exit_edges,
        }
        for r in sorted(sim_manager.network.roads.values(), key=lambda x: x.edge_id)
    ]


@router.get("/network/roads/{edge_id}")
def get_road(edge_id: str) -> dict[str, Any]:
    r = sim_manager.network.roads.get(edge_id)
    if not r:
        raise HTTPException(status_code=404, detail=f"Road edge not found: {edge_id}")
    return {
        "edge_id": r.edge_id,
        "name": r.name,
        "from_junction": r.from_junction,
        "to_junction": r.to_junction,
        "length": r.length,
        "lane_count": r.lane_count,
        "speed_limit": r.speed_limit,
        "capacity": r.capacity,
        "is_arterial": r.is_arterial,
        "is_bottleneck": r.is_bottleneck,
        "coords": r.coords,
    }


@router.get("/network/intersections")
def list_intersections() -> list[dict[str, Any]]:
    return sorted(sim_manager.network.intersections.values(), key=lambda x: x["junction_id"])


@router.get("/network/signals")
def list_signals() -> list[dict[str, Any]]:
    return sim_manager.tls_registry.to_summary_list()


# ---------------------------------------------------------------------------
# Optimization, Decisions, Predictions, Routes
# ---------------------------------------------------------------------------
@router.post("/simulations/{sim_id}/optimization")
def set_optimization(sim_id: str, payload: OptimizationToggleRequest) -> dict[str, Any]:
    try:
        return sim_manager.send_command(sim_id, "set_optimization", payload.model_dump())
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/simulations/{sim_id}/decisions")
def get_signal_decisions(
    sim_id: str, limit: int = Query(default=40, ge=1, le=200), db: Session = Depends(get_db)
) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(SignalDecision)
        .where(SignalDecision.simulation_id == sim_id)
        .order_by(SignalDecision.simulation_time.desc())
        .limit(limit)
    ).all()
    return [
        {
            "id": r.id,
            "tls_id": r.tls_id,
            "sim_time": r.simulation_time,
            "previous_phase": r.previous_phase,
            "selected_phase": r.selected_phase,
            "green_duration": r.green_duration,
            "decision_reason": r.decision_reason,
            "emergency_priority": r.emergency_priority,
            "approach_scores": json.loads(r.approach_scores_json) if r.approach_scores_json else {},
        }
        for r in rows
    ]


@router.get("/simulations/{sim_id}/predictions")
def get_predictions(sim_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    snap = sim_manager.get_snapshot(sim_id)
    pred_status = sim_manager.predictor.get_status()
    if snap:
        roads = sorted(
            snap["roads"], key=lambda r: r.get("predicted_congestion", 0.0), reverse=True
        )
        return {
            "simulation_id": sim_id,
            "sim_time": snap["sim_time"],
            "prediction_status": pred_status,
            "roads": roads,
            "top_at_risk": roads[:10],
        }
    # Fallback to latest DB samples
    latest_time = db.scalar(
        select(TrafficSample.simulation_time)
        .where(TrafficSample.simulation_id == sim_id)
        .order_by(TrafficSample.simulation_time.desc())
        .limit(1)
    )
    if latest_time is None:
        return {"simulation_id": sim_id, "prediction_status": pred_status, "roads": [], "top_at_risk": []}
    samples = db.scalars(
        select(TrafficSample)
        .where(TrafficSample.simulation_id == sim_id, TrafficSample.simulation_time == latest_time)
        .order_by(TrafficSample.predicted_congestion.desc())
    ).all()
    roads = [
        {
            "edge_id": s.edge_id,
            "congestion_score": s.congestion_score,
            "predicted_congestion": s.predicted_congestion,
            "queue_count": s.queue_count,
            "mean_speed": s.mean_speed,
            "occupancy": s.occupancy,
        }
        for s in samples
    ]
    return {
        "simulation_id": sim_id,
        "sim_time": latest_time,
        "prediction_status": pred_status,
        "roads": roads,
        "top_at_risk": roads[:10],
    }


@router.get("/simulations/{sim_id}/routes")
def compute_route_preview(
    sim_id: str,
    origin_edge: str = Query(...),
    destination_edge: str = Query(...),
    is_emergency: bool = Query(default=False),
) -> dict[str, Any]:
    snap = sim_manager.get_snapshot(sim_id)
    road_states = {r["edge_id"]: r for r in snap["roads"]} if snap else {}
    inc_by_edge = {i["edge_id"]: i for i in snap["incidents"]} if snap else {}
    from app.intelligence.route_optimizer import RouteOptimizer

    opt = RouteOptimizer(sim_manager.network.graph)
    recommended = opt.find_edge_route(
        origin_edge, destination_edge, road_states, inc_by_edge, is_emergency=is_emergency
    )
    if not recommended:
        raise HTTPException(status_code=404, detail="No valid route found between the specified edges.")
    # Compare against baseline geometric shortest path (ignoring congestion & incidents)
    shortest = opt.find_edge_route(origin_edge, destination_edge, {}, {}, is_emergency=False)
    recommended["route_coords"] = sim_manager.network.route_to_coords(recommended["edges"])
    if shortest:
        shortest["route_coords"] = sim_manager.network.route_to_coords(shortest["edges"])
        recommended["shortest_edges"] = shortest["edges"]
        recommended["shortest_coords"] = shortest["route_coords"]
        recommended["same_as_shortest"] = recommended["edges"] == shortest["edges"]
        recommended["time_saved_sec"] = round(
            max(0.0, shortest["estimated_travel_time"] - recommended["estimated_travel_time"]), 1
        )
        avoided_edges = [e for e in shortest["edges"] if e not in recommended["edges"]]
        recommended["avoided_edges"] = avoided_edges
        if recommended["avoids_incident"]:
            recommended["recommendation_reason"] = (
                f"Detours around active incident by avoiding {', '.join(avoided_edges[:3])}."
            )
        elif not recommended["same_as_shortest"]:
            recommended["recommendation_reason"] = (
                f"Spillover-aware route avoids congested edges: {', '.join(avoided_edges[:3])}."
            )
        else:
            recommended["recommendation_reason"] = (
                "Shortest corridor is currently optimal with acceptable congestion."
            )
    return recommended


# ---------------------------------------------------------------------------
# Incidents
# ---------------------------------------------------------------------------
@router.post("/simulations/{sim_id}/incidents", status_code=201)
def create_incident(sim_id: str, payload: IncidentCreateRequest) -> dict[str, Any]:
    if payload.edge_id not in sim_manager.network.roads:
        raise HTTPException(status_code=400, detail=f"Invalid edge_id: {payload.edge_id}")
    try:
        return sim_manager.send_command(sim_id, "inject_incident", payload.model_dump())
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/simulations/{sim_id}/incidents")
def list_incidents(sim_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(Incident)
        .where(Incident.simulation_id == sim_id)
        .order_by(Incident.start_time.desc())
    ).all()
    snap = sim_manager.get_snapshot(sim_id)
    active_map = {i["id"]: i for i in (snap["incidents"] if snap else [])}
    return [
        {
            "id": r.id,
            "simulation_id": r.simulation_id,
            "edge_id": r.edge_id,
            "incident_type": r.incident_type,
            "severity": r.severity,
            "status": r.status,
            "start_time": r.start_time,
            "end_time": r.end_time,
            "details": r.details,
            "affected_vehicles": active_map.get(r.id, {}).get("affected_vehicles", 0),
        }
        for r in rows
    ]


@router.post("/simulations/{sim_id}/incidents/{incident_id}/resolve")
def resolve_incident(sim_id: str, incident_id: str) -> dict[str, Any]:
    try:
        return sim_manager.send_command(
            sim_id, "resolve_incident", {"incident_id": incident_id}
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


# ---------------------------------------------------------------------------
# Emergency Missions
# ---------------------------------------------------------------------------
@router.post("/simulations/{sim_id}/emergency-missions", status_code=201)
def dispatch_emergency(sim_id: str, payload: EmergencyDispatchRequest) -> dict[str, Any]:
    try:
        return sim_manager.send_command(sim_id, "dispatch_emergency", payload.model_dump())
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/simulations/{sim_id}/emergency-missions")
def list_emergency_missions(sim_id: str, db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    snap = sim_manager.get_snapshot(sim_id)
    if snap and snap.get("emergency_missions"):
        return snap["emergency_missions"]
    rows = db.scalars(
        select(EmergencyMission)
        .where(EmergencyMission.simulation_id == sim_id)
        .order_by(EmergencyMission.dispatched_at.desc())
    ).all()
    return [
        {
            "id": r.id,
            "simulation_id": r.simulation_id,
            "vehicle_id": r.vehicle_id,
            "vehicle_type": r.vehicle_type,
            "origin_edge": r.origin_edge,
            "destination_edge": r.destination_edge,
            "route": json.loads(r.route) if r.route else [],
            "route_coords": sim_manager.network.route_to_coords(json.loads(r.route) if r.route else []),
            "status": r.status,
            "explanation": r.explanation,
            "estimated_arrival": r.estimated_arrival,
            "actual_travel_time": r.actual_travel_time,
            "dispatched_at": r.dispatched_at,
            "completed_at": r.completed_at,
            "upcoming_intersections": [],
        }
        for r in rows
    ]


@router.get("/simulations/{sim_id}/emergency-missions/{mission_id}")
def get_emergency_mission(sim_id: str, mission_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    missions = list_emergency_missions(sim_id, db)
    for m in missions:
        if m["id"] == mission_id:
            return m
    raise HTTPException(status_code=404, detail=f"Emergency mission not found: {mission_id}")


@router.post("/simulations/{sim_id}/emergency-missions/{mission_id}/cancel")
def cancel_emergency_mission(sim_id: str, mission_id: str) -> dict[str, Any]:
    try:
        return sim_manager.send_command(
            sim_id, "cancel_emergency", {"mission_id": mission_id}
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


# ---------------------------------------------------------------------------
# Scenarios & Comparisons
# ---------------------------------------------------------------------------
@router.get("/scenarios")
def list_scenarios() -> list[dict[str, Any]]:
    return load_scenarios()


@router.post("/simulations/compare", status_code=202)
def create_comparison(payload: ComparisonCreateRequest) -> dict[str, Any]:
    ok, info = sim_manager.sumo_status()
    if not ok:
        raise HTTPException(status_code=503, detail=f"SUMO is unavailable: {info}")
    # Ensure no conflicting live simulation eats CPU/RAM during batch comparison
    if sim_manager.active_simulation_id is not None:
        sim_manager.stop_simulation(sim_manager.active_simulation_id)
    return start_comparison(
        sim_manager,
        name=payload.name,
        scenario_id=payload.scenario_id,
        random_seed=payload.random_seed,
        vehicle_demand=payload.vehicle_demand,
        duration=payload.duration,
    )


@router.get("/comparisons")
def get_all_comparisons() -> list[dict[str, Any]]:
    return list_comparisons()


@router.get("/comparisons/{comparison_id}")
def get_single_comparison(comparison_id: str) -> dict[str, Any]:
    res = get_comparison(comparison_id)
    if not res:
        raise HTTPException(status_code=404, detail=f"Comparison not found: {comparison_id}")
    return res
