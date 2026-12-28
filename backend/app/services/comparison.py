"""Sequential Fixed-Time vs AI-Optimized SUMO comparison runner.

Executes TWO real SUMO simulations back-to-back with identical network, demand,
route assignments, and random seed:
  - Run A: control_mode='fixed'
  - Run B: control_mode='optimized'

All performance improvements are calculated strictly from actual measured metrics.
Zero hardcoded or fabricated percentages.
"""

from __future__ import annotations

import json
import logging
import queue
import threading
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select

from app.database.db import SessionLocal
from app.database.models import ComparisonGroup, MetricSnapshot, Simulation
from app.simulation.manager import SimulationManager
from app.simulation.worker import SimulationWorker

logger = logging.getLogger(__name__)


def _pct_improvement(baseline: float | None, optimized: float | None, lower_is_better: bool) -> float | None:
    if baseline is None or optimized is None or baseline == 0:
        return None
    if lower_is_better:
        return round(((baseline - optimized) / abs(baseline)) * 100.0, 2)
    return round(((optimized - baseline) / abs(baseline)) * 100.0, 2)


def _aggregate_metrics(snapshots: list[MetricSnapshot]) -> dict[str, Any]:
    if not snapshots:
        return {
            "average_speed": 0.0,
            "average_delay": 0.0,
            "total_queue": 0.0,
            "throughput": 0,
            "congestion_index": 0.0,
            "spillover_index": 0.0,
            "emergency_travel_time": None,
            "sample_count": 0,
        }
    n = len(snapshots)
    em_vals = [s.emergency_travel_time for s in snapshots if s.emergency_travel_time is not None]
    return {
        "average_speed": round(sum(s.average_speed for s in snapshots) / n, 2),
        "average_delay": round(sum(s.average_delay for s in snapshots) / n, 2),
        "total_queue": round(sum(s.total_queue for s in snapshots) / n, 2),
        "throughput": max(s.throughput for s in snapshots),
        "congestion_index": round(sum(s.congestion_index for s in snapshots) / n, 4),
        "spillover_index": round(sum(s.spillover_index for s in snapshots) / n, 4),
        "emergency_travel_time": round(sum(em_vals) / len(em_vals), 1) if em_vals else None,
        "sample_count": n,
    }


def _run_batch_simulation(
    manager: SimulationManager,
    sim_id: str,
    scenario_id: str,
    control_mode: str,
    random_seed: int,
    vehicle_demand: int,
    duration: int,
) -> list[dict[str, Any]]:
    cmd_q: queue.Queue = queue.Queue()
    worker = SimulationWorker(
        simulation_id=sim_id,
        scenario_id=scenario_id,
        control_mode=control_mode,
        random_seed=random_seed,
        vehicle_demand=vehicle_demand,
        duration=duration,
        speed_multiplier=10.0,
        network=manager.network,
        tls_registry=manager.tls_registry,
        predictor=manager.predictor,
        command_queue=cmd_q,
        on_snapshot=lambda _snap: None,
        on_status=lambda _st: None,
        headless_batch=True,
    )
    worker.run()
    return worker.metric_history


