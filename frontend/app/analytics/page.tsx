"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, GitCompare } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useSimStore } from "@/stores/useSimStore";

function DeltaBadge({ val }: { val: number | null | undefined }) {
  if (val === null || val === undefined) {
    return <span className="font-mono text-[11px] text-uf-dim">N/A</span>;
  }
  const good = val >= 0;
  return (
    <span className={`font-mono text-xs font-semibold ${good ? "text-emerald-400" : "text-red-400"}`}>
      {val >= 0 ? "+" : ""}{val.toFixed(2)}%
    </span>
  );
}

export default function AnalyticsPage() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const [selectedCompId, setSelectedCompId] = useState<string | null>(null);

  const { data: liveMetrics } = useQuery({
    queryKey: ["sim-metrics", activeSimId],
    queryFn: () => (activeSimId ? api.getMetrics(activeSimId) : null),
    enabled: Boolean(activeSimId),
    refetchInterval: 5000,
  });

  const { data: comparisons = [] } = useQuery({
    queryKey: ["comparisons"],
    queryFn: api.listComparisons,
    refetchInterval: 3000,
  });

  const activeComp =
    comparisons.find((c: any) => c.id === selectedCompId) || comparisons[0] || null;
  const results = activeComp?.results;

  const barData = results
    ? [
        { metric: "Avg Delay (s)", Fixed: results.baseline.average_delay, AI: results.optimized.average_delay },
        { metric: "Avg Queue", Fixed: results.baseline.total_queue, AI: results.optimized.total_queue },
        { metric: "Avg Speed", Fixed: results.baseline.average_speed, AI: results.optimized.average_speed },
        { metric: "Throughput", Fixed: results.baseline.throughput, AI: results.optimized.throughput },
      ]
    : [];

  return (
    <div className="mx-auto max-w-6xl p-6 space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold text-uf-text">
          <BarChart3 className="h-5 w-5 text-blue-400" />
          Performance Analytics &amp; Benchmarks
        </h1>
        <p className="text-xs text-uf-muted">
          All metrics and Fixed-vs-AI comparisons are computed strictly from real SUMO simulation runs.
        </p>
      </div>

      {/* Fixed vs AI Comparison Section */}
      <div className="rounded border border-uf-border bg-uf-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-uf-muted">
            <GitCompare className="h-3.5 w-3.5 text-emerald-400" />
            Fixed-Time vs AI-Optimized Comparison
          </div>
          {comparisons.length > 0 && (
            <select
              value={activeComp?.id || ""}
              onChange={(e) => setSelectedCompId(e.target.value)}
              className="rounded border border-uf-border bg-uf-secondary px-2 py-1 text-xs text-uf-text"
            >
              {comparisons.map((c: any) => (
                <option key={c.id} value={c.id}>
                  {c.name} [{c.status}]
                </option>
              ))}
            </select>
          )}
        </div>

        {!activeComp ? (
          <div className="py-8 text-center text-xs text-uf-dim">
            No comparison runs yet. Go to Scenario Lab and click &quot;Run Fixed vs AI Comparison&quot;.
          </div>
        ) : activeComp.status === "RUNNING" ? (
          <div className="py-8 text-center text-xs text-blue-400">
            Running sequential SUMO baseline &amp; AI-optimized simulations ({activeComp.duration}s each)...
          </div>
        ) : results ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Delay Reduction</div>
                <DeltaBadge val={results.improvements_pct.average_delay} />
              </div>
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Speed Gain</div>
                <DeltaBadge val={results.improvements_pct.average_speed} />
              </div>
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Queue Reduction</div>
                <DeltaBadge val={results.improvements_pct.total_queue} />
              </div>
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Throughput Gain</div>
                <DeltaBadge val={results.improvements_pct.throughput} />
              </div>
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Congestion Impr.</div>
                <DeltaBadge val={results.improvements_pct.congestion_index} />
              </div>
              <div className="rounded border border-uf-border bg-uf-secondary p-2.5">
                <div className="text-[10px] text-uf-dim">Spillover Impr.</div>
                <DeltaBadge val={results.improvements_pct.spillover_index} />
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#263241" />
                  <XAxis dataKey="metric" stroke="#94A3B8" fontSize={11} />
                  <YAxis stroke="#94A3B8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "#111923", borderColor: "#263241", fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Fixed" fill="#64748B" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="AI" fill="#3B82F6" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="py-6 text-xs text-red-400">Comparison failed or produced no results.</div>
        )}
      </div>

      {/* Live Session Time-Series */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-uf-muted">
            Congestion &amp; Spillover Over Time
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={liveMetrics?.history || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263241" />
                <XAxis dataKey="sim_time" stroke="#94A3B8" fontSize={11} />
                <YAxis domain={[0, 1]} stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: "#111923", borderColor: "#263241", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="congestion_index" name="Congestion" stroke="#EF4444" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="spillover_index" name="Spillover" stroke="#F59E0B" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-uf-muted">
            Average Speed &amp; Total Queue
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={liveMetrics?.history || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263241" />
                <XAxis dataKey="sim_time" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: "#111923", borderColor: "#263241", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="average_speed" name="Avg Speed (m/s)" stroke="#22C55E" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="total_queue" name="Total Queue" stroke="#3B82F6" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
