"use client";

import { useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Radio, Route, Siren, X } from "lucide-react";
import { api } from "@/lib/api";
import { friendlyDecisionText, friendlyTlsName, mpsToKmh } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";

function StatRow({
  label,
  value,
  valueClass = "text-uf-text",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1 text-[11px] tracking-[0.015em]">
      <span className="shrink-0 text-uf-muted">{label}</span>
      <span
        className={`truncate text-right font-mono font-medium tracking-[0.02em] ${valueClass}`}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}

export function RightDetailPanel() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const snapshot = useSimStore((s) => s.snapshot);
  const selected = useSimStore((s) => s.selected);
  const setSelected = useSimStore((s) => s.setSelected);
  const setLastError = useSimStore((s) => s.setLastError);
  const [feedOpen, setFeedOpen] = useState(false);

  const handleResolve = async (incId: string) => {
    if (!activeSimId) return;
    try {
      await api.resolveIncident(activeSimId, incId);
    } catch (e: any) {
      setLastError(e.message);
    }
  };

  if (!selected) {
    const decisions = snapshot?.recent_decisions || [];
    const activeMissions = (snapshot?.emergency_missions || []).filter(
      (m) => !["COMPLETED", "CANCELLED"].includes(m.status)
    );

    if (!feedOpen) {
      return (
        <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5">
          {activeMissions.length > 0 && (
            <button
              onClick={() => setSelected({ kind: "emergency", id: activeMissions[0].id })}
              className="maps-glass flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold text-[#6EE7B7] ring-1 ring-[#34D399]/35 transition-colors hover:bg-[#34D399]/20"
            >
              <Siren className="h-3.5 w-3.5" />
              <span>{activeMissions.length} EMS</span>
            </button>
          )}
          <button
            onClick={() => setFeedOpen(true)}
            className="maps-glass flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium text-uf-text transition-colors hover:bg-white/10"
            title="Open Live Signal Feed"
          >
            <Activity className="h-3.5 w-3.5 text-[#30D158]" />
            <span>Feed</span>
            {decisions.length > 0 && (
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] text-uf-muted">
                {Math.min(decisions.length, 6)}
              </span>
            )}
          </button>
        </div>
      );
    }

    return (
      <>
        {/* Desktop right feed panel (lg+) */}
        <aside className="maps-glass-strong no-scrollbar absolute right-3 top-3 z-20 hidden max-h-[calc(100%-76px)] w-[19rem] flex-col gap-2.5 overflow-y-auto rounded-lg p-3.5 lg:flex">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-uf-text">
              <Activity className="h-3.5 w-3.5 text-[#30D158]" />
              Live Feed
            </div>
            <button
              onClick={() => setFeedOpen(false)}
              className="rounded-md p-0.5 text-uf-dim hover:bg-white/10 hover:text-white"
              title="Collapse feed"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-md bg-white/[0.04] px-2.5 py-2 text-[11px] leading-snug text-uf-muted">
            Click any road, signal, incident, or ambulance on the map to inspect live telemetry.
          </div>

          {activeMissions.length > 0 && (
            <div>
              <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6EE7B7]">
                <Siren className="h-3 w-3" /> Active Emergency ({activeMissions.length})
              </div>
              {activeMissions.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelected({ kind: "emergency", id: m.id })}
                  className="mb-1.5 w-full rounded-md border border-[#34D399]/30 bg-[#34D399]/12 p-2.5 text-left text-[11px] transition-colors hover:bg-[#34D399]/20"
                >
                  <div className="flex items-center justify-between font-medium text-white">
                    <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>
                    <span className="font-mono text-[10px] text-[#6EE7B7]">{m.status}</span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-uf-muted">
                    {m.origin_edge} → {m.destination_edge}
                  </div>
                </button>
              ))}
            </div>
          )}

          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-uf-dim">
              Signal Decisions
            </div>
            {decisions.length === 0 ? (
              <div className="rounded-md bg-white/[0.03] p-2.5 text-[11px] text-uf-dim">
                {snapshot?.control_mode === "fixed"
                  ? "Running fixed-time SUMO signal program."
                  : "Start simulation in AI mode to see live decisions."}
              </div>
            ) : (
              <div className="space-y-1.5">
                {decisions.slice(0, 6).map((d, i) => (
                  <div
                    key={`${d.tls_id}-${d.sim_time}-${i}`}
                    className={`rounded-md border p-2.5 text-[10px] ${
                      d.emergency_priority
                        ? "border-[#34D399]/35 bg-[#34D399]/12"
                        : "border-white/[0.07] bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-medium text-white">
                      <span className="truncate">{friendlyTlsName(d.tls_id)}</span>
                      <span className="shrink-0 font-mono text-[10px] text-uf-dim">
                        {d.sim_time}s
                      </span>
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

        {/* Mobile & tablet bottom sheet for Live Feed (< lg, max 3/4 screen) */}
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setFeedOpen(false)}
          />
          <div className="mobile-sheet maps-glass-strong absolute bottom-0 left-0 right-0 flex max-h-[75vh] flex-col rounded-t-lg border-t border-uf-border">
            <div className="flex shrink-0 flex-col items-center border-b border-uf-border/60 px-4 pb-2.5 pt-2">
              <div className="mb-2 h-1 w-9 rounded-full bg-uf-dim/40" />
              <div className="flex w-full items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.02em] text-uf-text">
                  <Activity className="h-3.5 w-3.5 text-[#30D158]" />
                  Live Feed
                </span>
                <button
                  onClick={() => setFeedOpen(false)}
                  className="rounded-md px-2 py-0.5 text-[11px] font-medium text-uf-muted hover:bg-uf-secondary hover:text-uf-text"
                >
                  Done
                </button>
              </div>
            </div>
            <div className="no-scrollbar space-y-2.5 overflow-y-auto p-4 pb-6">
              {activeMissions.length > 0 && (
                <div>
                  <div className="mb-1.5 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#6EE7B7]">
                    <Siren className="h-3 w-3" /> Active Emergency ({activeMissions.length})
                  </div>
                  {activeMissions.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setSelected({ kind: "emergency", id: m.id })}
                      className="mb-1.5 w-full rounded-md border border-[#34D399]/30 bg-[#34D399]/12 p-2.5 text-left text-[11px]"
                    >
                      <div className="flex items-center justify-between font-medium text-white">
                        <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>
                        <span className="font-mono text-[10px] text-[#6EE7B7]">{m.status}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-uf-muted">
                        {m.origin_edge} → {m.destination_edge}
                      </div>
                    </button>
                  ))}
                </div>
              )}
              {decisions.length === 0 ? (
                <div className="rounded-md bg-white/[0.03] p-3 text-xs text-uf-dim">
                  {snapshot?.control_mode === "fixed"
                    ? "Running fixed-time SUMO signal program."
                    : "Start simulation in AI mode to see live decisions."}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {decisions.slice(0, 8).map((d, i) => (
                    <div
                      key={`${d.tls_id}-${d.sim_time}-${i}`}
                      className={`rounded-md border p-2.5 text-[11px] ${
                        d.emergency_priority
                          ? "border-[#34D399]/35 bg-[#34D399]/12"
                          : "border-white/[0.07] bg-white/[0.04]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-medium text-white">
                        <span className="truncate">{friendlyTlsName(d.tls_id)}</span>
                        <span className="shrink-0 font-mono text-[10px] text-uf-dim">
                          {d.sim_time}s
                        </span>
                      </div>
                      <div className="mt-0.5 leading-snug text-uf-muted">
                        {friendlyDecisionText(d.decision_reason)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </>
    );
  }

  let content: React.ReactNode = null;
  let title = "Details";

  if (selected.kind === "road") {
    const road = snapshot?.roads.find((r) => r.edge_id === selected.id);
    title = `Road · ${selected.id}`;
    content = road ? (
      <div>
        <div className="mb-2 text-[13px] font-semibold text-white">{road.name}</div>
        <StatRow
          label="Status"
          value={road.status}
          valueClass={
            road.status === "CONGESTED"
              ? "text-uf-congested"
              : road.status === "MODERATE"
              ? "text-uf-moderate"
              : "text-uf-free"
          }
        />
        <StatRow label="Cars on Road" value={`${road.vehicle_count} cars`} />
        <StatRow label="Avg Speed" value={mpsToKmh(road.mean_speed)} />
        <StatRow label="Road Fullness" value={`${Math.round(road.occupancy * 100)}%`} />
        <StatRow label="Cars Waiting" value={`${road.queue_count} cars`} />
        <StatRow label="Traffic Now" value={`${Math.round(road.congestion_score * 100)}%`} />
        <StatRow
          label="In 45 Seconds"
          value={`${Math.round(road.predicted_congestion * 100)}%`}
          valueClass="text-[#6EE7B7]"
        />
        <StatRow
          label="Lanes / Limit"
          value={`${road.lane_count} lanes · ${mpsToKmh(road.speed_limit)}`}
        />
        {road.has_incident && (
          <div className="mt-2 rounded-md border border-[#FF453A]/35 bg-[#FF453A]/12 p-2 text-[11px] text-[#FF6961]">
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
    title = `Signal · ${selected.id}`;
    content = (
      <div>
        {sig ? (
          <>
            <StatRow label="Phase Index" value={`P${sig.phase} (${sig.phase_type})`} />
            <StatRow label="Green Direction" value={sig.direction} />
            <StatRow label="Phase Elapsed" value={`${sig.elapsed.toFixed(0)}s`} />
            <StatRow
              label="Signal State"
              value={sig.state.slice(0, 12) + (sig.state.length > 12 ? "…" : "")}
            />
            <StatRow
              label="Emergency Priority"
              value={sig.emergency_priority ? "ACTIVE" : "None"}
              valueClass={sig.emergency_priority ? "text-[#6EE7B7]" : "text-uf-dim"}
            />
            {sig.recommendation && (
              <div className="mt-2 rounded-md bg-white/[0.05] p-2 text-[10px] text-uf-muted">
                <span className="font-semibold text-white">Optimizer: </span>
                {sig.recommendation}
              </div>
            )}
          </>
        ) : (
          <div className="text-xs text-uf-dim">Unsignalized node or simulation idle.</div>
        )}
        {incoming.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-uf-dim">
              Incoming Queues
            </div>
            {incoming.map((r) => (
              <StatRow
                key={r.edge_id}
                label={r.edge_id}
                value={`q=${r.queue_count} · v=${r.mean_speed.toFixed(1)}`}
              />
            ))}
          </div>
        )}
        {decisions.length > 0 && (
          <div className="mt-2.5">
            <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-uf-dim">
              Recent Decisions
            </div>
            {decisions.slice(0, 3).map((d, i) => (
              <div
                key={i}
                className="mb-1 rounded-md bg-white/[0.04] p-2 text-[10px] text-uf-muted"
              >
                t={d.sim_time}s: {d.decision_reason}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else if (selected.kind === "incident") {
    const inc = snapshot?.incidents.find((i) => i.id === selected.id);
    title = "Incident";
    content = inc ? (
      <div>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#FF6961]">
          <AlertTriangle className="h-4 w-4" />
          {inc.incident_type.replaceAll("_", " ")}
        </div>
        <StatRow label="Severity" value={inc.severity} valueClass="text-[#FF6961]" />
        <StatRow label="Affected Road" value={inc.edge_id} />
        <StatRow label="Status" value={inc.status} />
        <StatRow label="Start Time" value={`t=${inc.start_time}s`} />
        <StatRow label="Affected Veh." value={String(inc.affected_vehicles)} />
        <div className="mt-2 rounded-md bg-white/[0.05] p-2 text-[11px] text-uf-muted">
          {inc.details}
        </div>
        {inc.status === "ACTIVE" && (
          <button
            onClick={() => handleResolve(inc.id)}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md bg-[#30D158] py-2 text-xs font-semibold text-[#052e14] transition-colors hover:bg-[#3ee066]"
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
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.015em] text-[#6EE7B7]">
            <Siren className="h-4 w-4 shrink-0" />
            <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>
          </div>
          <span className="rounded bg-[#34D399]/15 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-[0.04em] text-[#6EE7B7]">
            {m.status}
          </span>
        </div>

        <div className="space-y-0.5 rounded-md bg-white/[0.04] px-3 py-2.5">
          <StatRow label="Origin" value={m.origin_edge} />
          <StatRow label="Destination" value={m.destination_edge} />
          <StatRow label="Current Edge" value={m.current_edge || "—"} />
          <StatRow
            label="Est. Arrival"
            value={m.estimated_arrival ? `t=${m.estimated_arrival.toFixed(0)}s` : "—"}
          />
          <StatRow
            label="Actual Time"
            value={m.actual_travel_time ? `${m.actual_travel_time.toFixed(1)}s` : "En route"}
          />
        </div>

        <div className="rounded-md border border-[#34D399]/25 bg-[#34D399]/10 px-3 py-2.5 text-[11px] leading-relaxed tracking-[0.01em] text-uf-text">
          {m.explanation}
        </div>

        {m.upcoming_intersections?.length > 0 && (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-uf-dim">
              <Radio className="h-3 w-3 text-[#6EE7B7]" /> Priority Corridor
            </div>
            <div className="space-y-0.5 rounded-md bg-white/[0.04] px-3 py-2">
              {m.upcoming_intersections.map((u) => (
                <StatRow
                  key={u.tls_id}
                  label={`TLS ${u.tls_id}`}
                  value={u.priority_status}
                  valueClass="text-[#6EE7B7]"
                />
              ))}
            </div>
          </div>
        )}

        <details className="group rounded-md bg-white/[0.03] px-3 py-2 text-[10px] text-uf-dim">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-medium tracking-[0.02em] text-uf-muted hover:text-uf-text">
            <span className="flex items-center gap-1.5">
              <Route className="h-3 w-3 shrink-0" />
              Route ({m.route.length} segments)
            </span>
            <span className="text-[9px] uppercase tracking-[0.06em] text-uf-dim group-open:hidden">
              Show
            </span>
            <span className="hidden text-[9px] uppercase tracking-[0.06em] text-uf-dim group-open:inline">
              Hide
            </span>
          </summary>
          <div className="mt-2 break-all font-mono leading-relaxed tracking-[0.02em] text-uf-dim">
            {m.route.join(" → ")}
          </div>
        </details>
      </div>
    ) : (
      <div className="text-xs text-uf-dim">Mission not found.</div>
    );
  }

  return (
    <>
      {/* Desktop right detail sheet (lg+) */}
      <aside className="maps-glass-strong no-scrollbar absolute right-3 top-3 z-20 hidden max-h-[calc(100%-76px)] w-[19.5rem] flex-col overflow-y-auto rounded-lg p-4 lg:flex">
        <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2.5">
          <span className="truncate text-xs font-semibold tracking-[0.02em] text-white">
            {title}
          </span>
          <button
            onClick={() => setSelected(null)}
            className="rounded-md p-0.5 text-uf-dim transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        {content}
      </aside>

      {/* Mobile & tablet bottom sheet for selected map item (< lg, max 3/4 screen) */}
      <div className="fixed inset-0 z-50 lg:hidden">
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
          onClick={() => setSelected(null)}
        />
        <div className="mobile-sheet maps-glass-strong absolute bottom-0 left-0 right-0 flex max-h-[75vh] flex-col rounded-t-lg border-t border-uf-border">
          <div className="flex shrink-0 flex-col items-center border-b border-uf-border/60 px-4 pb-2.5 pt-2">
            <div className="mb-2 h-1 w-9 rounded-full bg-uf-dim/40" />
            <div className="flex w-full items-center justify-between">
              <span className="truncate text-xs font-semibold tracking-[0.02em] text-uf-text">
                {title}
              </span>
              <button
                onClick={() => setSelected(null)}
                className="rounded-md p-1 text-uf-dim hover:bg-uf-secondary hover:text-uf-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="no-scrollbar overflow-y-auto p-4 pb-6">{content}</div>
        </div>
      </div>
    </>
  );
}
