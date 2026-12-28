"""Multi-observation simulated traffic anomaly detector.

Flags sustained abnormal drops in speed, spikes in queue length, or high occupancy
across consecutive simulation intervals. Explicitly represents simulated sensor
anomaly detection (not camera/computer-vision detection).
"""

from __future__ import annotations

from collections import deque
from typing import Any


class AnomalyDetector:
    """Detects sustained abnormal traffic conditions using rolling road observations."""

    def __init__(self, required_consecutive: int = 3) -> None:
        self.required_consecutive = required_consecutive
        self._history: dict[str, deque[dict[str, float]]] = {}
        self._streak: dict[str, int] = {}
        self._last_alert_time: dict[str, float] = {}

    def reset(self) -> None:
        self._history.clear()
        self._streak.clear()
        self._last_alert_time.clear()

    def observe(
        self,
        sim_time: float,
        road_states: dict[str, dict[str, Any]],
        active_incident_edges: set[str],
    ) -> list[dict[str, Any]]:
        alerts: list[dict[str, Any]] = []
        for edge_id, state in road_states.items():
            veh_count = int(state.get("vehicle_count", 0))
            speed = float(state.get("mean_speed", 0.0))
            speed_limit = max(float(state.get("speed_limit", 13.89)), 1.0)
            occ = float(state.get("occupancy", 0.0))
            queue = int(state.get("queue_count", 0))

            hist = self._history.setdefault(edge_id, deque(maxlen=6))
            is_abnormal = False
            reason = ""
            if veh_count >= 3:
                prev_avg_speed = (
                    sum(h["speed"] for h in hist) / len(hist) if hist else speed_limit
                )
                if prev_avg_speed > 5.0 and speed < prev_avg_speed * 0.42 and queue >= 3:
                    is_abnormal = True
                    reason = (
                        f"Simulated speed drop ({prev_avg_speed:.1f} -> {speed:.1f} m/s) "
                        f"with queue={queue}"
                    )
                elif occ > 0.72 and queue >= 4:
                    is_abnormal = True
                    reason = f"High occupancy ({occ*100:.0f}%) with queue={queue}"

            hist.append({"speed": speed, "occ": occ, "queue": float(queue)})

            if is_abnormal:
                self._streak[edge_id] = self._streak.get(edge_id, 0) + 1
            else:
                self._streak[edge_id] = 0

            if self._streak[edge_id] >= self.required_consecutive:
                last_alert = self._last_alert_time.get(edge_id, -9999.0)
                if sim_time - last_alert >= 45.0:
                    self._last_alert_time[edge_id] = sim_time
                    alerts.append(
                        {
                            "edge_id": edge_id,
                            "sim_time": sim_time,
                            "source": "simulated_traffic_sensor_anomaly",
                            "reason": reason,
                            "has_known_incident": edge_id in active_incident_edges,
                        }
                    )
        return alerts
