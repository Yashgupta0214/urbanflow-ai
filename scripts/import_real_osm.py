"""Convert real_map.osm (Thakur Village, Kandivali East, Mumbai) into a SUMO network
and export exact WGS84 GeoJSON + valid traffic demand + geo_transform.json.
"""

from __future__ import annotations

import json
import math
import random
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env, find_binary  # noqa: E402

configure_sumo_env()
import sumolib  # noqa: E402

NET_DIR = ROOT / "simulation" / "network"
ROUTES_DIR = ROOT / "simulation" / "routes"
FRONTEND_DATA_DIR = ROOT / "frontend" / "public" / "data"

OSM_FILE = NET_DIR / "real_map.osm"
NET_FILE = NET_DIR / "city.net.xml"
TRANSFORM_FILE = NET_DIR / "geo_transform.json"
ROUTE_FILE = ROUTES_DIR / "city.rou.xml"
CONFIG_FILE = ROOT / "simulation" / "city.sumocfg"


def convert_osm() -> None:
    netconvert = find_binary("netconvert")
    cmd = [
        netconvert,
        "--osm-files",
        str(OSM_FILE),
        "--output-file",
        str(NET_FILE),
        "--output.street-names",
        "true",
        "--geometry.remove",
        "true",
        "--ramps.guess",
        "true",
        "--junctions.join",
        "true",
        "--junctions.join-dist",
        "22",
        "--tls.guess",
        "true",
        "--tls.guess.threshold",
        "45",
        "--tls.discard-simple",
        "true",
        "--tls.join",
        "true",
        "--tls.join-dist",
        "45",
        "--remove-edges.isolated",
        "true",
        "--keep-edges.by-vclass",
        "passenger,bus,truck,motorcycle,emergency",
        "--no-warnings",
        "true",
    ]
    print("Running netconvert on real OSM...")
    res = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if res.returncode != 0:
        print("STDOUT:", res.stdout)
        print("STDERR:", res.stderr, file=sys.stderr)
        raise RuntimeError(f"netconvert failed: {res.returncode}")
    print(f"Created real OSM SUMO network -> {NET_FILE} ({NET_FILE.stat().st_size:,} bytes)")


