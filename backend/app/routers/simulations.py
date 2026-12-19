"""Simulation, scenario CRUD, stress testing, comparison and recovery plan endpoints."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import load_graph_data, owned_event
from ..models import Activity, Event, FailureScenario, RecoveryPlan, Resource, Simulation
from ..schemas.simulation import (
    ScenarioCompareRequest,
    ScenarioCreate,
    ScenarioOut,
    ScenarioUpdate,
    SimulationOut,
    SimulationRequest,
    SimulationSummary,
    StressTestRequest,
)
from ..schemas.venue import RecoveryPlanCreate, RecoveryPlanOut
from ..services.recovery_engine import validate_recovery_actions
from ..services.scheduling_engine import build_schedule, detect_schedule_conflicts
from ..services.simulation_engine import run_simulation
from ..services.stress_test_engine import run_stress_test
from ..utils.validators import clean_text

router = APIRouter(prefix="/api/events/{event_id}", tags=["simulations"])


class RecoveryRunRequest(BaseModel):
    activated_backup_ids: list[int] = Field(default_factory=list, max_length=20)


def _get_simulation(db: Session, event: Event, simulation_id: int) -> Simulation:
    sim = db.get(Simulation, simulation_id)
    if sim is None or sim.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Simulation not found")
    return sim


def _get_scenario(db: Session, event: Event, scenario_id: int) -> FailureScenario:
    sc = db.get(FailureScenario, scenario_id)
    if sc is None or sc.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Scenario not found")
    return sc


# --------------------------------------------------------------- Scenarios
@router.get("/scenarios", response_model=list[ScenarioOut])
def list_scenarios(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[FailureScenario]:
    return list(db.scalars(select(FailureScenario).where(FailureScenario.event_id == event.id).order_by(FailureScenario.id)))


@router.post("/scenarios", status_code=status.HTTP_201_CREATED, response_model=ScenarioOut)
def create_scenario(payload: ScenarioCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> FailureScenario:
    scenario = FailureScenario(
        event_id=event.id,
        name=clean_text(payload.name, 160),
        description=clean_text(payload.description, 400),
        target_resource_ids=payload.target_resource_ids,
        severity=payload.severity,
        duration_minutes=payload.duration_minutes,
        activated_backup_ids=payload.activated_backup_ids,
    )
    db.add(scenario)
    db.commit()
    db.refresh(scenario)
    return scenario


@router.patch("/scenarios/{scenario_id}", response_model=ScenarioOut)
def update_scenario(scenario_id: int, payload: ScenarioUpdate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> FailureScenario:
    scenario = _get_scenario(db, event, scenario_id)
    updates = payload.model_dump(exclude_unset=True)
    for key in ("name", "description"):
        if key in updates and updates[key] is not None:
            updates[key] = clean_text(updates[key], 400 if key == "description" else 160)
    for key, value in updates.items():
        if value is not None:
            setattr(scenario, key, value)
    db.commit()
    db.refresh(scenario)
    return scenario


@router.delete("/scenarios/{scenario_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_scenario(scenario_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    scenario = _get_scenario(db, event, scenario_id)
    db.delete(scenario)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------- Simulations
@router.post("/simulations", status_code=status.HTTP_201_CREATED, response_model=SimulationOut)
def create_simulation(payload: SimulationRequest, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Simulation:
    resources, activities, dependencies = load_graph_data(db, event.id)
    try:
        results = run_simulation(event, resources, activities, dependencies, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    sim = Simulation(
        event_id=event.id,
        scenario_name=results["scenario_name"],
        target_resource_ids=results["target_resource_ids"],
        failed_resource_ids=results["affected_resource_ids"],
        severity=payload.severity,
        duration_minutes=payload.duration_minutes,
        activated_backup_ids=results["activated_backup_ids"],
        impact_score=results["impact_score"],
        resilience_before=results["resilience_before"],
        resilience_after=results["resilience_after"],
        results=results,
    )
    db.add(sim)
    db.commit()
    db.refresh(sim)
    return sim


@router.get("/simulations", response_model=list[SimulationSummary])
def list_simulations(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[Simulation]:
    return list(
        db.scalars(
            select(Simulation).where(Simulation.event_id == event.id).order_by(Simulation.created_at.desc(), Simulation.id.desc())
        )
    )


@router.post("/simulations/compare")
def compare_simulations(payload: ScenarioCompareRequest, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    sims = [_get_simulation(db, event, sid) for sid in payload.simulation_ids]
    rows = []
    for sim in sims:
        r = sim.results or {}
        rows.append(
            {
                "id": sim.id,
                "scenario_name": sim.scenario_name,
                "created_at": sim.created_at,
                "severity": sim.severity,
                "duration_minutes": sim.duration_minutes,
                "target_names": r.get("target_names", []),
                "activated_backup_ids": sim.activated_backup_ids,
                "impact_score": sim.impact_score,
                "resilience_before": sim.resilience_before,
                "resilience_after": sim.resilience_after,
                "affected_resources": r.get("affected_counts", {}).get("resources", 0),
                "affected_activities": r.get("affected_counts", {}).get("activities", 0),
                "affected_rooms": r.get("affected_counts", {}).get("rooms", 0),
                "overall_state": r.get("overall_state", ""),
            }
        )
    best = min(rows, key=lambda r: (r["impact_score"], -r["resilience_after"])) if rows else None
    return {
        "rows": rows,
        "lowest_impact_simulation_id": best["id"] if best else None,
        "method": "Scenarios are compared on calculated impact score (lower is better) and post-simulation resilience score (higher is better).",
    }


@router.post("/simulations/{simulation_id}/recover", status_code=status.HTTP_201_CREATED, response_model=SimulationOut)
def rerun_with_recovery(simulation_id: int, payload: RecoveryRunRequest, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Simulation:
    original = _get_simulation(db, event, simulation_id)
    resources, activities, dependencies = load_graph_data(db, event.id)
    validation = validate_recovery_actions(resources, payload.activated_backup_ids)
    if not validation["valid"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid recovery backup selection: {validation['rejected']}",
        )
    request = SimulationRequest(
        scenario_name=f"{original.scenario_name} (recovery)",
        target_resource_ids=original.target_resource_ids,
        severity=original.severity,
        duration_minutes=original.duration_minutes,
        activated_backup_ids=validation["valid_backup_ids"],
    )
    try:
        results = run_simulation(event, resources, activities, dependencies, request)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    sim = Simulation(
        event_id=event.id,
        scenario_name=results["scenario_name"],
        target_resource_ids=results["target_resource_ids"],
        failed_resource_ids=results["affected_resource_ids"],
        severity=request.severity,
        duration_minutes=request.duration_minutes,
        activated_backup_ids=results["activated_backup_ids"],
        impact_score=results["impact_score"],
        resilience_before=results["resilience_before"],
        resilience_after=results["resilience_after"],
        results=results,
    )
    db.add(sim)
    db.commit()
    db.refresh(sim)
    return sim


@router.get("/simulations/{simulation_id}", response_model=SimulationOut)
def get_simulation(simulation_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Simulation:
    return _get_simulation(db, event, simulation_id)


@router.delete("/simulations/{simulation_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_simulation(simulation_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> Response:
    sim = _get_simulation(db, event, simulation_id)
    db.delete(sim)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ----------------------------------------------------------- Stress Testing
@router.post("/stress-test")
def run_automated_stress_test(payload: StressTestRequest, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    resources, activities, dependencies = load_graph_data(db, event.id)
    primaries = [r for r in resources if not r.is_backup]
    if not primaries:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Add at least one primary resource before stress testing")
    report = run_stress_test(
        event, resources, activities, dependencies,
        include_pairwise=payload.include_pairwise,
        include_backup_failure=payload.include_backup_failure,
        max_pairs=payload.max_pairs,
        severity=payload.severity,
        duration_minutes=payload.duration_minutes,
    )
    if payload.persist_worst_n > 0:
        saved_ids = []
        for sc in report["worst_case_scenarios"][:payload.persist_worst_n]:
            if sc["mode"] == "with_backup":
                continue
            sim_res = run_simulation(
                event, resources, activities, dependencies,
                SimulationRequest(
                    scenario_name=f"[Stress] {sc['scenario_name']}",
                    target_resource_ids=sc["target_resource_ids"],
                    severity=payload.severity,
                    duration_minutes=payload.duration_minutes,
                    activated_backup_ids=sc["activated_backup_ids"],
                ),
            )
            sim = Simulation(
                event_id=event.id, scenario_name=sim_res["scenario_name"],
                target_resource_ids=sim_res["target_resource_ids"],
                failed_resource_ids=sim_res["affected_resource_ids"],
                severity=payload.severity, duration_minutes=payload.duration_minutes,
                activated_backup_ids=sim_res["activated_backup_ids"],
                impact_score=sim_res["impact_score"],
                resilience_before=sim_res["resilience_before"],
                resilience_after=sim_res["resilience_after"],
                results=sim_res,
            )
            db.add(sim)
            db.flush()
            saved_ids.append(sim.id)
        db.commit()
        report["persisted_simulation_ids"] = saved_ids
    return report


# ----------------------------------------------------------- Schedule Check
@router.get("/schedule")
def get_schedule_overview(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> dict:
    """Return baseline schedule analysis including detected conflicts (room, capacity, precedes, equipment, staff)."""
    resources, activities, dependencies = load_graph_data(db, event.id)
    base_res_impacts = {r.id: (1.0 if r.status == "failed" else (0.5 if r.status == "degraded" else 0.0)) for r in resources}
    base_act_impacts = {a.id: 0.0 for a in activities}
    return build_schedule(event, activities, resources, dependencies, base_act_impacts, base_res_impacts, [])


# ----------------------------------------------------------- Recovery Plans
@router.get("/recovery-plans", response_model=list[RecoveryPlanOut])
def list_recovery_plans(event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> list[RecoveryPlan]:
    return list(db.scalars(select(RecoveryPlan).where(RecoveryPlan.event_id == event.id).order_by(RecoveryPlan.created_at.desc())))


@router.post("/recovery-plans", status_code=status.HTTP_201_CREATED, response_model=RecoveryPlanOut)
def create_recovery_plan(payload: RecoveryPlanCreate, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> RecoveryPlan:
    resources, activities, dependencies = load_graph_data(db, event.id)
    validation = validate_recovery_actions(resources, payload.activated_backup_ids)
    sim = _get_simulation(db, event, payload.simulation_id) if payload.simulation_id else None
    if sim is not None:
        # "Before" is the unmitigated scenario outcome, even when the plan is built from a recovery run.
        unmitigated = ((sim.results or {}).get("resilience") or {}).get("without_backups") or {}
        before_score = float(unmitigated.get("overall", sim.resilience_after))
    else:
        before_score = 0.0
    after_score = before_score
    actions = (sim.results or {}).get("recovery_plan", []) if sim else []

    if sim and validation["valid_backup_ids"]:
        rec_res = run_simulation(
            event, resources, activities, dependencies,
            SimulationRequest(
                scenario_name=f"{sim.scenario_name} (plan check)",
                target_resource_ids=sim.target_resource_ids,
                severity=sim.severity,
                duration_minutes=sim.duration_minutes,
                activated_backup_ids=validation["valid_backup_ids"],
            ),
        )
        after_score = rec_res["resilience_after"]
        actions = rec_res["recovery_plan"]

    plan = RecoveryPlan(
        event_id=event.id,
        simulation_id=sim.id if sim else None,
        name=clean_text(payload.name, 160),
        status="draft",
        activated_backup_ids=validation["valid_backup_ids"],
        actions=actions,
        validation_summary=validation,
        resilience_before=before_score,
        resilience_after=after_score,
        notes=clean_text(payload.notes, 2000),
    )
    db.add(plan)
    db.commit()
    db.refresh(plan)
    return plan


@router.post("/recovery-plans/{plan_id}/apply", response_model=RecoveryPlanOut)
def apply_recovery_plan(plan_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> RecoveryPlan:
    plan = db.get(RecoveryPlan, plan_id)
    if plan is None or plan.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recovery plan not found")
    if plan.status == "applied":
        return plan
    resources, activities, dependencies = load_graph_data(db, event.id)
    validation = validate_recovery_actions(resources, plan.activated_backup_ids)
    if not validation["valid"]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Cannot apply recovery plan: {validation['rejected']}",
        )

    by_id = {r.id: r for r in resources}
    act_by_id = {a.id: a for a in activities}
    room_resources = {r.name: r for r in resources if r.category == "rooms" and not r.is_backup}

    # Collect validated schedule changes from the linked simulation first. Nothing is written
    # until the combined result is proven free of new scheduling conflicts.
    pending_updates: list[tuple[Activity, str, str, str, dict]] = []
    sim = db.get(Simulation, plan.simulation_id) if plan.simulation_id else None
    if sim is not None and sim.event_id == event.id:
        schedule = (sim.results or {}).get("schedule", {})
        blocked_rooms = {
            rs["name"]
            for rs in (sim.results or {}).get("resource_states", [])
            if rs.get("category") == "rooms" and not rs.get("is_backup") and float(rs.get("effective_impact", 0)) >= 0.6
        }
        for change in schedule.get("changes", []):
            if change.get("change_type") not in ("relocate", "reschedule"):
                continue
            act = act_by_id.get(change["activity_id"])
            if act is None:
                continue
            revised = change.get("revised", {})
            new_room = revised.get("room")
            new_start = revised.get("start_time", act.start_time)
            new_end = revised.get("end_time", act.end_time)
            if not new_room or new_room in blocked_rooms or new_end <= new_start:
                continue
            room_res = room_resources.get(new_room)
            if room_res is not None:
                if room_res.status == "failed" or float(room_res.available_quantity or 0) < int(act.expected_attendance or 0):
                    continue
            pending_updates.append((act, new_room, new_start, new_end, change))

        if pending_updates:
            room_state: dict[str, dict] = {
                r.name: {"name": r.name, "capacity": int(r.available_quantity or 0), "resource_id": r.id, "blocked": False}
                for r in resources
                if r.category == "rooms" and not r.is_backup
            }
            for a in activities:
                room_state.setdefault(a.room, {"name": a.room, "capacity": 0, "resource_id": None, "blocked": False})
            for _, new_room, _, _, _ in pending_updates:
                room_state.setdefault(new_room, {"name": new_room, "capacity": 0, "resource_id": None, "blocked": False})

            def rows() -> list[dict]:
                return [
                    {
                        "activity_id": a.id, "name": a.name, "priority": a.priority, "room": a.room,
                        "start_time": a.start_time, "end_time": a.end_time, "expected_attendance": a.expected_attendance,
                    }
                    for a in activities
                ]

            def signature(conflict: dict) -> str:
                return json.dumps(conflict, sort_keys=True, default=str)

            baseline_conflicts = detect_schedule_conflicts(rows(), room_state, resources, dependencies)
            baseline_signatures = {signature(c) for c in baseline_conflicts}
            changed_ids = {upd[0].id for upd in pending_updates}
            # Capture the real database values before the in-memory preview swap.
            pre_state = {a.id: (a.room, a.start_time, a.end_time) for a in activities}
            # Simulate the combined result before touching any row.
            for act, new_room, new_start, new_end, _ in pending_updates:
                act.room, act.start_time, act.end_time = new_room, new_start, new_end
            proposed_conflicts = detect_schedule_conflicts(rows(), room_state, resources, dependencies)
            new_conflicts = [
                c for c in proposed_conflicts
                if signature(c) not in baseline_signatures and (changed_ids & set(c.get("activity_ids", [])))
            ]
            # Restore in-memory objects so that a rejected plan leaves the event untouched.
            for a in activities:
                a.room, a.start_time, a.end_time = pre_state[a.id]
            if new_conflicts:
                db.rollback()
                messages = "; ".join(c["message"] for c in new_conflicts[:3])
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Cannot apply recovery plan: the proposed schedule creates new conflicts with unchanged sessions: {messages}",
                )
    # Persist validated schedule changes, keeping a snapshot for restore.
    activity_snapshot: dict[str, dict[str, str]] = {}
    applied_changes: list[dict] = []
    for act, new_room, new_start, new_end, change in pending_updates:
        activity_snapshot[str(act.id)] = {
            "room": act.room,
            "start_time": act.start_time,
            "end_time": act.end_time,
        }
        act.room, act.start_time, act.end_time = new_room, new_start, new_end
        applied_changes.append(
            {
                "activity_id": act.id,
                "name": act.name,
                "change_type": change["change_type"],
                "original": change.get("original"),
                "revised": change.get("revised"),
            }
        )

    # Mark validated backups as operational on the event model.
    backup_snapshot: dict[str, str] = {}
    for bid in validation["valid_backup_ids"]:
        res = by_id.get(bid)
        if res is not None:
            if res.status != "operational":
                backup_snapshot[str(bid)] = res.status
                res.status = "operational"
    plan.status = "applied"
    plan.validation_summary = {
        **validation,
        "applied_changes": applied_changes,
        "applied_snapshot": {"activities": activity_snapshot, "backup_status": backup_snapshot},
    }
    plan.applied_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(plan)
    return plan


@router.post("/recovery-plans/{plan_id}/restore", response_model=RecoveryPlanOut)
def restore_recovery_plan(plan_id: int, event: Event = Depends(owned_event), db: Session = Depends(get_db)) -> RecoveryPlan:
    """Revert the schedule and resource changes made when a recovery plan was applied."""
    plan = db.get(RecoveryPlan, plan_id)
    if plan is None or plan.event_id != event.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recovery plan not found")
    if plan.status != "applied":
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Only an applied plan can be restored")
    snapshot = (plan.validation_summary or {}).get("applied_snapshot", {})
    for aid_raw, previous in snapshot.get("activities", {}).items():
        act = db.get(Activity, int(aid_raw))
        if act is None or act.event_id != event.id:
            continue
        act.room = previous.get("room", act.room)
        act.start_time = previous.get("start_time", act.start_time)
        act.end_time = previous.get("end_time", act.end_time)
    for bid_raw, previous_status in snapshot.get("backup_status", {}).items():
        res = db.get(Resource, int(bid_raw))
        if res is None or res.event_id != event.id:
            continue
        res.status = previous_status
    plan.status = "restored"
    db.commit()
    db.refresh(plan)
    return plan
