"""Congestion forecasting using RandomForestRegressor with trend-based fallback.

Clearly distinguishes between:
- 'ml_random_forest': real trained scikit-learn RandomForestRegressor loaded from disk
- 'heuristic_fallback': deterministic trend-based extrapolation when no model exists
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import joblib
import numpy as np

from app.config import settings
from app.intelligence.congestion import clamp01

logger = logging.getLogger(__name__)

# Versioned feature schema shared between ml/feature_engineering.py and inference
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


class CongestionPredictor:
    """Predicts future road congestion 30-60 simulation seconds ahead."""

    def __init__(self, model_path: str | Path | None = None) -> None:
        self.model_path = Path(model_path or settings.CONGESTION_MODEL_PATH)
        self.model: Any = None
        self.metadata: dict[str, Any] = {}
        self.mode: str = "heuristic_fallback"
        self.reload()

    def reload(self) -> None:
        if not self.model_path.exists():
            self.model = None
            self.metadata = {}
            self.mode = "heuristic_fallback"
            return

        try:
            bundle = joblib.load(self.model_path)
            if isinstance(bundle, dict) and "model" in bundle:
                schema_ver = bundle.get("schema_version")
                cols = bundle.get("feature_columns")
                if schema_ver != FEATURE_SCHEMA_VERSION or cols != FEATURE_COLUMNS:
                    logger.warning(
                        "Congestion model schema mismatch (got %s); using heuristic fallback.",
                        schema_ver,
                    )
                    self.model = None
                    self.mode = "heuristic_fallback"
                    return
                self.model = bundle["model"]
                self.metadata = {
                    k: v for k, v in bundle.items() if k != "model"
                }
            else:
                self.model = bundle
                self.metadata = {"schema_version": "legacy"}
            self.mode = "ml_random_forest"
            logger.info("Loaded trained congestion ML model from %s", self.model_path)
        except Exception as exc:
            logger.warning("Failed to load congestion model (%s); using heuristic fallback.", exc)
            self.model = None
            self.metadata = {}
            self.mode = "heuristic_fallback"

    @property
    def is_ml_active(self) -> bool:
        return self.model is not None and self.mode == "ml_random_forest"

    def get_status(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "model_loaded": self.is_ml_active,
            "model_path": str(self.model_path),
            "schema_version": FEATURE_SCHEMA_VERSION,
            "horizon_seconds": settings.FORECAST_HORIZON,
            "evaluation": self.metadata.get("metrics"),
            "trained_at": self.metadata.get("trained_at"),
        }

    def predict_batch(self, feature_rows: list[dict[str, float]]) -> list[float]:
        """Predict future_congestion_score in [0, 1] for a batch of road segments."""
        if not feature_rows:
            return []

        if self.is_ml_active:
            try:
                matrix = np.array(
                    [[float(row.get(col, 0.0)) for col in FEATURE_COLUMNS] for row in feature_rows],
                    dtype=np.float32,
                )
                preds = self.model.predict(matrix)
                return [round(clamp01(float(p)), 4) for p in preds]
            except Exception as exc:
                logger.warning("ML inference failed (%s); falling back to heuristic.", exc)

        # Transparent trend-based fallback
        results: list[float] = []
        for row in feature_rows:
            curr_occ = float(row.get("occupancy", 0.0))
            curr_queue = float(row.get("queue_count", 0.0))
            prev_queue = float(row.get("prev_queue", curr_queue))
            cap = max(float(row.get("capacity", 20.0)), 1.0)
            inflow = float(row.get("inflow", 0.0))
            outflow = float(row.get("outflow", 0.0))
            neighbor = float(row.get("neighbor_congestion", 0.0))
            mean_speed = float(row.get("mean_speed", 10.0))
            speed_component = 1.0 - clamp01(mean_speed / 13.89)
            base_score = 0.40 * clamp01(curr_occ) + 0.30 * speed_component + 0.30 * clamp01(curr_queue / cap)
            queue_trend = (curr_queue - prev_queue) / cap
            flow_imbalance = (inflow - outflow) / max(cap * 0.5, 1.0)
            predicted = base_score + 0.25 * queue_trend + 0.15 * flow_imbalance + 0.18 * (neighbor - base_score)
            results.append(round(clamp01(predicted), 4))
        return results
