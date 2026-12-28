"""Generate validated SUMO vehicle types and traffic demand routes.

Every generated route is validated with sumolib's shortest-path solver against the
actual city.net.xml so vehicles never fail to spawn or get stuck on invalid edges.
"""

from __future__ import annotations

import argparse
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env  # noqa: E402

configure_sumo_env()
import sumolib  # noqa: E402

NET_FILE = ROOT / "simulation" / "network" / "city.net.xml"
ROUTES_DIR = ROOT / "simulation" / "routes"
CONFIG_FILE = ROOT / "simulation" / "city.sumocfg"

IN_EDGES = [
    "west_in_0",
    "west_in_1",
    "west_in_2",
    "east_in_0",
    "east_in_1",
    "east_in_2",
    "south_in_A",
    "south_in_B",
    "south_in_C",
    "north_in_A",
    "north_in_B",
    "north_in_C",
]

OUT_EDGES = [
    "west_out_0",
    "west_out_1",
    "west_out_2",
    "east_out_0",
    "east_out_1",
    "east_out_2",
    "south_out_A",
    "south_out_B",
    "south_out_C",
    "north_out_A",
    "north_out_B",
    "north_out_C",
]

# Weighted arterial origins/destinations to naturally produce realistic traffic load
IN_WEIGHTS = [1.0, 2.5, 1.0, 1.0, 2.5, 1.0, 1.0, 2.2, 1.0, 1.0, 2.2, 1.0]
OUT_WEIGHTS = [1.0, 2.5, 1.0, 1.0, 2.5, 1.0, 1.0, 2.2, 1.0, 1.0, 2.2, 1.0]

VTYPES_XML = """    <vType id="car" vClass="passenger" accel="2.6" decel="4.5" sigma="0.5" length="4.5" width="1.8" maxSpeed="13.89" color="0.22,0.74,0.97"/>
    <vType id="bus" vClass="bus" accel="1.2" decel="3.5" sigma="0.5" length="11.0" width="2.5" maxSpeed="11.11" color="0.96,0.62,0.04"/>
    <vType id="truck" vClass="truck" accel="1.3" decel="4.0" sigma="0.5" length="7.5" width="2.3" maxSpeed="11.11" color="0.58,0.64,0.72"/>
    <vType id="motorcycle" vClass="motorcycle" accel="3.5" decel="5.5" sigma="0.4" length="2.2" width="0.9" maxSpeed="13.89" color="0.66,0.33,0.97"/>
    <vType id="ambulance" vClass="emergency" accel="3.2" decel="5.5" sigma="0.2" length="5.8" width="2.1" maxSpeed="16.67" speedFactor="1.25" color="0.23,0.51,0.96" guiShape="emergency"/>
    <vType id="fire_engine" vClass="emergency" accel="2.4" decel="4.5" sigma="0.2" length="9.0" width="2.5" maxSpeed="14.5" speedFactor="1.15" color="0.94,0.27,0.27" guiShape="firebrigade"/>
"""

VTYPE_POOL = (
    ["car"] * 74 + ["motorcycle"] * 12 + ["bus"] * 6 + ["truck"] * 8
)


def _direction_prefix(edge_id: str) -> str:
    return edge_id.split("_")[0]


