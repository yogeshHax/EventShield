"""Resource and Dependency entities."""
from __future__ import annotations

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..database import Base

RESOURCE_CATEGORIES = [
    "infrastructure",
    "electricity",
    "internet",
    "water",
    "food",
    "furniture",
    "equipment",
    "staff",
    "mentors",
    "judges",
    "volunteers",
    "transportation",
    "rooms",
    "emergency",
]
RESOURCE_STATUSES = ["operational", "standby", "degraded", "failed"]
PRIORITIES = ["critical", "high", "medium", "low"]


class Resource(Base):
    __tablename__ = "resources"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(40), default="infrastructure")
    description: Mapped[str] = mapped_column(Text, default="")
    unit: Mapped[str] = mapped_column(String(40), default="unit")
    available_quantity: Mapped[float] = mapped_column(Float, default=0)
    required_quantity: Mapped[float] = mapped_column(Float, default=0)
    allocated_quantity: Mapped[float] = mapped_column(Float, default=0)
    status: Mapped[str] = mapped_column(String(20), default="operational")
    priority: Mapped[str] = mapped_column(String(20), default="high")
    location: Mapped[str] = mapped_column(String(160), default="")
    is_backup: Mapped[bool] = mapped_column(Boolean, default=False)
    backup_for: Mapped[str | None] = mapped_column(String(40), nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")

    event = relationship("Event", back_populates="resources")


class Dependency(Base):
    __tablename__ = "dependencies"
    __table_args__ = (
        UniqueConstraint("event_id", "source_type", "source_id", "target_type", "target_id", name="uq_dependency_edge"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"), index=True)
    # Provider node (source) and dependent node (target). If the source fails, the target is affected.
    source_type: Mapped[str] = mapped_column(String(20))  # "resource" | "activity"
    source_id: Mapped[int] = mapped_column(Integer)
    target_type: Mapped[str] = mapped_column(String(20))  # "resource" | "activity"
    target_id: Mapped[int] = mapped_column(Integer)
    dependency_type: Mapped[str] = mapped_column(String(30), default="supports")
    strength: Mapped[float] = mapped_column(Float, default=1.0)  # 0..1 criticality
    note: Mapped[str] = mapped_column(Text, default="")

    event = relationship("Event", back_populates="dependencies")
