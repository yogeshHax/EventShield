"""Shared router dependencies."""
from __future__ import annotations

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .database import get_db
from .models import Activity, Dependency, Event, Resource, User
from .security import get_current_user


def owned_event(
    event_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Event:
    event = db.get(Event, event_id)
    if event is None or event.user_id != user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    return event


def load_graph_data(db: Session, event_id: int) -> tuple[list[Resource], list[Activity], list[Dependency]]:
    resources = list(db.scalars(select(Resource).where(Resource.event_id == event_id).order_by(Resource.id)))
    activities = list(db.scalars(select(Activity).where(Activity.event_id == event_id).order_by(Activity.start_time, Activity.id)))
    dependencies = list(db.scalars(select(Dependency).where(Dependency.event_id == event_id).order_by(Dependency.id)))
    return resources, activities, dependencies
