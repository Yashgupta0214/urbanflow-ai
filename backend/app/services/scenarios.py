"""Scenario configuration loader and validator."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.config import settings


def load_scenarios() -> list[dict[str, Any]]:
    sdir = Path(settings.SCENARIOS_DIR)
    if not sdir.exists():
        return []
    scenarios: list[dict[str, Any]] = []
    for path in sorted(sdir.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            scenarios.append(data)
        except Exception:
            continue
    return scenarios


def get_scenario(scenario_id: str) -> dict[str, Any] | None:
    for sc in load_scenarios():
        if sc.get("scenario_id") == scenario_id:
            return sc
    return None
