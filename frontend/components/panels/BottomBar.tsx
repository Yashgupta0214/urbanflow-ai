"use client";

import { AlertTriangle, Clock, Gauge, Network, Siren, Users } from "lucide-react";
import { useSimStore } from "@/stores/useSimStore";

export function BottomBar() {
  const snapshot = useSimStore((s) => s.snapshot);
  const wsConnected = useSimStore((s) => s.wsConnected);
  const lastError = useSimStore((s) => s.lastError);
  const setLastError = useSimStore((s) => s.setLastError);
  const m = snapshot?.metrics;

  return (
    <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded border border-uf-border bg-uf-surface/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
      {/* Live KPIs */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5 text-uf-dim" />
          <span className="text-uf-dim">Time:</span>
          <span className="font-mono font-medium text-uf-text">{(m?.sim_time ?? 0).toFixed(0)}s</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Users className="h-3.5 w-3.5 text-sky-400" />
          <span className="text-uf-dim">Vehicles:</span>
          <span className="font-mono font-medium text-uf-text">{m?.active_vehicles ?? 0}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Gauge className="h-3.5 w-3.5 text-emerald-400" />
          <span className="text-uf-dim">Avg Speed:</span>
          <span className="font-mono font-medium text-uf-text">{Math.round((m?.average_speed ?? 0) * 3.6)} km/h</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Network className="h-3.5 w-3.5 text-amber-400" />
          <span className="text-uf-dim">Congestion:</span>
          <span className="font-mono font-medium text-uf-text">{((m?.congestion_index ?? 0) * 100).toFixed(0)}%</span>
        </div>
        <div className="flex items-center gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
          <span className="text-uf-dim">Incidents:</span>
          <span className="font-mono font-medium text-uf-text">{m?.active_incidents ?? 0}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Siren className="h-3.5 w-3.5 text-blue-400" />
          <span className="text-uf-dim">Emergencies:</span>
          <span className="font-mono font-medium text-uf-text">{m?.active_emergencies ?? 0}</span>
        </div>
      </div>

      {/* Right status / error */}
      <div className="flex items-center gap-2">
        {lastError && (
          <button
            onClick={() => setLastError(null)}
            className="max-w-xs truncate rounded border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[11px] text-red-400"
            title={lastError}
          >
            {lastError}
          </button>
        )}
        <span className="rounded border border-uf-border bg-uf-secondary px-2 py-0.5 font-mono text-[10px] text-uf-muted">
          {snapshot?.data_source === "SUMO_TRACI_LIVE" && wsConnected
            ? "LIVE: SUMO + TraCI"
            : "SUMO IDLE"}
        </span>
      </div>
    </div>
  );
}
