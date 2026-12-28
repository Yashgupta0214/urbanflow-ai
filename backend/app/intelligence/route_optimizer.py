"""Network-aware routing engine using NetworkX Dijkstra and spillover penalties."""

from __future__ import annotations

import logging
from typing import Any

import networkx as nx

from app.intelligence.spillover import compute_spillover_penalty

logger = logging.getLogger(__name__)


class RouteOptimizer:
    """Computes network-aware routes considering travel time, queues, incidents, and spillover."""

    def __init__(self, graph: nx.DiGraph) -> None:
        self.base_graph = graph
        self._last_reroute_time: dict[str, float] = {}

    def build_weighted_graph(
        self,
        road_states: dict[str, dict[str, Any]],
        active_incidents: dict[str, dict[str, Any]],
        is_emergency: bool = False,
    ) -> nx.DiGraph:
        """Create a dynamic weighted DiGraph where nodes are junctions and edges are roads."""
        g = nx.DiGraph()
        for u, v, data in self.base_graph.edges(data=True):
            edge_id = data["edge_id"]
            length = float(data["length"])
            speed_limit = max(float(data["speed_limit"]), 1.0)
            capacity = max(int(data["capacity"]), 1)

            state = road_states.get(edge_id, {})
            mean_speed = float(state.get("mean_speed", speed_limit))
            queue_len = int(state.get("queue_count", 0))
            veh_count = int(state.get("vehicle_count", 0))
            cong = float(state.get("congestion_score", 0.0))
            pred_cong = float(state.get("predicted_congestion", cong))
            occ = float(state.get("occupancy", 0.0))

            # Incident penalty
            inc = active_incidents.get(edge_id)
            incident_penalty = 0.0
            blocked = False
            if inc:
                itype = inc.get("incident_type", "")
                if itype == "FULL_ROAD_CLOSURE":
                    blocked = True
                    incident_penalty = 10_000.0
                elif itype == "ACCIDENT":
                    incident_penalty = 180.0
                elif itype in ("PARTIAL_BLOCKAGE", "CONSTRUCTION"):
                    incident_penalty = 75.0

            if blocked and not is_emergency:
                # Completely exclude closed roads for regular traffic routing
                continue

            eff_speed = max(mean_speed, 1.5) if veh_count > 0 else speed_limit
            est_travel_time = length / eff_speed
            queue_penalty = queue_len * 2.5

            # Projected utilization combines current & predicted load
            projected_utilization = max(occ, veh_count / capacity, pred_cong)
            spillover_penalty = compute_spillover_penalty(projected_utilization, threshold=0.80)
            if is_emergency:
                # Emergency vehicles care mostly about speed and avoiding full closures / severe queues
                total_cost = est_travel_time + queue_penalty * 0.6 + incident_penalty + spillover_penalty * 0.15
                if blocked:
                    continue
            else:
                total_cost = est_travel_time + queue_penalty + incident_penalty + spillover_penalty

            g.add_edge(
                u,
                v,
                edge_id=edge_id,
                length=length,
                cost=max(0.1, total_cost),
                est_travel_time=est_travel_time,
                congestion_score=cong,
                spillover_penalty=spillover_penalty,
                incident_penalty=incident_penalty,
            )
        return g

    def find_edge_route(
        self,
        origin_edge: str,
        destination_edge: str,
        road_states: dict[str, dict[str, Any]],
        active_incidents: dict[str, dict[str, Any]],
        is_emergency: bool = False,
    ) -> dict[str, Any] | None:
        """Compute optimal edge-to-edge route via Dijkstra over junction DiGraph."""
        origin_meta = self._find_edge_nodes(origin_edge)
        dest_meta = self._find_edge_nodes(destination_edge)
        if origin_meta is None or dest_meta is None:
            return None

        if origin_edge == destination_edge:
            return {
                "edges": [origin_edge],
                "total_cost": 0.0,
                "estimated_travel_time": 0.0,
                "spillover_risk": 0.0,
                "avoids_incident": False,
            }

        _, origin_to = origin_meta
        dest_from, _ = dest_meta

        g = self.build_weighted_graph(road_states, active_incidents, is_emergency=is_emergency)
        if origin_to not in g or dest_from not in g:
            # Fallback to base network shortest path ignoring incidents if graph disconnected
            try:
                nodes = nx.shortest_path(self.base_graph, origin_to, dest_from, weight="length")
            except Exception:
                return None
            edges = [origin_edge]
            for a, b in zip(nodes, nodes[1:]):
                edges.append(self.base_graph[a][b]["edge_id"])
            if edges[-1] != destination_edge:
                edges.append(destination_edge)
            return {
                "edges": edges,
                "total_cost": round(sum(self.base_graph[a][b]["length"] for a, b in zip(nodes, nodes[1:])) / 10.0, 2),
                "estimated_travel_time": round(
                    sum(self.base_graph[a][b]["length"] for a, b in zip(nodes, nodes[1:])) / 10.0, 2
                ),
                "spillover_risk": 0.0,
                "avoids_incident": False,
            }

        try:
            node_path = nx.dijkstra_path(g, origin_to, dest_from, weight="cost")
        except (nx.NetworkXNoPath, nx.NodeNotFound):
            return None

        edges = [origin_edge]
        total_cost = 0.0
        est_tt = 0.0
        spillover_sum = 0.0
        for a, b in zip(node_path, node_path[1:]):
            edata = g[a][b]
            edges.append(edata["edge_id"])
            total_cost += edata["cost"]
            est_tt += edata["est_travel_time"]
            spillover_sum += edata["spillover_penalty"]
        if edges[-1] != destination_edge:
            edges.append(destination_edge)

        # Estimate origin/dest edge traversal too
        o_len = float(self.base_graph[origin_meta[0]][origin_meta[1]]["length"])
        d_len = float(self.base_graph[dest_meta[0]][dest_meta[1]]["length"])
        est_tt += (o_len + d_len) / 11.0

        # Check if shortest geometric path hits an active incident
        avoids_incident = False
        if active_incidents:
            try:
                base_nodes = nx.shortest_path(self.base_graph, origin_to, dest_from, weight="length")
                base_edges = {self.base_graph[a][b]["edge_id"] for a, b in zip(base_nodes, base_nodes[1:])}
                if any(eid in active_incidents for eid in base_edges) and not any(
                    eid in active_incidents for eid in edges
                ):
                    avoids_incident = True
            except Exception:
                pass

        return {
            "edges": edges,
            "total_cost": round(total_cost, 2),
            "estimated_travel_time": round(est_tt, 2),
            "spillover_risk": round(spillover_sum, 2),
            "avoids_incident": avoids_incident,
        }

    def can_reroute(self, vehicle_id: str, sim_time: float, cooldown: float = 20.0) -> bool:
        last = self._last_reroute_time.get(vehicle_id, -9999.0)
        return (sim_time - last) >= cooldown

    def mark_rerouted(self, vehicle_id: str, sim_time: float) -> None:
        self._last_reroute_time[vehicle_id] = sim_time

    def _find_edge_nodes(self, edge_id: str) -> tuple[str, str] | None:
        for u, v, data in self.base_graph.edges(data=True):
            if data.get("edge_id") == edge_id:
                return (u, v)
        return None
