const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
const configuredWsUrl = process.env.NEXT_PUBLIC_WS_URL?.replace(/\/$/, "");

export const API_BASE =
  configuredApiUrl ||
  (typeof window !== "undefined" ? "/api/v1" : "/api/v1");

export const WS_BASE =
  configuredWsUrl ||
  (typeof window !== "undefined"
    ? `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/api/v1`
    : "/api/v1");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.detail) detail = String(err.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<any>("/health"),
  scenarios: () => request<any[]>("/scenarios"),
  roads: () => request<any[]>("/network/roads"),
  intersections: () => request<any[]>("/network/intersections"),
  signals: () => request<any[]>("/network/signals"),
  geojson: () => request<{ roads: any; intersections: any }>("/network/geojson"),

  listSimulations: () => request<any[]>("/simulations"),
  createSimulation: (body: {
    name?: string;
    scenario_id: string;
    control_mode: "fixed" | "optimized";
    random_seed?: number;
    vehicle_demand?: number;
    duration?: number;
    speed_multiplier?: number;
  }, start = false) => request<any>(start ? "/simulations?start=true" : "/simulations", { method: "POST", body: JSON.stringify(body) }),
  startSimulation: (id: string) => request<any>(`/simulations/${id}/start`, { method: "POST" }),
  pauseSimulation: (id: string) => request<any>(`/simulations/${id}/pause`, { method: "POST" }),
  resumeSimulation: (id: string) => request<any>(`/simulations/${id}/resume`, { method: "POST" }),
  resetSimulation: (id: string) => request<any>(`/simulations/${id}/reset`, { method: "POST" }),
  stopSimulation: (id: string) => request<any>(`/simulations/${id}/stop`, { method: "POST" }),
  setSpeed: (id: string, speed_multiplier: number) =>
    request<any>(`/simulations/${id}/speed`, {
      method: "POST",
      body: JSON.stringify({ speed_multiplier }),
    }),
  setOptimization: (id: string, body: { control_mode: "fixed" | "optimized"; min_green?: number; max_green?: number; decision_interval?: number }) =>
    request<any>(`/simulations/${id}/optimization`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getSnapshot: (id: string) => request<any>(`/simulations/${id}/snapshot`),
  getMetrics: (id: string) => request<any>(`/simulations/${id}/metrics`),
  getDecisions: (id: string) => request<any[]>(`/simulations/${id}/decisions`),
  getPredictions: (id: string) => request<any>(`/simulations/${id}/predictions`),
  previewRoute: (id: string, origin_edge: string, destination_edge: string, is_emergency = false) =>
    request<any>(
      `/simulations/${id}/routes?origin_edge=${encodeURIComponent(origin_edge)}&destination_edge=${encodeURIComponent(destination_edge)}&is_emergency=${is_emergency}`
    ),

  listIncidents: (id: string) => request<any[]>(`/simulations/${id}/incidents`),
  createIncident: (id: string, body: {
    edge_id: string;
    incident_type: string;
    severity: string;
    duration?: number;
    details?: string;
  }) => request<any>(`/simulations/${id}/incidents`, { method: "POST", body: JSON.stringify(body) }),
  resolveIncident: (simId: string, incId: string) =>
    request<any>(`/simulations/${simId}/incidents/${incId}/resolve`, { method: "POST" }),

  listEmergencyMissions: (id: string) => request<any[]>(`/simulations/${id}/emergency-missions`),
  dispatchEmergency: (id: string, body: {
    vehicle_type: "ambulance" | "fire_engine";
    origin_edge: string;
    destination_edge: string;
  }) => request<any>(`/simulations/${id}/emergency-missions`, { method: "POST", body: JSON.stringify(body) }),
  cancelEmergency: (simId: string, missionId: string) =>
    request<any>(`/simulations/${simId}/emergency-missions/${missionId}/cancel`, { method: "POST" }),

  listComparisons: () => request<any[]>("/comparisons"),
  getComparison: (id: string) => request<any>(`/comparisons/${id}`),
  startComparison: (body: {
    name?: string;
    scenario_id: string;
    random_seed: number;
    vehicle_demand: number;
    duration: number;
  }) => request<any>("/simulations/compare", { method: "POST", body: JSON.stringify(body) }),

  getSettings: () => request<any>("/settings"),
  updateSettings: (body: Record<string, unknown>) =>
    request<any>("/settings", { method: "POST", body: JSON.stringify(body) }),
};
