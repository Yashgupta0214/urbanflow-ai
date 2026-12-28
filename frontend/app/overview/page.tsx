"use client";

import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  Gauge,
  Network,
  Siren,
  Users,
} from "lucide-react";
import { friendlyDecisionText, friendlyTlsName, mpsToKmh } from "@/lib/labels";
import { useSimStore } from "@/stores/useSimStore";

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = "text-[#6EE7B7]",
}: {
  label: string;
  value: string;
  sub?: string;
  icon: any;
  accent?: string;
}) {
  return (
    <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
      <div className="flex items-center justify-between text-xs text-uf-muted">
        <span>{label}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tracking-tight text-uf-text">
        {value}
      </div>
      {sub && <div className="mt-1 text-[11px] text-uf-dim">{sub}</div>}
    </div>
  );
}

export default function OverviewPage() {
  const snapshot = useSimStore((s) => s.snapshot);
  const m = snapshot?.metrics;
  const decisions = snapshot?.recent_decisions || [];
  const missions = snapshot?.emergency_missions || [];

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-[0.01em] text-uf-text">
            Network Overview
          </h1>
          <p className="text-xs text-uf-muted">
            One Connected City. Smarter Signals. Faster Emergency Response.
          </p>
        </div>
        <Link
          href="/map"
          className="btn-primary flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium tracking-[0.015em] transition-colors"
        >
          Open Live Map <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {!snapshot && (
        <div className="mb-6 rounded-lg border border-uf-border bg-uf-surface p-4 text-xs text-uf-muted">
          No live SUMO simulation running yet. Go to{" "}
          <Link href="/map" className="font-medium text-[#6EE7B7] hover:underline">
            Live Map
          </Link>{" "}
          or{" "}
          <Link href="/scenario-lab" className="font-medium text-[#6EE7B7] hover:underline">
            Scenario Lab
          </Link>{" "}
          to start a simulation.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <KpiCard
          label="Active Vehicles"
          value={String(m?.active_vehicles ?? 0)}
          sub={`Throughput: ${m?.throughput ?? 0} completed`}
          icon={Users}
          accent="text-[#6EE7B7]"
        />
        <KpiCard
          label="Average Car Speed"
          value={mpsToKmh(m?.average_speed ?? 0)}
          sub={`Avg wait: ${(m?.average_delay ?? 0).toFixed(0)}s`}
          icon={Gauge}
          accent="text-emerald-400"
        />
        <KpiCard
          label="Congestion Index"
          value={`${((m?.congestion_index ?? 0) * 100).toFixed(1)}%`}
          sub={`${m?.congested_roads ?? 0} congested segments`}
          icon={Network}
          accent="text-amber-400"
        />
        <KpiCard
          label="Active Incidents"
          value={String(m?.active_incidents ?? 0)}
          sub={`Emergencies: ${m?.active_emergencies ?? 0} active`}
          icon={AlertTriangle}
          accent="text-red-400"
        />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            <Cpu className="h-3.5 w-3.5 text-[#6EE7B7]" />
            Recent AI Signal Decisions
          </div>
          {decisions.length === 0 ? (
            <div className="text-xs text-uf-dim">No adaptive signal decisions recorded yet.</div>
          ) : (
            <div className="space-y-2">
              {decisions.slice(0, 8).map((d, i) => (
                <div
                  key={i}
                  className="rounded-md border border-uf-border bg-uf-secondary p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-uf-text">
                      {friendlyTlsName(d.tls_id)}
                      {d.emergency_priority && (
                        <span className="ml-2 rounded bg-[#34D399]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#6EE7B7]">
                          AMBULANCE
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-uf-dim">
                      {d.sim_time}s
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] leading-relaxed text-uf-muted">
                    {friendlyDecisionText(d.decision_reason)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-uf-border bg-uf-surface p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
            <Siren className="h-3.5 w-3.5 text-[#6EE7B7]" />
            Emergency Missions
          </div>
          {missions.length === 0 ? (
            <div className="text-xs text-uf-dim">
              No emergency missions dispatched in this session.
            </div>
          ) : (
            <div className="space-y-2">
              {missions.map((ms) => (
                <div
                  key={ms.id}
                  className="rounded-md border border-uf-border bg-uf-secondary p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium capitalize text-uf-text">
                      {ms.vehicle_type.replace("_", " ")} ({ms.origin_edge} → {ms.destination_edge})
                    </span>
                    <span className="shrink-0 rounded bg-[#34D399]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#6EE7B7]">
                      {ms.status}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] leading-relaxed text-uf-muted">
                    {ms.explanation}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
