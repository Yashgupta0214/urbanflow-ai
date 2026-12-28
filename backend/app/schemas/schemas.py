"""Pydantic request and response schemas for UrbanFlow AI REST API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

ControlMode = Literal["fixed", "optimized"]
IncidentType = Literal["ACCIDENT", "PARTIAL_BLOCKAGE", "FULL_ROAD_CLOSURE", "CONSTRUCTION"]
SeverityLevel = Literal["LOW", "MODERATE", "HIGH", "CRITICAL"]
EmergencyVehicleType = Literal["ambulance", "fire_engine"]


class SimulationCreate(BaseModel):
    name: str | None = Field(default=None, max_length=160)
    scenario_id: str = Field(default="compound_emergency")
    control_mode: ControlMode = Field(default="optimized")
    random_seed: int = Field(default=42, ge=0, le=999999)
    vehicle_demand: int = Field(default=100, ge=10, le=200)
    duration: int = Field(default=900, ge=60, le=3600)
    speed_multiplier: float = Field(default=1.0, ge=0.25, le=10.0)


class SimulationResponse(BaseModel):
    id: str
    name: str
    scenario_id: str
    control_mode: str
    status: str
    random_seed: int
    vehicle_demand: int
    duration: int
    simulation_time: float
    speed_multiplier: float
    created_at: datetime | None = None
    started_at: datetime | None = None
    ended_at: datetime | None = None
    comparison_group_id: str | None = None
    sumo_available: bool = True
    active_vehicles: int = 0


class SimulationControlRequest(BaseModel):
    speed_multiplier: float | None = Field(default=None, ge=0.25, le=10.0)


class OptimizationToggleRequest(BaseModel):
    control_mode: ControlMode
    min_green: int | None = Field(default=None, ge=5, le=60)
    max_green: int | None = Field(default=None, ge=15, le=120)
    decision_interval: int | None = Field(default=None, ge=2, le=30)


class IncidentCreateRequest(BaseModel):
    edge_id: str
    incident_type: IncidentType = "ACCIDENT"
    severity: SeverityLevel = "HIGH"
    duration: float | None = Field(default=300.0, ge=10.0, le=3600.0)
    details: str = ""


class IncidentResponse(BaseModel):
    id: str
    simulation_id: str
    edge_id: str
    incident_type: str
    severity: str
    status: str
    start_time: float
    end_time: float | None = None
    details: str
    affected_vehicles: int = 0


class EmergencyDispatchRequest(BaseModel):
    vehicle_type: EmergencyVehicleType = "ambulance"
    origin_edge: str
    destination_edge: str


class EmergencyMissionResponse(BaseModel):
    id: str
    simulation_id: str
    vehicle_id: str
    vehicle_type: str
    origin_edge: str
    destination_edge: str
    route: list[str]
    route_coords: list[list[float]] = Field(default_factory=list)
    status: str
    explanation: str = ""
    estimated_arrival: float | None = None
    actual_travel_time: float | None = None
    dispatched_at: float | None = None
    completed_at: float | None = None
    current_edge: str | None = None
    upcoming_intersections: list[dict[str, Any]] = Field(default_factory=list)


class ComparisonCreateRequest(BaseModel):
    name: str | None = None
    scenario_id: str = "rush_hour"
    random_seed: int = Field(default=42, ge=0, le=999999)
    vehicle_demand: int = Field(default=120, ge=20, le=200)
    duration: int = Field(default=180, ge=60, le=900)


class SettingsUpdateRequest(BaseModel):
    default_vehicles: int | None = Field(default=None, ge=10, le=200)
    forecast_horizon: int | None = Field(default=None, ge=15, le=120)
    optimization_interval: int | None = Field(default=None, ge=2, le=30)
    congestion_moderate_threshold: float | None = Field(default=None, ge=0.1, le=0.6)
    congestion_high_threshold: float | None = Field(default=None, ge=0.4, le=0.95)
    signal_min_green: int | None = Field(default=None, ge=5, le=30)
    signal_max_green: int | None = Field(default=None, ge=15, le=90)
    websocket_update_hz: float | None = Field(default=None, ge=0.5, le=5.0)
