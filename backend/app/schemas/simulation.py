"""Simulation, scenario, stress test, and analytics schemas."""
from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ScenarioCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=400)
    target_resource_ids: list[int] = Field(min_length=1, max_length=20)
    severity: float = Field(default=1.0, ge=0.1, le=1.0)
    duration_minutes: int = Field(default=60, ge=5, le=1440)
    activated_backup_ids: list[int] = Field(default_factory=list, max_length=20)


class ScenarioUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=400)
    target_resource_ids: list[int] | None = Field(default=None, min_length=1, max_length=20)
    severity: float | None = Field(default=None, ge=0.1, le=1.0)
    duration_minutes: int | None = Field(default=None, ge=5, le=1440)
    activated_backup_ids: list[int] | None = Field(default=None, max_length=20)


class ScenarioOut(ScenarioCreate):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    created_at: datetime


class SimulationRequest(BaseModel):
    scenario_name: str = Field(default="Custom scenario", max_length=160)
    target_resource_ids: list[int] = Field(min_length=1, max_length=20)
    severity: float = Field(default=1.0, ge=0.1, le=1.0)
    start_time: str | None = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    duration_minutes: int = Field(default=60, ge=5, le=1440)
    activated_backup_ids: list[int] = Field(default_factory=list, max_length=20)


class SimulationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    scenario_name: str
    target_resource_ids: list[int]
    failed_resource_ids: list[int]
    severity: float
    duration_minutes: int
    activated_backup_ids: list[int]
    impact_score: float
    resilience_before: float
    resilience_after: float
    results: dict[str, Any]
    created_at: datetime


class SimulationSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    scenario_name: str
    severity: float
    duration_minutes: int
    impact_score: float
    resilience_before: float
    resilience_after: float
    activated_backup_ids: list[int]
    created_at: datetime


class ScenarioCompareRequest(BaseModel):
    simulation_ids: list[int] = Field(min_length=2, max_length=6)


class StressTestRequest(BaseModel):
    include_pairwise: bool = True
    include_backup_failure: bool = True
    max_pairs: int = Field(default=15, ge=0, le=60)
    severity: float = Field(default=1.0, ge=0.1, le=1.0)
    duration_minutes: int = Field(default=120, ge=5, le=1440)
    persist_worst_n: int = Field(default=0, ge=0, le=5)


class AnalyticsOut(BaseModel):
    event_id: int
    generated_at: datetime
    resilience: dict[str, Any]
    gaps: dict[str, Any]
    dependency: dict[str, Any]
    simulations: list[dict[str, Any]]
    activities: list[dict[str, Any]]
    recovery_performance: dict[str, Any]
    quick_stats: dict[str, Any]
