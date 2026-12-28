# UrbanFlow AI — Architecture

```text
Next.js + MapLibre GL JS Frontend (port 3000)
          │                    │
       REST API             WebSocket
          │                    │
FastAPI Backend (port 8000) ◄──┴── WebSocketHub (sequence numbers)
     │             │             │
SimulationManager  Intelligence  SQLite (SQLAlchemy WAL)
     │             Engine
Command Queue ───► │
     │
SimulationWorker (single dedicated thread)
     │
Eclipse SUMO + TraCI (headless, 1s timestep)
```

## Concurrency Model

1. **Single TraCI Owner:** Only `SimulationWorker` spawns and interacts with the SUMO TraCI connection.
2. **Thread-Safe Command Queue:** FastAPI endpoints enqueue `SimCommand` objects (`pause`, `resume`, `stop`, `set_speed`, `set_optimization`, `inject_incident`, `resolve_incident`, `dispatch_emergency`, `cancel_emergency`) and await a reply queue with timeout.
3. **Immutable Snapshots:** After each simulation step, the worker publishes a snapshot dictionary read lock-safely by REST routes and pushed asynchronously to WebSocket subscribers.
4. **Periodic Persistence:** Aggregated road traffic samples (`TrafficSample`) and KPI snapshots (`MetricSnapshot`) are persisted every 10 simulation seconds. High-frequency vehicle positions stay in memory.

## Coordinate Alignment

`scripts/export_geojson.py` writes `simulation/network/geo_transform.json` containing the affine parameters mapping SUMO local metres `(x, y)` to WGS84 `[lon, lat]`. `backend/app/simulation/geo.py` loads the exact same file so static roads, intersections, live vehicles, incidents, and emergency routes align pixel-perfectly.
