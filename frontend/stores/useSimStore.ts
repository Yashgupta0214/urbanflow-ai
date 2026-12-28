import { create } from "zustand";
import type { SelectedEntity, SimulationSnapshot } from "@/types";

export interface LayerVisibility {
  "road-network": boolean;
  "traffic-density": boolean;
  vehicles: boolean;
  "traffic-signals": boolean;
  intersections: boolean;
  incidents: boolean;
  "emergency-routes": boolean;
  "predicted-congestion": boolean;
}

interface SimStore {
  activeSimId: string | null;
  snapshot: SimulationSnapshot | null;
  wsConnected: boolean;
  selected: SelectedEntity;
  layers: LayerVisibility;
  speedMultiplier: number;
  lastError: string | null;

  setActiveSimId: (id: string | null) => void;
  setSnapshot: (snap: SimulationSnapshot | null) => void;
  setWsConnected: (connected: boolean) => void;
  setSelected: (sel: SelectedEntity) => void;
  toggleLayer: (key: keyof LayerVisibility) => void;
  setSpeedMultiplier: (v: number) => void;
  setLastError: (msg: string | null) => void;
}

export const useSimStore = create<SimStore>((set) => ({
  activeSimId: null,
  snapshot: null,
  wsConnected: false,
  selected: null,
  speedMultiplier: 1.0,
  lastError: null,
  layers: {
    "road-network": true,
    "traffic-density": true,
    vehicles: true,
    "traffic-signals": true,
    intersections: true,
    incidents: true,
    "emergency-routes": true,
    "predicted-congestion": false,
  },

  setActiveSimId: (id) => set((state) => {
    if (id === state.activeSimId) return state;
    return { activeSimId: id, snapshot: null, selected: null, wsConnected: false };
  }),
  setSnapshot: (snap) => set({ snapshot: snap }),
  setWsConnected: (wsConnected) => set({ wsConnected }),
  setSelected: (selected) => set({ selected }),
  toggleLayer: (key) =>
    set((state) => ({
      layers: { ...state.layers, [key]: !state.layers[key] },
    })),
  setSpeedMultiplier: (speedMultiplier) => set({ speedMultiplier }),
  setLastError: (lastError) => set({ lastError }),
}));
