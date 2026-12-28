"use client";

import { AlertTriangle, CheckCircle2, Info, Radio, Route, Siren, X } from "lucide-react";
import { api } from "@/lib/api";
import { friendlyDecisionText, friendlyTlsName, mpsToKmh } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";

function StatRow({ label, value, valueClass = "text-uf-text" }: { label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between border-b border-uf-border/50 py-1 text-[11px]">
      <span className="text-uf-dim">{label}</span>
      <span className={`font-mono font-medium ${valueClass}`}>{value}</span>
    </div>
  );
}

export function RightDetailPanel() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const snapshot = useSimStore((s) => s.snapshot);
  const selected = useSimStore((s) => s.selected);
  const setSelected = useSimStore((s) => s.setSelected);
  const setLastError = useSimStore((s) => s.setLastError);

  const handleResolve = async (incId: string) => {
    if (!activeSimId) return;
    try {
      await api.resolveIncident(activeSimId, incId);
    } catch (e: any) {
      setLastError(e.message);
    }
  };

  if (!selected) {
    // Show compact live network & AI decision feed when nothing specific is clicked
    const decisions = snapshot?.recent_decisions || [];
    const activeMissions = (snapshot?.emergency_missions || []).filter(
      (m) => !["COMPLETED", "CANCELLED"].includes(m.status)
    );
    return (
      <aside className="absolute right-3 top-3 z-20 flex max-h-[calc(100%-80px)] w-72 flex-col gap-2.5 overflow-y-auto rounded border border-uf-border bg-uf-surface/95 p-3 shadow-lg backdrop-blur">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-uf-muted">
          <Info className="h-3.5 w-3.5" />
          Live Intelligence Feed
        </div>

        <div className="rounded border border-uf-border bg-uf-secondary p-2 text-[11px] text-uf-muted">
          Click any road segment, signalized intersection, incident marker, or ambulance on the map to inspect real-time SUMO telemetry.
        </div>

        {activeMissions.length > 0 && (
          <div>
            <div className="mb-1 flex items-center gap-1 text-[11px] font-medium text-blue-400">
              <Siren className="h-3.5 w-3.5" /> Active Emergency ({activeMissions.length})
            </div>
            {activeMissions.map((m) => (
              <button
                key={m.id}
                onClick={() => setSelected({ kind: "emergency", id: m.id })}
                className="mb-1 w-full rounded border border-blue-500/30 bg-blue-500/10 p-2 text-left text-[11px] hover:bg-blue-500/20"
              >
                <div className="flex items-center justify-between font-medium text-uf-text">
                  <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>
                  <span className="font-mono text-[10px] text-blue-400">{m.status}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-uf-muted">
                  {m.origin_edge} → {m.destination_edge}
                </div>
              </button>
            ))}
          </div>
        )}

        <div>
          <div className="mb-1 text-[11px] font-medium text-uf-muted">Recent Signal Decisions</div>
          {decisions.length === 0 ? (
            <div className="rounded border border-uf-border bg-uf-bg p-2 text-[11px] text-uf-dim">
              {snapshot?.control_mode === "fixed"
                ? "Running fixed-time SUMO signal program."
                : "Start simulation in AI Optimized mode to see live adaptive decisions."}
            </div>
          ) : (
            <div className="space-y-1.5">
              {decisions.slice(0, 6).map((d, i) => (
                <div
                  key={`${d.tls_id}-${d.sim_time}-${i}`}
                  className={`rounded border p-2 text-[10px] ${
                    d.emergency_priority
                      ? "border-blue-500/40 bg-blue-500/10"
                      : "border-uf-border bg-uf-secondary"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-medium text-uf-text">
                    <span className="truncate">{friendlyTlsName(d.tls_id)}</span>
                    <span className="shrink-0 font-mono text-[10px] text-uf-dim">{d.sim_time}s</span>
                  </div>
                  <div className="mt-0.5 leading-snug text-uf-muted">
                    {friendlyDecisionText(d.decision_reason)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  let content: React.ReactNode = null;
  let title = "Details";

  if (selected.kind === "road") {
    const road = snapshot?.roads.find((r) => r.edge_id === selected.id);
    title = `Road: ${selected.id}`;
    content = road ? (
      <div>
        <div className="mb-2 text-xs font-medium text-uf-text">{road.name}</div>
        <StatRow label="Status" value={road.status} valueClass={road.status === "CONGESTED" ? "text-uf-congested" : road.status === "MODERATE" ? "text-uf-moderate" : "text-uf-free"} />
        <StatRow label="Cars on Road" value={`${road.vehicle_count} cars`} />
        <StatRow label="Avg Speed" value={mpsToKmh(road.mean_speed)} />
        <StatRow label="Road Fullness" value={`${Math.round(road.occupancy * 100)}%`} />
        <StatRow label="Cars Waiting" value={`${road.queue_count} cars`} />
        <StatRow label="Traffic Now" value={`${Math.round(road.congestion_score * 100)}%`} />
        <StatRow label="In 45 Seconds" value={`${Math.round(road.predicted_congestion * 100)}%`} valueClass="text-blue-400" />
        <StatRow label="Lanes / Speed Limit" value={`${road.lane_count} lanes · ${mpsToKmh(road.speed_limit)}`} />
        {road.has_incident && (
          <div className="mt-2 rounded border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-400">
            Active incident restricting this road segment.
          </div>
        )}
      </div>
    ) : (
      <div className="text-xs text-uf-dim">Start simulation to inspect live road telemetry.</div>
    );
  } else if (selected.kind === "intersection") {
    const sig = snapshot?.signals.find((s) => s.tls_id === selected.id);
    const incoming = (snapshot?.roads || []).filter((r) => r.to_junction === selected.id);
    const decisions = (snapshot?.recent_decisions || []).filter((d) => d.tls_id === selected.id);
    title = `Intersection: ${selected.id}`;
    content = (
      <div>
        {sig ? (
          <>
            <StatRow label="Phase Index" value={`P${sig.phase} (${sig.phase_type})`} />
            <StatRow label="Green Direction" value={sig.direction} />
            <StatRow label="Phase Elapsed" value={`${sig.elapsed.toFixed(0)}s`} />
            <StatRow label="Signal State" value={sig.state.slice(0, 12) + (sig.state.length > 12 ? "…" : "")} />
            <StatRow
              label="Emergency Priority"
              value={sig.emergency_priority ? "ACTIVE" : "None"}
              valueClass={sig.emergency_priority ? "text-blue-400" : "text-uf-dim"}
            />
            {sig.recommendation && (
              <div className="mt-2 rounded border border-uf-border bg-uf-secondary p-2 text-[10px] text-uf-muted">
                <span className="font-semibold text-uf-text">Optimizer: </span>
                {sig.recommendation}
              </div>
            )}
          </>
        ) : (
          <div className="text-xs text-uf-dim">Unsignalized node or simulation idle.</div>
        )}
        {incoming.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 text-[10px] font-semibold uppercase text-uf-dim">Incoming Queues</div>
            {incoming.map((r) => (
              <StatRow key={r.edge_id} label={r.edge_id} value={`q=${r.queue_count} | v=${r.mean_speed.toFixed(1)}`} />
            ))}
          </div>
        )}
        {decisions.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 text-[10px] font-semibold uppercase text-uf-dim">Recent Decisions</div>
            {decisions.slice(0, 3).map((d, i) => (
              <div key={i} className="mb-1 rounded border border-uf-border bg-uf-bg p-1.5 text-[10px] text-uf-muted">
                t={d.sim_time}s: {d.decision_reason}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else if (selected.kind === "incident") {
    const inc = snapshot?.incidents.find((i) => i.id === selected.id);
    title = "Incident Details";
    content = inc ? (
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-red-400">
          <AlertTriangle className="h-4 w-4" />
          {inc.incident_type.replaceAll("_", " ")}
        </div>
        <StatRow label="Severity" value={inc.severity} valueClass="text-red-400" />
        <StatRow label="Affected Road" value={inc.edge_id} />
        <StatRow label="Status" value={inc.status} />
        <StatRow label="Start Time" value={`t=${inc.start_time}s`} />
        <StatRow label="Affected Veh." value={String(inc.affected_vehicles)} />
        <div className="mt-2 rounded border border-uf-border bg-uf-secondary p-2 text-[11px] text-uf-muted">
          {inc.details}
        </div>
        {inc.status === "ACTIVE" && (
          <button
            onClick={() => handleResolve(inc.id)}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Resolve & Restore Road
          </button>
        )}
      </div>
    ) : (
      <div className="text-xs text-uf-dim">Incident no longer active.</div>
    );
  } else if (selected.kind === "emergency") {
    const m = snapshot?.emergency_missions.find((x) => x.id === selected.id);
    title = "Emergency Mission";
    content = m ? (
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-blue-400">
          <Siren className="h-4 w-4" />
          <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span> — {m.status}
        </div>
        <StatRow label="Origin" value={m.origin_edge} />
        <StatRow label="Destination" value={m.destination_edge} />
        <StatRow label="Current Edge" value={m.current_edge || "—"} />
        <StatRow label="Est. Arrival" value={m.estimated_arrival ? `t=${m.estimated_arrival.toFixed(0)}s` : "—"} />
        <StatRow label="Actual Time" value={m.actual_travel_time ? `${m.actual_travel_time.toFixed(1)}s` : "En route"} />
        <div className="mt-2 rounded border border-blue-500/30 bg-blue-500/10 p-2 text-[11px] text-uf-text">
          {m.explanation}
        </div>
        {m.upcoming_intersections?.length > 0 && (
          <div className="mt-2">
            <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold uppercase text-uf-dim">
              <Radio className="h-3 w-3 text-blue-400" /> Priority Corridor Ahead
            </div>
            {m.upcoming_intersections.map((u) => (
              <StatRow
                key={u.tls_id}
                label={`TLS ${u.tls_id} (${u.incoming_edge})`}
                value={u.priority_status}
                valueClass="text-blue-400"
              />
            ))}
          </div>
        )}
        <div className="mt-2 flex items-start gap-1 text-[10px] text-uf-dim">
          <Route className="mt-0.5 h-3 w-3 shrink-0" />
          <span className="break-all font-mono">{m.route.join(" → ")}</span>
        </div>
      </div>
    ) : (
      <div className="text-xs text-uf-dim">Mission not found.</div>
    );
  }

  return (
    <aside className="absolute right-3 top-3 z-20 flex max-h-[calc(100%-80px)] w-72 flex-col overflow-y-auto rounded border border-uf-border bg-uf-surface/95 p-3 shadow-lg backdrop-blur">
      <div className="mb-2 flex items-center justify-between border-b border-uf-border pb-2">
        <span className="text-xs font-semibold text-uf-text">{title}</span>
        <button
          onClick={() => setSelected(null)}
          className="rounded p-0.5 text-uf-dim hover:bg-uf-secondary hover:text-uf-text"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {content}
    </aside>
  );
}
