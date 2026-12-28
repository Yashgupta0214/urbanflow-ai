"""SQLite ORM models for UrbanFlow AI persistence."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.database.db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ComparisonGroup(Base):
    __tablename__ = "comparison_groups"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    scenario_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    random_seed: Mapped[int] = mapped_column(Integer, nullable=False, default=42)
    duration: Mapped[int] = mapped_column(Integer, nullable=False, default=180)
    vehicle_demand: Mapped[int] = mapped_column(Integer, nullable=False, default=120)
    baseline_simulation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    optimized_simulation_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    results_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Simulation(Base):
    __tablename__ = "simulations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    scenario_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    control_mode: Mapped[str] = mapped_column(String(32), nullable=False, default="optimized")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="CREATED", index=True)
    random_seed: Mapped[int] = mapped_column(Integer, nullable=False, default=42)
    vehicle_demand: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    duration: Mapped[int] = mapped_column(Integer, nullable=False, default=900)
    simulation_time: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    speed_multiplier: Mapped[float] = mapped_column(Float, nullable=False, default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    comparison_group_id: Mapped[str | None] = mapped_column(
        String(64), ForeignKey("comparison_groups.id", ondelete="SET NULL"), nullable=True
    )


class RoadSegment(Base):
    __tablename__ = "road_segments"

    edge_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False, default="")
    from_junction: Mapped[str] = mapped_column(String(64), nullable=False)
    to_junction: Mapped[str] = mapped_column(String(64), nullable=False)
    length: Mapped[float] = mapped_column(Float, nullable=False)
    lane_count: Mapped[int] = mapped_column(Integer, nullable=False)
    speed_limit: Mapped[float] = mapped_column(Float, nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    geometry: Mapped[str] = mapped_column(Text, nullable=False)


class Intersection(Base):
    __tablename__ = "intersections"

    junction_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    tls_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    junction_type: Mapped[str] = mapped_column(String(32), nullable=False)


class TrafficSample(Base):
    __tablename__ = "traffic_samples"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    simulation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("simulations.id", ondelete="CASCADE"), nullable=False
    )
    edge_id: Mapped[str] = mapped_column(String(64), nullable=False)
    simulation_time: Mapped[float] = mapped_column(Float, nullable=False)
    vehicle_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    mean_speed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    occupancy: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    queue_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    density: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    congestion_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    predicted_congestion: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    __table_args__ = (
        Index("ix_traffic_samples_sim_time", "simulation_id", "simulation_time"),
        Index("ix_traffic_samples_sim_edge", "simulation_id", "edge_id"),
    )


class SignalDecision(Base):
    __tablename__ = "signal_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    simulation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("simulations.id", ondelete="CASCADE"), nullable=False
    )
    tls_id: Mapped[str] = mapped_column(String(64), nullable=False)
    simulation_time: Mapped[float] = mapped_column(Float, nullable=False)
    previous_phase: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    selected_phase: Mapped[int] = mapped_column(Integer, nullable=False)
    green_duration: Mapped[float] = mapped_column(Float, nullable=False)
    decision_reason: Mapped[str] = mapped_column(Text, nullable=False)
    emergency_priority: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    approach_scores_json: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (Index("ix_signal_decisions_sim_tls", "simulation_id", "tls_id"),)


class Incident(Base):
    __tablename__ = "incidents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    simulation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("simulations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    edge_id: Mapped[str] = mapped_column(String(64), nullable=False)
    incident_type: Mapped[str] = mapped_column(String(32), nullable=False)
    severity: Mapped[str] = mapped_column(String(16), nullable=False, default="HIGH")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="ACTIVE")
    start_time: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    end_time: Mapped[float | None] = mapped_column(Float, nullable=True)
    details: Mapped[str] = mapped_column(Text, nullable=False, default="")


class EmergencyMission(Base):
    __tablename__ = "emergency_missions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    simulation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("simulations.id", ondelete="CASCADE"), nullable=False, index=True
    )
    vehicle_id: Mapped[str] = mapped_column(String(64), nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(32), nullable=False, default="ambulance")
    origin_edge: Mapped[str] = mapped_column(String(64), nullable=False)
    destination_edge: Mapped[str] = mapped_column(String(64), nullable=False)
    route: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="CREATED")
    explanation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    estimated_arrival: Mapped[float | None] = mapped_column(Float, nullable=True)
    actual_travel_time: Mapped[float | None] = mapped_column(Float, nullable=True)
    dispatched_at: Mapped[float | None] = mapped_column(Float, nullable=True)
    completed_at: Mapped[float | None] = mapped_column(Float, nullable=True)


class MetricSnapshot(Base):
    __tablename__ = "metric_snapshots"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    simulation_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("simulations.id", ondelete="CASCADE"), nullable=False
    )
    simulation_time: Mapped[float] = mapped_column(Float, nullable=False)
    active_vehicles: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    average_speed: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    average_delay: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_queue: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    throughput: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    congestion_index: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    spillover_index: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    emergency_travel_time: Mapped[float | None] = mapped_column(Float, nullable=True)

    __table_args__ = (Index("ix_metric_snapshots_sim_time", "simulation_id", "simulation_time"),)
