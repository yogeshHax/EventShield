"""Event CRUD and duplication endpoints with batched queries (no N+1)."""
from __future__ import annotations

from collections import defaultdict

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import load_graph_data, owned_event
from ..models import (
    Activity,
    Dependency,
    Event,
    FailureScenario,
    Floor,
    Participant,
    Resource,
    User,
    VenueObject,
    VenueRoom,
)
from ..schemas.event import EventCreate, EventDetail, EventOut, EventUpdate
from ..security import get_current_user
from ..seed import apply_starter_template
from ..services.scoring_engine import score_event
from ..utils.validators import clean_text

router = APIRouter(prefix="/api/events", tags=["events"])


def _event_dict(
    event: Event,
    resource_count: int,
    activity_count: int,
    participant_count: int,
    score: float | None,
) -> dict:
    return {
        "id": event.id,
        "user_id": event.user_id,
        "name": event.name,
        "category": event.category,
        "description": event.description,
        "status": event.status,
        "event_date": event.event_date,
        "end_date": event.end_date,
        "start_time": event.start_time,
        "end_time": event.end_time,
        "expected_participants": event.expected_participants,
        "venue_name": event.venue_name,
        "venue_capacity": event.venue_capacity,
        "rooms_count": event.rooms_count,
        "organiser_name": event.organiser_name,
        "organiser_email": event.organiser_email,
        "organiser_phone": event.organiser_phone,
        "created_at": event.created_at,
        "updated_at": event.updated_at,
        "resource_count": resource_count,
        "activity_count": activity_count,
        "participant_count": participant_count,
        "resilience_score": score,
    }


def serialize_event(db: Session, event: Event, include_score: bool = True) -> dict:
    resource_count = db.scalar(select(func.count(Resource.id)).where(Resource.event_id == event.id)) or 0
    activity_count = db.scalar(select(func.count(Activity.id)).where(Activity.event_id == event.id)) or 0
    participant_count = db.scalar(select(func.count(Participant.id)).where(Participant.event_id == event.id)) or 0
    score = None
    if include_score and resource_count > 0:
        resources, activities, dependencies = load_graph_data(db, event.id)
        score = score_event(event, resources, activities, dependencies)["overall"]
    return _event_dict(event, resource_count, activity_count, participant_count, score)


