"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Brain,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Settings,
  Siren,
} from "lucide-react";
import { useSimStore } from "@/stores/useSimStore";

const NAV_ITEMS = [
  { href: "/map", label: "Live Map", icon: MapIcon },
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/predictions", label: "Predictions", icon: Brain },
  { href: "/emergency", label: "Emergency", icon: Siren },
  { href: "/incidents", label: "Incidents", icon: AlertTriangle },
  { href: "/scenario-lab", label: "Scenario Lab", icon: FlaskConical },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
];

export function TopNav() {
  const pathname = usePathname();
  const snapshot = useSimStore((s) => s.snapshot);
  const wsConnected = useSimStore((s) => s.wsConnected);

  const status = snapshot?.status ?? "IDLE";
  const isRunning = status === "RUNNING";
  const mode = snapshot?.control_mode ?? "optimized";
  const simTime = snapshot?.sim_time ?? 0;

  return (
    <header className="z-30 flex h-12 shrink-0 items-center justify-between border-b border-uf-border bg-uf-surface px-3">
      {/* Brand */}
      <div className="flex items-center gap-4">
        <Link href="/map" className="flex items-center gap-2 whitespace-nowrap">
          <span className="flex h-7 w-7 items-center justify-center rounded border border-blue-500/40 bg-blue-500/15 text-blue-400">
            <Activity className="h-4 w-4" />
          </span>
          <div className="leading-none">
            <div className="text-sm font-semibold tracking-tight text-uf-text">
              UrbanFlow <span className="text-blue-400">AI</span>
            </div>
            <div className="hidden text-[10px] text-uf-dim sm:block">
              SUMO Digital Twin
            </div>
          </div>
        </Link>

        {/* Primary nav */}
        <nav className="hidden items-center gap-0.5 lg:flex">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href === "/map" && pathname === "/");
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-uf-elevated text-uf-text border border-uf-border"
                    : "text-uf-muted hover:bg-uf-secondary hover:text-uf-text border border-transparent"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Status cluster */}
      <div className="flex items-center gap-2 text-xs">
        <div className="hidden items-center gap-1.5 rounded border border-uf-border bg-uf-secondary px-2 py-1 font-mono text-[11px] text-uf-muted md:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              wsConnected && isRunning
                ? "bg-uf-free"
                : status === "PAUSED"
                ? "bg-uf-moderate"
                : "bg-uf-dim"
            }`}
          />
          <span>{status}</span>
          <span className="text-uf-border">|</span>
          <span>t={simTime.toFixed(0)}s</span>
        </div>

        {snapshot && (
          <div className="hidden items-center gap-1.5 rounded border border-uf-border bg-uf-secondary px-2 py-1 text-[11px] xl:flex">
            <span className="text-uf-dim">Mode:</span>
            <span
              className={
                mode === "optimized" ? "font-medium text-blue-400" : "font-medium text-uf-muted"
              }
            >
              {mode === "optimized" ? "AI Optimized" : "Fixed-Time"}
            </span>
          </div>
        )}

        <Link
          href="/settings"
          className={`flex h-7 w-7 items-center justify-center rounded border transition-colors ${
            pathname === "/settings"
              ? "border-blue-500/40 bg-blue-500/15 text-blue-400"
              : "border-uf-border bg-uf-secondary text-uf-muted hover:text-uf-text"
          }`}
          title="Settings"
        >
          <Settings className="h-3.5 w-3.5" />
        </Link>
      </div>
    </header>
  );
}
