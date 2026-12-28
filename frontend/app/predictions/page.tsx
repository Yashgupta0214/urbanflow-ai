"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Brain, CheckCircle2, Info, Minus } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "@/lib/api";
import { useSimStore } from "@/stores/useSimStore";
import { useThemeStore } from "@/stores/useThemeStore";

function trafficLabel(score: number): { text: string; cls: string } {
  if (score >= 0.65)
    return { text: "Heavy Jam", cls: "bg-red-500/15 text-red-400 border-red-500/35" };
  if (score >= 0.35)
    return { text: "Slowing", cls: "bg-amber-500/15 text-amber-400 border-amber-500/35" };
  return { text: "Clear", cls: "bg-emerald-500/15 text-emerald-400 border-emerald-500/35" };
}

function shortRoadName(r: any): string {
  const raw = String(r?.name || r?.edge_id || "Road");
  if (raw.startsWith("Local Road")) {
    return `Side St (${String(r.edge_id).slice(-5)})`;
  }
  return raw.length > 22 ? raw.slice(0, 21) + "…" : raw;
}

export default function PredictionsPage() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const liveSnap = useSimStore((s) => s.snapshot);
  const theme = useThemeStore((s) => s.theme);
  const isLight = theme === "light";

  const { data } = useQuery({
    queryKey: ["predictions", activeSimId],
    queryFn: () => (activeSimId ? api.getPredictions(activeSimId) : null),
    enabled: Boolean(activeSimId),
    refetchInterval: 4000,
  });

  const predStatus = liveSnap?.prediction_status ?? data?.prediction_status;
  const roads = liveSnap
    ? [...liveSnap.roads].sort((a, b) => b.predicted_congestion - a.predicted_congestion)
    : data?.roads || [];

  const seenNames = new Set<string>();
  const topAtRisk: any[] = [];
  for (const r of roads) {
    const label = shortRoadName(r);
    if (seenNames.has(label)) continue;
    seenNames.add(label);
    topAtRisk.push({
      ...r,
      displayName: label,
      nowPct: Math.round((r.congestion_score ?? 0) * 100),
      nextPct: Math.round((r.predicted_congestion ?? 0) * 100),
    });
    if (topAtRisk.length >= 8) break;
  }

  const risingCount = topAtRisk.filter((r) => r.nextPct - r.nowPct >= 5).length;
  const gridStroke = isLight ? "#E2E8F0" : "#242933";
  const axisStroke = isLight ? "#475569" : "#9CA3AF";
  const tooltipStyle = isLight
    ? { backgroundColor: "#FFFFFF", borderColor: "#CBD5E1", color: "#0F172A", fontSize: 12 }
    : { backgroundColor: "#0D0F12", borderColor: "#242933", color: "#F3F4F6", fontSize: 12 };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-[0.01em] text-uf-text">
            <Brain className="h-5 w-5 text-[#6EE7B7]" />
            Traffic Forecast (Next {predStatus?.horizon_seconds ?? 45} Seconds)
          </h1>
          <p className="text-xs text-uf-muted">
            Simple comparison of traffic right now versus what the AI expects in the next minute.
          </p>
        </div>

        <div
          className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium ${
            predStatus?.model_loaded
              ? "border-[#34D399]/35 bg-[#34D399]/10 text-[#6EE7B7]"
              : "border-amber-500/35 bg-amber-500/10 text-amber-400"
          }`}
        >
          {predStatus?.model_loaded ? (
            <CheckCircle2 className="h-3.5 w-3.5" />
          ) : (
            <Info className="h-3.5 w-3.5" />
          )}
          <span>
            {predStatus?.model_loaded
              ? "AI Model Active (Random Forest)"
              : "Simple Trend Fallback"}
          </span>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="text-[11px] font-medium text-uf-dim">Roads Getting Busier Soon</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-400">
            {risingCount}{" "}
            <span className="text-xs font-normal text-uf-muted">of {topAtRisk.length} shown</span>
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-uf-muted">
            Expected to rise by +5% or more in the next {predStatus?.horizon_seconds ?? 45}s.
          </div>
        </div>
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="text-[11px] font-medium text-uf-dim">Average Forecast Error</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-400">
            {predStatus?.evaluation ? `±${(predStatus.evaluation.mae * 100).toFixed(1)}%` : "—"}
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-uf-muted">
            Typical gap between predicted and actual congestion (MAE).
          </div>
        </div>
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="text-[11px] font-medium text-uf-dim">What the AI Watches</div>
          <div className="mt-1 text-sm font-medium text-uf-text">
            Car count, speed, queues &amp; nearby roads
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-uf-muted">
            Trained on {predStatus?.evaluation?.train_samples?.toLocaleString() ?? 0} real SUMO
            samples.
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
        <div className="mb-3 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
          Busiest Roads: Right Now vs In 45 Seconds (% Congested)
        </div>
        {topAtRisk.length === 0 ? (
          <div className="py-12 text-center text-xs text-uf-dim">
            Start a SUMO simulation on the Live Map to see real-time road forecasts.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topAtRisk} margin={{ bottom: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
                <XAxis
                  dataKey="displayName"
                  stroke={axisStroke}
                  fontSize={10.5}
                  interval={0}
                  angle={-15}
                  textAnchor="end"
                  height={50}
                />
                <YAxis domain={[0, 100]} unit="%" stroke={axisStroke} fontSize={11} />
                <Tooltip formatter={(val: any) => `${val}%`} contentStyle={tooltipStyle} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="nowPct" name="Right Now (%)" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                <Bar
                  dataKey="nextPct"
                  name="In 45 Seconds (%)"
                  fill={isLight ? "#059669" : "#34D399"}
                  radius={[3, 3, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Road Table */}
      <div className="overflow-x-auto rounded-lg border border-uf-border bg-uf-surface">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-uf-border bg-uf-secondary text-[11px] uppercase tracking-[0.05em] text-uf-muted">
            <tr>
              <th className="px-4 py-2.5">Road</th>
              <th className="px-4 py-2.5">Right Now</th>
              <th className="px-4 py-2.5">In 45 Seconds</th>
              <th className="px-4 py-2.5">Trend</th>
              <th className="px-4 py-2.5">Cars Waiting</th>
              <th className="px-4 py-2.5">Speed</th>
            </tr>
          </thead>
          <tbody>
            {topAtRisk.map((r: any) => {
              const nowBadge = trafficLabel(r.congestion_score ?? 0);
              const nextBadge = trafficLabel(r.predicted_congestion ?? 0);
              const diff = r.nextPct - r.nowPct;
              return (
                <tr
                  key={r.edge_id}
                  className="border-b border-uf-border/60 last:border-b-0 hover:bg-uf-secondary/60"
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-uf-text">{r.displayName}</div>
                    <div className="font-mono text-[10px] text-uf-dim">{r.edge_id}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-medium ${nowBadge.cls}`}>
                      {r.nowPct}% {nowBadge.text}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-medium ${nextBadge.cls}`}>
                      {r.nextPct}% {nextBadge.text}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {diff >= 5 ? (
                      <span className="flex items-center gap-1 font-medium text-red-400">
                        <ArrowUpRight className="h-3.5 w-3.5" /> Rising (+{diff}%)
                      </span>
                    ) : diff <= -5 ? (
                      <span className="flex items-center gap-1 font-medium text-emerald-400">
                        <ArrowDownRight className="h-3.5 w-3.5" /> Clearing ({diff}%)
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-uf-dim">
                        <Minus className="h-3.5 w-3.5" /> Steady
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-uf-text">{r.queue_count ?? 0} cars</td>
                  <td className="px-4 py-3 font-mono text-uf-text">
                    {((r.mean_speed ?? 0) * 3.6).toFixed(0)} km/h
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
