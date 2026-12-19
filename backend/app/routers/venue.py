"""Participants, Venue Studio (floors, rooms, objects) and floor-plan reference uploads."""
from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import owned_event
from ..models import Event, Floor, Participant, Resource, VenueObject, VenueRoom
from ..schemas.venue import (
    FloorCreate,
    FloorOut,
    FloorUpdate,
    ParticipantCreate,
    ParticipantOut,
    ParticipantUpdate,
    VenueLayoutOut,
    VenueObjectCreate,
    VenueObjectOut,
    VenueObjectUpdate,
    VenueRoomCreate,
    VenueRoomOut,
    VenueRoomUpdate,
)
from ..utils.validators import clean_text

router = APIRouter(prefix="/api/events/{event_id}", tags=["venue"])

ALLOWED_PLAN_MIMES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "application/pdf": ".pdf",
}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


def _upload_root() -> Path:
    root = Path(settings.upload_dir).resolve()
    root.mkdir(parents=True, exist_ok=True)
    return root


def _ensure_floor(db: Session, event: Event, floor_id: int) -> Floor:
    floor = db.get(Floor, floor_id)
    if floor is None or floor.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Floor not found")
    return floor


def _ensure_resource_ref(db: Session, event: Event, resource_id: int | None) -> None:
    if resource_id is None:
        return
    res = db.get(Resource, resource_id)
    if res is None or res.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Referenced resource does not belong to this event")


def _ensure_room_ref(db: Session, event: Event, room_id: int | None) -> None:
    if room_id is None:
        return
    rm = db.get(VenueRoom, room_id)
    if rm is None or rm.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Referenced room does not belong to this event")


