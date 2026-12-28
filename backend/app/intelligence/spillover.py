"""Spillover penalty and network-wide spillover index calculations."""

from __future__ import annotations


def compute_spillover_penalty(projected_utilization: float, threshold: float = 0.85) -> float:
    """Quadratic spillover penalty when projected road utilization exceeds threshold."""
    excess = max(0.0, projected_utilization - threshold)
    return round(excess * excess * 100.0, 4)


def compute_spillover_index(road_states: list[dict], threshold: float = 0.70) -> float:
    """Measure capacity stress across roads (0 = none, 1 = severe network spillover).

    Considers both the fraction of roads exceeding the stress threshold and the
    severity of overshoot relative to capacity.
    """
    if not road_states:
        return 0.0

    stress_sum = 0.0
    for road in road_states:
        cap = max(int(road.get("capacity", 1)), 1)
        veh = int(road.get("vehicle_count", 0))
        occ = float(road.get("occupancy", 0.0))
        utilization = max(occ, veh / cap)
        if utilization > threshold:
            stress_sum += min(1.0, (utilization - threshold) / (1.0 - threshold + 1e-6))

    return round(min(1.0, stress_sum / len(road_states)), 4)
