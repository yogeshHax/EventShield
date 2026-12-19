"""Event entity."""
from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base


class Event(Base):
    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80), default="Conference")
    description: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(30), default="planned")
    event_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    start_time: Mapped[str] = mapped_column(String(5), default="09:00")
    end_time: Mapped[str] = mapped_column(String(5), default="18:00")
    expected_participants: Mapped[int] = mapped_column(Integer, default=100)
    venue_name: Mapped[str] = mapped_column(String(160), default="")
    venue_capacity: Mapped[int] = mapped_column(Integer, default=100)
    rooms_count: Mapped[int] = mapped_column(Integer, default=1)
    organiser_name: Mapped[str] = mapped_column(String(120), default="")
    organiser_email: Mapped[str] = mapped_column(String(255), default="")
    organiser_phone: Mapped[str] = mapped_column(String(40), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc)
    )

    owner = relationship("User", back_populates="events")
    resources = relationship("Resource", back_populates="event", cascade="all, delete-orphan")
    activities = relationship("Activity", back_populates="event", cascade="all, delete-orphan")
    dependencies = relationship("Dependency", back_populates="event", cascade="all, delete-orphan")
    simulations = relationship("Simulation", back_populates="event", cascade="all, delete-orphan")
    failure_scenarios = relationship("FailureScenario", back_populates="event", cascade="all, delete-orphan")
    participants = relationship("Participant", back_populates="event", cascade="all, delete-orphan")
    floors = relationship("Floor", back_populates="event", cascade="all, delete-orphan")
    venue_rooms = relationship("VenueRoom", back_populates="event", cascade="all, delete-orphan")
    venue_objects = relationship("VenueObject", back_populates="event", cascade="all, delete-orphan")
    recovery_plans = relationship("RecoveryPlan", back_populates="event", cascade="all, delete-orphan")
