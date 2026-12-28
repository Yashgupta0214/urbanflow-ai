# UrbanFlow AI — Algorithms

## 1. Congestion Scoring (`intelligence/congestion.py`)

For each directed road edge:

```text
congestion_score = clamp(0.40 * norm_occupancy + 0.30 * (1 - norm_speed) + 0.30 * norm_queue, 0, 1)
```

Classifications: `0.00–0.35` Free Flow, `0.35–0.65` Moderate, `0.65–1.00` Congested.

## 2. Congestion Prediction (`intelligence/prediction.py` + `ml/`)

- **Primary Model:** `sklearn.ensemble.RandomForestRegressor` predicting `future_congestion_score` 45 simulation seconds ahead using 10 versioned features: `vehicle_count`, `mean_speed`, `occupancy`, `queue_count`, `prev_queue`, `inflow`, `outflow`, `neighbor_congestion`, `demand_ratio`, `capacity`.
- **Evaluation Split:** Split strictly by complete simulation runs (never randomly sampling adjacent timesteps from the same run).
- **Fallback:** Transparent trend-based extrapolation when no trained model artifact is available.

## 3. Adaptive Signal Optimization (`intelligence/signal_optimizer.py`)

Evaluates valid green phases read directly from `city.net.xml`:

```text
priority_score = 0.45 * norm_queue + 0.25 * norm_wait + 0.20 * predicted_demand + 0.10 * norm_density
```

Safety constraints:
- Enforces `min_green` (default 10s) and `max_green` (default 45s).
- Starvation bonus (+0.25) when a green phase is unserved for >45s.
- Always transitions through the configured SUMO yellow and all-red clearance phases. Never synthesizes arbitrary signal strings.

## 4. Network-Aware Routing & Spillover Prevention (`route_optimizer.py`, `spillover.py`)

Uses NetworkX Dijkstra on a dynamic directed graph where edge cost is:

```text
cost = est_travel_time + queue_penalty + incident_penalty + spillover_penalty
spillover_penalty = max(0, projected_utilization - 0.80)^2 * 100
```

Full road closures exclude the edge from regular and emergency routing graphs so detours are computed automatically.

## 5. Emergency Green Corridor (`emergency_priority.py`)

Tracks active emergency vehicles along their route, looks ahead up to 2 signalized intersections, and requests compatible green phases through `SignalOptimizer` while honoring safe clearance transitions. Releases priority automatically upon mission completion or cancellation.
