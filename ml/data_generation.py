"""Generate ML training data by executing multiple real SUMO simulation runs.

Runs diverse scenarios (normal, rush_hour, accident, road_closure, varied seeds/demands)
and saves aggregated per-edge time-series observations every 5 simulation seconds.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env, find_binary  # noqa: E402

configure_sumo_env()
import traci  # noqa: E402

from app.intelligence.congestion import compute_congestion_score  # noqa: E402
from app.simulation.network_graph import NetworkData  # noqa: E402
from generate_demand import generate_routes  # noqa: E402

RUN_CONFIGS = [
    {"run_id": "normal_s1", "vehicles": 90, "seed": 11, "duration": 260, "incident": None},
    {"run_id": "rush_s2", "vehicles": 170, "seed": 22, "duration": 260, "incident": None},
    {"run_id": "accident_s3", "vehicles": 135, "seed": 33, "duration": 260, "incident": ("A1B1", "ACCIDENT")},
    {"run_id": "closure_s4", "vehicles": 135, "seed": 44, "duration": 260, "incident": ("B1C1", "FULL_ROAD_CLOSURE")},
]


def run_single(cfg: dict, network: NetworkData, sample_interval: int = 5) -> list[dict]:
    tmp_dir = ROOT / "simulation" / "tmp"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    route_file = tmp_dir / f"ml_{cfg['run_id']}.rou.xml"
    generate_routes(route_file, vehicle_count=cfg["vehicles"], seed=cfg["seed"], duration=cfg["duration"])

    sumo_bin = find_binary("sumo")
    net_file = ROOT / "simulation" / "network" / "city.net.xml"
    label = f"ml_{cfg['run_id']}"
    cmd = [
        sumo_bin,
        "-n",
        str(net_file),
        "-r",
        str(route_file),
        "--begin",
        "0",
        "--end",
        str(cfg["duration"]),
        "--step-length",
        "1",
        "--seed",
        str(cfg["seed"]),
        "--ignore-route-errors",
        "true",
        "--no-step-log",
        "true",
        "--no-warnings",
        "true",
    ]
    rows: list[dict] = []
    prev_queue: dict[str, int] = {}
    prev_count: dict[str, int] = {}
    incident_injected = False
    demand_ratio = min(1.5, cfg["vehicles"] / 120.0)

    traci.start(cmd, label=label)
    conn = traci.getConnection(label)
    try:
        for t in range(1, cfg["duration"] + 1):
            conn.simulationStep()
            if cfg["incident"] and not incident_injected and t == 30:
                eid, itype = cfg["incident"]
                meta = network.roads[eid]
                for li in range(meta.lane_count):
                    lid = f"{eid}_{li}"
                    if itype == "FULL_ROAD_CLOSURE":
                        conn.lane.setDisallowed(lid, ["passenger", "bus", "truck", "motorcycle"])
                        conn.lane.setMaxSpeed(lid, 0.5)
                    else:
                        conn.lane.setMaxSpeed(lid, max(2.0, meta.speed_limit * 0.35))
                incident_injected = True

            if t % sample_interval != 0:
                continue

            # Collect current congestion per edge first for neighbor features
            snap: dict[str, dict] = {}
            for eid, meta in network.roads.items():
                vc = int(conn.edge.getLastStepVehicleNumber(eid))
                sp = float(conn.edge.getLastStepMeanSpeed(eid)) if vc > 0 else meta.speed_limit
                occ = float(conn.edge.getLastStepOccupancy(eid))
                q = int(conn.edge.getLastStepHaltingNumber(eid))
                cs = compute_congestion_score(occ, sp, meta.speed_limit, q, meta.capacity)
                snap[eid] = {
                    "vehicle_count": vc,
                    "mean_speed": sp,
                    "occupancy": occ,
                    "queue_count": q,
                    "congestion_score": cs,
                    "capacity": meta.capacity,
                }

            for eid, cur in snap.items():
                neighbors = network.get_neighbor_edges(eid)
                n_scores = [snap[n]["congestion_score"] for n in neighbors if n in snap]
                n_cong = sum(n_scores) / len(n_scores) if n_scores else 0.0
                pc = prev_count.get(eid, cur["vehicle_count"])
                pq = prev_queue.get(eid, cur["queue_count"])
                rows.append(
                    {
                        "run_id": cfg["run_id"],
                        "edge_id": eid,
                        "sim_time": float(t),
                        "vehicle_count": cur["vehicle_count"],
                        "mean_speed": round(cur["mean_speed"], 3),
                        "occupancy": round(cur["occupancy"], 4),
                        "queue_count": cur["queue_count"],
                        "prev_queue": pq,
                        "inflow": max(0, cur["vehicle_count"] - pc),
                        "outflow": max(0, pc - cur["vehicle_count"]),
                        "neighbor_congestion": round(n_cong, 4),
                        "demand_ratio": round(demand_ratio, 3),
                        "capacity": cur["capacity"],
                        "congestion_score": cur["congestion_score"],
                    }
                )
                prev_count[eid] = cur["vehicle_count"]
                prev_queue[eid] = cur["queue_count"]
    finally:
        conn.close()
        if route_file.exists():
            route_file.unlink()
    return rows


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=str(ROOT / "ml" / "data" / "sumo_training.csv"))
    args = parser.parse_args()

    network = NetworkData()
    all_rows: list[dict] = []
    for cfg in RUN_CONFIGS:
        print(f"Generating SUMO training run: {cfg['run_id']} ({cfg['vehicles']} veh, {cfg['duration']}s)...")
        rows = run_single(cfg, network)
        print(f"  collected {len(rows)} samples")
        all_rows.extend(rows)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    df = pd.DataFrame(all_rows)
    df.to_csv(out_path, index=False)
    print(f"Saved {len(df)} raw samples across {len(RUN_CONFIGS)} SUMO runs -> {out_path}")


if __name__ == "__main__":
    main()
