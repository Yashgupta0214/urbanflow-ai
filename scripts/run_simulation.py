"""Smoke-test script to run the generated SUMO simulation via TraCI and print live metrics."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env, find_binary  # noqa: E402

configure_sumo_env()
import traci  # noqa: E402


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--steps", type=int, default=120)
    args = parser.parse_args()

    sumo_bin = find_binary("sumo")
    cfg = ROOT / "simulation" / "city.sumocfg"
    cmd = [sumo_bin, "-c", str(cfg), "--no-step-log", "true", "--no-warnings", "true", "--seed", "42"]

    traci.start(cmd)
    try:
        max_vehs = 0
        for step in range(args.steps):
            traci.simulationStep()
            vids = traci.vehicle.getIDList()
            max_vehs = max(max_vehs, len(vids))
            if (step + 1) % 20 == 0 or step == args.steps - 1:
                avg_speed = (
                    sum(traci.vehicle.getSpeed(v) for v in vids) / len(vids) if vids else 0.0
                )
                print(
                    f"t={traci.simulation.getTime():5.0f}s | active={len(vids):3d} | "
                    f"arrived={traci.simulation.getArrivedNumber():2d} | avg_speed={avg_speed:5.2f} m/s"
                )
        print(f"Smoke test PASSED. Max concurrent active vehicles: {max_vehs}")
    finally:
        traci.close()


if __name__ == "__main__":
    main()
