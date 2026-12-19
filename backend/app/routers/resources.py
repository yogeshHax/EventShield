"""Resources, activities, dependencies, dependency analysis, gaps and resilience score."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import load_graph_data, owned_event
from ..models import Activity, Dependency, Event, Resource
from ..schemas.activity import ActivityCreate, ActivityOut, ActivityUpdate
from ..schemas.resource import DependencyCreate, DependencyOut, ResourceCreate, ResourceOut, ResourceUpdate
from ..services.dependency_engine import analyze_dependencies
from ..services.resource_engine import analyze_gaps
from ..services.scoring_engine import score_event
from ..utils.calculations import duration_minutes
from ..utils.validators import clean_text

router = APIRouter(prefix="/api/events/{event_id}", tags=["model"])


def _activity_out(activity: Activity) -> dict:
    data = ActivityOut.model_validate(activity).model_dump()
    data["duration_minutes"] = duration_minutes(activity.start_time, activity.end_time)
    return data


def _names(resources: list[Resource], activities: list[Activity]) -> dict[str, str]:
    names = {f"resource:{r.id}": r.name for r in resources}
    names.update({f"activity:{a.id}": a.name for a in activities})
    return names


def _dep_out(dep: Dependency, names: dict[str, str]) -> dict:
    data = DependencyOut.model_validate(dep).model_dump()
    data["source_name"] = names.get(f"{dep.source_type}:{dep.source_id}", "Unknown")
    data["target_name"] = names.get(f"{dep.target_type}:{dep.target_id}", "Unknown")
    return data


def _get_resource(db: Session, event: Event, resource_id: int) -> Resource:
    resource = db.get(Resource, resource_id)
    if resource is None or resource.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Resource not found")
    return resource


def _get_activity(db: Session, event: Event, activity_id: int) -> Activity:
    activity = db.get(Activity, activity_id)
    if activity is None or activity.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found")
    return activity


# ----------------------------------------------------------------- Resources
@router.get("/resources", response_model=list[ResourceOut])
def list_resources(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[Resource]:
    resources, _, _ = load_graph_data(db, event.id)
    return resources


@router.get("/resources/{resource_id}", response_model=ResourceOut)
def get_resource(resource_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Resource:
    return _get_resource(db, event, resource_id)


@router.post("/resources", status_code=status.HTTP_201_CREATED, response_model=ResourceOut)
def create_resource(payload: ResourceCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Resource:
    data = payload.model_dump()
    data["name"] = clean_text(data["name"], 160)
    data["description"] = clean_text(data.get("description"), 1000)
    data["location"] = clean_text(data.get("location"), 160)
    data["notes"] = clean_text(data.get("notes"), 1000)
    data["unit"] = clean_text(data.get("unit"), 40) or "unit"
    resource = Resource(event_id=event.id, **data)
    db.add(resource)
    db.commit()
    db.refresh(resource)
    return resource


@router.patch("/resources/{resource_id}", response_model=ResourceOut)
def update_resource(resource_id: int, payload: ResourceUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Resource:
    resource = _get_resource(db, event, resource_id)
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "description", "location", "notes", "unit"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 1000 if key in ("notes", "description") else 160)
    for key, value in updates.items():
        if value is not None or key == "backup_for":
            setattr(resource, key, value)
    if resource.is_backup and not resource.backup_for:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A backup resource must set backup_for")
    if not resource.is_backup:
        resource.backup_for = None
    db.commit()
    db.refresh(resource)
    return resource


@router.delete("/resources/{resource_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_resource(resource_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    resource = _get_resource(db, event, resource_id)
    deps = [d for d in event.dependencies if resource_id in (d.source_id if d.source_type == "resource" else None, d.target_id if d.target_type == "resource" else None)]
    for dep in deps:
        db.delete(dep)
    db.delete(resource)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------------- Activities
@router.get("/activities", response_model=list[ActivityOut])
def list_activities(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[dict]:
    _, activities, _ = load_graph_data(db, event.id)
    return [_activity_out(a) for a in activities]


@router.get("/activities/{activity_id}", response_model=ActivityOut)
def get_activity(activity_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    return _activity_out(_get_activity(db, event, activity_id))


@router.post("/activities", status_code=status.HTTP_201_CREATED, response_model=ActivityOut)
def create_activity(payload: ActivityCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    data = payload.model_dump()
    data["name"] = clean_text(data["name"], 160)
    data["room"] = clean_text(data.get("room"), 160) or "Main Hall"
    data["description"] = clean_text(data.get("description"), 1000)
    activity = Activity(event_id=event.id, **data)
    db.add(activity)
    db.commit()
    db.refresh(activity)
    return _activity_out(activity)


@router.patch("/activities/{activity_id}", response_model=ActivityOut)
def update_activity(activity_id: int, payload: ActivityUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    activity = _get_activity(db, event, activity_id)
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "room", "description"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 1000 if key == "description" else 160)
    for key, value in updates.items():
        if value is not None:
            setattr(activity, key, value)
    if activity.end_time <= activity.start_time:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Activity end time must be after its start time")
    db.commit()
    db.refresh(activity)
    return _activity_out(activity)


@router.delete("/activities/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_activity(activity_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    activity = _get_activity(db, event, activity_id)
    for dep in list(event.dependencies):
        if activity_id in (dep.source_id if dep.source_type == "activity" else None, dep.target_id if dep.target_type == "activity" else None):
            db.delete(dep)
    db.delete(activity)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# -------------------------------------------------------------- Dependencies
@router.get("/dependencies", response_model=list[DependencyOut])
def list_dependencies(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[dict]:
    resources, activities, dependencies = load_graph_data(db, event.id)
    names = _names(resources, activities)
    return [_dep_out(d, names) for d in dependencies]


@router.post("/dependencies", status_code=status.HTTP_201_CREATED, response_model=DependencyOut)
def create_dependency(payload: DependencyCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, activities, dependencies = load_graph_data(db, event.id)
    lookup = {("resource", r.id): r for r in resources}
    lookup.update({("activity", a.id): a for a in activities})
    source = lookup.get((payload.source_type, payload.source_id))
    target = lookup.get((payload.target_type, payload.target_id))
    if source is None or target is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Source or target node does not belong to this event")
    if payload.source_type == "activity" and payload.target_type == "resource":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="A resource cannot depend on an activity; reverse the direction")
    if payload.source_type == "activity" and payload.target_type == "activity" and payload.dependency_type != "precedes":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Activity-to-activity links must use dependency_type 'precedes'")
    if payload.source_type == "resource" and payload.target_type == "activity" and payload.dependency_type == "precedes":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Use 'supports' or 'requires' for resource-to-activity links")
    for dep in dependencies:
        if (dep.source_type, dep.source_id, dep.target_type, dep.target_id) == (
            payload.source_type, payload.source_id, payload.target_type, payload.target_id
        ):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This dependency already exists")
    dep = Dependency(event_id=event.id, **payload.model_dump(exclude={"note"}), note=clean_text(payload.note, 400))
    db.add(dep)
    db.commit()
    db.refresh(dep)
    return _dep_out(dep, _names(resources, activities))


@router.delete("/dependencies/{dependency_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_dependency(dependency_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    dep = db.get(Dependency, dependency_id)
    if dep is None or dep.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Dependency not found")
    db.delete(dep)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- Analysis
@router.get("/dependency-analysis")
def dependency_analysis(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, activities, dependencies = load_graph_data(db, event.id)
    return analyze_dependencies(resources, activities, dependencies)


@router.get("/gaps")
def resource_gaps(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, _, _ = load_graph_data(db, event.id)
    return analyze_gaps(event.expected_participants, resources)


@router.get("/resilience")
def resilience(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, activities, dependencies = load_graph_data(db, event.id)
    return score_event(event, resources, activities, dependencies)