@router.get("", response_model=list[EventOut])
def list_events(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> list[dict]:
    events = list(db.scalars(select(Event).where(Event.user_id == user.id).order_by(Event.event_date, Event.id)))
    if not events:
        return []
    ids = [e.id for e in events]

    res_by_event: dict[int, list[Resource]] = defaultdict(list)
    act_by_event: dict[int, list[Activity]] = defaultdict(list)
    dep_by_event: dict[int, list[Dependency]] = defaultdict(list)
    for r in db.scalars(select(Resource).where(Resource.event_id.in_(ids))):
        res_by_event[r.event_id].append(r)
    for a in db.scalars(select(Activity).where(Activity.event_id.in_(ids))):
        act_by_event[a.event_id].append(a)
    for d in db.scalars(select(Dependency).where(Dependency.event_id.in_(ids))):
        dep_by_event[d.event_id].append(d)

    participant_counts = dict(
        db.execute(
            select(Participant.event_id, func.count(Participant.id))
            .where(Participant.event_id.in_(ids))
            .group_by(Participant.event_id)
        ).all()
    )

    out = []
    for e in events:
        rs = res_by_event.get(e.id, [])
        acts = act_by_event.get(e.id, [])
        deps = dep_by_event.get(e.id, [])
        score = score_event(e, rs, acts, deps)["overall"] if rs else None
        out.append(_event_dict(e, len(rs), len(acts), int(participant_counts.get(e.id, 0)), score))
    return out


@router.post("", status_code=status.HTTP_201_CREATED, response_model=EventDetail)
def create_event(payload: EventCreate, user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> dict:
    data = payload.model_dump(exclude={"starter_template"})
    for key in ("name", "category", "description", "venue_name", "organiser_name", "organiser_email", "organiser_phone"):
        data[key] = clean_text(data.get(key) or "", 4000 if key == "description" else 255)
    event = Event(user_id=user.id, **data)
    db.add(event)
    db.flush()
    if payload.starter_template:
        apply_starter_template(db, event)
    db.commit()
    db.refresh(event)
    return serialize_event(db, event)


@router.get("/{event_id}", response_model=EventDetail)
def get_event(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    return serialize_event(db, event)


@router.patch("/{event_id}", response_model=EventDetail)
def update_event(payload: EventUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "category", "description", "venue_name", "organiser_name", "organiser_email", "organiser_phone"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 4000 if key == "description" else 255)
    start_date = updates.get("event_date", event.event_date)
    end_date = updates.get("end_date", event.end_date)
    start = updates.get("start_time", event.start_time)
    end = updates.get("end_time", event.end_time)
    if end_date is not None and end_date < start_date:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="End date cannot be before start date")
    if (end_date is None or end_date == start_date) and end <= start:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="End time must be after start time")
    for key, value in updates.items():
        if value is not None or key == "end_date":
            setattr(event, key, value)
    db.commit()
    db.refresh(event)
    return serialize_event(db, event)


@router.post("/{event_id}/duplicate", status_code=status.HTTP_201_CREATED, response_model=EventDetail)
def duplicate_event(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    copy = Event(
        user_id=event.user_id,
        name=f"{event.name} (Copy)"[:160],
        category=event.category,
        description=event.description,
        status="draft",
        event_date=event.event_date,
        end_date=event.end_date,
        start_time=event.start_time,
        end_time=event.end_time,
        expected_participants=event.expected_participants,
        venue_name=event.venue_name,
        venue_capacity=event.venue_capacity,
        rooms_count=event.rooms_count,
        organiser_name=event.organiser_name,
        organiser_email=event.organiser_email,
        organiser_phone=event.organiser_phone,
    )
    db.add(copy)
    db.flush()

    res_map: dict[int, int] = {}
    for r in db.scalars(select(Resource).where(Resource.event_id == event.id)):
        nr = Resource(
            event_id=copy.id, name=r.name, category=r.category, description=r.description, unit=r.unit,
            available_quantity=r.available_quantity, required_quantity=r.required_quantity,
            allocated_quantity=r.allocated_quantity, status=r.status, priority=r.priority,
            location=r.location, is_backup=r.is_backup, backup_for=r.backup_for, notes=r.notes,
        )
        db.add(nr)
        db.flush()
        res_map[r.id] = nr.id

    act_map: dict[int, int] = {}
    for a in db.scalars(select(Activity).where(Activity.event_id == event.id)):
        na = Activity(
            event_id=copy.id, name=a.name, description=a.description, room=a.room,
            start_time=a.start_time, end_time=a.end_time, priority=a.priority,
            expected_attendance=a.expected_attendance,
        )
        db.add(na)
        db.flush()
        act_map[a.id] = na.id

    for d in db.scalars(select(Dependency).where(Dependency.event_id == event.id)):
        src_id = res_map.get(d.source_id) if d.source_type == "resource" else act_map.get(d.source_id)
        tgt_id = res_map.get(d.target_id) if d.target_type == "resource" else act_map.get(d.target_id)
        if src_id and tgt_id:
            db.add(
                Dependency(
                    event_id=copy.id, source_type=d.source_type, source_id=src_id,
                    target_type=d.target_type, target_id=tgt_id,
                    dependency_type=d.dependency_type, strength=d.strength, note=d.note,
                )
            )

    floor_map: dict[int, int] = {}
    for f in db.scalars(select(Floor).where(Floor.event_id == event.id)):
        nf = Floor(
            event_id=copy.id, name=f.name, level=f.level, width_m=f.width_m, depth_m=f.depth_m,
            height_m=f.height_m, floor_plan_opacity=f.floor_plan_opacity, notes=f.notes,
        )
        db.add(nf)
        db.flush()
        floor_map[f.id] = nf.id

    room_map: dict[int, int] = {}
    for rm in db.scalars(select(VenueRoom).where(VenueRoom.event_id == event.id)):
        nrm = VenueRoom(
            event_id=copy.id, floor_id=floor_map[rm.floor_id],
            resource_id=res_map.get(rm.resource_id) if rm.resource_id else None,
            name=rm.name, room_type=rm.room_type, x=rm.x, y=rm.y, width=rm.width,
            depth=rm.depth, height=rm.height, rotation=rm.rotation, capacity=rm.capacity,
            doors=rm.doors, color=rm.color, notes=rm.notes,
        )
        db.add(nrm)
        db.flush()
        room_map[rm.id] = nrm.id

    for obj in db.scalars(select(VenueObject).where(VenueObject.event_id == event.id)):
        db.add(
            VenueObject(
                event_id=copy.id, floor_id=floor_map[obj.floor_id],
                room_id=room_map.get(obj.room_id) if obj.room_id else None,
                resource_id=res_map.get(obj.resource_id) if obj.resource_id else None,
                name=obj.name, object_type=obj.object_type, x=obj.x, y=obj.y, z=obj.z,
                width=obj.width, depth=obj.depth, height=obj.height, rotation=obj.rotation,
                quantity=obj.quantity, metadata_json=obj.metadata_json,
            )
        )

    for sc in db.scalars(select(FailureScenario).where(FailureScenario.event_id == event.id)):
        db.add(
            FailureScenario(
                event_id=copy.id, name=sc.name, description=sc.description,
                target_resource_ids=[res_map[i] for i in sc.target_resource_ids if i in res_map],
                severity=sc.severity, duration_minutes=sc.duration_minutes,
                activated_backup_ids=[res_map[i] for i in sc.activated_backup_ids if i in res_map],
            )
        )

    db.commit()
    db.refresh(copy)
    return serialize_event(db, copy)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    db.delete(event)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