def export_wgs84_and_transform(net: sumolib.net.Net) -> None:
    # Derive exact linear/affine transform matching sumolib's proj from netOffset + sample points
    p0_lon, p0_lat = net.convertXY2LonLat(0.0, 0.0)
    px_lon, px_lat = net.convertXY2LonLat(100.0, 0.0)
    py_lon, py_lat = net.convertXY2LonLat(0.0, 100.0)
    dx_m_per_deg = 100.0 / (px_lon - p0_lon) if abs(px_lon - p0_lon) > 1e-9 else 105_000.0
    dy_m_per_deg = 100.0 / (py_lat - p0_lat) if abs(py_lat - p0_lat) > 1e-9 else 111_320.0

    transform = {
        "origin_lon": round(p0_lon, 8),
        "origin_lat": round(p0_lat, 8),
        "meters_per_deg_lon": round(dx_m_per_deg, 4),
        "meters_per_deg_lat": round(dy_m_per_deg, 4),
        "coordinate_system": "osm_wgs84_thakur_village_mumbai",
        "location_name": "Thakur Village, Kandivali East, Mumbai",
    }
    TRANSFORM_FILE.write_text(json.dumps(transform, indent=2), encoding="utf-8")

    # Export roads with real OSM names
    road_features = []
    for edge in net.getEdges():
        eid = edge.getID()
        if eid.startswith(":"):
            continue
        shape = edge.getShape(includeJunctions=True)
        coords = []
        for x, y in shape:
            lon, lat = net.convertXY2LonLat(x, y)
            coords.append([round(lon, 7), round(lat, 7)])
        if len(coords) < 2:
            continue
        name = edge.getName() or f"Local Road ({eid})"
        length = float(edge.getLength())
        lane_count = int(edge.getLaneNumber())
        speed_limit = float(edge.getSpeed())
        capacity = max(6, int((length / 7.5) * lane_count))
        etype = edge.getType() or ""
        is_arterial = any(k in etype for k in ("motorway", "trunk", "primary", "secondary"))

        road_features.append(
            {
                "type": "Feature",
                "id": eid,
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "edge_id": eid,
                    "name": name,
                    "from_junction": edge.getFromNode().getID(),
                    "to_junction": edge.getToNode().getID(),
                    "length": round(length, 2),
                    "lane_count": lane_count,
                    "speed_limit": round(speed_limit, 2),
                    "capacity": capacity,
                    "priority": int(edge.getPriority()),
                    "is_arterial": is_arterial,
                    "is_bottleneck": False,
                    "congestion_score": 0.0,
                    "status": "FREE_FLOW",
                },
            }
        )

    tls_ids = {t.getID() for t in net.getTrafficLights()}
    inter_features = []
    for node in net.getNodes():
        nid = node.getID()
        if nid.startswith(":"):
            continue
        x, y = node.getCoord()
        lon, lat = net.convertXY2LonLat(x, y)
        is_tls = nid in tls_ids or node.getType() == "traffic_light"
        inter_features.append(
            {
                "type": "Feature",
                "id": nid,
                "geometry": {"type": "Point", "coordinates": [round(lon, 7), round(lat, 7)]},
                "properties": {
                    "junction_id": nid,
                    "tls_id": nid if is_tls else None,
                    "junction_type": node.getType(),
                    "is_signalized": is_tls,
                    "x": round(x, 2),
                    "y": round(y, 2),
                },
            }
        )

    FRONTEND_DATA_DIR.mkdir(parents=True, exist_ok=True)
    (FRONTEND_DATA_DIR / "roads.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": road_features}, indent=2),
        encoding="utf-8",
    )
    (FRONTEND_DATA_DIR / "intersections.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": inter_features}, indent=2),
        encoding="utf-8",
    )
    print(f"Exported {len(road_features)} real roads, {len(inter_features)} junctions ({len(tls_ids)} signals)")


def update_scenarios_for_real_net(net: sumolib.net.Net) -> tuple[str, str, str]:
    """Pick real valid edges from the connected core of the OSM map for scenarios."""
    edges = [e for e in net.getEdges() if not e.getID().startswith(":") and e.getLength() > 40]
    edges.sort(key=lambda e: (-e.getLaneNumber(), -e.getLength()))

    # Find a good long connected pair for emergency routing
    origin_edge = edges[0].getID()
    dest_edge = edges[-1].getID()
    incident_edge = edges[1].getID() if len(edges) > 1 else origin_edge

    found_pair = False
    for i in range(min(30, len(edges))):
        for j in range(min(30, len(edges)) - 1, -1, -1):
            if i == j:
                continue
            path, _ = net.getShortestPath(edges[i], edges[j])
            if path and len(path) >= 5:
                origin_edge = edges[i].getID()
                dest_edge = edges[j].getID()
                incident_edge = path[len(path) // 2].getID()
                found_pair = True
                break
        if found_pair:
            break

    sdir = ROOT / "simulation" / "scenarios"
    for sf in sdir.glob("*.json"):
        data = json.loads(sf.read_text(encoding="utf-8"))
        for inc in data.get("incidents", []):
            inc["edge_id"] = incident_edge
        for em in data.get("emergency_dispatches", []):
            em["origin_edge"] = origin_edge
            em["destination_edge"] = dest_edge
        sf.write_text(json.dumps(data, indent=2), encoding="utf-8")

    print(f"Updated scenarios -> incident={incident_edge}, emergency={origin_edge} -> {dest_edge}")
    return origin_edge, dest_edge, incident_edge


def main() -> None:
    convert_osm()
    net = sumolib.net.readNet(str(NET_FILE), withPrograms=True)
    export_wgs84_and_transform(net)
    update_scenarios_for_real_net(net)


if __name__ == "__main__":
    main()
