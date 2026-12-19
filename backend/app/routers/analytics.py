"""Analytics and report data endpoints."""
from __future__ import annotations

from collections import Counter
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import load_graph_data, owned_event
from ..models import Event, Floor, Participant, Simulation, VenueObject, VenueRoom
from ..services.dependency_engine import analyze_dependencies
from ..services.resource_engine import analyze_gaps
from ..services.scoring_engine import score_event
from ..utils.calculations import round2

router = APIRouter(prefix="/api/events/{event_id}", tags=["analytics"])


def _simulation_history(db: Session, event_id: int, limit: int = 30) -> list[Simulation]:
    return list(
        db.scalars(
            select(Simulation).where(Simulation.event_id == event_id).order_by(Simulation.created_at.desc(), Simulation.id.desc()).limit(limit)
        )
    )


def _recovery_performance(simulations: list[Simulation]) -> dict:
    with_backups = [s for s in simulations if s.activated_backup_ids]
    without_backups = [s for s in simulations if not s.activated_backup_ids]
    avg_with = round2(sum(s.resilience_after for s in with_backups) / len(with_backups)) if with_backups else 0.0
    avg_without = round2(sum(s.resilience_after for s in without_backups) / len(without_backups)) if without_backups else 0.0
    target_counts: Counter[str] = Counter()
    for s in simulations:
        for t in (s.results or {}).get("target_names", []):
            target_counts[t] += 1
    return {
        "total_runs": len(simulations),
        "recovered_runs": len(with_backups),
        "unmitigated_runs": len(without_backups),
        "avg_resilience_with_backups": avg_with,
        "avg_resilience_without_backups": avg_without,
        "avg_recovery_gain": round2(avg_with - avg_without) if (with_backups and without_backups) else 0.0,
        "top_tested_targets": [{"name": k, "count": v} for k, v in target_counts.most_common(6)],
    }