# ------------------------------------------------------------ Participants
@router.get("/participants", response_model=list[ParticipantOut])
def list_participants(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[Participant]:
    return list(db.scalars(select(Participant).where(Participant.event_id == event.id).order_by(Participant.role, Participant.name)))


@router.post("/participants", status_code=status.HTTP_201_CREATED, response_model=ParticipantOut)
def create_participant(payload: ParticipantCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Participant:
    data = payload.model_dump()
    for key in ("name", "email", "team_name", "assigned_room", "notes"):
        data[key] = clean_text(data.get(key), 1000 if key == "notes" else 255)
    participant = Participant(event_id=event.id, **data)
    db.add(participant)
    db.commit()
    db.refresh(participant)
    return participant


@router.patch("/participants/{participant_id}", response_model=ParticipantOut)
def update_participant(participant_id: int, payload: ParticipantUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Participant:
    participant = db.get(Participant, participant_id)
    if participant is None or participant.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant not found")
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "email", "team_name", "assigned_room", "notes"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 1000 if key == "notes" else 255)
    for key, value in updates.items():
        if value is not None:
            setattr(participant, key, value)
    db.commit()
    db.refresh(participant)
    return participant


@router.delete("/participants/{participant_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_participant(participant_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    participant = db.get(Participant, participant_id)
    if participant is None or participant.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Participant not found")
    db.delete(participant)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------ Full Venue Layout
@router.get("/venue", response_model=VenueLayoutOut)
def get_venue_layout(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    floors = list(db.scalars(select(Floor).where(Floor.event_id == event.id).order_by(Floor.level, Floor.id)))
    rooms = list(db.scalars(select(VenueRoom).where(VenueRoom.event_id == event.id).order_by(VenueRoom.floor_id, VenueRoom.id)))
    objects = list(db.scalars(select(VenueObject).where(VenueObject.event_id == event.id).order_by(VenueObject.floor_id, VenueObject.id)))
    return {"floors": floors, "rooms": rooms, "objects": objects}


# ------------------------------------------------------------------ Floors
@router.get("/floors", response_model=list[FloorOut])
def list_floors(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[Floor]:
    return list(db.scalars(select(Floor).where(Floor.event_id == event.id).order_by(Floor.level, Floor.id)))


@router.post("/floors", status_code=status.HTTP_201_CREATED, response_model=FloorOut)
def create_floor(payload: FloorCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Floor:
    floor = Floor(
        event_id=event.id,
        name=clean_text(payload.name, 120),
        level=payload.level,
        width_m=payload.width_m,
        depth_m=payload.depth_m,
        height_m=payload.height_m,
        floor_plan_opacity=payload.floor_plan_opacity,
        notes=clean_text(payload.notes, 1000),
    )
    db.add(floor)
    db.commit()
    db.refresh(floor)
    return floor


@router.patch("/floors/{floor_id}", response_model=FloorOut)
def update_floor(floor_id: int, payload: FloorUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Floor:
    floor = _ensure_floor(db, event, floor_id)
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "notes"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 1000 if key == "notes" else 120)
    for key, value in updates.items():
        if value is not None:
            setattr(floor, key, value)
    db.commit()
    db.refresh(floor)
    return floor


@router.delete("/floors/{floor_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_floor(floor_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    floor = _ensure_floor(db, event, floor_id)
    if floor.floor_plan_filename:
        target = (_upload_root() / floor.floor_plan_filename).resolve()
        if target.exists() and target.parent == _upload_root():
            target.unlink()
    db.delete(floor)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/floors/{floor_id}/floor-plan", response_model=FloorOut)
async def upload_floor_plan(
    floor_id: int,
    file: UploadFile = File(...),
    event: Event = Depends(owned_event),
    db: Session = Depends(get_db),
) -> Floor:
    floor = _ensure_floor(db, event, floor_id)
    mime = (file.content_type or "").lower()
    ext = ALLOWED_PLAN_MIMES.get(mime)
    if ext is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only PNG, JPG, and PDF floor-plan reference files are allowed.",
        )
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Floor plan file exceeds 10 MB limit.")

    root = _upload_root()
    if floor.floor_plan_filename:
        old = (root / floor.floor_plan_filename).resolve()
        if old.exists() and old.parent == root:
            old.unlink()

    filename = f"event_{event.id}_floor_{floor.id}_{uuid.uuid4().hex[:12]}{ext}"
    (root / filename).write_bytes(content)
    floor.floor_plan_filename = filename
    floor.floor_plan_mime = "image/jpeg" if mime == "image/jpg" else mime
    db.commit()
    db.refresh(floor)
    return floor


@router.get("/floors/{floor_id}/floor-plan")
def get_floor_plan(floor_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> FileResponse:
    floor = _ensure_floor(db, event, floor_id)
    if not floor.floor_plan_filename:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No floor plan uploaded for this floor")
    root = _upload_root()
    target = (root / floor.floor_plan_filename).resolve()
    if not target.exists() or target.parent != root:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Floor plan file missing")
    return FileResponse(path=target, media_type=floor.floor_plan_mime or "application/octet-stream")


# --------------------------------------------------------------- Venue Rooms
@router.get("/venue-rooms", response_model=list[VenueRoomOut])
def list_venue_rooms(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[VenueRoom]:
    return list(db.scalars(select(VenueRoom).where(VenueRoom.event_id == event.id).order_by(VenueRoom.floor_id, VenueRoom.id)))


@router.post("/venue-rooms", status_code=status.HTTP_201_CREATED, response_model=VenueRoomOut)
def create_venue_room(payload: VenueRoomCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> VenueRoom:
    _ensure_floor(db, event, payload.floor_id)
    _ensure_resource_ref(db, event, payload.resource_id)
    data = payload.model_dump()
    data["name"] = clean_text(data["name"], 160)
    data["notes"] = clean_text(data.get("notes"), 1000)
    room = VenueRoom(event_id=event.id, **data)
    db.add(room)
    db.commit()
    db.refresh(room)
    return room


@router.patch("/venue-rooms/{room_id}", response_model=VenueRoomOut)
def update_venue_room(room_id: int, payload: VenueRoomUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> VenueRoom:
    room = db.get(VenueRoom, room_id)
    if room is None or room.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Venue room not found")
    updates = payload.model_dump(exclude_unset=True)
    if "floor_id" in updates and updates["floor_id"] is not None:
        _ensure_floor(db, event, updates["floor_id"])
    if "resource_id" in updates:
        _ensure_resource_ref(db, event, updates["resource_id"])
    for key in ("name", "notes"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 1000 if key == "notes" else 160)
    for key, value in updates.items():
        if value is not None or key == "resource_id":
            setattr(room, key, value)
    db.commit()
    db.refresh(room)
    return room


@router.delete("/venue-rooms/{room_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_venue_room(room_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    room = db.get(VenueRoom, room_id)
    if room is None or room.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Venue room not found")
    db.delete(room)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------- Venue Objects
@router.get("/venue-objects", response_model=list[VenueObjectOut])
def list_venue_objects(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[VenueObject]:
    return list(db.scalars(select(VenueObject).where(VenueObject.event_id == event.id).order_by(VenueObject.floor_id, VenueObject.id)))


@router.post("/venue-objects", status_code=status.HTTP_201_CREATED, response_model=VenueObjectOut)
def create_venue_object(payload: VenueObjectCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> VenueObject:
    _ensure_floor(db, event, payload.floor_id)
    _ensure_room_ref(db, event, payload.room_id)
    _ensure_resource_ref(db, event, payload.resource_id)
    data = payload.model_dump()
    data["name"] = clean_text(data["name"], 160)
    obj = VenueObject(event_id=event.id, **data)
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return obj


@router.patch("/venue-objects/{object_id}", response_model=VenueObjectOut)
def update_venue_object(object_id: int, payload: VenueObjectUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> VenueObject:
    obj = db.get(VenueObject, object_id)
    if obj is None or obj.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Venue object not found")
    updates = payload.model_dump(exclude_unset=True)
    if "floor_id" in updates and updates["floor_id"] is not None:
        _ensure_floor(db, event, updates["floor_id"])
    if "room_id" in updates:
        _ensure_room_ref(db, event, updates["room_id"])
    if "resource_id" in updates:
        _ensure_resource_ref(db, event, updates["resource_id"])
    if "name" in updates and updates["name"] is not None:
        updates["name"] = clean_text(updates["name"], 160)
    for key, value in updates.items():
        if value is not None or key in ("room_id", "resource_id"):
            setattr(obj, key, value)
    db.commit()
    db.refresh(obj)
    return obj


@router.delete("/venue-objects/{object_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_venue_object(object_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    obj = db.get(VenueObject, object_id)
    if obj is None or obj.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Venue object not found")
    db.delete(obj)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
