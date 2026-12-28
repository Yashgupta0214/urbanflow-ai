export interface RoadState {
  edge_id: string;
  name: string;
  from_junction: string;
  to_junction: string;
  length: number;
  lane_count: number;
  speed_limit: number;
  capacity: number;
  is_arterial: boolean;
  is_bottleneck: boolean;
  vehicle_count: number;
  mean_speed: number;
  occupancy: number;
  queue_count: number;
  waiting_time: number;
  density: number;
  congestion_score: number;
  predicted_congestion: number;
  status: "FREE_FLOW" | "MODERATE" | "CONGESTED";
  has_incident: boolean;
}

export interface VehicleState {
  id: string;
  type: "car" | "bus" | "truck" | "motorcycle" | "ambulance" | "fire_engine" | string;
  lon: number;
  lat: number;
  speed: number;
  angle: number;
  edge_id: string;
  origin_edge?: string;
  destination_edge?: string;
  route?: string[];
}

export interface SignalState {
  tls_id: string;
  phase: number;
  state: string;
  phase_type: "GREEN" | "YELLOW" | "ALL_RED";
  direction: string;
  elapsed: number;
  time_to_switch: number;
  emergency_priority: boolean;
  recommendation: string;
}

export interface IncidentItem {
  id: string;
  simulation_id: string;
  edge_id: string;
  incident_type: "ACCIDENT" | "PARTIAL_BLOCKAGE" | "FULL_ROAD_CLOSURE" | "CONSTRUCTION" | string;
  severity: "LOW" | "MODERATE" | "HIGH" | "CRITICAL" | string;
  status: "ACTIVE" | "RESOLVED" | string;
  start_time: number;
  end_time: number | null;
  details: string;
  affected_vehicles: number;
}

export interface UpcomingIntersection {
  tls_id: string;
  incoming_edge: string;
  hops_ahead: number;
  target_phase: number | null;
  priority_status: string;
}

export interface EmergencyMission {
  id: string;
  simulation_id: string;
  vehicle_id: string;
  vehicle_type: "ambulance" | "fire_engine" | string;
  origin_edge: string;
  destination_edge: string;
  route: string[];
  route_coords: number[][];
  status: string;
  explanation: string;
  estimated_arrival: number | null;
  actual_travel_time: number | null;
  dispatched_at: number | null;
  completed_at: number | null;
  current_edge?: string | null;
  upcoming_intersections: UpcomingIntersection[];
}

export interface SignalDecisionItem {
  tls_id: string;
  sim_time: number;
  previous_phase: number;
  selected_phase: number;
  green_duration: number;
  decision_reason: string;
  emergency_priority: boolean;
}

export interface AnomalyAlert {
  edge_id: string;
  sim_time: number;
  source: string;
  reason: string;
  has_known_incident: boolean;
}

export interface SimMetrics {
  sim_time: number;
  active_vehicles: number;
  average_speed: number;
  average_delay: number;
  total_queue: number;
  throughput: number;
  congestion_index: number;
  congested_roads: number;
  spillover_index: number;
  active_incidents: number;
  active_emergencies: number;
  emergency_travel_time: number | null;
  prediction_mode: string;
}

export interface PredictionStatus {
  mode: "ml_random_forest" | "heuristic_fallback" | string;
  model_loaded: boolean;
  horizon_seconds: number;
  evaluation?: {
    mae: number;
    rmse: number;
    r2: number;
    test_run: string;
    train_samples: number;
    test_samples: number;
  } | null;
  trained_at?: string | null;
}

export interface SimulationSnapshot {
  simulation_id: string;
  scenario_id: string;
  control_mode: "fixed" | "optimized" | string;
  status: string;
  sim_time: number;
  vehicles: VehicleState[];
  roads: RoadState[];
  signals: SignalState[];
  incidents: IncidentItem[];
  emergency_missions: EmergencyMission[];
  metrics: SimMetrics;
  recent_decisions: SignalDecisionItem[];
  recent_anomalies: AnomalyAlert[];
  prediction_status: PredictionStatus;
  data_source: string;
}

export interface SimulationSummary {
  id: string;
  name: string;
  scenario_id: string;
  control_mode: string;
  status: string;
  random_seed: number;
  vehicle_demand: number;
  duration: number;
  simulation_time: number;
  speed_multiplier: number;
  active_vehicles: number;
  sumo_available: boolean;
}

export interface ScenarioConfig {
  scenario_id: string;
  name: string;
  description: string;
  random_seed: number;
  duration: number;
  vehicle_demand: number;
  control_mode: "fixed" | "optimized";
  incidents: Array<{
    edge_id: string;
    incident_type: string;
    severity: string;
    start_time: number;
    duration: number;
    description?: string;
  }>;
  emergency_dispatches: Array<{
    vehicle_type: string;
    origin_edge: string;
    destination_edge: string;
    dispatch_time: number;
  }>;
}

export interface NetworkRoadInfo {
  edge_id: string;
  name: string;
  from_junction: string;
  to_junction: string;
  length: number;
  lane_count: number;
  speed_limit: number;
  capacity: number;
  is_arterial: boolean;
  is_bottleneck: boolean;
  is_entry: boolean;
  is_exit: boolean;
}

export type SelectedEntity =
  | { kind: "road"; id: string }
  | { kind: "intersection"; id: string }
  | { kind: "incident"; id: string }
  | { kind: "emergency"; id: string }
  | null;
