"""Validate generated SUMO network, traffic lights, and GeoJSON outputs."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env  # noqa: E402

configure_sumo_env()
import sumolib  # noqa: E402

NET_FILE = ROOT / "simulation" / "network" / "city.net.xml"
ROADS_GEO = ROOT / "frontend" / "public" / "data" / "roads.geojson"
INTERS_GEO = ROOT / "frontend" / "public" / "data" / "intersections.geojson"


def main() -> None:
    assert NET_FILE.exists(), f"Missing {NET_FILE}"
    net = sumolib.net.readNet(str(NET_FILE), withPrograms=True)
    edges = [e for e in net.getEdges() if not e.getID().startswith(":")]
    nodes = [n for n in net.getNodes() if not n.getID().startswith(":")]
    tls_list = net.getTrafficLights()

    print(f"Network OK: {len(nodes)} nodes, {len(edges)} edges, {len(tls_list)} traffic lights")
    for tls in sorted(tls_list, key=lambda t: t.getID()):
        progs = tls.getPrograms()
        first_prog = next(iter(progs.values())) if progs else None
        phases = first_prog.getPhases() if first_prog else []
        phase_summary = [(i, p.duration, p.state) for i, p in enumerate(phases)]
        print(f"  TLS {tls.getID()}: {len(phases)} phases")
        for idx, dur, st in phase_summary:
            print(f"    phase {idx}: {dur:4.1f}s  {st}")

    # Check scenario edges exist
    scenarios_dir = ROOT / "simulation" / "scenarios"
    for sf in sorted(scenarios_dir.glob("*.json")):
        data = json.loads(sf.read_text(encoding="utf-8"))
        for inc in data.get("incidents", []):
            assert net.hasEdge(inc["edge_id"]), f"{sf.name}: unknown edge {inc['edge_id']}"
        for em in data.get("emergency_dispatches", []):
            assert net.hasEdge(em["origin_edge"]), f"{sf.name}: unknown origin {em['origin_edge']}"
            assert net.hasEdge(em["destination_edge"]), f"{sf.name}: unknown dest {em['destination_edge']}"
        print(f"Scenario OK: {sf.name}")

    if ROADS_GEO.exists() and INTERS_GEO.exists():
        roads = json.loads(ROADS_GEO.read_text(encoding="utf-8"))
        inters = json.loads(INTERS_GEO.read_text(encoding="utf-8"))
        print(f"GeoJSON OK: {len(roads['features'])} roads, {len(inters['features'])} intersections")


if __name__ == "__main__":
    main()
