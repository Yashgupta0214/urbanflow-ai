<div align="center">

# 🚦 UrbanFlow AI

### *"One Connected City. Smarter Signals. Faster Emergency Response."*

<p>
  <img src="https://img.shields.io/badge/Eclipse_SUMO-1.29.0-22C55E?style=for-the-badge&logo=eclipseide&logoColor=white" alt="Eclipse SUMO" />
  <img src="https://img.shields.io/badge/FastAPI-Backend-009688?style=for-the-badge&logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Next.js_14-Frontend-0B0F14?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js" />
  <img src="https://img.shields.io/badge/TypeScript-5.x-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/MapLibre_GL-Maps-3B82F6?style=for-the-badge&logo=openstreetmap&logoColor=white" alt="MapLibre GL" />
  <img src="https://img.shields.io/badge/scikit--learn-RandomForest-F59E0B?style=for-the-badge&logo=scikitlearn&logoColor=white" alt="scikit-learn" />
  <img src="https://img.shields.io/badge/SQLite-WAL_DB-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/pytest-7%2F7_passing-22C55E?style=for-the-badge&logo=pytest&logoColor=white" alt="pytest" />
</p>

<p>
  <strong>A real-time, simulation-driven urban traffic digital twin</strong> running on actual OpenStreetMap roads of <b>Thakur Village, Kandivali East, Mumbai</b><br/>
  <code>461</code> real directed roads &nbsp;•&nbsp; <code>186</code> junctions &nbsp;•&nbsp; <code>13</code> major signalized intersections &nbsp;•&nbsp; <code>100%</code> local, zero paid APIs
</p>

