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
import { useThemeStore } from "@/stores/useThemeStore";
import { Select } from "@/components/ui/Select";

function DeltaBadge({ val }: { val: number | null | undefined }) {
  if (val === null || val === undefined) {
    return <span className="font-mono text-[11px] text-uf-dim">N/A</span>;
  }
  const good = val >= 0;
  return (
    <span className={`font-mono text-xs font-semibold ${good ? "text-emerald-400" : "text-red-400"}`}>
      {val >= 0 ? "+" : ""}
      {val.toFixed(2)}%
    </span>
  );
}

export default function AnalyticsPage() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const theme = useThemeStore((s) => s.theme);
  const isLight = theme === "light";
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

  const gridStroke = isLight ? "#E2E8F0" : "#242933";
  const axisStroke = isLight ? "#475569" : "#9CA3AF";
  const tooltipStyle = isLight
    ? { backgroundColor: "#FFFFFF", borderColor: "#CBD5E1", color: "#0F172A", fontSize: 12 }
    : { backgroundColor: "#0D0F12", borderColor: "#242933", color: "#F3F4F6", fontSize: 12 };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <div>
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-[0.01em] text-uf-text">
          <BarChart3 className="h-5 w-5 text-[#6EE7B7]" />
          Performance Analytics &amp; Benchmarks
        </h1>
        <p className="text-xs text-uf-muted">
          All metrics and Fixed-vs-AI comparisons are computed strictly from real SUMO simulation
          runs.
        </p>
      </div>

      {/* Fixed vs AI Comparison Section */}
      <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            <GitCompare className="h-3.5 w-3.5 text-emerald-400" />
            Fixed-Time vs AI-Optimized Comparison
          </div>
          {comparisons.length > 0 && (
            <Select
              value={activeComp?.id || ""}
              onChange={setSelectedCompId}
              className="min-w-[14rem]"
              options={comparisons.map((c: any) => ({
                value: c.id,
                label: `${c.name} [${c.status}]`,
              }))}
            />
          )}
        </div>

        {!activeComp ? (
          <div className="py-8 text-center text-xs text-uf-dim">
            No comparison runs yet. Go to Scenario Lab and click &quot;Run Fixed vs AI
            Comparison&quot;.
          </div>
        ) : activeComp.status === "RUNNING" ? (
          <div className="py-8 text-center text-xs font-medium text-[#6EE7B7]">
            Running sequential SUMO baseline &amp; AI-optimized simulations ({activeComp.duration}s
            each)…
          </div>
        ) : results ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Delay Reduction</div>
                <DeltaBadge val={results.improvements_pct.average_delay} />
              </div>
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Speed Gain</div>
                <DeltaBadge val={results.improvements_pct.average_speed} />
              </div>
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Queue Reduction</div>
                <DeltaBadge val={results.improvements_pct.total_queue} />
              </div>
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Throughput Gain</div>
                <DeltaBadge val={results.improvements_pct.throughput} />
              </div>
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Congestion Impr.</div>
                <DeltaBadge val={results.improvements_pct.congestion_index} />
              </div>
              <div className="rounded-md border border-uf-border bg-uf-secondary p-3">
                <div className="text-[10px] font-medium text-uf-dim">Spillover Impr.</div>
                <DeltaBadge val={results.improvements_pct.spillover_index} />
              </div>
            </div>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                  <XAxis dataKey="metric" stroke={axisStroke} fontSize={11} />
                  <YAxis stroke={axisStroke} fontSize={11} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Fixed" fill={isLight ? "#94A3B8" : "#64748B"} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="AI" fill={isLight ? "#059669" : "#34D399"} radius={[3, 3, 0, 0]} />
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
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            Congestion &amp; Spillover Over Time
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={liveMetrics?.history || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="sim_time" stroke={axisStroke} fontSize={11} />
                <YAxis domain={[0, 1]} stroke={axisStroke} fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="congestion_index"
                  name="Congestion"
                  stroke="#EF4444"
                  dot={false}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="spillover_index"
                  name="Spillover"
                  stroke="#F59E0B"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            Average Speed &amp; Total Queue
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={liveMetrics?.history || []}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis dataKey="sim_time" stroke={axisStroke} fontSize={11} />
                <YAxis stroke={axisStroke} fontSize={11} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="average_speed"
                  name="Avg Speed (m/s)"
                  stroke={isLight ? "#059669" : "#34D399"}
                  dot={false}
                  strokeWidth={2}
                />
                <Line
                  type="monotone"
                  dataKey="total_queue"
                  name="Total Queue"
                  stroke="#F59E0B"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
