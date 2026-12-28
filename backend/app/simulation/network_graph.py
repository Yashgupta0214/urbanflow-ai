"""NetworkX directed graph builder from SUMO city.net.xml and GeoJSON metadata."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import networkx as nx

from app.config import settings
from app.simulation.geo import GeoTransform


@dataclass
class RoadMeta:
    edge_id: str
    name: str
    from_junction: str
    to_junction: str
    length: float
    lane_count: int
    speed_limit: float
    capacity: int
    is_arterial: bool
    is_bottleneck: bool
    coords: list[list[float]]
    mid_lonlat: list[float]


class NetworkData:
    """Immutable view of the generated SUMO road network for backend modules."""

    def __init__(self, net_file: str | Path | None = None) -> None:
        self.net_file = Path(net_file or settings.SUMO_NET_FILE)
        self.geo = GeoTransform()
        self.graph = nx.DiGraph()
        self.roads: dict[str, RoadMeta] = {}
        self.intersections: dict[str, dict[str, Any]] = {}
        self.edge_to_junction: dict[str, str] = {}
        self.entry_edges: list[str] = []
        self.exit_edges: list[str] = []
        self._load()

    def _load(self) -> None:
        roads_geo = Path(settings.FRONTEND_DATA_DIR) / "roads.geojson"
        inters_geo = Path(settings.FRONTEND_DATA_DIR) / "intersections.geojson"

        if roads_geo.exists() and inters_geo.exists():
            roads_fc = json.loads(roads_geo.read_text(encoding="utf-8"))
            inters_fc = json.loads(inters_geo.read_text(encoding="utf-8"))

            for feat in inters_fc.get("features", []):
                props = feat["properties"]
                jid = props["junction_id"]
                lon, lat = feat["geometry"]["coordinates"]
                self.intersections[jid] = {
                    "junction_id": jid,
                    "tls_id": props.get("tls_id"),
                    "junction_type": props.get("junction_type", "priority"),
                    "is_signalized": bool(props.get("is_signalized", False)),
                    "longitude": lon,
                    "latitude": lat,
                }
                self.graph.add_node(jid, **self.intersections[jid])

            for feat in roads_fc.get("features", []):
                props = feat["properties"]
                eid = props["edge_id"]
                coords = feat["geometry"]["coordinates"]
                mid_idx = len(coords) // 2
                mid = coords[mid_idx]
                meta = RoadMeta(
                    edge_id=eid,
                    name=props.get("name", eid),
                    from_junction=props["from_junction"],
                    to_junction=props["to_junction"],
                    length=float(props["length"]),
                    lane_count=int(props["lane_count"]),
                    speed_limit=float(props["speed_limit"]),
                    capacity=int(props["capacity"]),
                    is_arterial=bool(props.get("is_arterial", False)),
                    is_bottleneck=bool(props.get("is_bottleneck", False)),
                    coords=coords,
                    mid_lonlat=mid,
                )
                self.roads[eid] = meta
                self.edge_to_junction[eid] = meta.to_junction
                if "_in_" in eid:
                    self.entry_edges.append(eid)
                if "_out_" in eid:
                    self.exit_edges.append(eid)
                self.graph.add_edge(
                    meta.from_junction,
                    meta.to_junction,
                    edge_id=eid,
                    length=meta.length,
                    speed_limit=meta.speed_limit,
                    capacity=meta.capacity,
                    lane_count=meta.lane_count,
                    vehicle_count=0,
                    queue_length=0,
                    congestion_score=0.0,
                    incident_penalty=0.0,
                    predicted_utilization=0.0,
                )

    def route_to_coords(self, edge_ids: list[str]) -> list[list[float]]:
        """Convert an ordered list of road edge IDs into a continuous [lon, lat] polyline."""
        coords: list[list[float]] = []
        for eid in edge_ids:
            meta = self.roads.get(eid)
            if not meta or not meta.coords:
                continue
            for pt in meta.coords:
                if not coords or coords[-1] != pt:
                    coords.append(pt)
        return coords

    def get_neighbor_edges(self, edge_id: str) -> list[str]:
        """Return upstream and downstream neighbor edges connected to this edge."""
        meta = self.roads.get(edge_id)
        if not meta:
            return []
        neighbors: set[str] = set()
        for _, _, data in self.graph.out_edges(meta.to_junction, data=True):
            neighbors.add(data["edge_id"])
        for _, _, data in self.graph.in_edges(meta.from_junction, data=True):
            neighbors.add(data["edge_id"])
        neighbors.discard(edge_id)
        return sorted(neighbors)
