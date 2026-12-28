"""Integration tests for FastAPI REST endpoints and live SUMO/TraCI pipeline."""

from __future__ import annotations

import sys
import time
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.main import app


def test_health_and_network_endpoints():
    with TestClient(app) as client:
        res = client.get("/api/v1/health")
        assert res.status_code == 200
        body = res.json()
        assert body["sumo_available"] is True

        roads = client.get("/api/v1/network/roads")
        assert roads.status_code == 200
        assert len(roads.json()) >= 40

        inters = client.get("/api/v1/network/intersections")
        assert inters.status_code == 200
        assert len(inters.json()) >= 9

        sigs = client.get("/api/v1/network/signals")
        assert sigs.status_code == 200
        assert len(sigs.json()) == 9

        scenarios = client.get("/api/v1/scenarios")
        assert scenarios.status_code == 200
        assert any(s["scenario_id"] == "compound_emergency" for s in scenarios.json())


def test_live_sumo_lifecycle_incident_and_emergency():
    with TestClient(app) as client:
        # Create and start a fast simulation
        create = client.post(
            "/api/v1/simulations",
            json={
                "scenario_id": "normal",
                "control_mode": "optimized",
                "random_seed": 7,
                "vehicle_demand": 70,
                "duration": 180,
                "speed_multiplier": 6.0,
            },
        )
        assert create.status_code == 201
        sim_id = create.json()["id"]

        start = client.post(f"/api/v1/simulations/{sim_id}/start")
        assert start.status_code == 200

        # Wait for SUMO to step and publish a snapshot
        snap = None
        for _ in range(25):
            time.sleep(0.5)
            r = client.get(f"/api/v1/simulations/{sim_id}/snapshot")
            if r.status_code == 200 and len(r.json().get("vehicles", [])) >= 1:
                snap = r.json()
                break
        assert snap is not None, "Expected live SUMO snapshot with moving vehicles"
        assert snap["data_source"] == "SUMO_TRACI_LIVE"

        # Inject incident
        inc = client.post(
            f"/api/v1/simulations/{sim_id}/incidents",
            json={"edge_id": "A1B1", "incident_type": "FULL_ROAD_CLOSURE", "severity": "CRITICAL", "duration": 60},
        )
        assert inc.status_code == 201
        inc_id = inc.json()["id"]

        # Dispatch ambulance (route must avoid A1B1)
        em = client.post(
            f"/api/v1/simulations/{sim_id}/emergency-missions",
            json={"vehicle_type": "ambulance", "origin_edge": "west_in_1", "destination_edge": "east_out_1"},
        )
        assert em.status_code == 201
        em_data = em.json()
        assert "A1B1" not in em_data["route"]
        assert len(em_data["route_coords"]) >= 2

        # Resolve incident
        res_inc = client.post(f"/api/v1/simulations/{sim_id}/incidents/{inc_id}/resolve")
        assert res_inc.status_code == 200
        assert res_inc.json()["status"] == "RESOLVED"

        # Stop cleanly
        stop = client.post(f"/api/v1/simulations/{sim_id}/stop")
        assert stop.status_code == 200
