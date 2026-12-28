"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Cpu,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Siren,
  Square,
} from "lucide-react";
import { api } from "@/lib/api";
import { useSimStore, type LayerVisibility } from "@/stores/useSimStore";
import type { ScenarioConfig } from "@/types";

const LAYER_LABELS: Array<{ key: keyof LayerVisibility; label: string }> = [
  { key: "road-network", label: "Road Network" },
  { key: "traffic-density", label: "Traffic Density" },
  { key: "vehicles", label: "Vehicles (SUMO)" },
  { key: "traffic-signals", label: "Traffic Signals" },
  { key: "intersections", label: "Intersections" },
  { key: "incidents", label: "Incidents" },
  { key: "emergency-routes", label: "Emergency Routes" },
  { key: "predicted-congestion", label: "Predicted Overlay" },
];

export function LeftControlPanel() {
  const activeSimId = useSimStore((s) => s.activeSimId);
  const snapshot = useSimStore((s) => s.snapshot);
  const layers = useSimStore((s) => s.layers);
  const speedMultiplier = useSimStore((s) => s.speedMultiplier);
  const setActiveSimId = useSimStore((s) => s.setActiveSimId);
  const setSpeedMultiplier = useSimStore((s) => s.setSpeedMultiplier);
  const setSelected = useSimStore((s) => s.setSelected);
  const toggleLayer = useSimStore((s) => s.toggleLayer);
  const setLastError = useSimStore((s) => s.setLastError);

  const [scenarioId, setScenarioId] = useState("compound_emergency");
  const [controlMode, setControlMode] = useState<"fixed" | "optimized">("optimized");
  const [busy, setBusy] = useState(false);
  const [waitingForTraffic, setWaitingForTraffic] = useState(false);
  const lastError = useSimStore((s) => s.lastError);
  useEffect(() => {
    if (!waitingForTraffic) return;
    if (snapshot || lastError) {
      setWaitingForTraffic(false);
      return;
    }
    const timer = setTimeout(() => {
      setWaitingForTraffic(false);
      setLastError("Still waiting for the first traffic update. Check the simulation connection.");
    }, 15000);
    return () => clearTimeout(timer);
  }, [waitingForTraffic, snapshot, lastError, setLastError]);
  const [eventBusy, setEventBusy] = useState(false);
  const [eventFeedback, setEventFeedback] = useState<string | null>(null);

  const { data: scenarios = [], isError: scenariosFailed, isPending: scenariosLoading, refetch: reloadScenarios } = useQuery<ScenarioConfig[]>({
    queryKey: ["scenarios"],
    queryFn: api.scenarios,
  });

  const { data: comparisons = [] } = useQuery<any[]>({
    queryKey: ["comparisons"],
    queryFn: api.listComparisons,
    refetchInterval: 5000,
  });
  const latestComp = comparisons.find((c: any) => c.status === "COMPLETED" && c.results) || null;
  const runningComp = comparisons.find((c: any) => c.status === "RUNNING") || null;

  const handleQuickCompare = async () => {
    setEventBusy(true);
    setEventFeedback(null);
    try {
      await api.startComparison({
        name: "Live Map Fixed vs AI",
        scenario_id: scenarioId,
        random_seed: 42,
        vehicle_demand: 100,
        duration: 120,
      });
      setEventFeedback("Running real Fixed vs AI SUMO benchmark (~20s)...");
    } catch (e: any) {
      setEventFeedback(`Error: ${e.message}`);
    } finally {
      setEventBusy(false);
    }
  };

  const isRunning = snapshot?.status === "RUNNING";
  const isPaused = snapshot?.status === "PAUSED";
  const currentMode = snapshot?.control_mode ?? controlMode;

  const [starting, setStarting] = useState(false);
  const handleStart = async () => {
    setStarting(true);
    setBusy(true);
    setLastError(null);
    try {
      const sc = scenarios.find((s) => s.scenario_id === scenarioId);
      const created = await api.createSimulation({
        scenario_id: scenarioId,
        control_mode: controlMode,
        random_seed: sc?.random_seed ?? 42,
        vehicle_demand: sc?.vehicle_demand ?? 120,
        duration: sc?.duration ?? 900,
        speed_multiplier: speedMultiplier,
      }, true);
      setActiveSimId(created.id);
      setWaitingForTraffic(true);
    } catch (e: any) {
      setLastError(e.message || "Failed to start simulation");
    } finally {
      setStarting(false);
      setBusy(false);
    }
  };

  const handlePauseResume = async () => {
    if (!activeSimId) return;
    setBusy(true);
    try {
      if (isPaused) {
        await api.resumeSimulation(activeSimId);
      } else {
        await api.pauseSimulation(activeSimId);
      }
    } catch (e: any) {
      setLastError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!activeSimId) return;
    setBusy(true);
    try {
      await api.resetSimulation(activeSimId);
    } catch (e: any) {
      setLastError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    if (!activeSimId) return;
    setBusy(true);
    try {
      await api.stopSimulation(activeSimId);
    } catch (e: any) {
      setLastError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleModeToggle = async (mode: "fixed" | "optimized") => {
    setControlMode(mode);
    if (activeSimId && (isRunning || isPaused)) {
      try {
        await api.setOptimization(activeSimId, { control_mode: mode });
      } catch (e: any) {
        setLastError(e.message);
      }
    }
  };

  const handleSpeedChange = async (val: number) => {
    setSpeedMultiplier(val);
    if (activeSimId && (isRunning || isPaused)) {
      try {
        await api.setSpeed(activeSimId, val);
      } catch {
        // ignore if sim transitioning
      }
    }
  };

  const quickAccident = async () => {
    if (!activeSimId || eventBusy) return;
    setEventBusy(true);
    setEventFeedback(null);
    try {
      const targetRoad =
        snapshot?.roads?.find((r) => r.vehicle_count > 0 && !r.has_incident) ||
        snapshot?.roads?.find((r) => !r.has_incident);
      const targetEdge = targetRoad?.edge_id || "1188211529";
      const res = await api.createIncident(activeSimId, {
        edge_id: targetEdge,
        incident_type: "ACCIDENT",
        severity: "HIGH",
        duration: 240,
        details: `Operator-triggered accident on ${targetRoad?.name || targetEdge}.`,
      });
      setSelected({ kind: "incident", id: res.id });
      setEventFeedback(`Accident active on ${targetRoad?.name || targetEdge}`);
    } catch (e: any) {
      setLastError(e.message);
      setEventFeedback(`Error: ${e.message}`);
    } finally {
      setEventBusy(false);
    }
  };

  const quickAmbulance = async () => {
    if (!activeSimId || eventBusy) return;
    setEventBusy(true);
    setEventFeedback(null);
    try {
      const sc = scenarios.find((s) => s.scenario_id === "compound_emergency");
      const em = sc?.emergency_dispatches?.[0];
      const res = await api.dispatchEmergency(activeSimId, {
        vehicle_type: "ambulance",
        origin_edge: em?.origin_edge || "215479372-AddedOffRampEdge",
        destination_edge: em?.destination_edge || "437909971",
      });
      setSelected({ kind: "emergency", id: res.id });
      setEventFeedback(`Ambulance dispatched (${res.route?.length || 0} road segments)`);
    } catch (e: any) {
      setLastError(e.message);
      setEventFeedback(`Error: ${e.message}`);
    } finally {
      setEventBusy(false);
    }
  };

  return (
    <aside className="absolute left-3 top-3 z-20 flex max-h-[calc(100%-80px)] w-64 flex-col gap-2.5 overflow-y-auto rounded border border-uf-border bg-uf-surface/95 p-3 shadow-lg backdrop-blur">
      {/* Simulation Controls */}
      <div>
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-uf-muted">
          <span>Simulation Control</span>
          <span className="font-mono text-[10px] text-uf-dim">
            {snapshot ? snapshot.status + " " + snapshot.sim_time + "s" : activeSimId?.slice(-6) ?? "no session"}
          </span>
        </div>

        <label className="mb-1 block text-[11px] text-uf-dim">Scenario</label>
        <select
          value={scenarioId}
          disabled={!scenarios.length}
          onChange={(e) => setScenarioId(e.target.value)}
          className="mb-2 w-full rounded border border-uf-border bg-uf-secondary px-2 py-1.5 text-xs text-uf-text outline-none focus:border-blue-500"
        >
          {!scenarios.length && <option value="">{scenariosLoading ? "Loading scenarios…" : "Scenarios unavailable"}</option>}
          {scenarios.map((sc) => (
            <option key={sc.scenario_id} value={sc.scenario_id}>
              {sc.name} ({sc.vehicle_demand} veh)
            </option>
          ))}
        </select>
        {scenariosFailed && (
          <button className="mb-2 text-left text-xs text-red-400" onClick={() => reloadScenarios()}>
            Backend connection failed. Retry
          </button>
        )}

        {/* Primary buttons */}
        <div className="grid grid-cols-4 gap-1">
          <button
            onClick={handleStart}
            disabled={busy || waitingForTraffic || !scenarios.length}
            className="col-span-2 flex items-center justify-center gap-1 rounded bg-blue-600 px-2 py-1.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {starting || waitingForTraffic ? "Starting..." : isRunning || isPaused ? "Restart" : "Start"}
          </button>
          <button
            onClick={handlePauseResume}
            disabled={busy || (!isRunning && !isPaused)}
            className="flex items-center justify-center rounded border border-uf-border bg-uf-secondary py-1.5 text-uf-text hover:bg-uf-elevated disabled:opacity-40"
            title={isPaused ? "Resume" : "Pause"}
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={handleReset}
            disabled={busy || !activeSimId}
            className="flex items-center justify-center rounded border border-uf-border bg-uf-secondary py-1.5 text-uf-text hover:bg-uf-elevated disabled:opacity-40"
            title="Reset"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
        {(isRunning || isPaused) && (
          <button
            onClick={handleStop}
            disabled={busy}
            className="mt-1 flex w-full items-center justify-center gap-1 rounded border border-uf-border bg-uf-secondary py-1 text-[11px] text-uf-muted hover:border-red-500/50 hover:text-red-400"
          >
            <Square className="h-3 w-3" /> Stop SUMO
          </button>
        )}
      </div>

      {/* Control Mode */}
      <div className="border-t border-uf-border pt-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-uf-muted">
          <Cpu className="h-3.5 w-3.5" />
          Signal Mode
        </div>
        <div className="grid grid-cols-2 gap-1 rounded border border-uf-border bg-uf-bg p-0.5">
          <button
            onClick={() => handleModeToggle("fixed")}
            className={`rounded py-1 text-[11px] font-medium transition-colors ${
              currentMode === "fixed"
                ? "bg-uf-elevated text-uf-text"
                : "text-uf-dim hover:text-uf-muted"
            }`}
          >
            Fixed-Time
          </button>
          <button
            onClick={() => handleModeToggle("optimized")}
            className={`rounded py-1 text-[11px] font-medium transition-colors ${
              currentMode === "optimized"
                ? "bg-blue-600/25 text-blue-400 border border-blue-500/40"
                : "text-uf-dim hover:text-uf-muted"
            }`}
          >
            AI Optimized
          </button>
        </div>

        {/* Real measured Fixed vs AI signal benefit readout */}
        {latestComp ? (
          <div className="mt-2 rounded border border-emerald-500/30 bg-emerald-500/10 p-2 text-[10px]">
            <div className="mb-1 flex items-center justify-between font-semibold text-emerald-400">
              <span>AI Signal Benefit (Measured)</span>
              <span className="font-mono text-[9px] text-uf-dim">{latestComp.duration}s</span>
            </div>
            <div className="grid grid-cols-2 gap-1 font-mono text-uf-text">
              <span>Delay: {latestComp.results.improvements_pct.average_delay !== null ? `${latestComp.results.improvements_pct.average_delay > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.average_delay).toFixed(1)}%` : "—"}</span>
              <span>Queue: {latestComp.results.improvements_pct.total_queue !== null ? `${latestComp.results.improvements_pct.total_queue > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.total_queue).toFixed(1)}%` : "—"}</span>
              <span>Speed: {latestComp.results.improvements_pct.average_speed !== null ? `${latestComp.results.improvements_pct.average_speed > 0 ? "+" : ""}${latestComp.results.improvements_pct.average_speed.toFixed(1)}%` : "—"}</span>
              <span>Cong.: {latestComp.results.improvements_pct.congestion_index !== null ? `${latestComp.results.improvements_pct.congestion_index > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.congestion_index).toFixed(1)}%` : "—"}</span>
            </div>
          </div>
        ) : runningComp ? (
          <div className="mt-2 rounded border border-blue-500/30 bg-blue-500/10 p-2 text-[10px] text-blue-300">
            Comparing Fixed vs AI in SUMO...
          </div>
        ) : (
          <button
            onClick={handleQuickCompare}
            disabled={eventBusy}
            className="mt-2 w-full rounded border border-uf-border bg-uf-secondary py-1 text-[10px] font-medium text-emerald-400 hover:bg-uf-elevated disabled:opacity-40"
          >
            Measure AI vs Fixed Benefit
          </button>
        )}
      </div>

      {/* Speed multiplier */}
      <div className="border-t border-uf-border pt-2.5">
        <div className="mb-1 flex items-center justify-between text-[11px] text-uf-muted">
          <span>Sim Speed</span>
          <span className="font-mono text-uf-text">{speedMultiplier.toFixed(1)}x</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={5}
          step={0.5}
          value={speedMultiplier}
          onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
          className="h-1.5 w-full cursor-pointer accent-blue-500"
        />
      </div>

      {/* Quick Scenario Actions */}
      <div className="border-t border-uf-border pt-2.5">
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-uf-muted">
          Quick Events
        </div>
        <div className="flex flex-col gap-1.5">
          <button
            onClick={quickAccident}
            disabled={!isRunning || eventBusy}
            className="flex items-center justify-center gap-1.5 rounded border border-red-500/40 bg-red-500/10 py-1.5 text-[11px] font-medium text-red-400 hover:bg-red-500/20 disabled:opacity-40"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {eventBusy ? "Working..." : "Trigger Accident"}
          </button>
          <button
            onClick={quickAmbulance}
            disabled={!isRunning || eventBusy}
            className="flex items-center justify-center gap-1.5 rounded border border-blue-500/40 bg-blue-500/10 py-1.5 text-[11px] font-medium text-blue-400 hover:bg-blue-500/20 disabled:opacity-40"
          >
            <Siren className="h-3.5 w-3.5" />
            {eventBusy ? "Working..." : "Dispatch Ambulance"}
          </button>
          {eventFeedback && (
            <div className="rounded border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-[10px] leading-snug text-blue-300">
              {eventFeedback}
            </div>
          )}
        </div>
      </div>

      {/* Map Layers */}
      <div className="border-t border-uf-border pt-2.5">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-uf-muted">
          <Layers className="h-3.5 w-3.5" />
          Map Layers
        </div>
        <div className="space-y-1">
          {LAYER_LABELS.map(({ key, label }) => (
            <label
              key={key}
              className="flex cursor-pointer items-center justify-between rounded px-1 py-0.5 text-[11px] text-uf-muted hover:bg-uf-secondary hover:text-uf-text"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={layers[key]}
                onChange={() => toggleLayer(key)}
                className="h-3 w-3 accent-blue-500"
              />
            </label>
          ))}
        </div>
      </div>
    </aside>
  );
}