[📸 Full UI Tour](#-full-application-tour) &nbsp;•&nbsp; [📊 AI Benchmarks](#-measured-ai-signal-benefit) &nbsp;•&nbsp; [✨ Capabilities](#-core-capabilities) &nbsp;•&nbsp; [🏗️ Architecture](#️-system-architecture) &nbsp;•&nbsp; [🚀 Quick Start](#-quick-start-windows-powershell) &nbsp;•&nbsp; [🧪 Testing](#-testing)

</div>

> **🛡️ Academic & Hackathon Safety Notice:** All traffic signal control, incident injection, and emergency vehicle priority execute strictly inside headless **Eclipse SUMO**. UrbanFlow AI never connects to or sends commands to real municipal traffic infrastructure or emergency dispatch services.

---

## 🎯 The Problem

Traditional urban intersections operate on **fixed-time signals** in isolation. When an accident, bottleneck, or rush-hour surge occurs:
- 🚗 Queues grow unpredictably and spill onto neighboring streets.
- 🚑 Ambulances and fire engines lose critical seconds waiting at red lights.
- 🔁 Naive rerouting simply shifts congestion from one road to the next.

**UrbanFlow AI** connects the entire city into a single intelligence loop: **Ingest → Predict → Coordinate → Reroute → Prioritize → Measure**.

---

## 📸 Full Application Tour

### 1. 🗺️ Real Mumbai Digital Twin — Live Map (`/map`)
Real OpenStreetMap roads of **Thakur Village, Kandivali East, Mumbai** rendered over watermark-free **OpenFreeMap** vector tiles (**Dark** & **Light** modes with matched road styling and crisp lane markings). Every live SUMO vehicle (car, bus, truck, motorcycle, ambulance, fire engine) aligns to exact WGS84 coordinates via `pyproj`, flanked by **10 real labeled streets**, **13 live 3-bulb traffic signals**, and a collapsible **Live Feed** panel.

![UrbanFlow AI Real Mumbai Live Map](docs/screenshots/01-live-map.png)

### 1b. ☀️ Light Mode Live Map (`/map` — Daylight Palette)
Switch instantly between **Dark** and **Light** modes with the Sun/Moon toggle in the top nav — updating the frosted UI, contrast tokens, and OpenFreeMap basemap (`dark` ↔ `positron`) with crisp grey asphalt roads and white lane markings.

![UrbanFlow AI Light Mode Live Map](docs/screenshots/01b-live-map-light.png)

---

### 2. 🎛️ Full Command Centre (`/map` — Controls, Layers & AI Benefit)
Responsive traffic operations centre (with **Dark & Light mode** toggle, obsidian-black cards, emerald/mint accents, **Plus Jakarta Sans + Geist Mono** typography, minimal rounding, and custom dropdowns) combining:
- **Left Control Panel (Mobile Bottom Sheet):** Custom scenario selector, single-row **`Start`/`Restart` · `Pause` · `Reset` · `Stop`** controls (Stop & Reset immediately clear all vehicles), **`Fixed-Time` vs `AI Optimized`** toggle with inline **`Compare`** action, **live measured AI Signal Benefit card**, speed slider (`0.5x–5.0x`), one-click **`Trigger Accident`** & **`Dispatch Ambulance`** triggers, and **8 toggle-switch map layers** (scrollbar hidden for clean focus).
- **Hover-to-Trace Routes:** Hover any vehicle on the map to reveal its full glowing route, green **`S` (Start)** pin, red **`F` (Finish)** pin, and speed in **`km/h`**.
- **Collapsible Right Intelligence Feed & Details:** Opens as a sleek frosted side sheet on desktop or a **3/4-screen bottom sheet** on mobile and tablet.
- **Centered Telemetry Pill:** Steady **`SUMO LIVE` / `IDLE`** status indicator that stays stable across brief WebSocket reconnects.

![UrbanFlow AI Full Command Centre](docs/screenshots/02-command-centre.png)

---

### 2b. 🧭 Interactive Hover Route Comparison (`/map`)
Hover over **any moving vehicle** to inspect both its **Normal Route** (`┄` dashed amber) and **AI Optimized Route** (`━` solid glowing green) directly on the real Mumbai map, with **`S` (Start)** and **`F` (Finish)** pins and a **non-blocking bottom route bar** showing vehicle type, speed (`49 km/h`), origin/destination streets, and live AI route recommendation.

![UrbanFlow AI Hover Route Comparison](docs/screenshots/09-hover-route-comparison.jpg)

---

### 3. 📋 Network Overview (`/overview`)
Executive summary displaying real-time **Active Vehicles** (`63`), **Avg Network Speed** (`8.7 m/s`, avg delay `6.6s`), **Congestion Index** (`1.7%`), **Active Incidents**, **Recent AI Signal Decisions** with exact priority scores & timestamps, and **Active Emergency Missions**.

![UrbanFlow AI Network Overview](docs/screenshots/03-overview.png)

---

### 4. 🧠 Traffic Forecast — Next 45 Seconds (`/predictions`)
Plain-English congestion forecasting powered by a trained **`RandomForestRegressor`** (`9,984` samples across `4` real SUMO runs, held-out error **`±5.8%` MAE**, with transparent trend fallback). Shows **Right Now vs In 45 Seconds** (`%` congested), real street names (`Ram Bharose Road`, `Samata Nagar Road`, `Dattani Park Road`, `Thakur Village Road`), clear status badges (`Clear`, `Slowing`, `Heavy Jam`), trend arrows (`Rising`, `Clearing`, `Steady`), waiting cars, and speed in **`km/h`**.

![UrbanFlow AI Traffic Forecast](docs/screenshots/04-predictions.png)

---

### 5. 🚑 Emergency Dispatch & Green Corridor (`/emergency`)
Dispatches real **Ambulances** or **Fire Engines** directly into SUMO with network-aware Dijkstra routing, **`Preview Alt Route`** comparison (showing recommended vs baseline shortest path and avoided roads), estimated vs actual arrival time, lookahead **green corridor** signal preemption, and mission cancellation.

![UrbanFlow AI Emergency Dispatch](docs/screenshots/05-emergency.png)

---

### 6. ⚠️ Incident & Road Closure Management (`/incidents`)
Injects **real reversible TraCI lane restrictions** (`Accident`, `Partial Blockage`, `Full Road Closure`, `Construction`) with configurable severity and duration, tracks full incident history with one-click **Resolve & Restore Road**, and monitors **Simulated Traffic Sensor Anomaly Detections** for sustained speed drops and occupancy spikes.

![UrbanFlow AI Incidents & Closures](docs/screenshots/06-incidents.png)

---

### 7. 🧪 Scenario Lab (`/scenario-lab`)
Provides **6 predefined scenarios** (`Normal Traffic`, `Rush Hour`, `Arterial Accident`, `Road Closure`, `Emergency Response`, and flagship **`Compound Emergency (Demo)`**), configurable **Vehicle Demand** (`10–200`), **Random Seed**, **Live Duration**, **Control Mode**, and the one-click **`Run Fixed vs AI Comparison`** benchmark runner.

![UrbanFlow AI Scenario Lab](docs/screenshots/07-scenario-lab.png)

---

### 8. 📊 Performance Analytics & Benchmarks (`/analytics`)
Side-by-side **Fixed-Time vs AI-Optimized** comparison charts and live time-series plots (**Congestion & Spillover Over Time**, **Average Speed & Total Queue**). Every number comes strictly from real sequential SUMO simulation runs stored in SQLite — zero hardcoded values.

![UrbanFlow AI Performance Analytics](docs/screenshots/08-analytics.png)

---

## 📊 Measured AI Signal Benefit

Benchmark run **`cmp_c1c42db9`** executed sequentially inside **Eclipse SUMO** on identical network, demand (`100` vehicles), scenario (`compound_emergency`), and random seed (`42`):

| Metric | ⏱️ Fixed-Time Baseline | 🤖 AI Optimized | 📈 Measured Change |
| --- | :---: | :---: | :---: |
| **Total Queue Length** | `14.89` | **`11.00`** | 🟢 **-26.12% shorter queues** |
| **Throughput (completed)** | `16` | **`18`** | 🟢 **+12.50% more vehicles cleared** |
| **Average Network Speed** | `8.30 m/s` | **`8.69 m/s`** | 🟢 **+4.70% faster** |
| **Congestion Index** | `0.0178` | **`0.0168`** | 🟢 **-5.62% lower congestion** |
| **Spillover Index** | `0.0007` | `0.0007` | ⚪ `0.00%` |
| **Avg Delay (90s window)** | `11.64 s` | `12.07 s` | 🟡 `+3.69%` *(short 90s run; 2 extra trips completed)* |

---

## ✨ Core Capabilities

| Icon | Feature | Technical Implementation |
| :---: | --- | --- |
| 🚦 | **Real SUMO + TraCI Simulation** | Headless **Eclipse SUMO 1.29.0** moving multi-class vehicles (`car`, `bus`, `truck`, `motorcycle`, `ambulance`, `fire_engine`) with 1s timesteps and anti-deadlock tuning (`--time-to-teleport 45`). |
| 🌍 | **Real OpenStreetMap Network** | Kandivali East (`real_map.osm`) with real street names preserved via `--output.street-names true`. |
| 🎯 | **Zero-Drift Geospatial Alignment** | `backend/app/simulation/geo.py` uses `sumolib` + `pyproj` (`convertXY2LonLat`) so every live vehicle matches `roads.geojson` with `0.00m` drift. |
| 🛣️ | **Inline Queues & Hover Routes** | Groups vehicles per road front-to-back (`12m` min bumper gap). **Hover any vehicle** to reveal its full glowing route, **`S` (Start)** pin, **`F` (Finish)** pin, and speed in **`km/h`**. |
| 🧠 | **ML Congestion Prediction** | `RandomForestRegressor` trained on **9,984 samples across 4 complete SUMO runs** with strict run-level split (`rush_s2` held out: `MAE = 0.0583`, `RMSE = 0.0844`, `R² = 0.1957`, 45s horizon) + transparent trend fallback. |
| 🔄 | **Adaptive Signal Coordination** | Scores real SUMO `<tlLogic>` phases by queue, waiting time, predicted demand, density, **downstream spillover guard**, anti-starvation boost (`> 25s`), and safe yellow/all-red clearance transitions. |
| 🚑 | **Emergency Green Corridor** | Dispatches live ambulances/fire engines into SUMO with Dijkstra routing, lookahead signal preemption, completion tracking, and automatic normal-signal restoration. |
| ⚠️ | **Reversible Incidents & Anomalies** | Applies real TraCI lane closures/slowdowns (`ACCIDENT`, `PARTIAL_BLOCKAGE`, `FULL_ROAD_CLOSURE`, `CONSTRUCTION`), restores original permissions on resolution, and detects sustained sensor anomalies. |
| 🧭 | **Alternative Route Recommender** | NetworkX Dijkstra compares spillover/incident-aware detours against the shortest path, highlighting avoided roads and estimated time saved. |
| 🌓 | **Dark & Light Mode + Responsive UI** | Persistent `localStorage` theme switching (obsidian dark / crisp light) with matching OpenFreeMap `dark` & `positron` basemaps, theme-aware Recharts, custom `Select` dropdowns, WCAG-tuned contrast, and **3/4-screen mobile/tablet bottom sheets** keeping the map front-and-center. |

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    UI["🖥️ Next.js 14 + MapLibre GL JS<br/>(OpenFreeMap Dark Vector Tiles)"]
    REST["⚡ FastAPI REST API (/api/v1)"]
    WS["🔌 WebSocketHub (Sequenced Live Stream)"]
    DB["💾 SQLite (SQLAlchemy WAL Mode)"]
    MGR["🎛️ SimulationManager (Lifecycle + Command Queue)"]
    AI["🧠 Hybrid AI Engine<br/>(RandomForest • Signal Optimizer • Dijkstra • Spillover)"]
    WRK["🧵 SimulationWorker (Single TraCI Thread)"]
    SUMO["🚦 Eclipse SUMO 1.29 + TraCI<br/>(Thakur Village, Kandivali East, Mumbai)"]

    UI <-->|REST| REST
    UI <-->|WebSocket| WS
    REST --> MGR
    REST --> DB
    MGR -->|Thread-Safe Queue| WRK
    WRK <-->|TraCI| SUMO
    WRK --> AI
    WRK --> DB
    WRK --> WS
```

> **🔒 Concurrency Guarantee:** Only the single `SimulationWorker` thread owns and calls TraCI. FastAPI routes enqueue typed `SimCommand` objects and read immutable snapshot dictionaries — preventing race conditions.

---

## 🧰 Tech Stack

<table>
  <tr>
    <th>Layer</th>
    <th>Technologies</th>
  </tr>
  <tr>
    <td><strong>🎨 Frontend</strong></td>
    <td>
      <img src="https://img.shields.io/badge/Next.js-14-000?style=flat-square&logo=nextdotjs" />
      <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=000" />
      <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white" />
      <img src="https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" />
      <img src="https://img.shields.io/badge/MapLibre_GL-4-396CB2?style=flat-square&logo=openstreetmap&logoColor=white" />
      <img src="https://img.shields.io/badge/Zustand-5-443E38?style=flat-square" />
      <img src="https://img.shields.io/badge/TanStack_Query-5-FF4154?style=flat-square&logo=reactquery&logoColor=white" />
      <img src="https://img.shields.io/badge/Recharts-2-22B5BF?style=flat-square" />
    </td>
  </tr>
  <tr>
    <td><strong>⚙️ Backend</strong></td>
    <td>
      <img src="https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white" />
      <img src="https://img.shields.io/badge/FastAPI-REST_+_WS-009688?style=flat-square&logo=fastapi&logoColor=white" />
      <img src="https://img.shields.io/badge/Uvicorn-ASGI-2C3E50?style=flat-square" />
      <img src="https://img.shields.io/badge/SQLAlchemy-2-D71F00?style=flat-square&logo=sqlalchemy&logoColor=white" />
      <img src="https://img.shields.io/badge/SQLite-WAL-003B57?style=flat-square&logo=sqlite&logoColor=white" />
      <img src="https://img.shields.io/badge/Pydantic-v2-E92063?style=flat-square&logo=pydantic&logoColor=white" />
    </td>
  </tr>
  <tr>
    <td><strong>🚦 Simulation &amp; Geo</strong></td>
    <td>
      <img src="https://img.shields.io/badge/Eclipse_SUMO-1.29.0-22C55E?style=flat-square" />
      <img src="https://img.shields.io/badge/TraCI-Live_Control-16A34A?style=flat-square" />
      <img src="https://img.shields.io/badge/sumolib_+_pyproj-WGS84-2563EB?style=flat-square" />
      <img src="https://img.shields.io/badge/OpenFreeMap-Dark_%26_Light_Vector-64748B?style=flat-square&logo=openstreetmap&logoColor=white" />
    </td>
  </tr>
  <tr>
    <td><strong>🤖 AI &amp; Optimization</strong></td>
    <td>
      <img src="https://img.shields.io/badge/scikit--learn-RandomForest-F7931E?style=flat-square&logo=scikitlearn&logoColor=white" />
      <img src="https://img.shields.io/badge/NetworkX-Dijkstra-3B82F6?style=flat-square" />
      <img src="https://img.shields.io/badge/NumPy-Scientific-013243?style=flat-square&logo=numpy&logoColor=white" />
      <img src="https://img.shields.io/badge/Pandas-Data-150458?style=flat-square&logo=pandas&logoColor=white" />
      <img src="https://img.shields.io/badge/Joblib-Persistence-64748B?style=flat-square" />
    </td>
  </tr>
</table>

---

## 🚀 Quick Start (Windows PowerShell)

### 1️⃣ Backend Setup
```powershell
py -3.12 -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt pyproj
```

### 2️⃣ Start Backend Server
```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```
📖 Interactive API Docs: **`http://127.0.0.1:8000/docs`**

### 3️⃣ Frontend Setup & Start *(new terminal)*
```powershell
Set-Location frontend
npm.cmd install
npm.cmd run dev
```
*(If port `3000` is occupied, use `npx.cmd next dev --port 3001`.)*

🌐 Open **`http://localhost:3000/map`** (or `:3001/map`), select **Compound Emergency (Demo)**, and click **Start**.

### 🔄 Optional: Re-import Real OSM Map or Retrain ML Model
```powershell
# Re-fetch & rebuild Thakur Village, Kandivali East OSM network
backend\.venv\Scripts\python.exe scripts\fetch_real_osm.py
backend\.venv\Scripts\python.exe scripts\import_real_osm.py
backend\.venv\Scripts\python.exe scripts\generate_demand.py --vehicles 100 --seed 42 --duration 600

# Retrain RandomForest congestion predictor from real SUMO runs
backend\.venv\Scripts\python.exe ml\data_generation.py
backend\.venv\Scripts\python.exe ml\train_congestion.py
```

---

## 📂 Project Structure

```text
urbanflow-ai/
├── 🖥️ frontend/
│   ├── app/                # 8 Next.js App Router pages
│   ├── components/         # CityMap, LeftControlPanel, RightDetailPanel, BottomBar, TopNav, Select
│   ├── hooks/              # useSimSocket (auto-reconnect + sequence resync)
│   ├── stores/             # Zustand simulation & theme (dark/light) stores
│   ├── lib/                # Typed REST API client
│   ├── public/data/        # Exported real OSM roads.geojson & intersections.geojson
│   └── types/              # Shared TypeScript interfaces
├── ⚙️ backend/
│   ├── app/
│   │   ├── api/            # REST endpoints (/api/v1) + WebSocket stream
│   │   ├── database/       # SQLAlchemy WAL engine & 9 ORM models
│   │   ├── intelligence/   # congestion, prediction, signal_optimizer, route_optimizer, spillover, emergency_priority
│   │   ├── schemas/        # Pydantic v2 request/response schemas
│   │   ├── services/       # comparison, scenarios, anomaly, ws_hub
│   │   ├── simulation/     # manager, worker, tls_registry, network_graph, geo (pyproj)
│   │   ├── config.py
│   │   └── main.py
│   └── tests/              # Unit + live SUMO integration tests (pytest)
├── 🧠 ml/                  # data_generation, feature_engineering, train_congestion, evaluate_model, models/
├── 🛠️ scripts/             # fetch_real_osm, import_real_osm, generate_network, generate_demand, export_geojson, validate_network
├── 🚦 simulation/          # city.net.xml, real_map.osm, scenarios/*.json, geo_transform.json
├── 📚 docs/                # architecture.md, api.md, algorithms.md, demo-script.md, screenshots/
└── .env.example
```

---

## Railway Deployment

Create two Railway services from this repository:

- **Backend:** set Root Directory to `/` and Dockerfile to `Dockerfile.backend`. Railway will expose the service using `PORT`.
- **Frontend:** set Root Directory to `/frontend` and use `frontend/railway.json`.

Set `BACKEND_URL` on the frontend service to the backend service's public Railway URL, for example:

```text
BACKEND_URL=https://urbanflow-backend-production.up.railway.app
```

The frontend reads `BACKEND_URL` when its server starts and proxies `/api/v1/*` and WebSocket traffic through it. In Railway, use the actual backend service URL (or a reference variable such as `http://${{backend.RAILWAY_PRIVATE_DOMAIN}}:8000` if the backend service is named `backend` and its `PORT` is set to `8000`). The frontend start command must be `npm start`. Check `/api/v1/health` and `/api/v1/scenarios` on the frontend's public domain after deployment. On the backend service, set `CORS_ORIGINS` to the frontend public URL if using a custom domain.

---

## 🧪 Testing

```powershell
# Backend unit + live SUMO lifecycle tests
backend\.venv\Scripts\python.exe -m pytest backend\tests -v

# Frontend TypeScript check
Set-Location frontend
npx.cmd tsc --noEmit
```

✅ **7/7 pytest tests passing** &nbsp;•&nbsp; ✅ **0 TypeScript errors**

---

## 📚 Documentation

| Doc | Contents |
| --- | --- |
| 🏗️ [docs/architecture.md](docs/architecture.md) | System diagram, single-worker TraCI concurrency, coordinate alignment |
| 🔌 [docs/api.md](docs/api.md) | Complete REST API & WebSocket event reference |
| 🧠 [docs/algorithms.md](docs/algorithms.md) | Congestion scoring, RandomForest schema, adaptive signals, spillover math |
| 🎤 [docs/demo-script.md](docs/demo-script.md) | 3–4 minute hackathon judge demonstration script |

---

<div align="center">

Built with ❤️ for **Smart Cities & CivicTech** — powered by real **Eclipse SUMO** simulation & real **OpenStreetMap** geography.

</div>
