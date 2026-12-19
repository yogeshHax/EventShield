"""Participant, Venue layout (Floor, VenueRoom, VenueObject), and RecoveryPlan entities."""
from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base

PARTICIPANT_ROLES = ["attendee", "mentor", "judge", "staff", "volunteer", "organiser", "speaker"]
ROOM_TYPES = [
    "hall", "seminar", "lab", "food", "registration", "power", "network",
    "medical", "corridor", "stage", "storage", "entrance", "exit", "other",
]
OBJECT_TYPES = [
    "stage", "desk", "table", "chair", "generator", "server_rack", "water_tank",
    "food_station", "projector", "sound_system", "computer", "lighting_rig",
    "door", "exit_sign", "bus", "first_aid", "furniture", "equipment", "other",
]


class Participant(Base):
    __tablename__ = "participants"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(255), default="")
    role: Mapped[str] = mapped_column(String(30), default="attendee")
    team_name: Mapped[str] = mapped_column(String(120), default="")
    assigned_room: Mapped[str] = mapped_column(String(160), default="")
    checked_in: Mapped[bool] = mapped_column(Boolean, default=False)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))

    event = relationship("Event", back_populates="participants")


class Floor(Base):
    __tablename__ = "floors"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    level: Mapped[int] = mapped_column(Integer, default=0)
    width_m: Mapped[float] = mapped_column(Float, default=60.0)
    depth_m: Mapped[float] = mapped_column(Float, default=40.0)
    height_m: Mapped[float] = mapped_column(Float, default=5.0)
    floor_plan_filename: Mapped[str | None] = mapped_column(String(255), nullable=True)
    floor_plan_mime: Mapped[str | None] = mapped_column(String(120), nullable=True)
    floor_plan_opacity: Mapped[float] = mapped_column(Float, default=0.35)
    notes: Mapped[str] = mapped_column(Text, default="")

    event = relationship("Event", back_populates="floors")
    rooms = relationship("VenueRoom", back_populates="floor", cascade="all, delete-orphan")
    objects = relationship("VenueObject", back_populates="floor", cascade="all, delete-orphan")


class VenueRoom(Base):
    __tablename__ = "venue_rooms"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    floor_id: Mapped[int] = mapped_column(ForeignKey("floors.id", ondelete="CASCADE"), index=True)
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("resources.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    room_type: Mapped[str] = mapped_column(String(40), default="hall")
    x: Mapped[float] = mapped_column(Float, default=0.0)
    y: Mapped[float] = mapped_column(Float, default=0.0)
    width: Mapped[float] = mapped_column(Float, default=10.0)
    depth: Mapped[float] = mapped_column(Float, default=8.0)
    height: Mapped[float] = mapped_column(Float, default=4.0)
    rotation: Mapped[float] = mapped_column(Float, default=0.0)
    capacity: Mapped[int] = mapped_column(Integer, default=50)
    doors: Mapped[list] = mapped_column(JSON, default=list)
    color: Mapped[str] = mapped_column(String(20), default="#5F9990")
    notes: Mapped[str] = mapped_column(Text, default="")

    event = relationship("Event", back_populates="venue_rooms")
    floor = relationship("Floor", back_populates="rooms")
    objects = relationship("VenueObject", back_populates="room")


class VenueObject(Base):
    __tablename__ = "venue_objects"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    floor_id: Mapped[int] = mapped_column(ForeignKey("floors.id", ondelete="CASCADE"), index=True)
    room_id: Mapped[int | None] = mapped_column(ForeignKey("venue_rooms.id", ondelete="SET NULL"), nullable=True)
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("resources.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    object_type: Mapped[str] = mapped_column(String(40), default="equipment")
    x: Mapped[float] = mapped_column(Float, default=0.0)
    y: Mapped[float] = mapped_column(Float, default=0.0)
    z: Mapped[float] = mapped_column(Float, default=0.0)
    width: Mapped[float] = mapped_column(Float, default=2.0)
    depth: Mapped[float] = mapped_column(Float, default=1.5)
    height: Mapped[float] = mapped_column(Float, default=1.5)
    rotation: Mapped[float] = mapped_column(Float, default=0.0)
    quantity: Mapped[int] = mapped_column(Integer, default=1)
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)

    event = relationship("Event", back_populates="venue_objects")
    floor = relationship("Floor", back_populates="objects")
    room = relationship("VenueRoom", back_populates="objects")


class RecoveryPlan(Base):
    __tablename__ = "recovery_plans"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    simulation_id: Mapped[int | None] = mapped_column(ForeignKey("simulations.id", ondelete="SET NULL"), nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    status: Mapped[str] = mapped_column(String(30), default="draft")
    activated_backup_ids: Mapped[list] = mapped_column(JSON, default=list)
    actions: Mapped[list] = mapped_column(JSON, default=list)
    validation_summary: Mapped[dict] = mapped_column(JSON, default=dict)
    resilience_before: Mapped[float] = mapped_column(Float, default=0.0)
    resilience_after: Mapped[float] = mapped_column(Float, default=0.0)
    notes: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    applied_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    event = relationship("Event", back_populates="recovery_plans")
    simulation = relationship("Simulation", back_populates="recovery_plans")
