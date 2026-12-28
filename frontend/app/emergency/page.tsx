"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio, Siren, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { friendlyRoadName, sortNamedRoadsFirst } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";
import { Select } from "@/components/ui/Select";
import type { NetworkRoadInfo } from "@/types";

export default function EmergencyPage() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const snapshot = useSimStore((s) => s.snapshot);
  const setLastError = useSimStore((s) => s.setLastError);

  const [vehicleType, setVehicleType] = useState<"ambulance" | "fire_engine">("ambulance");
  const [originEdge, setOriginEdge] = useState("west_in_1");
  const [destEdge, setDestEdge] = useState("east_out_1");
  const [busy, setBusy] = useState(false);
  const [routePreview, setRoutePreview] = useState<any>(null);

  const { data: roads = [] } = useQuery<NetworkRoadInfo[]>({
    queryKey: ["network-roads"],
    queryFn: api.roads,
  });

  const sortedRoads = sortNamedRoadsFirst(roads);
  const entryEdges = sortNamedRoadsFirst(roads.filter((r) => r.is_entry));
  const exitEdges = sortNamedRoadsFirst(roads.filter((r) => r.is_exit));
  const missions = snapshot?.emergency_missions || [];
  const isRunning = snapshot?.status === "RUNNING";

  const handlePreviewRoute = async () => {
    const simId = activeSimId || "preview";
    try {
      const res = await api.previewRoute(simId, originEdge, destEdge, true);
      setRoutePreview(res);
    } catch (err: any) {
      setLastError(err.message);
    }
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSimId) {
      setLastError("Start a simulation first from the Live Map or Scenario Lab.");
      return;
    }
    setBusy(true);
    try {
      await api.dispatchEmergency(activeSimId, {
        vehicle_type: vehicleType,
        origin_edge: originEdge,
        destination_edge: destEdge,
      });
    } catch (err: any) {
      setLastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (missionId: string) => {
    if (!activeSimId) return;
    try {
      await api.cancelEmergency(activeSimId, missionId);
    } catch (err: any) {
      setLastError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-[0.01em] text-uf-text">
          <Siren className="h-5 w-5 text-[#6EE7B7]" />
          Emergency Dispatch &amp; Green Corridor
        </h1>
        <p className="text-xs text-uf-muted">
          Simulation-only emergency routing with network-aware Dijkstra and safe SUMO phase
          preemption.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Dispatch Form */}
        <form
          onSubmit={handleDispatch}
          className="space-y-3 rounded-lg border border-uf-border bg-uf-surface p-4"
        >
          <div className="text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            Dispatch Emergency Vehicle
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">Vehicle Type</label>
            <Select
              value={vehicleType}
              onChange={(val) => setVehicleType(val as "ambulance" | "fire_engine")}
              options={[
                { value: "ambulance", label: "Ambulance" },
                { value: "fire_engine", label: "Fire Engine" },
              ]}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Origin Entry Road
            </label>
            <Select
              value={originEdge}
              onChange={setOriginEdge}
              options={(entryEdges.length ? entryEdges : sortedRoads).map((r) => ({
                value: r.edge_id,
                label: friendlyRoadName(r.name, r.edge_id),
              }))}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Destination Road
            </label>
            <Select
              value={destEdge}
              onChange={setDestEdge}
              options={(exitEdges.length ? exitEdges : sortedRoads).map((r) => ({
                value: r.edge_id,
                label: friendlyRoadName(r.name, r.edge_id),
              }))}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handlePreviewRoute}
              className="rounded-md border border-[#34D399]/40 bg-[#34D399]/10 py-2 text-xs font-medium text-[#6EE7B7] transition-colors hover:bg-[#34D399]/20"
            >
              Preview Route
            </button>
            <button
              type="submit"
              disabled={busy || !isRunning}
              className="btn-primary flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium tracking-[0.015em] transition-colors disabled:opacity-50"
            >
              <Siren className="h-3.5 w-3.5" />
              {busy ? "Sending…" : "Dispatch"}
            </button>
          </div>

          {routePreview && (
            <div className="space-y-1.5 rounded-md border border-uf-border bg-uf-secondary p-3 text-[11px]">
              <div className="font-semibold text-uf-text">Alternative Route Recommendation</div>
              <div className="leading-relaxed text-uf-muted">
                {routePreview.recommendation_reason}
              </div>
              <div className="font-mono text-[10px] text-emerald-400">
                Recommended: {routePreview.edges?.join(" → ")}
              </div>
              {routePreview.shortest_edges && !routePreview.same_as_shortest && (
                <div className="font-mono text-[10px] text-uf-dim line-through">
                  Shortest: {routePreview.shortest_edges.join(" → ")}
                </div>
              )}
              <div className="font-mono text-[10px] text-uf-muted">
                Est. travel time: {routePreview.estimated_travel_time?.toFixed(1)}s
                {routePreview.avoids_incident && " • Avoids Incident"}
              </div>
            </div>
          )}

          {!isRunning && (
            <div className="text-[11px] font-medium text-amber-400">
              Start a live SUMO simulation first to dispatch vehicles.
            </div>
          )}
        </form>

        {/* Missions List */}
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4 lg:col-span-2">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            Active &amp; Completed Missions ({missions.length})
          </div>
          {missions.length === 0 ? (
            <div className="py-12 text-center text-xs text-uf-dim">
              No emergency missions dispatched in the current simulation session.
            </div>
          ) : (
            <div className="space-y-3">
              {missions.map((m) => {
                const active = !["COMPLETED", "CANCELLED", "FAILED"].includes(m.status);
                return (
                  <div
                    key={m.id}
                    className={`rounded-md border p-3.5 text-xs ${
                      active
                        ? "border-[#34D399]/35 bg-[#34D399]/10"
                        : "border-uf-border bg-uf-secondary"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-medium text-uf-text">
                        <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>{" "}
                        <span className="font-mono text-uf-muted">({m.vehicle_id})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-uf-border bg-uf-bg px-2 py-0.5 font-mono text-[10px] font-semibold text-[#6EE7B7]">
                          {m.status}
                        </span>
                        {active && (
                          <button
                            onClick={() => handleCancel(m.id)}
                            className="flex items-center gap-1 rounded border border-red-500/40 px-2 py-0.5 text-[10px] font-medium text-red-400 hover:bg-red-500/15"
                          >
                            <XCircle className="h-3 w-3" /> Cancel
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 text-[11px] leading-relaxed text-uf-muted">
                      {m.explanation}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-4 font-mono text-[10px] text-uf-dim">
                      <span>{m.route.length} segments</span>
                      <span>
                        ETA: {m.estimated_arrival ? `t=${m.estimated_arrival.toFixed(0)}s` : "—"}
                      </span>
                      <span>
                        Actual: {m.actual_travel_time ? `${m.actual_travel_time.toFixed(1)}s` : "—"}
                      </span>
                    </div>
                    {m.upcoming_intersections?.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <Radio className="h-3 w-3 text-[#6EE7B7]" />
                        {m.upcoming_intersections.map((u) => (
                          <span
                            key={u.tls_id}
                            className="rounded border border-[#34D399]/30 bg-uf-bg px-1.5 py-0.5 font-mono text-[#6EE7B7]"
                          >
                            TLS {u.tls_id}: {u.priority_status}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
