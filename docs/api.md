# UrbanFlow AI — REST & WebSocket API

Base URL: `http://127.0.0.1:8000/api/v1`

Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`

## Endpoints

### System
- `GET /health` — Backend health, SUMO availability, active simulation ID, ML model status.
- `GET /settings` / `POST /settings` — Read/update runtime optimizer and threshold settings.

### Simulations
- `POST /simulations` — Create a new simulation session.
- `GET /simulations` / `GET /simulations/{id}` — List/inspect simulations.
- `POST /simulations/{id}/start` — Spawn SUMO + TraCI worker.
- `POST /simulations/{id}/pause` / `resume` / `reset` / `stop` — Lifecycle controls.
- `POST /simulations/{id}/speed` — Adjust `speed_multiplier` (0.25x–10x).
- `GET /simulations/{id}/snapshot` — Latest full live snapshot.
- `GET /simulations/{id}/metrics` — Historical KPI time-series.

### Network
- `GET /network/geojson` — Combined roads & intersections GeoJSON.
- `GET /network/roads` / `GET /network/roads/{edge_id}` — Road metadata.
- `GET /network/intersections` — Junction metadata.
- `GET /network/signals` — Real SUMO traffic-light programs inspected from `city.net.xml`.

### Intelligence, Incidents & Emergency
- `POST /simulations/{id}/optimization` — Toggle `fixed` vs `optimized` mode or adjust signal timing bounds.
- `GET /simulations/{id}/decisions` — Logged adaptive signal decisions.
- `GET /simulations/{id}/predictions` — Current vs +45s forecasted road congestion.
- `GET /simulations/{id}/routes` — Network-aware route preview.
- `POST /simulations/{id}/incidents` / `GET /simulations/{id}/incidents` / `POST /simulations/{id}/incidents/{inc_id}/resolve`
- `POST /simulations/{id}/emergency-missions` / `GET /simulations/{id}/emergency-missions` / `POST /simulations/{id}/emergency-missions/{m_id}/cancel`

### Scenarios & Comparisons
- `GET /scenarios` — List predefined scenario JSON configurations.
- `POST /simulations/compare` — Launch sequential Fixed vs AI comparison.
- `GET /comparisons` / `GET /comparisons/{id}` — Inspect real measured comparison results.

## WebSocket Stream

`ws://127.0.0.1:8000/api/v1/simulations/{simulation_id}/stream`

Delivers sequenced JSON frames:
- `simulation_snapshot` (vehicles, roads, signals, incidents, emergency missions, metrics, decisions)
- `simulation_status`
- `incident_created` / `incident_resolved`
- `emergency_dispatched` / `emergency_completed`

Send `{"type": "resync"}` to request an immediate fresh snapshot.
