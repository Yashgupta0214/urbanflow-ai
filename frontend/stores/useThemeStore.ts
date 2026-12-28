"use client";

import { create } from "zustand";

export type ThemeMode = "dark" | "light";

interface ThemeState {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  hydrate: () => void;
}

function applyThemeClass(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("dark", "light");
  root.classList.add(theme);
  try {
    localStorage.setItem("uf-theme", theme);
  } catch {
    // ignore storage errors
  }
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: "dark",
  setTheme: (theme) => {
    applyThemeClass(theme);
    set({ theme });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === "dark" ? "light" : "dark";
    applyThemeClass(next);
    set({ theme: next });
  },
  hydrate: () => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem("uf-theme");
      if (saved === "light" || saved === "dark") {
        applyThemeClass(saved);
        set({ theme: saved });
      }
    } catch {
      // ignore storage errors
    }
  },
}));