def start_comparison(
    manager: SimulationManager,
    name: str | None,
    scenario_id: str,
    random_seed: int,
    vehicle_demand: int,
    duration: int,
) -> dict[str, Any]:
    comp_id = f"cmp_{uuid.uuid4().hex[:8]}"
    display_name = name or f"{scenario_id.replace('_', ' ').title()} Fixed vs AI"

    # Insert ComparisonGroup FIRST so SQLite PRAGMA foreign_keys=ON succeeds
    with SessionLocal() as db:
        group = ComparisonGroup(
            id=comp_id,
            name=display_name,
            scenario_id=scenario_id,
            random_seed=random_seed,
            duration=duration,
            vehicle_demand=vehicle_demand,
            status="RUNNING",
        )
        db.add(group)
        db.commit()

    base_sim = manager.create_simulation(
        name=f"{display_name} [Fixed Baseline]",
        scenario_id=scenario_id,
        control_mode="fixed",
        random_seed=random_seed,
        vehicle_demand=vehicle_demand,
        duration=duration,
        comparison_group_id=comp_id,
    )
    opt_sim = manager.create_simulation(
        name=f"{display_name} [AI Optimized]",
        scenario_id=scenario_id,
        control_mode="optimized",
        random_seed=random_seed,
        vehicle_demand=vehicle_demand,
        duration=duration,
        comparison_group_id=comp_id,
    )

    with SessionLocal() as db:
        grp = db.get(ComparisonGroup, comp_id)
        if grp:
            grp.baseline_simulation_id = base_sim["id"]
            grp.optimized_simulation_id = opt_sim["id"]
            db.commit()

    def _runner() -> None:
        try:
            logger.info("Comparison %s: running FIXED baseline...", comp_id)
            _run_batch_simulation(
                manager, base_sim["id"], scenario_id, "fixed", random_seed, vehicle_demand, duration
            )
            logger.info("Comparison %s: running AI OPTIMIZED...", comp_id)
            _run_batch_simulation(
                manager, opt_sim["id"], scenario_id, "optimized", random_seed, vehicle_demand, duration
            )

            with SessionLocal() as db:
                base_snaps = db.scalars(
                    select(MetricSnapshot)
                    .where(MetricSnapshot.simulation_id == base_sim["id"])
                    .order_by(MetricSnapshot.simulation_time)
                ).all()
                opt_snaps = db.scalars(
                    select(MetricSnapshot)
                    .where(MetricSnapshot.simulation_id == opt_sim["id"])
                    .order_by(MetricSnapshot.simulation_time)
                ).all()

                base_agg = _aggregate_metrics(list(base_snaps))
                opt_agg = _aggregate_metrics(list(opt_snaps))

                results = {
                    "baseline": base_agg,
                    "optimized": opt_agg,
                    "improvements_pct": {
                        "average_delay": _pct_improvement(base_agg["average_delay"], opt_agg["average_delay"], True),
                        "average_speed": _pct_improvement(base_agg["average_speed"], opt_agg["average_speed"], False),
                        "total_queue": _pct_improvement(base_agg["total_queue"], opt_agg["total_queue"], True),
                        "throughput": _pct_improvement(base_agg["throughput"], opt_agg["throughput"], False),
                        "congestion_index": _pct_improvement(
                            base_agg["congestion_index"], opt_agg["congestion_index"], True
                        ),
                        "spillover_index": _pct_improvement(
                            base_agg["spillover_index"], opt_agg["spillover_index"], True
                        ),
                        "emergency_travel_time": _pct_improvement(
                            base_agg["emergency_travel_time"], opt_agg["emergency_travel_time"], True
                        ),
                    },
                    "series": {
                        "baseline": [
                            {
                                "sim_time": s.simulation_time,
                                "average_speed": s.average_speed,
                                "average_delay": s.average_delay,
                                "total_queue": s.total_queue,
                                "congestion_index": s.congestion_index,
                                "spillover_index": s.spillover_index,
                                "throughput": s.throughput,
                            }
                            for s in base_snaps
                        ],
                        "optimized": [
                            {
                                "sim_time": s.simulation_time,
                                "average_speed": s.average_speed,
                                "average_delay": s.average_delay,
                                "total_queue": s.total_queue,
                                "congestion_index": s.congestion_index,
                                "spillover_index": s.spillover_index,
                                "throughput": s.throughput,
                            }
                            for s in opt_snaps
                        ],
                    },
                }

                grp = db.get(ComparisonGroup, comp_id)
                if grp:
                    grp.results_json = json.dumps(results)
                    grp.status = "COMPLETED"
                    grp.completed_at = datetime.now(timezone.utc)
                    db.commit()
            logger.info("Comparison %s completed successfully.", comp_id)
        except Exception as exc:
            logger.exception("Comparison %s failed: %s", comp_id, exc)
            with SessionLocal() as db:
                grp = db.get(ComparisonGroup, comp_id)
                if grp:
                    grp.status = "FAILED"
                    grp.results_json = json.dumps({"error": str(exc)})
                    db.commit()

    threading.Thread(target=_runner, name=f"comparison-{comp_id}", daemon=True).start()

    return {
        "id": comp_id,
        "name": display_name,
        "scenario_id": scenario_id,
        "random_seed": random_seed,
        "vehicle_demand": vehicle_demand,
        "duration": duration,
        "baseline_simulation_id": base_sim["id"],
        "optimized_simulation_id": opt_sim["id"],
        "status": "RUNNING",
    }


def get_comparison(comp_id: str) -> dict[str, Any] | None:
    with SessionLocal() as db:
        grp = db.get(ComparisonGroup, comp_id)
        if not grp:
            return None
        return {
            "id": grp.id,
            "name": grp.name,
            "scenario_id": grp.scenario_id,
            "random_seed": grp.random_seed,
            "vehicle_demand": grp.vehicle_demand,
            "duration": grp.duration,
            "baseline_simulation_id": grp.baseline_simulation_id,
            "optimized_simulation_id": grp.optimized_simulation_id,
            "status": grp.status,
            "results": json.loads(grp.results_json) if grp.results_json else None,
            "created_at": grp.created_at,
            "completed_at": grp.completed_at,
        }


def list_comparisons() -> list[dict[str, Any]]:
    with SessionLocal() as db:
        groups = db.scalars(
            select(ComparisonGroup).order_by(ComparisonGroup.created_at.desc()).limit(20)
        ).all()
        return [
            {
                "id": g.id,
                "name": g.name,
                "scenario_id": g.scenario_id,
                "random_seed": g.random_seed,
                "vehicle_demand": g.vehicle_demand,
                "duration": g.duration,
                "status": g.status,
                "results": json.loads(g.results_json) if g.results_json else None,
                "created_at": g.created_at,
                "completed_at": g.completed_at,
            }
            for g in groups
        ]