@router.get("/analytics")
def analytics(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, activities, dependencies = load_graph_data(db, event.id)
    score = score_event(event, resources, activities, dependencies)
    gaps = analyze_gaps(event.expected_participants, resources)
    dependency = analyze_dependencies(resources, activities, dependencies)
    simulations = _simulation_history(db, event.id)

    resource_names = {r.id: r.name for r in resources}
    activity_rows = [
        {
            "id": activity.id,
            "name": activity.name,
            "room": activity.room,
            "start_time": activity.start_time,
            "end_time": activity.end_time,
            "priority": activity.priority,
            "expected_attendance": activity.expected_attendance,
            "required_resources": [
                resource_names.get(d.source_id, "Unknown")
                for d in dependencies
                if d.target_type == "activity" and d.target_id == activity.id and d.source_type == "resource"
            ],
        }
        for activity in activities
    ]

    sim_rows = [
        {
            "id": s.id,
            "scenario_name": s.scenario_name,
            "created_at": s.created_at,
            "impact_score": s.impact_score,
            "resilience_before": s.resilience_before,
            "resilience_after": s.resilience_after,
            "severity": s.severity,
            "duration_minutes": s.duration_minutes,
            "activated_backup_ids": s.activated_backup_ids,
            "affected_activities": (s.results or {}).get("affected_counts", {}).get("activities", 0),
            "affected_resources": (s.results or {}).get("affected_counts", {}).get("resources", 0),
            "overall_state": (s.results or {}).get("overall_state", ""),
        }
        for s in simulations
    ]

    participants_count = len(list(db.scalars(select(Participant.id).where(Participant.event_id == event.id))))
    floors_count = len(list(db.scalars(select(Floor.id).where(Floor.event_id == event.id))))
    rooms_count = len(list(db.scalars(select(VenueRoom.id).where(VenueRoom.event_id == event.id))))
    objects_count = len(list(db.scalars(select(VenueObject.id).where(VenueObject.event_id == event.id))))

    return {
        "event_id": event.id,
        "generated_at": datetime.now(timezone.utc),
        "resilience": score,
        "gaps": gaps,
        "dependency": dependency,
        "simulations": sim_rows,
        "activities": activity_rows,
        "recovery_performance": _recovery_performance(simulations),
        "quick_stats": {
            "resources": len(resources),
            "activities": len(activities),
            "dependencies": len(dependencies),
            "simulations": len(sim_rows),
            "participants": participants_count,
            "floors": floors_count,
            "venue_rooms": rooms_count,
            "venue_objects": objects_count,
            "shortage_items": gaps["totals"]["items_with_shortage"],
            "single_points_of_failure": len(dependency["single_points_of_failure"]),
            "average_impact": round2(sum(s.impact_score for s in simulations) / len(simulations)) if simulations else 0,
        },
    }


@router.get("/report")
def report(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    """Complete report payload for the in-browser PDF export."""
    resources, activities, dependencies = load_graph_data(db, event.id)
    score = score_event(event, resources, activities, dependencies)
    gaps = analyze_gaps(event.expected_participants, resources)
    dependency = analyze_dependencies(resources, activities, dependencies)
    simulations = _simulation_history(db, event.id, limit=10)
    latest = simulations[0] if simulations else None
    floors = list(db.scalars(select(Floor).where(Floor.event_id == event.id).order_by(Floor.level)))
    vrooms = list(db.scalars(select(VenueRoom).where(VenueRoom.event_id == event.id)))
    vobjects = list(db.scalars(select(VenueObject).where(VenueObject.event_id == event.id)))

    return {
        "generated_at": datetime.now(timezone.utc),
        "event": {
            "id": event.id,
            "name": event.name,
            "category": event.category,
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
        },
        "venue": {
            "floors": len(floors),
            "rooms": [{"name": r.name, "room_type": r.room_type, "capacity": r.capacity, "width": r.width, "depth": r.depth} for r in vrooms],
            "objects_count": len(vobjects),
        },
        "resilience": score,
        "gaps": {
            "totals": gaps["totals"],
            "unit_totals": gaps["unit_totals"],
            "categories": gaps["categories"],
            "shortage_items": gaps["shortage_items"],
            "backups": gaps["backups"],
            "method": gaps["method"],
        },
        "dependency": {
            "counts": dependency["counts"],
            "has_cycles": dependency["has_cycles"],
            "critical_resources": dependency["critical_resources"][:6],
            "single_points_of_failure": dependency["single_points_of_failure"],
            "critical_paths": dependency["critical_paths"][:5],
            "method": dependency["method"],
        },
        "recovery_performance": _recovery_performance(simulations),
        "simulations": [
            {
                "id": s.id,
                "scenario_name": s.scenario_name,
                "created_at": s.created_at,
                "severity": s.severity,
                "duration_minutes": s.duration_minutes,
                "impact_score": s.impact_score,
                "resilience_before": s.resilience_before,
                "resilience_after": s.resilience_after,
                "summary": (s.results or {}).get("summary", ""),
                "affected_counts": (s.results or {}).get("affected_counts", {}),
                "overall_state": (s.results or {}).get("overall_state", ""),
            }
            for s in simulations
        ],
        "latest_simulation": (
            {
                "scenario_name": latest.scenario_name,
                "impact_score": latest.impact_score,
                "summary": (latest.results or {}).get("summary", ""),
                "recovery_plan": (latest.results or {}).get("recovery_plan", []),
                "schedule_changes": [
                    c for c in (latest.results or {}).get("schedule", {}).get("changes", []) if c["change_type"] != "unchanged"
                ],
                "assumptions": (latest.results or {}).get("assumptions", []),
            }
            if latest
            else None
        ),
        "disclaimer": (
            "EVENTSHIELD reports are generated from configured event data and deterministic rules. "
            "Scores and simulations are illustrative planning aids, not certified safety predictions."
        ),
    }
