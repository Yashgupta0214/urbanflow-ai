# UrbanFlow AI — Hackathon Demo Script

**Scenario:** Compound Emergency (`rush_hour` + arterial blockage + ambulance green corridor)

**Duration:** ~3–4 minutes

1. **Introduce the problem (20s):** Fixed-time traffic lights optimize nothing across the network, causing queues to spill onto neighboring roads and delaying ambulances.
2. **Open `/map` (15s):** Show the dark synthetic 3×3 SUMO digital twin with 9 signalized intersections, arterial corridors, and the intentional bottleneck (`B1→B2`).
3. **Start simulation (20s):** Select *Compound Emergency (Demo)* in *AI Optimized* mode and click **Start**. Point out live moving vehicles streamed directly from Eclipse SUMO via TraCI and WebSockets.
4. **Inspect congestion & signals (25s):** Click a road segment to show live speed, occupancy, queue, congestion score, and +45s forecast. Click an intersection to show its current SUMO phase, green direction, and live AI optimizer reasoning.
5. **Show incident injection & anomaly detection (30s):** Either wait for the scheduled arterial blockage on `A1B1` (t=25s) or click **Trigger Accident (A1→B1)**. Show the red incident marker and open `/incidents` to inspect simulated sensor anomaly detections and real reversible TraCI lane restrictions.
6. **Show ambulance dispatch & green corridor (40s):** Click **Dispatch Ambulance** (or inspect the scheduled emergency mission). Click the blue ambulance or open `/emergency` to show:
   - Network-aware Dijkstra detour avoiding the blocked arterial.
   - Upcoming signalized intersections marked `REQUESTED` (blue pulse on the map).
   - Plain-English explanation generated from actual mission state.
7. **Show predictions (`/predictions`, 20s):** Toggle between current and +45s predicted congestion and point out the trained `RandomForestRegressor` badge with real held-out test metrics (MAE, RMSE, R²).
8. **Show Fixed vs AI benchmark (`/scenario-lab` → `/analytics`, 30s):** Run or display a completed Fixed vs AI comparison showing real measured delay, queue, speed, throughput, congestion, and spillover differences—zero hardcoded numbers.
9. **Close:** Emphasize the modular architecture, real SUMO simulation, safety-constrained signal phases, and simulation-only boundary.
