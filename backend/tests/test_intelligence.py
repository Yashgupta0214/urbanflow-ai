"""Unit tests for UrbanFlow AI intelligence modules."""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.intelligence.congestion import classify_congestion, compute_congestion_score
from app.intelligence.prediction import CongestionPredictor
from app.intelligence.route_optimizer import RouteOptimizer
from app.intelligence.signal_optimizer import SignalOptimizer
from app.intelligence.spillover import compute_spillover_index, compute_spillover_penalty
from app.simulation.network_graph import NetworkData
from app.simulation.tls_registry import TlsRegistry


def test_congestion_score_and_classification():
    free = compute_congestion_score(occupancy=0.05, mean_speed=13.5, speed_limit=13.89, queue_count=0, capacity=40)
    assert 0.0 <= free < 0.35
    assert classify_congestion(free) == "FREE_FLOW"

    jammed = compute_congestion_score(occupancy=0.95, mean_speed=0.5, speed_limit=13.89, queue_count=35, capacity=40)
    assert 0.65 <= jammed <= 1.0
    assert classify_congestion(jammed) == "CONGESTED"


def test_prediction_fallback_or_ml():
    pred = CongestionPredictor(model_path="nonexistent_model_file.pkl")
    assert pred.mode == "heuristic_fallback"
    out = pred.predict_batch(
        [
            {
                "vehicle_count": 20,
                "mean_speed": 4.0,
                "occupancy": 0.6,
                "queue_count": 10,
                "prev_queue": 5,
                "inflow": 4,
                "outflow": 1,
                "neighbor_congestion": 0.5,
                "demand_ratio": 1.0,
                "capacity": 30,
            }
        ]
    )
    assert len(out) == 1
    assert 0.0 <= out[0] <= 1.0


def test_spillover_calculations():
    assert compute_spillover_penalty(0.5, threshold=0.85) == 0.0
    assert compute_spillover_penalty(0.95, threshold=0.85) > 0.0
    idx = compute_spillover_index(
        [
            {"capacity": 20, "vehicle_count": 2, "occupancy": 0.1},
            {"capacity": 20, "vehicle_count": 19, "occupancy": 0.9},
        ]
    )
    assert 0.0 < idx <= 1.0


def test_network_aware_routing_avoids_closure():
    net = NetworkData()
    opt = RouteOptimizer(net.graph)
    base = opt.find_edge_route("west_in_1", "east_out_1", {}, {}, is_emergency=True)
    assert base is not None
    assert "A1B1" in base["edges"] or "B1C1" in base["edges"]

    incidents = {"A1B1": {"incident_type": "FULL_ROAD_CLOSURE"}}
    detour = opt.find_edge_route("west_in_1", "east_out_1", {}, incidents, is_emergency=True)
    assert detour is not None
    assert "A1B1" not in detour["edges"]
    assert detour["avoids_incident"] is True


def test_signal_optimizer_uses_valid_sumo_phases():
    reg = TlsRegistry()
    assert len(reg.programs) == 9
    opt = SignalOptimizer(reg, min_green=10, max_green=45)
    prog = reg.get("A1")
    assert prog is not None
    valid_indices = {p.index for p in prog.phases}

    action = opt.evaluate_tls(
        tls_id="A1",
        current_phase=prog.green_phases[0].index,
        phase_elapsed=20.0,
        sim_time=25.0,
        road_states={
            eid: {"capacity": 20, "queue_count": 15, "waiting_time": 40.0, "predicted_congestion": 0.8, "occupancy": 0.7}
            for eid in prog.green_phases[-1].green_incoming_edges
        },
        emergency_requests={},
    )
    if action is not None:
        assert action["next_phase"] in valid_indices
        assert action["selected_green_phase"] in valid_indices
