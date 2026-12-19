"""Failure scenario and simulation result entities."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import JSON, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base


class FailureScenario(Base):
    """Reusable scenario preset attached to an event."""

    __tablename__ = "failure_scenarios"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(String(400), default="")
    target_resource_ids: Mapped[list] = mapped_column(JSON, default=list)
    severity: Mapped[float] = mapped_column(Float, default=1.0)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=60)
    activated_backup_ids: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    event = relationship("Event", back_populates="failure_scenarios")


class Simulation(Base):
    """Persisted simulation run with its full result payload."""

    __tablename__ = "simulations"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    scenario_name: Mapped[str] = mapped_column(String(160), default="Custom scenario")
    target_resource_ids: Mapped[list] = mapped_column(JSON, default=list)
    failed_resource_ids: Mapped[list] = mapped_column(JSON, default=list)
    severity: Mapped[float] = mapped_column(Float, default=1.0)
    duration_minutes: Mapped[int] = mapped_column(Integer, default=60)
    activated_backup_ids: Mapped[list] = mapped_column(JSON, default=list)
    impact_score: Mapped[float] = mapped_column(Float, default=0)
    resilience_before: Mapped[float] = mapped_column(Float, default=0)
    resilience_after: Mapped[float] = mapped_column(Float, default=0)
    results: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    event = relationship("Event", back_populates="simulations")
    recovery_plans = relationship("RecoveryPlan", back_populates="simulation")
