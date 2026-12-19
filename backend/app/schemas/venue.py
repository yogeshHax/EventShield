"""Participant, Venue Studio, 3D layout, and RecoveryPlan schemas."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ParticipantRole = Literal["attendee", "mentor", "judge", "staff", "volunteer", "organiser", "speaker"]
RoomType = Literal[
    "hall", "seminar", "lab", "food", "registration", "power", "network",
    "medical", "corridor", "stage", "storage", "entrance", "exit", "other",
]
ObjectType = Literal[
    "stage", "desk", "table", "chair", "generator", "server_rack", "water_tank",
    "food_station", "projector", "sound_system", "computer", "lighting_rig",
    "door", "exit_sign", "bus", "first_aid", "furniture", "equipment", "other",
]


class ParticipantBase(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: str = Field(default="", max_length=255)
    role: ParticipantRole = "attendee"
    team_name: str = Field(default="", max_length=120)
    assigned_room: str = Field(default="", max_length=160)
    checked_in: bool = False
    notes: str = Field(default="", max_length=1000)


class ParticipantCreate(ParticipantBase):
    pass


class ParticipantUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, max_length=255)
    role: ParticipantRole | None = None
    team_name: str | None = Field(default=None, max_length=120)
    assigned_room: str | None = Field(default=None, max_length=160)
    checked_in: bool | None = None
    notes: str | None = Field(default=None, max_length=1000)


class ParticipantOut(ParticipantBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    created_at: datetime


class FloorBase(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    level: int = Field(default=0, ge=-5, le=50)
    width_m: float = Field(default=60.0, gt=2, le=500)
    depth_m: float = Field(default=40.0, gt=2, le=500)
    height_m: float = Field(default=5.0, gt=2, le=30)
    floor_plan_opacity: float = Field(default=0.35, ge=0.0, le=1.0)
    notes: str = Field(default="", max_length=1000)


class FloorCreate(FloorBase):
    pass


class FloorUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    level: int | None = Field(default=None, ge=-5, le=50)
    width_m: float | None = Field(default=None, gt=2, le=500)
    depth_m: float | None = Field(default=None, gt=2, le=500)
    height_m: float | None = Field(default=None, gt=2, le=30)
    floor_plan_opacity: float | None = Field(default=None, ge=0.0, le=1.0)
    notes: str | None = Field(default=None, max_length=1000)


class FloorOut(FloorBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    floor_plan_filename: str | None = None
    floor_plan_mime: str | None = None


class VenueRoomBase(BaseModel):
    floor_id: int
    resource_id: int | None = None
    name: str = Field(min_length=1, max_length=160)
    room_type: RoomType = "hall"
    x: float = Field(default=0.0, ge=-500, le=500)
    y: float = Field(default=0.0, ge=-500, le=500)
    width: float = Field(default=10.0, gt=0.5, le=300)
    depth: float = Field(default=8.0, gt=0.5, le=300)
    height: float = Field(default=4.0, gt=1.0, le=30)
    rotation: float = Field(default=0.0, ge=-360, le=360)
    capacity: int = Field(default=50, ge=0, le=100_000)
    doors: list[dict[str, Any]] = Field(default_factory=list)
    color: str = Field(default="#5F9990", max_length=20)
    notes: str = Field(default="", max_length=1000)


class VenueRoomCreate(VenueRoomBase):
    pass


class VenueRoomUpdate(BaseModel):
    floor_id: int | None = None
    resource_id: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    room_type: RoomType | None = None
    x: float | None = Field(default=None, ge=-500, le=500)
    y: float | None = Field(default=None, ge=-500, le=500)
    width: float | None = Field(default=None, gt=0.5, le=300)
    depth: float | None = Field(default=None, gt=0.5, le=300)
    height: float | None = Field(default=None, gt=1.0, le=30)
    rotation: float | None = Field(default=None, ge=-360, le=360)
    capacity: int | None = Field(default=None, ge=0, le=100_000)
    doors: list[dict[str, Any]] | None = None
    color: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=1000)


class VenueRoomOut(VenueRoomBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int


class VenueObjectBase(BaseModel):
    floor_id: int
    room_id: int | None = None
    resource_id: int | None = None
    name: str = Field(min_length=1, max_length=160)
    object_type: ObjectType = "equipment"
    x: float = Field(default=0.0, ge=-500, le=500)
    y: float = Field(default=0.0, ge=-500, le=500)
    z: float = Field(default=0.0, ge=-50, le=100)
    width: float = Field(default=2.0, gt=0.1, le=100)
    depth: float = Field(default=1.5, gt=0.1, le=100)
    height: float = Field(default=1.5, gt=0.1, le=40)
    rotation: float = Field(default=0.0, ge=-360, le=360)
    quantity: int = Field(default=1, ge=1, le=10000)
    metadata_json: dict[str, Any] = Field(default_factory=dict)


class VenueObjectCreate(VenueObjectBase):
    pass


class VenueObjectUpdate(BaseModel):
    floor_id: int | None = None
    room_id: int | None = None
    resource_id: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    object_type: ObjectType | None = None
    x: float | None = Field(default=None, ge=-500, le=500)
    y: float | None = Field(default=None, ge=-500, le=500)
    z: float | None = Field(default=None, ge=-50, le=100)
    width: float | None = Field(default=None, gt=0.1, le=100)
    depth: float | None = Field(default=None, gt=0.1, le=100)
    height: float | None = Field(default=None, gt=0.1, le=40)
    rotation: float | None = Field(default=None, ge=-360, le=360)
    quantity: int | None = Field(default=None, ge=1, le=10000)
    metadata_json: dict[str, Any] | None = None


class VenueObjectOut(VenueObjectBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int


class VenueLayoutOut(BaseModel):
    floors: list[FloorOut]
    rooms: list[VenueRoomOut]
    objects: list[VenueObjectOut]


class RecoveryPlanCreate(BaseModel):
    simulation_id: int | None = None
    name: str = Field(min_length=2, max_length=160)
    activated_backup_ids: list[int] = Field(default_factory=list, max_length=20)
    notes: str = Field(default="", max_length=2000)


class RecoveryPlanOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    event_id: int
    simulation_id: int | None
    name: str
    status: str
    activated_backup_ids: list[int]
    actions: list[dict[str, Any]]
    validation_summary: dict[str, Any]
    resilience_before: float
    resilience_after: float
    notes: str
    created_at: datetime
    applied_at: datetime | None
