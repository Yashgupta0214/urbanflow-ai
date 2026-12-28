"""Train RandomForestRegressor congestion prediction model with run-level train/test split."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from feature_engineering import (
    FEATURE_COLUMNS,
    FEATURE_SCHEMA_VERSION,
    TARGET_COLUMN,
    build_supervised_dataset,
)

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(ROOT / "ml" / "data" / "sumo_training.csv"))
    parser.add_argument("--model-out", default=str(ROOT / "ml" / "models" / "congestion_model.pkl"))
    args = parser.parse_args()

    raw_df = pd.read_csv(args.data)
    df = build_supervised_dataset(raw_df, horizon_steps=9)
    runs = sorted(df["run_id"].unique().tolist())
    if len(runs) < 2:
        raise ValueError("Need at least 2 complete simulation runs for run-level train/test split.")

    # Split strictly by complete simulation runs (hold out last run for unbiased test evaluation)
    test_run = runs[-1]
    train_df = df[df["run_id"] != test_run]
    test_df = df[df["run_id"] == test_run]

    X_train = train_df[FEATURE_COLUMNS].to_numpy(dtype=np.float32)
    y_train = train_df[TARGET_COLUMN].to_numpy(dtype=np.float32)
    X_test = test_df[FEATURE_COLUMNS].to_numpy(dtype=np.float32)
    y_test = test_df[TARGET_COLUMN].to_numpy(dtype=np.float32)

    model = RandomForestRegressor(
        n_estimators=100,
        max_depth=12,
        min_samples_leaf=4,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train, y_train)
    preds = np.clip(model.predict(X_test), 0.0, 1.0)

    mae = float(mean_absolute_error(y_test, preds))
    rmse = float(np.sqrt(mean_squared_error(y_test, preds)))
    r2 = float(r2_score(y_test, preds))

    metrics = {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "r2": round(r2, 4),
        "train_runs": [r for r in runs if r != test_run],
        "test_run": test_run,
        "train_samples": int(len(train_df)),
        "test_samples": int(len(test_df)),
        "horizon_seconds": 45,
    }

    bundle = {
        "model": model,
        "schema_version": FEATURE_SCHEMA_VERSION,
        "feature_columns": FEATURE_COLUMNS,
        "target_column": TARGET_COLUMN,
        "metrics": metrics,
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }
    out_path = Path(args.model_out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(bundle, out_path)

    print(f"Model saved -> {out_path}")
    print(f"Held-out run ({test_run}) metrics: MAE={mae:.4f}, RMSE={rmse:.4f}, R2={r2:.4f}")


if __name__ == "__main__":
    main()
