"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Radio } from "lucide-react";
import { api } from "@/lib/api";
import { friendlyRoadName, sortNamedRoadsFirst } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";
import type { NetworkRoadInfo } from "@/types";

export default function IncidentsPage() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const snapshot = useSimStore((s) => s.snapshot);
  const setLastError = useSimStore((s) => s.setLastError);

  const [edgeId, setEdgeId] = useState("A1B1");
  const [incidentType, setIncidentType] = useState("ACCIDENT");
  const [severity, setSeverity] = useState("HIGH");
  const [duration, setDuration] = useState(240);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: roads = [] } = useQuery<NetworkRoadInfo[]>({
    queryKey: ["network-roads"],
    queryFn: api.roads,
  });

  const { data: dbIncidents = [], refetch } = useQuery({
    queryKey: ["incidents", activeSimId],
    queryFn: () => (activeSimId ? api.listIncidents(activeSimId) : []),
    enabled: Boolean(activeSimId),
    refetchInterval: 4000,
  });

  const isRunning = snapshot?.status === "RUNNING";
  const anomalies = snapshot?.recent_anomalies || [];

  const handleInject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSimId) {
      setLastError("Start a live simulation first.");
      return;
    }
    setBusy(true);
    try {
      await api.createIncident(activeSimId, {
        edge_id: edgeId,
        incident_type: incidentType,
        severity,
        duration,
        details: details || undefined,
      });
      setDetails("");
      refetch();
    } catch (err: any) {
      setLastError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (incId: string) => {
    if (!activeSimId) return;
    try {
      await api.resolveIncident(activeSimId, incId);
      refetch();
    } catch (err: any) {
      setLastError(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-lg font-semibold text-uf-text">
          <AlertTriangle className="h-5 w-5 text-red-400" />
          Incident &amp; Road Closure Management
        </h1>
        <p className="text-xs text-uf-muted">
          Inject real reversible TraCI lane restrictions, speed reductions, and closures inside SUMO.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Form */}
        <form
          onSubmit={handleInject}
          className="space-y-3 rounded border border-uf-border bg-uf-surface p-4"
        >
          <div className="text-xs font-semibold uppercase tracking-wider text-uf-muted">
            Inject Incident
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Road Segment</label>
            <select
              value={edgeId}
              onChange={(e) => setEdgeId(e.target.value)}
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            >
              {sortNamedRoadsFirst(roads).map((r) => (
                <option key={r.edge_id} value={r.edge_id}>
                  {friendlyRoadName(r.name, r.edge_id)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Incident Type</label>
            <select
              value={incidentType}
              onChange={(e) => setIncidentType(e.target.value)}
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            >
              <option value="ACCIDENT">Accident (Lane Block + Slowdown)</option>
              <option value="PARTIAL_BLOCKAGE">Partial Blockage</option>
              <option value="FULL_ROAD_CLOSURE">Full Road Closure</option>
              <option value="CONSTRUCTION">Construction Zone</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] text-uf-dim">Severity</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full rounded border border-uf-border bg-uf-secondary px-2 py-1.5 text-xs text-uf-text"
              >
                <option value="LOW">Low</option>
                <option value="MODERATE">Moderate</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-uf-dim">Duration (s)</label>
              <input
                type="number"
                min={30}
                max={1200}
                value={duration}
                onChange={(e) => setDuration(parseInt(e.target.value, 10) || 240)}
                className="w-full rounded border border-uf-border bg-uf-secondary px-2 py-1.5 font-mono text-xs text-uf-text"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-uf-dim">Notes (optional)</label>
            <input
              type="text"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="e.g. Stalled delivery van blocking right lane"
              className="w-full rounded border border-uf-border bg-uf-secondary px-2.5 py-1.5 text-xs text-uf-text"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !isRunning}
            className="flex w-full items-center justify-center gap-1.5 rounded bg-red-600 py-2 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-40"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {busy ? "Injecting..." : "Activate Incident in SUMO"}
          </button>
          {!isRunning && (
            <div className="text-[11px] text-amber-400">
              Start a live SUMO simulation first.
            </div>
          )}
        </form>

        {/* History + Anomalies */}
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded border border-uf-border bg-uf-surface p-4">
            <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-uf-muted">
              Incident History ({dbIncidents.length})
            </div>
            {dbIncidents.length === 0 ? (
              <div className="py-8 text-center text-xs text-uf-dim">
                No incidents recorded for this simulation.
              </div>
            ) : (
              <div className="space-y-2">
                {dbIncidents.map((inc: any) => (
                  <div
                    key={inc.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-xs ${
                      inc.status === "ACTIVE"
                        ? "border-red-500/40 bg-red-500/10"
                        : "border-uf-border bg-uf-secondary"
                    }`}
                  >
                    <div>
                      <div className="font-medium text-uf-text">
                        {inc.incident_type.replaceAll("_", " ")}{" "}
                        <span className="font-mono text-uf-muted">on {inc.edge_id}</span>
                        <span className="ml-2 rounded border border-uf-border bg-uf-bg px-1.5 py-0.5 font-mono text-[10px] text-uf-muted">
                          {inc.severity}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-uf-muted">{inc.details}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-uf-dim">
                        Start: t={inc.start_time.toFixed(0)}s • Affected vehicles: {inc.affected_vehicles} • Status: {inc.status}
                      </div>
                    </div>
                    {inc.status === "ACTIVE" && (
                      <button
                        onClick={() => handleResolve(inc.id)}
                        className="flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Resolve
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded border border-uf-border bg-uf-surface p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-uf-muted">
              <Radio className="h-3.5 w-3.5 text-amber-400" />
              Simulated Traffic Sensor Anomaly Detections
            </div>
            {anomalies.length === 0 ? (
              <div className="text-xs text-uf-dim">
                No sustained multi-observation traffic anomalies detected yet.
              </div>
            ) : (
              <div className="space-y-1.5">
                {anomalies.map((a, i) => (
                  <div
                    key={i}
                    className="rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px]"
                  >
                    <div className="flex justify-between font-mono text-amber-300">
                      <span>Edge {a.edge_id}</span>
                      <span>t={a.sim_time}s</span>
                    </div>
                    <div className="text-uf-muted">{a.reason}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
