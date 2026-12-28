"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronLeft,
  Cpu,
  GitCompare,
  Layers,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Siren,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import { Select } from "@/components/ui/Select";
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
  const setSnapshot = useSimStore((s) => s.setSnapshot);
  const setSpeedMultiplier = useSimStore((s) => s.setSpeedMultiplier);
  const setSelected = useSimStore((s) => s.setSelected);
  const toggleLayer = useSimStore((s) => s.toggleLayer);
  const setLastError = useSimStore((s) => s.setLastError);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const {
    data: scenarios = [],
    isError: scenariosFailed,
    isPending: scenariosLoading,
    refetch: reloadScenarios,
  } = useQuery<ScenarioConfig[]>({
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
      const created = await api.createSimulation(
        {
          scenario_id: scenarioId,
          control_mode: controlMode,
          random_seed: sc?.random_seed ?? 42,
          vehicle_demand: sc?.vehicle_demand ?? 120,
          duration: sc?.duration ?? 900,
          speed_multiplier: speedMultiplier,
        },
        true
      );
      if (created?.status === "CREATED") {
        await api.startSimulation(created.id);
      }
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
      setSnapshot(null);
      setSelected(null);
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
      setActiveSimId(null);
      setSnapshot(null);
      setSelected(null);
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

  const panelBody = (
    <>
      {/* Simulation Controls */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                isRunning ? "bg-[#30D158]" : isPaused ? "bg-[#FFD60A]" : "bg-uf-dim/50"
              }`}
            />
            <span className="text-xs font-semibold tracking-[0.015em] text-uf-text">
              Simulation
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {(snapshot || activeSimId) && (
              <span className="font-mono text-[10px] tracking-[0.03em] text-uf-dim">
                {snapshot ? `${snapshot.sim_time.toFixed(0)}s` : activeSimId?.slice(-6)}
              </span>
            )}
            <button
              onClick={() => setCollapsed(true)}
              className="hidden h-6 w-6 items-center justify-center rounded-md text-uf-dim transition-colors hover:bg-uf-secondary hover:text-uf-text lg:flex"
              title="Collapse sidebar"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Scenario dropdown */}
        <Select
          value={scenarioId}
          disabled={!scenarios.length}
          onChange={setScenarioId}
          ariaLabel="Scenario"
          placeholder={scenariosLoading ? "Loading scenarios…" : "Scenarios unavailable"}
          options={scenarios.map((sc) => ({
            value: sc.scenario_id,
            label: sc.name,
          }))}
        />
        {scenariosFailed && (
          <button
            className="text-left text-[11px] font-medium text-[#FF453A]"
            onClick={() => reloadScenarios()}
          >
            Backend connection failed. Retry
          </button>
        )}

        {/* Single-row transport controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={handleStart}
            disabled={busy || waitingForTraffic || !scenarios.length}
            className="btn-primary flex h-8 flex-1 items-center justify-center gap-1.5 rounded-md px-3 text-xs font-medium tracking-[0.015em] transition-colors disabled:opacity-55"
          >
            {starting || waitingForTraffic ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : isRunning || isPaused ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              {starting || waitingForTraffic ? "Starting…" : isRunning || isPaused ? "Restart" : "Start"}
            </span>
          </button>
          <button
            onClick={handlePauseResume}
            disabled={busy || (!isRunning && !isPaused)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-uf-border bg-uf-secondary text-uf-text transition-colors hover:bg-uf-elevated disabled:opacity-45"
            title={isPaused ? "Resume" : "Pause"}
          >
            {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          </button>
          <button
            onClick={handleReset}
            disabled={busy || !activeSimId}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-uf-border bg-uf-secondary text-uf-text transition-colors hover:bg-uf-elevated disabled:opacity-45"
            title="Reset"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          {(isRunning || isPaused) && (
            <button
              onClick={handleStop}
              disabled={busy}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-uf-border bg-uf-secondary text-uf-muted transition-colors hover:border-[#FF453A]/50 hover:bg-[#FF453A]/12 hover:text-[#FF6961] disabled:opacity-45"
              title="Stop SUMO"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          )}
        </div>
      </div>

      {/* Control Mode */}
      <div className="space-y-2 border-t border-uf-border/70 pt-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-uf-dim">
            <Cpu className="h-3 w-3" />
            Signal Mode
          </div>
          {!latestComp && !runningComp && (
            <button
              onClick={handleQuickCompare}
              disabled={eventBusy}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-[#6EE7B7] transition-colors hover:bg-[#34D399]/12 disabled:opacity-45"
              title="Measure AI vs Fixed Benefit in SUMO"
            >
              <GitCompare className="h-3 w-3" />
              Compare
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-md bg-uf-secondary p-1">
          <button
            onClick={() => handleModeToggle("fixed")}
            className={`rounded py-1.5 text-[11px] font-medium transition-all ${
              currentMode === "fixed"
                ? "bg-uf-surface text-uf-text shadow-sm ring-1 ring-uf-border"
                : "text-uf-dim hover:text-uf-text"
            }`}
          >
            Fixed-Time
          </button>
          <button
            onClick={() => handleModeToggle("optimized")}
            className={`rounded py-1.5 text-[11px] font-semibold transition-all ${
              currentMode === "optimized"
                ? "bg-[#34D399]/20 text-[#6EE7B7] ring-1 ring-[#34D399]/40"
                : "text-uf-dim hover:text-uf-text"
            }`}
          >
            AI Optimized
          </button>
        </div>

        {/* Real measured Fixed vs AI signal benefit readout */}
        {latestComp ? (
          <div className="rounded-md border border-[#30D158]/30 bg-[#30D158]/10 p-2.5 text-[10px]">
            <div className="mb-1 flex items-center justify-between font-semibold text-[#30D158]">
              <span>AI Benefit (Measured)</span>
              <span className="font-mono text-[9px] text-uf-muted">{latestComp.duration}s</span>
            </div>
            <div className="grid grid-cols-2 gap-1 font-mono text-uf-text">
              <span>
                Delay:{" "}
                {latestComp.results.improvements_pct.average_delay !== null
                  ? `${latestComp.results.improvements_pct.average_delay > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.average_delay).toFixed(1)}%`
                  : "—"}
              </span>
              <span>
                Queue:{" "}
                {latestComp.results.improvements_pct.total_queue !== null
                  ? `${latestComp.results.improvements_pct.total_queue > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.total_queue).toFixed(1)}%`
                  : "—"}
              </span>
              <span>
                Speed:{" "}
                {latestComp.results.improvements_pct.average_speed !== null
                  ? `${latestComp.results.improvements_pct.average_speed > 0 ? "+" : ""}${latestComp.results.improvements_pct.average_speed.toFixed(1)}%`
                  : "—"}
              </span>
              <span>
                Cong.:{" "}
                {latestComp.results.improvements_pct.congestion_index !== null
                  ? `${latestComp.results.improvements_pct.congestion_index > 0 ? "-" : "+"}${Math.abs(latestComp.results.improvements_pct.congestion_index).toFixed(1)}%`
                  : "—"}
              </span>
            </div>
          </div>
        ) : runningComp ? (
          <div className="rounded-md border border-[#34D399]/30 bg-[#34D399]/10 px-2.5 py-1.5 text-[10px] font-medium text-[#6EE7B7]">
            Comparing Fixed vs AI in SUMO…
          </div>
        ) : null}
      </div>

      {/* Speed multiplier */}
      <div className="border-t border-white/[0.08] pt-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-uf-muted">
          <span>Sim Speed</span>
          <span className="font-mono font-semibold text-white">{speedMultiplier.toFixed(1)}x</span>
        </div>
        <input
          type="range"
          min={0.5}
          max={5}
          step={0.5}
          value={speedMultiplier}
          onChange={(e) => handleSpeedChange(parseFloat(e.target.value))}
          className="maps-slider w-full"
        />
      </div>

      {/* Quick Scenario Actions */}
      <div className="border-t border-white/[0.08] pt-2.5">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-uf-muted">
          Quick Events
        </div>
        <div className="flex flex-col gap-1.5">
          <button
            onClick={quickAccident}
            disabled={!isRunning || eventBusy}
            className="flex items-center justify-center gap-1.5 rounded-md border border-[#FF453A]/40 bg-[#FF453A]/15 py-1.5 text-[11px] font-medium text-[#FF6961] transition-colors hover:bg-[#FF453A]/25 disabled:opacity-60"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {eventBusy ? "Working…" : "Trigger Accident"}
          </button>
          <button
            onClick={quickAmbulance}
            disabled={!isRunning || eventBusy}
            className="flex items-center justify-center gap-1.5 rounded-md border border-[#34D399]/45 bg-[#34D399]/15 py-1.5 text-[11px] font-medium text-[#6EE7B7] transition-colors hover:bg-[#34D399]/25 disabled:opacity-60"
          >
            <Siren className="h-3.5 w-3.5" />
            {eventBusy ? "Working…" : "Dispatch Ambulance"}
          </button>
          {eventFeedback && (
            <div className="rounded-md border border-[#34D399]/25 bg-[#34D399]/10 px-2.5 py-1.5 text-[10px] leading-snug text-[#A7F3D0]">
              {eventFeedback}
            </div>
          )}
        </div>
      </div>

      {/* Map Layers */}
      <div className="border-t border-white/[0.08] pt-2.5">
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-uf-muted">
          <Layers className="h-3 w-3" />
          Map Layers
        </div>
        <div className="space-y-0.5">
          {LAYER_LABELS.map(({ key, label }) => {
            const active = layers[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => toggleLayer(key)}
                className="flex w-full items-center justify-between rounded-md px-1.5 py-0.5 text-[11px] text-uf-muted transition-colors hover:bg-white/[0.05] hover:text-white"
              >
                <span>{label}</span>
                <span
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                    active ? "bg-[#34D399]" : "bg-white/[0.14]"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                      active ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar (lg+) */}
      {collapsed ? (
        <button
          onClick={() => setCollapsed(false)}
          className="maps-glass absolute left-3 top-3 z-20 hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium text-uf-text transition-colors hover:bg-white/10 lg:flex"
          title="Expand Simulation Controls"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#6EE7B7]" />
          <span>Controls</span>
        </button>
      ) : (
        <aside className="maps-glass-strong no-scrollbar absolute left-3 top-3 z-20 hidden max-h-[calc(100%-24px)] w-[18.5rem] flex-col gap-2.5 overflow-y-auto rounded-lg p-3.5 lg:flex">
          {panelBody}
        </aside>
      )}

      {/* Mobile & tablet trigger button (< lg) */}
      <button
        onClick={() => setMobileOpen(true)}
        className="maps-glass absolute left-3 top-3 z-20 flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-medium text-uf-text transition-colors hover:bg-white/10 lg:hidden"
        title="Open Simulation Controls"
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            isRunning ? "bg-[#30D158]" : isPaused ? "bg-[#FFD60A]" : "bg-uf-dim"
          }`}
        />
        <SlidersHorizontal className="h-3.5 w-3.5 text-[#6EE7B7]" />
        <span>Controls</span>
      </button>

      {/* Mobile & tablet bottom sheet (opens up to 3/4 of screen height) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="mobile-sheet maps-glass-strong absolute bottom-0 left-0 right-0 flex max-h-[75vh] flex-col rounded-t-lg border-t border-uf-border">
            <div className="flex shrink-0 flex-col items-center border-b border-uf-border/60 px-4 pb-2.5 pt-2">
              <div className="mb-2 h-1 w-9 rounded-full bg-uf-dim/40" />
              <div className="flex w-full items-center justify-between">
                <span className="text-xs font-semibold tracking-[0.02em] text-uf-text">
                  Simulation Controls
                </span>
                <button
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md px-2 py-0.5 text-[11px] font-medium text-uf-muted hover:bg-uf-secondary hover:text-uf-text"
                >
                  Done
                </button>
              </div>
            </div>
            <div className="no-scrollbar flex flex-col gap-2.5 overflow-y-auto p-4 pb-6">
              {panelBody}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
