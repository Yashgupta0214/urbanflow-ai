"use client";

import { AlertTriangle, Clock, Gauge, Network, Siren, Users } from "lucide-react";
import { useSimStore } from "@/stores/useSimStore";

export function BottomBar() {
  const snapshot = useSimStore((s) => s.snapshot);
  const wsConnected = useSimStore((s) => s.wsConnected);
  const lastError = useSimStore((s) => s.lastError);
  const setLastError = useSimStore((s) => s.setLastError);
  const m = snapshot?.metrics;
  const isSumoActive =
    snapshot?.data_source === "SUMO_TRACI_LIVE" && snapshot?.status === "RUNNING";
  const isLive = isSumoActive && wsConnected;
  const isReconnecting = isSumoActive && !wsConnected;

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-1.5 lg:left-1/2 lg:right-auto lg:max-w-[calc(100%-96px)] lg:-translate-x-1/2">
      {lastError && (
        <button
          onClick={() => setLastError(null)}
          className="pointer-events-auto maps-glass max-w-full truncate rounded-md border-[#FF453A]/40 px-3 py-1 text-[0.6875rem] text-[#FF6961] lg:max-w-md"
          title={lastError}
        >
          {lastError}
        </button>
      )}

      {/* Minimal floating telemetry bar (full-width clean strip on mobile, centered pill on desktop) */}
      <div className="pointer-events-auto maps-glass no-scrollbar flex w-full items-center justify-between gap-3 overflow-x-auto whitespace-nowrap rounded-lg px-3.5 py-2 text-[0.6875rem] lg:w-auto lg:justify-center lg:gap-3.5 lg:px-4 lg:py-1.5">
        <div className="flex items-center gap-1.5">
          <Clock className="h-3 w-3 text-uf-dim" />
          <span className="font-mono font-semibold text-white">
            {(m?.sim_time ?? 0).toFixed(0)}s
          </span>
        </div>

        <span className="h-3 w-px bg-white/10" />

        <div className="flex items-center gap-1.5">
          <Users className="h-3 w-3 text-[#6EE7B7]" />
          <span className="font-mono font-semibold text-white">
            {m?.active_vehicles ?? 0}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Gauge className="h-3 w-3 text-[#30D158]" />
          <span className="font-mono font-semibold text-white">
            {Math.round((m?.average_speed ?? 0) * 3.6)}
          </span>
          <span className="text-[0.625rem] text-uf-dim">km/h</span>
        </div>

        <div className="hidden items-center gap-1.5 sm:flex">
          <Network className="h-3 w-3 text-[#FFD60A]" />
          <span className="font-mono font-semibold text-white">
            {((m?.congestion_index ?? 0) * 100).toFixed(0)}%
          </span>
        </div>

        {(m?.active_incidents ?? 0) > 0 && (
          <div className="flex items-center gap-1 rounded bg-[#FF453A]/15 px-2 py-0.5 text-[0.625rem] font-semibold text-[#FF6961]">
            <AlertTriangle className="h-3 w-3" />
            <span className="font-mono">{m?.active_incidents}</span>
          </div>
        )}

        {(m?.active_emergencies ?? 0) > 0 && (
          <div className="flex items-center gap-1 rounded bg-[#34D399]/15 px-2 py-0.5 text-[0.625rem] font-semibold text-[#6EE7B7]">
            <Siren className="h-3 w-3" />
            <span className="font-mono">{m?.active_emergencies}</span>
          </div>
        )}

        <span className="hidden h-3 w-px bg-white/10 md:block" />

        <span className="hidden items-center gap-1.5 font-mono text-[0.625rem] text-uf-muted md:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isLive ? "bg-[#30D158]" : isReconnecting ? "bg-[#FFD60A]" : "bg-uf-dim"
            }`}
          />
          {isLive || isReconnecting ? "SUMO LIVE" : "IDLE"}
        </span>
      </div>
    </div>
  );
}