def generate_routes(
    output_path: Path,
    vehicle_count: int = 100,
    seed: int = 42,
    duration: int = 600,
) -> Path:
    """Generate a deterministic .rou.xml file for the requested vehicle count and seed."""
    net = sumolib.net.readNet(str(NET_FILE))
    rng = random.Random(seed)

    # Filter to edges actually present in the generated network
    in_edges = [e for e in IN_EDGES if net.hasEdge(e)]
    out_edges = [e for e in OUT_EDGES if net.hasEdge(e)]

    # Support real OpenStreetMap networks whose edge IDs are numeric OSM IDs
    is_real_osm = len(in_edges) == 0 or len(out_edges) == 0
    if is_real_osm:
        candidate_edges = [
            e.getID()
            for e in net.getEdges()
            if not e.getID().startswith(":")
            and e.getLength() >= 25.0
            and e.allows("passenger")
        ]
        in_edges = candidate_edges
        out_edges = candidate_edges
        in_weights = [1.0] * len(in_edges)
        out_weights = [1.0] * len(out_edges)
    else:
        in_weights = [IN_WEIGHTS[IN_EDGES.index(e)] for e in in_edges]
        out_weights = [OUT_WEIGHTS[OUT_EDGES.index(e)] for e in out_edges]

    # Cache shortest paths for speed
    path_cache: dict[tuple[str, str], list[str]] = {}
    trips: list[tuple[float, str, str, list[str]]] = []

    # Spread departures densely over the first 60% of the duration (minimum 1.0s spacing for waves)
    spawn_window = max(60.0, min(duration * 0.55, vehicle_count * 2.2))

    attempts = 0
    max_attempts = vehicle_count * 10
    while len(trips) < vehicle_count and attempts < max_attempts:
        attempts += 1
        origin_id = rng.choices(in_edges, weights=in_weights, k=1)[0]
        dest_id = rng.choices(out_edges, weights=out_weights, k=1)[0]
        # Avoid trivial U-turns back out the same side
        if origin_id == dest_id:
            continue
        if not is_real_osm and _direction_prefix(origin_id) == _direction_prefix(dest_id):
            continue

        key = (origin_id, dest_id)
        if key not in path_cache:
            path, _cost = net.getShortestPath(net.getEdge(origin_id), net.getEdge(dest_id))
            if not path:
                path_cache[key] = []
            else:
                path_cache[key] = [e.getID() for e in path]

        edges = path_cache[key]
        if len(edges) < 3:
            continue

        idx = len(trips)
        # Ensure first ~50 vehicles enter briskly so live demos fill up quickly
        if idx < min(60, vehicle_count):
            depart = round(idx * rng.uniform(0.35, 0.9), 1)
        else:
            depart = round(rng.uniform(10.0, spawn_window), 1)
        vtype = rng.choice(VTYPE_POOL)
        trips.append((depart, vtype, f"veh_{idx:03d}", edges))

    trips.sort(key=lambda t: (t[0], t[2]))

    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<routes xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"',
        '        xsi:noNamespaceSchemaLocation="http://sumo.dlr.de/xsd/routes_file.xsd">',
        VTYPES_XML.rstrip(),
    ]
    for depart, vtype, vid, edges in trips:
        edge_str = " ".join(edges)
        lines.append(
            f'    <vehicle id="{vid}" type="{vtype}" depart="{depart:.1f}" departLane="best" departSpeed="max">'
        )
        lines.append(f'        <route edges="{edge_str}"/>')
        lines.append("    </vehicle>")
    lines.append("</routes>")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return output_path


def write_sumocfg(route_file: Path, end_time: int = 900) -> None:
    rel_net = "network/city.net.xml"
    rel_route = f"routes/{route_file.name}"
    cfg = f"""<?xml version="1.0" encoding="UTF-8"?>
<configuration xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
               xsi:noNamespaceSchemaLocation="http://sumo.dlr.de/xsd/sumoConfiguration.xsd">
    <input>
        <net-file value="{rel_net}"/>
        <route-files value="{rel_route}"/>
    </input>
    <time>
        <begin value="0"/>
        <end value="{end_time}"/>
        <step-length value="1"/>
    </time>
    <processing>
        <time-to-teleport value="300"/>
        <collision.action value="warn"/>
    </processing>
    <report>
        <verbose value="false"/>
        <no-step-log value="true"/>
        <no-warnings value="true"/>
    </report>
</configuration>
"""
    CONFIG_FILE.write_text(cfg, encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate SUMO traffic demand.")
    parser.add_argument("--vehicles", type=int, default=100)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--duration", type=int, default=900)
    args = parser.parse_args()

    out = ROUTES_DIR / "city.rou.xml"
    generate_routes(out, vehicle_count=args.vehicles, seed=args.seed, duration=args.duration)
    write_sumocfg(out, end_time=args.duration)
    print(f"Generated {args.vehicles} vehicles (seed={args.seed}) -> {out}")
    print(f"Updated config -> {CONFIG_FILE}")


if __name__ == "__main__":
    main()
