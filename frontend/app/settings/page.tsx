"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Save, Settings as SettingsIcon, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";

export default function SettingsPage() {
  const { data, refetch } = useQuery({
    queryKey: ["runtime-settings"],
    queryFn: api.getSettings,
  });

  const [form, setForm] = useState({
    default_vehicles: 100,
    forecast_horizon: 45,
    optimization_interval: 5,
    congestion_moderate_threshold: 0.35,
    congestion_high_threshold: 0.65,
    signal_min_green: 10,
    signal_max_green: 45,
    websocket_update_hz: 1.0,
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setForm({
        default_vehicles: data.default_vehicles,
        forecast_horizon: data.forecast_horizon,
        optimization_interval: data.optimization_interval,
        congestion_moderate_threshold: data.congestion_moderate_threshold,
        congestion_high_threshold: data.congestion_high_threshold,
        signal_min_green: data.signal_min_green,
        signal_max_green: data.signal_max_green,
        websocket_update_hz: data.websocket_update_hz,
      });
    }
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    await api.updateSettings(form);
    await refetch();
    setSavedMsg("Settings updated and applied.");
  };

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-5">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-[0.01em] text-uf-text">
          <SettingsIcon className="h-5 w-5 text-[#6EE7B7]" />
          Simulation &amp; Optimizer Settings
        </h1>
        <p className="text-xs text-uf-muted">
          Configure traffic scoring thresholds, adaptive signal timing bounds, and update frequency.
        </p>
      </div>

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-300">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div>
          <span className="font-semibold">Simulation-Only Safety Boundary: </span>
          UrbanFlow AI is an academic/hackathon prototype. All traffic signal control remains
          strictly inside Eclipse SUMO using configured yellow and all-red clearance phases.
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-lg border border-uf-border bg-uf-surface p-5"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Default Vehicles
            </label>
            <input
              type="number"
              min={10}
              max={200}
              value={form.default_vehicles}
              onChange={(e) =>
                setForm({ ...form, default_vehicles: parseInt(e.target.value, 10) || 100 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Forecast Horizon (s)
            </label>
            <input
              type="number"
              min={15}
              max={120}
              value={form.forecast_horizon}
              onChange={(e) =>
                setForm({ ...form, forecast_horizon: parseInt(e.target.value, 10) || 45 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Optimization Interval (s)
            </label>
            <input
              type="number"
              min={2}
              max={30}
              value={form.optimization_interval}
              onChange={(e) =>
                setForm({ ...form, optimization_interval: parseInt(e.target.value, 10) || 5 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              WebSocket Update Rate (Hz)
            </label>
            <input
              type="number"
              step={0.5}
              min={0.5}
              max={5}
              value={form.websocket_update_hz}
              onChange={(e) =>
                setForm({ ...form, websocket_update_hz: parseFloat(e.target.value) || 1 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Signal Min Green (s)
            </label>
            <input
              type="number"
              min={5}
              max={30}
              value={form.signal_min_green}
              onChange={(e) =>
                setForm({ ...form, signal_min_green: parseInt(e.target.value, 10) || 10 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Signal Max Green (s)
            </label>
            <input
              type="number"
              min={15}
              max={90}
              value={form.signal_max_green}
              onChange={(e) =>
                setForm({ ...form, signal_max_green: parseInt(e.target.value, 10) || 45 })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              Moderate Threshold (0–1)
            </label>
            <input
              type="number"
              step={0.05}
              min={0.1}
              max={0.6}
              value={form.congestion_moderate_threshold}
              onChange={(e) =>
                setForm({
                  ...form,
                  congestion_moderate_threshold: parseFloat(e.target.value) || 0.35,
                })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-uf-dim">
              High Threshold (0–1)
            </label>
            <input
              type="number"
              step={0.05}
              min={0.4}
              max={0.95}
              value={form.congestion_high_threshold}
              onChange={(e) =>
                setForm({
                  ...form,
                  congestion_high_threshold: parseFloat(e.target.value) || 0.65,
                })
              }
              className="w-full rounded-md border border-uf-border bg-uf-secondary px-2.5 py-1.5 font-mono text-xs text-uf-text outline-none focus:border-[#34D399]"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 border-t border-uf-border pt-4">
          <button
            type="submit"
            className="btn-primary flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium tracking-[0.015em] transition-colors"
          >
            <Save className="h-3.5 w-3.5" /> Save Settings
          </button>
          {savedMsg && <span className="text-xs font-medium text-emerald-400">{savedMsg}</span>}
        </div>
      </form>
    </div>
  );
}
