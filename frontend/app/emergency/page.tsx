"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio, Siren, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { friendlyRoadName, sortNamedRoadsFirst } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";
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
        <h1 className="flex items-center gap-2 text-lg font-semibold text-uf-text">
          <Siren className="h-5 w-5 text-blue-400" />
          Emergency Dispatch &amp; Green Corridor
        </h1>
        <p className="text-xs text-uf-muted">
          Simulation-only emergency routing with network-aware Dijkstra and safe SUMO phase preemption.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Dispatch Form */}
        <form
          onSubmit={handleDispatch}
          className="rounded border border-uf-border bg-uf-surface p-4 space-y-3"
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-uf-muted">
            Dispatch Emergency Vehicle
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Vehicle Type</label>
            <select
              value={vehicleType}
              onChange={(e) => setVehicleType(e.target.value as any)}
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            >
              <option value="ambulance">Ambulance</option>
              <option value="fire_engine">Fire Engine</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Origin Entry Road</label>
            <select
              value={originEdge}
              onChange={(e) => setOriginEdge(e.target.value)}
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            >
              {(entryEdges.length ? entryEdges : sortedRoads).map((r) => (
                <option key={r.edge_id} value={r.edge_id}>
                  {friendlyRoadName(r.name, r.edge_id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Destination Road</label>
            <select
              value={destEdge}
              onChange={(e) => setDestEdge(e.target.value)}
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            >
              {(exitEdges.length ? exitEdges : sortedRoads).map((r) => (
                <option key={r.edge_id} value={r.edge_id}>
                  {friendlyRoadName(r.name, r.edge_id)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handlePreviewRoute}
              className="rounded border border-blue-500/40 bg-blue-500/10 py-2 text-xs font-medium text-blue-400 hover:bg-blue-500/20"
            >
              Preview Alt Route
            </button>
            <button
              type="submit"
              disabled={busy || !isRunning}
              className="flex items-center justify-center gap-1.5 rounded bg-blue-600 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <Siren className="h-3.5 w-3.5" />
              {busy ? "Sending..." : "Dispatch"}
            </button>
          </div>

          {routePreview && (
            <div className="space-y-1.5 rounded border border-uf-border bg-uf-secondary p-2.5 text-[11px]">
              <div className="font-semibold text-uf-text">Alternative Route Recommendation</div>
              <div className="text-uf-muted">{routePreview.recommendation_reason}</div>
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
            <div className="text-[11px] text-amber-400">
              Start a live SUMO simulation first to dispatch vehicles.
            </div>
          )}
        </form>

        {/* Missions List */}
        <div className="lg:col-span-2 rounded border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-uf-muted">
            Active &amp; Completed Missions ({missions.length})
          </div>
          {missions.length === 0 ? (
            <div className="py-12 text-center text-xs text-uf-dim">
              No emergency missions dispatched in the current simulation session.
            </div>
          ) : (
            <div className="space-y-2.5">
              {missions.map((m) => {
                const active = !["COMPLETED", "CANCELLED", "FAILED"].includes(m.status);
                return (
                  <div
                    key={m.id}
                    className={`rounded border p-3 text-xs ${
                      active
                        ? "border-blue-500/40 bg-blue-500/10"
                        : "border-uf-border bg-uf-secondary"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-medium text-uf-text">
                        <span className="capitalize">{m.vehicle_type.replace("_", " ")}</span>{" "}
                        <span className="font-mono text-uf-muted">({m.vehicle_id})</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded border border-uf-border bg-uf-bg px-2 py-0.5 font-mono text-[10px] text-blue-400">
                          {m.status}
                        </span>
                        {active && (
                          <button
                            onClick={() => handleCancel(m.id)}
                            className="flex items-center gap-1 rounded border border-red-500/40 px-2 py-0.5 text-[10px] text-red-400 hover:bg-red-500/20"
                          >
                            <XCircle className="h-3 w-3" /> Cancel
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 text-[11px] text-uf-muted">{m.explanation}</div>
                    <div className="mt-2 flex flex-wrap gap-4 font-mono text-[10px] text-uf-dim">
                      <span>Route: {m.route.join(" → ")}</span>
                      <span>ETA: {m.estimated_arrival ? `t=${m.estimated_arrival.toFixed(0)}s` : "—"}</span>
                      <span>Actual: {m.actual_travel_time ? `${m.actual_travel_time.toFixed(1)}s` : "—"}</span>
                    </div>
                    {m.upcoming_intersections?.length > 0 && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <Radio className="h-3 w-3 text-blue-400" />
                        {m.upcoming_intersections.map((u) => (
                          <span
                            key={u.tls_id}
                            className="rounded border border-blue-500/30 bg-uf-bg px-1.5 py-0.5 font-mono text-blue-400"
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
