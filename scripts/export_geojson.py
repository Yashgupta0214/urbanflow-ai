"""Export SUMO city.net.xml into GeoJSON files for MapLibre GL JS.

Uses a single explicit affine transformation from local SUMO metres (x, y)
to synthetic geographic coordinates (lon, lat). The exact transformation
parameters are saved to simulation/network/geo_transform.json so the backend
projects live vehicle positions, emergency routes, and incidents identically.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from sumo_env import configure_sumo_env  # noqa: E402

configure_sumo_env()
import sumolib  # noqa: E402

NET_FILE = ROOT / "simulation" / "network" / "city.net.xml"
TRANSFORM_FILE = ROOT / "simulation" / "network" / "geo_transform.json"
FRONTEND_DATA_DIR = ROOT / "frontend" / "public" / "data"

# Synthetic map origin (clearly abstract grid centered near 0,0)
ORIGIN_LON = 0.0
ORIGIN_LAT = 0.0
METERS_PER_DEG_LAT = 111_320.0
METERS_PER_DEG_LON = 111_320.0 * math.cos(math.radians(ORIGIN_LAT))

EDGE_NAMES = {
    "west_in_0": "South Oak Entry",
    "west_out_0": "South Oak Exit",
    "west_in_1": "Central Blvd West Entry",
    "west_out_1": "Central Blvd West Exit",
    "west_in_2": "North Pine Entry",
    "west_out_2": "North Pine Exit",
    "east_in_0": "South Oak East Entry",
    "east_out_0": "South Oak East Exit",
    "east_in_1": "Central Blvd East Entry",
    "east_out_1": "Central Blvd East Exit",
    "east_in_2": "North Pine East Entry",
    "east_out_2": "North Pine East Exit",
    "south_in_A": "West Ave South Entry",
    "south_out_A": "West Ave South Exit",
    "south_in_B": "Midtown Ave South Entry",
    "south_out_B": "Midtown Ave South Exit",
    "south_in_C": "East Ave South Entry",
    "south_out_C": "East Ave South Exit",
    "north_in_A": "West Ave North Entry",
    "north_out_A": "West Ave North Exit",
    "north_in_B": "Midtown Ave North Entry",
    "north_out_B": "Midtown Ave North Exit",
    "north_in_C": "East Ave North Entry",
    "north_out_C": "East Ave North Exit",
}


def xy_to_lonlat(x: float, y: float) -> list[float]:
    lon = ORIGIN_LON + (x / METERS_PER_DEG_LON)
    lat = ORIGIN_LAT + (y / METERS_PER_DEG_LAT)
    return [round(lon, 7), round(lat, 7)]


def friendly_road_name(edge_id: str) -> str:
    if edge_id in EDGE_NAMES:
        return EDGE_NAMES[edge_id]
    if len(edge_id) == 4:
        a, b = edge_id[:2], edge_id[2:]
        if a[1] == b[1]:
            row_map = {"0": "South Oak St", "1": "Central Blvd", "2": "North Pine St"}
            direction = "EB" if a[0] < b[0] else "WB"
            return f"{row_map.get(a[1], 'Road')} ({direction}: {a}->{b})"
        if a[0] == b[0]:
            col_map = {"A": "West Ave", "B": "Midtown Ave", "C": "East Ave"}
            direction = "NB" if a[1] < b[1] else "SB"
            return f"{col_map.get(a[0], 'Ave')} ({direction}: {a}->{b})"
    return edge_id


def export() -> None:
    net = sumolib.net.readNet(str(NET_FILE), withPrograms=True)

    # Save shared transform parameters
    transform = {
        "origin_lon": ORIGIN_LON,
        "origin_lat": ORIGIN_LAT,
        "meters_per_deg_lon": METERS_PER_DEG_LON,
        "meters_per_deg_lat": METERS_PER_DEG_LAT,
        "coordinate_system": "synthetic_local_xy_to_wgs84_affine",
    }
    TRANSFORM_FILE.write_text(json.dumps(transform, indent=2), encoding="utf-8")

    # Export roads
    road_features = []
    for edge in net.getEdges():
        eid = edge.getID()
        if eid.startswith(":"):
            continue
        shape = edge.getShape(includeJunctions=True)
        coords = [xy_to_lonlat(x, y) for x, y in shape]
        if len(coords) < 2:
            continue
        length = float(edge.getLength())
        lane_count = int(edge.getLaneNumber())
        speed_limit = float(edge.getSpeed())
        # Rough vehicle capacity per directed edge (avg spacing ~7m per vehicle per lane)
        capacity = max(6, int((length / 7.5) * lane_count))
        is_bottleneck = eid == "B1B2"
        is_arterial = ("1" in edge.getFromNode().getID() and "1" in edge.getToNode().getID()) or (
            "B" in edge.getFromNode().getID() and "B" in edge.getToNode().getID()
        )
        road_features.append(
            {
                "type": "Feature",
                "id": eid,
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "edge_id": eid,
                    "name": friendly_road_name(eid),
                    "from_junction": edge.getFromNode().getID(),
                    "to_junction": edge.getToNode().getID(),
                    "length": round(length, 2),
                    "lane_count": lane_count,
                    "speed_limit": round(speed_limit, 2),
                    "capacity": capacity,
                    "priority": int(edge.getPriority()),
                    "is_arterial": is_arterial,
                    "is_bottleneck": is_bottleneck,
                    "congestion_score": 0.0,
                    "status": "FREE_FLOW",
                },
            }
        )

    # Export intersections
    inter_features = []
    tls_ids = {t.getID() for t in net.getTrafficLights()}
    for node in net.getNodes():
        nid = node.getID()
        if nid.startswith(":"):
            continue
        x, y = node.getCoord()
        lonlat = xy_to_lonlat(x, y)
        is_tls = nid in tls_ids or node.getType() == "traffic_light"
        inter_features.append(
            {
                "type": "Feature",
                "id": nid,
                "geometry": {"type": "Point", "coordinates": lonlat},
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
    roads_out = FRONTEND_DATA_DIR / "roads.geojson"
    inters_out = FRONTEND_DATA_DIR / "intersections.geojson"

    roads_out.write_text(
        json.dumps({"type": "FeatureCollection", "features": road_features}, indent=2),
        encoding="utf-8",
    )
    inters_out.write_text(
        json.dumps({"type": "FeatureCollection", "features": inter_features}, indent=2),
        encoding="utf-8",
    )

    print(f"Exported {len(road_features)} roads -> {roads_out}")
    print(f"Exported {len(inter_features)} intersections -> {inters_out}")
    print(f"Saved transform -> {TRANSFORM_FILE}")


if __name__ == "__main__":
    export()
