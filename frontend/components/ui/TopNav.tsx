"use client";

import { useEffect } from "react";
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
  Moon,
  Settings,
  Siren,
  Sun,
} from "lucide-react";
import { useSimStore } from "@/stores/useSimStore";
import { useThemeStore } from "@/stores/useThemeStore";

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
  const theme = useThemeStore((s) => s.theme);
  const toggleTheme = useThemeStore((s) => s.toggleTheme);
  const hydrateTheme = useThemeStore((s) => s.hydrate);

  useEffect(() => {
    hydrateTheme();
  }, [hydrateTheme]);

  const status = snapshot?.status ?? "IDLE";
  const isRunning = status === "RUNNING";
  const mode = snapshot?.control_mode ?? "optimized";
  const simTime = snapshot?.sim_time ?? 0;

  return (
    <header className="maps-nav z-30 flex h-11 shrink-0 items-center justify-between px-3 backdrop-blur-xl">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <Link href="/map" className="flex items-center gap-2 whitespace-nowrap">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#34D399]/15 text-[#6EE7B7] ring-1 ring-[#34D399]/35">
            <Activity className="h-3.5 w-3.5" />
          </span>
          <span className="text-[0.8125rem] font-semibold tracking-tight text-uf-text">
            UrbanFlow <span className="text-[#6EE7B7]">AI</span>
          </span>
        </Link>

        {/* Primary nav pills */}
        <nav className="hidden items-center gap-0.5 rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.07] lg:flex">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || (href === "/map" && pathname === "/");
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[0.6875rem] font-medium transition-all ${
                  active
                    ? "bg-white/[0.14] text-white shadow-sm"
                    : "text-uf-muted hover:bg-white/[0.06] hover:text-uf-text"
                }`}
              >
                <Icon className={`h-3 w-3 ${active ? "text-[#6EE7B7]" : ""}`} />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Compact status cluster */}
      <div className="flex items-center gap-1.5 text-[0.6875rem]">
        <div className="hidden items-center gap-1.5 rounded-md bg-white/[0.05] px-2.5 py-1 font-mono text-[0.625rem] text-uf-muted ring-1 ring-white/[0.08] md:flex">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              wsConnected && isRunning
                ? "bg-[#30D158]"
                : status === "PAUSED"
                ? "bg-[#FFD60A]"
                : "bg-uf-dim"
            }`}
          />
          <span className="text-uf-text">{status}</span>
          <span className="text-white/20">·</span>
          <span>{simTime.toFixed(0)}s</span>
          {snapshot && (
            <>
              <span className="text-white/20">·</span>
              <span className={mode === "optimized" ? "text-[#6EE7B7]" : "text-uf-muted"}>
                {mode === "optimized" ? "AI" : "Fixed"}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          className="flex h-7 w-7 items-center justify-center rounded-md bg-white/[0.05] text-uf-muted ring-1 ring-white/[0.08] transition-colors hover:bg-white/[0.1] hover:text-white"
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          aria-label="Toggle color theme"
        >
          {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <Link
          href="/settings"
          className={`flex h-7 w-7 items-center justify-center rounded-md ring-1 transition-colors ${
            pathname === "/settings"
              ? "bg-[#34D399]/20 text-[#6EE7B7] ring-[#34D399]/40"
              : "bg-white/[0.05] text-uf-muted ring-white/[0.08] hover:bg-white/[0.1] hover:text-white"
          }`}
          title="Settings"
        >
          <Settings className="h-3.5 w-3.5" />
        </Link>
      </div>
    </header>
  );
}
