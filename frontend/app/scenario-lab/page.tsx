"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FlaskConical, GitCompare, Play } from "lucide-react";
import { api } from "@/lib/api";
import { useSimStore } from "@/stores/useSimStore";
import { Select } from "@/components/ui/Select";
import type { ScenarioConfig } from "@/types";

export default function ScenarioLabPage() {
  const router = useRouter();
  const setActiveSimId = useSimStore((s) => s.setActiveSimId);
  const setLastError = useSimStore((s) => s.setLastError);

  const [selectedScenario, setSelectedScenario] = useState("compound_emergency");
  const [vehicleDemand, setVehicleDemand] = useState(140);
  const [randomSeed, setRandomSeed] = useState(42);
  const [duration, setDuration] = useState(600);
  const [controlMode, setControlMode] = useState<"fixed" | "optimized">("optimized");
  const [compareDuration, setCompareDuration] = useState(150);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const { data: scenarios = [] } = useQuery<ScenarioConfig[]>({
    queryKey: ["scenarios"],
    queryFn: api.scenarios,
  });

  const handleLaunch = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const sim = await api.createSimulation({
        scenario_id: selectedScenario,
        control_mode: controlMode,
        random_seed: randomSeed,
        vehicle_demand: vehicleDemand,
        duration,
        speed_multiplier: 1.5,
      });
      setActiveSimId(sim.id);
      await api.startSimulation(sim.id);
      router.push("/map");
    } catch (err: any) {
      setLastError(err.message);
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const cmp = await api.startComparison({
        name: `${selectedScenario.replaceAll("_", " ")} (${vehicleDemand} veh)`,
        scenario_id: selectedScenario,
        random_seed: randomSeed,
        vehicle_demand: vehicleDemand,
        duration: compareDuration,
      });
      setMsg(`Started Fixed vs AI comparison (${cmp.id}). Redirecting to Analytics…`);
      setTimeout(() => router.push("/analytics"), 800);
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl p-6">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-[0.01em] text-uf-text">
          <FlaskConical className="h-5 w-5 text-[#6EE7B7]" />
          Scenario Lab
        </h1>
        <p className="text-xs text-uf-muted">
          Configure demand, random seed, and signal control mode. Launch live simulations or run
          reproducible Fixed vs AI comparisons.
        </p>
      </div>

      {/* Scenario Cards */}
      <div className="mb-6 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {scenarios.map((sc) => {
          const active = selectedScenario === sc.scenario_id;
          return (
            <button
              key={sc.scenario_id}
              onClick={() => {
                setSelectedScenario(sc.scenario_id);
                setVehicleDemand(sc.vehicle_demand);
                setRandomSeed(sc.random_seed);
                setDuration(sc.duration);
                setControlMode(sc.control_mode);
              }}
              className={`rounded-lg border p-4 text-left transition-colors ${
                active
                  ? "border-[#34D399] bg-[#34D399]/10"
                  : "border-uf-border bg-uf-surface hover:border-uf-dim"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-uf-text">{sc.name}</span>
                <span className="shrink-0 font-mono text-[10px] text-uf-dim">
                  {sc.vehicle_demand} veh
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-uf-muted">{sc.description}</p>
            </button>
          );
        })}
      </div>

      {/* Parameters */}
      <div className="rounded-lg border border-uf-border bg-uf-surface p-5">
        <div className="mb-4 text-xs font-semibold uppercase tracking-[0.06em] text-uf-muted">
          Simulation Parameters
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Vehicle Demand (10–200)
            </label>
            <input
              type="number"
              min={10}
              max={200}
              value={vehicleDemand}
              onChange={(e) =>
                setVehicleDemand(Math.min(200, Math.max(10, parseInt(e.target.value, 10) || 100)))
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">Random Seed</label>
            <input
              type="number"
              value={randomSeed}
              onChange={(e) => setRandomSeed(parseInt(e.target.value, 10) || 42)}
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Live Duration (s)
            </label>
            <input
              type="number"
              min={60}
              max={3600}
              value={duration}
              onChange={(e) => setDuration(parseInt(e.target.value, 10) || 600)}
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">Control Mode</label>
            <Select
              value={controlMode}
              onChange={(val) => setControlMode(val as "fixed" | "optimized")}
              options={[
                { value: "optimized", label: "AI Optimized" },
                { value: "fixed", label: "Fixed-Time Baseline" },
              ]}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-uf-border pt-4">
          <button
            onClick={handleLaunch}
            disabled={busy}
            className="btn-primary flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium tracking-[0.015em] transition-colors disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            Launch Live Simulation
          </button>

          <div className="flex items-center gap-2 rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1">
            <span className="text-[11px] text-uf-dim">Compare horizon:</span>
            <input
              type="number"
              min={60}
              max={600}
              value={compareDuration}
              onChange={(e) => setCompareDuration(parseInt(e.target.value, 10) || 150)}
              className="w-16 rounded border border-uf-border bg-uf-bg px-1.5 py-0.5 font-mono text-xs text-uf-text"
            />
            <span className="text-[11px] text-uf-dim">s</span>
          </div>

          <button
            onClick={handleCompare}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-md border border-[#34D399]/40 bg-[#34D399]/10 px-4 py-2 text-xs font-medium text-[#6EE7B7] transition-colors hover:bg-[#34D399]/20 disabled:opacity-50"
          >
            <GitCompare className="h-3.5 w-3.5" />
            Run Fixed vs AI Comparison
          </button>
        </div>

        {msg && <div className="mt-3 text-xs font-medium text-[#6EE7B7]">{msg}</div>}
      </div>
    </div>
  );
}
