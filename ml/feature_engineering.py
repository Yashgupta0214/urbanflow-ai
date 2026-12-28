"""Versioned feature engineering shared by training and live inference."""

from __future__ import annotations

import pandas as pd

FEATURE_SCHEMA_VERSION = "1.0"
FEATURE_COLUMNS = [
    "vehicle_count",
    "mean_speed",
    "occupancy",
    "queue_count",
    "prev_queue",
    "inflow",
    "outflow",
    "neighbor_congestion",
    "demand_ratio",
    "capacity",
]
TARGET_COLUMN = "future_congestion_score"


def build_supervised_dataset(raw_df: pd.DataFrame, horizon_steps: int = 9) -> pd.DataFrame:
    """Pair each (run_id, edge_id, sim_time) sample with future congestion_score.

    Each step in generated SUMO data is 5s apart, so horizon_steps=9 corresponds
    to a 45-second forecast horizon. Never leaks across runs.
    """
    frames: list[pd.DataFrame] = []
    for (_run_id, _edge_id), grp in raw_df.groupby(["run_id", "edge_id"], sort=False):
        g = grp.sort_values("sim_time").copy()
        g[TARGET_COLUMN] = g["congestion_score"].shift(-horizon_steps)
        g = g.dropna(subset=[TARGET_COLUMN])
        if not g.empty:
            frames.append(g)
    if not frames:
        return pd.DataFrame(columns=FEATURE_COLUMNS + [TARGET_COLUMN, "run_id", "edge_id", "sim_time"])
    return pd.concat(frames, ignore_index=True)
