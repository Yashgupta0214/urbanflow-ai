"""Road segment congestion scoring and classification."""

from __future__ import annotations

from app.config import settings


def clamp01(value: float) -> float:
    return max(0.0, min(1.0, float(value)))


def compute_congestion_score(
    occupancy: float,
    mean_speed: float,
    speed_limit: float,
    queue_count: int,
    capacity: int,
) -> float:
    """Compute normalized congestion score in [0, 1].

    Formula:
        congestion_score = 0.40 * norm_occupancy + 0.30 * (1 - norm_speed) + 0.30 * norm_queue
    """
    norm_occupancy = clamp01(occupancy)
    eff_limit = max(speed_limit, 1.0)
    norm_speed = clamp01(mean_speed / eff_limit)
    eff_cap = max(capacity, 1)
    norm_queue = clamp01(queue_count / eff_cap)

    score = 0.40 * norm_occupancy + 0.30 * (1.0 - norm_speed) + 0.30 * norm_queue
    return round(clamp01(score), 4)


def classify_congestion(
    score: float,
    moderate_threshold: float | None = None,
    high_threshold: float | None = None,
) -> str:
    """Classify congestion score into FREE_FLOW, MODERATE, or CONGESTED."""
    mod = moderate_threshold if moderate_threshold is not None else settings.CONGESTION_MODERATE_THRESHOLD
    high = high_threshold if high_threshold is not None else settings.CONGESTION_HIGH_THRESHOLD
    if score >= high:
        return "CONGESTED"
    if score >= mod:
        return "MODERATE"
    return "FREE_FLOW"
