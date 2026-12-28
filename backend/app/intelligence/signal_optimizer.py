"""Adaptive traffic signal optimizer constrained to real SUMO configured phases.

Safety guarantees:
- Never constructs arbitrary signal state strings.
- Never assumes phase indices match movements across intersections.
- Uses TlsRegistry inspected directly from SUMO's city.net.xml.
- Enforces minimum green, maximum green, starvation prevention, and configured yellow/all-red transitions.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.config import settings
from app.intelligence.congestion import clamp01
from app.simulation.tls_registry import TlsProgramInfo, TlsRegistry


@dataclass
class TlsRuntimeState:
    current_phase: int = 0
    phase_elapsed: float = 0.0
    target_green_phase: int | None = None
    transition_queue: list[int] | None = None
    last_served_time: dict[int, float] | None = None

    def __post_init__(self) -> None:
        if self.transition_queue is None:
            self.transition_queue = []
        if self.last_served_time is None:
            self.last_served_time = {}


class SignalOptimizer:
    """Multi-intersection adaptive signal optimizer respecting configured SUMO programs."""

    def __init__(
        self,
        tls_registry: TlsRegistry,
        min_green: int | None = None,
        max_green: int | None = None,
        decision_interval: int | None = None,
        downstream_edges_map: dict[str, list[str]] | None = None,
    ) -> None:
        self.registry = tls_registry
        self.min_green = min_green if min_green is not None else settings.SIGNAL_MIN_GREEN
        self.max_green = max_green if max_green is not None else settings.SIGNAL_MAX_GREEN
        self.decision_interval = (
            decision_interval if decision_interval is not None else settings.SIGNAL_DECISION_INTERVAL
        )
        self.downstream_edges_map = downstream_edges_map or {}
        self.runtime: dict[str, TlsRuntimeState] = {}

    def reset(self) -> None:
        self.runtime.clear()

    def update_config(
        self,
        min_green: int | None = None,
        max_green: int | None = None,
        decision_interval: int | None = None,
    ) -> None:
        if min_green is not None:
            self.min_green = max(5, min(60, min_green))
        if max_green is not None:
            self.max_green = max(self.min_green + 5, min(120, max_green))
        if decision_interval is not None:
            self.decision_interval = max(2, min(30, decision_interval))

    def _get_state(self, tls_id: str, current_phase: int) -> TlsRuntimeState:
        st = self.runtime.get(tls_id)
        if st is None:
            st = TlsRuntimeState(current_phase=current_phase, phase_elapsed=0.0)
            self.runtime[tls_id] = st
        elif st.current_phase != current_phase:
            st.current_phase = current_phase
            st.phase_elapsed = 0.0
        return st

    def score_green_phases(
        self,
        prog: TlsProgramInfo,
        road_states: dict[str, dict[str, Any]],
        sim_time: float,
        st: TlsRuntimeState,
    ) -> dict[int, dict[str, Any]]:
        """Score every valid green phase using queue, waiting time, predicted demand, and density."""
        scores: dict[int, dict[str, Any]] = {}
        for phase in prog.green_phases:
            in_edges = phase.green_incoming_edges
            if not in_edges:
                continue
            queues = []
            waits = []
            preds = []
            densities = []
            for eid in in_edges:
                rs = road_states.get(eid)
                if not rs:
                    continue
                cap = max(int(rs.get("capacity", 10)), 1)
                queues.append(clamp01(int(rs.get("queue_count", 0)) / cap))
                waits.append(clamp01(float(rs.get("waiting_time", 0.0)) / 90.0))
                preds.append(clamp01(float(rs.get("predicted_congestion", 0.0))))
                densities.append(clamp01(float(rs.get("occupancy", 0.0))))

            norm_queue = sum(queues) / len(queues) if queues else 0.0
            norm_wait = sum(waits) / len(waits) if waits else 0.0
            pred_demand = sum(preds) / len(preds) if preds else 0.0
            norm_density = sum(densities) / len(densities) if densities else 0.0

            base_priority = (
                0.45 * norm_queue
                + 0.25 * norm_wait
                + 0.20 * pred_demand
                + 0.10 * norm_density
            )

            # Multi-intersection coordination: penalize pushing traffic into saturated downstream roads
            # and reward discharging into free-flowing downstream corridors (green-wave spillover guard).
            downstream_scores: list[float] = []
            for eid in in_edges:
                for ds_eid in self.downstream_edges_map.get(eid, []):
                    ds = road_states.get(ds_eid)
                    if ds:
                        downstream_scores.append(
                            max(float(ds.get("congestion_score", 0.0)), float(ds.get("predicted_congestion", 0.0)))
                        )
            avg_downstream = sum(downstream_scores) / len(downstream_scores) if downstream_scores else 0.0
            # Negative adjustment when downstream is heavily congested (>0.65); mild bonus when clear (<0.30)
            coord_adj = -0.18 * max(0.0, avg_downstream - 0.60) + (0.04 if avg_downstream < 0.30 else 0.0)

            # Starvation prevention bonus for phases unserved > 25s (prevents micro-loop deadlocks)
            last_served = st.last_served_time.get(phase.index, 0.0)
            unserved_sec = max(0.0, sim_time - last_served)
            starvation_bonus = 0.35 if unserved_sec > 25.0 else 0.0

            scores[phase.index] = {
                "score": round(max(0.0, base_priority + coord_adj + starvation_bonus), 4),
                "norm_queue": round(norm_queue, 3),
                "norm_wait": round(norm_wait, 3),
                "pred_demand": round(pred_demand, 3),
                "norm_density": round(norm_density, 3),
                "downstream_congestion": round(avg_downstream, 3),
                "coord_adjustment": round(coord_adj, 3),
                "unserved_sec": round(unserved_sec, 1),
                "incoming_edges": sorted(in_edges),
            }
        return scores

    def evaluate_tls(
        self,
        tls_id: str,
        current_phase: int,
        phase_elapsed: float,
        sim_time: float,
        road_states: dict[str, dict[str, Any]],
        emergency_requests: dict[str, str],  # tls_id -> incoming_edge
    ) -> dict[str, Any] | None:
        """Compute a safe signal action for a single TLS.

        Returns None if no change is needed, or a dict describing the action:
            {
                "next_phase": int,
                "duration": float,
                "selected_green_phase": int,
                "previous_phase": int,
                "reason": str,
                "emergency_priority": bool,
                "approach_scores": dict,
                "is_decision": bool,
            }
        """
        prog = self.registry.get(tls_id)
        if prog is None or not prog.green_phases:
            return None

        st = self._get_state(tls_id, current_phase)
        st.phase_elapsed = phase_elapsed
        phase_obj = prog.phases[current_phase] if 0 <= current_phase < len(prog.phases) else None
        if phase_obj is None:
            return None

        # If currently in a yellow or all-red clearance transition, let SUMO complete it safely
        if not phase_obj.is_green:
            return None

        st.last_served_time[current_phase] = sim_time
        phase_scores = self.score_green_phases(prog, road_states, sim_time, st)

        # 1. Check emergency vehicle green-corridor request first (still uses safe transitions)
        em_edge = emergency_requests.get(tls_id)
        if em_edge:
            em_phase = self.registry.find_phase_for_edge(tls_id, em_edge)
            if em_phase is not None:
                if current_phase == em_phase:
                    return {
                        "next_phase": current_phase,
                        "duration": float(min(self.max_green, 30)),
                        "selected_green_phase": em_phase,
                        "previous_phase": current_phase,
                        "reason": f"Emergency green corridor held for incoming approach {em_edge}.",
                        "emergency_priority": True,
                        "approach_scores": phase_scores,
                        "is_decision": phase_elapsed < 1.5 or int(sim_time) % 10 == 0,
                    }
                # Only initiate switch once min clearance/green safety (at least 6s for emergency) satisfied
                if phase_elapsed >= min(self.min_green, 6):
                    next_step = self.registry.next_transition_phase(tls_id, current_phase)
                    return {
                        "next_phase": next_step,
                        "duration": float(prog.phases[next_step].duration),
                        "selected_green_phase": em_phase,
                        "previous_phase": current_phase,
                        "reason": (
                            f"Emergency priority requested for {em_edge}; initiating safe clearance "
                            f"toward phase {em_phase}."
                        ),
                        "emergency_priority": True,
                        "approach_scores": phase_scores,
                        "is_decision": True,
                    }

        # 2. Normal adaptive signal optimization
        if phase_elapsed < self.min_green:
            return None

        if not phase_scores:
            return None

        best_phase_idx = max(phase_scores, key=lambda idx: phase_scores[idx]["score"])
        best_score = phase_scores[best_phase_idx]["score"]
        curr_score = phase_scores.get(current_phase, {}).get("score", 0.0)

        # Force switch at max green to avoid starvation
        must_switch = phase_elapsed >= self.max_green and len(prog.green_phases) > 1
        should_switch = (
            best_phase_idx != current_phase
            and (best_score - curr_score >= 0.08 or phase_scores[best_phase_idx]["unserved_sec"] > 50.0)
        )

        if must_switch or should_switch:
            if must_switch and best_phase_idx == current_phase:
                others = [i for i in phase_scores if i != current_phase]
                best_phase_idx = max(others, key=lambda idx: phase_scores[idx]["score"]) if others else current_phase
            if best_phase_idx != current_phase:
                next_step = self.registry.next_transition_phase(tls_id, current_phase)
                reason = (
                    f"Max green ({self.max_green}s) reached; cycling via safe clearance to phase {best_phase_idx}."
                    if must_switch
                    else (
                        f"Adaptive switch from phase {current_phase} (score {curr_score:.2f}) "
                        f"to phase {best_phase_idx} (score {best_score:.2f}) due to higher queue/demand."
                    )
                )
                return {
                    "next_phase": next_step,
                    "duration": float(prog.phases[next_step].duration),
                    "selected_green_phase": best_phase_idx,
                    "previous_phase": current_phase,
                    "reason": reason,
                    "emergency_priority": False,
                    "approach_scores": phase_scores,
                    "is_decision": True,
                }

        # Extend current green conservatively when it remains highest priority
        ext = min(self.max_green - phase_elapsed, float(self.decision_interval))
        if ext > 1.0:
            return {
                "next_phase": current_phase,
                "duration": float(ext),
                "selected_green_phase": current_phase,
                "previous_phase": current_phase,
                "reason": (
                    f"Extending phase {current_phase} (score {curr_score:.2f}) "
                    f"to clear active approach demand."
                ),
                "emergency_priority": False,
                "approach_scores": phase_scores,
                "is_decision": int(sim_time) % 15 == 0,
            }
        return None
