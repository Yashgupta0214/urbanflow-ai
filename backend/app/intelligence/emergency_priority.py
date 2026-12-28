"""Emergency vehicle mission tracking and coordinated green corridor priority."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from app.simulation.tls_registry import TlsRegistry


@dataclass
class ActiveEmergencyMission:
    id: str
    simulation_id: str
    vehicle_id: str
    vehicle_type: str
    origin_edge: str
    destination_edge: str
    route: list[str]
    status: str = "CREATED"
    explanation: str = ""
    estimated_arrival: float | None = None
    actual_travel_time: float | None = None
    dispatched_at: float | None = None
    completed_at: float | None = None
    current_edge: str | None = None
    upcoming_intersections: list[dict[str, Any]] = field(default_factory=list)
    avoids_incident: bool = False


class EmergencyCoordinator:
    """Computes upcoming signalized intersections along an active emergency vehicle's route."""

    def __init__(self, tls_registry: TlsRegistry, edge_to_junction: dict[str, str]) -> None:
        self.tls_registry = tls_registry
        self.edge_to_junction = edge_to_junction

    def compute_priority_requests(
        self,
        missions: list[ActiveEmergencyMission],
        lookahead_edges: int = 2,
    ) -> dict[str, str]:
        """Return mapping tls_id -> incoming_edge for active emergency green corridors."""
        requests: dict[str, str] = {}
        for mission in missions:
            if mission.status not in ("DISPATCHED", "EN_ROUTE", "PRIORITY_ACTIVE"):
                mission.upcoming_intersections = []
                continue

            if not mission.route:
                continue

            curr_idx = 0
            if mission.current_edge and mission.current_edge in mission.route:
                curr_idx = mission.route.index(mission.current_edge)

            upcoming: list[dict[str, Any]] = []
            # Look ahead along the remaining edges for signalized intersections
            for offset, edge_id in enumerate(mission.route[curr_idx : curr_idx + lookahead_edges + 1]):
                to_junc = self.edge_to_junction.get(edge_id)
                if not to_junc:
                    continue
                if to_junc in self.tls_registry.programs:
                    phase_idx = self.tls_registry.find_phase_for_edge(to_junc, edge_id)
                    active_req = offset <= lookahead_edges
                    if active_req and to_junc not in requests:
                        requests[to_junc] = edge_id
                    upcoming.append(
                        {
                            "tls_id": to_junc,
                            "incoming_edge": edge_id,
                            "hops_ahead": offset,
                            "target_phase": phase_idx,
                            "priority_status": "REQUESTED" if active_req else "QUEUED",
                        }
                    )

            mission.upcoming_intersections = upcoming
            if upcoming:
                mission.status = "PRIORITY_ACTIVE"
                tls_names = ", ".join(u["tls_id"] for u in upcoming[:2])
                avoid_txt = " The selected route avoids an active incident." if mission.avoids_incident else ""
                mission.explanation = (
                    f"Emergency mission active.{avoid_txt} Priority requests scheduled for "
                    f"{len(upcoming)} upcoming signalized intersection(s): {tls_names}."
                )
            elif mission.status == "PRIORITY_ACTIVE":
                mission.status = "EN_ROUTE"
                mission.explanation = "Emergency vehicle cleared all signalized intersections; proceeding to destination."

        return requests
