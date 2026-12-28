"""Evaluate a saved UrbanFlow AI congestion model on the training CSV."""

from __future__ import annotations

import json
from pathlib import Path

import joblib

ROOT = Path(__file__).resolve().parent.parent


def main() -> None:
    model_path = ROOT / "ml" / "models" / "congestion_model.pkl"
    if not model_path.exists():
        print(f"No trained model found at {model_path}. Run ml/train_congestion.py first.")
        return
    bundle = joblib.load(model_path)
    print(json.dumps({k: v for k, v in bundle.items() if k != "model"}, indent=2))


if __name__ == "__main__":
    main()
