"""Simulation orchestration: cascade, duration-aware backup exhaustion, scoring, scheduling & recovery."""
from __future__ import annotations

from typing import Any

from ..schemas.simulation import SimulationRequest
from ..utils.calculations import clamp, node_key, priority_weight, round1, round2
from .dependency_engine import (
    analyze_dependencies,
    build_graph,
    classify_impact,
    propagate_impact,
)
from .recovery_engine import generate_recovery_plan
from .resource_engine import analyze_gaps
from .scheduling_engine import build_schedule
from .scoring_engine import category_cover, score_event

# A backup never substitutes 100% of a failed utility. The remaining 10% covers
# switch-over losses, fuel logistics and load limits.
BACKUP_EFFECTIVENESS = 0.9

# Nominal continuous runtime (minutes) before a standby backup begins depleting.
BACKUP_RUNTIME_MINUTES: dict[str, int] = {
    "electricity": 240,
    "internet": 360,
    "water": 180,
    "food": 180,
    "transportation": 180,
    "equipment": 300,
    "staff": 300,
    "rooms": 480,
    "emergency": 240,
    "infrastructure": 240,
}


def _clean_activated_ids(resources: list[Any], requested: list[int]) -> list[int]:
    by_id = {r.id: r for r in resources}
    result = []
    for rid in requested:
        r = by_id.get(rid)
        if r is not None and r.is_backup and r.status != "failed" and float(r.available_quantity or 0) > 0 and rid not in result:
            result.append(rid)
    return result


def _duration_factor(category: str, duration_minutes: int) -> tuple[float, float, str]:
    """Return (backup_efficiency_multiplier, severity_amplification, note)."""
    nominal = BACKUP_RUNTIME_MINUTES.get(category, 240)
    if duration_minutes <= nominal:
        exhaustion = round2(duration_minutes / nominal)
        return 1.0, 1.0, f"Within nominal {nominal} min backup window ({int(exhaustion * 100)}% consumed)."
    overrun_ratio = (duration_minutes - nominal) / nominal
    backup_mult = clamp(1.0 - 0.55 * overrun_ratio, 0.35, 1.0)
    sev_amp = clamp(1.0 + 0.25 * overrun_ratio, 1.0, 1.35)
    return round2(backup_mult), round2(sev_amp), (
        f"Exceeds nominal {nominal} min backup window by {duration_minutes - nominal} min; "
        f"backup effectiveness reduced to {int(backup_mult * 100)}%."
    )


def run_simulation(event: Any, resources: list[Any], activities: list[Any], dependencies: list[Any], req: SimulationRequest) -> dict[str, Any]:
    """Run a deterministic, duration-aware failure simulation and return the full result payload."""
    by_id = {r.id: r for r in resources}
    target_ids = []
    for rid in req.target_resource_ids:
        resource = by_id.get(rid)
        if resource is None:
            raise ValueError(f"Resource {rid} does not exist on this event")
        if resource.is_backup:
            raise ValueError(f"'{resource.name}' is a backup resource; disable a primary resource instead")
        if rid not in target_ids:
            target_ids.append(rid)
    if not target_ids:
        raise ValueError("Select at least one resource to disable")

    activated_ids = _clean_activated_ids(resources, req.activated_backup_ids)
    activated_categories = {by_id[i].backup_for for i in activated_ids if by_id[i].backup_for}
    cover = category_cover(resources, activated_ids)
    graph = build_graph(resources, activities, dependencies)

    # 1. Baseline impact from configured status.
    base_impacts: dict[int, float] = {}
    for r in resources:
        if r.status == "failed":
            base_impacts[r.id] = 1.0
        elif r.status == "degraded":
            base_impacts[r.id] = 0.5
        else:
            base_impacts[r.id] = 0.0

    # 2. Duration-aware initial impacts for target resources, mitigated by active backups.
    propagation: dict[str, float] = {}
    for rid, value in base_impacts.items():
        if value > 0:
            propagation[node_key("resource", rid)] = value

    target_effective: dict[int, float] = {}
    duration_notes: list[dict[str, Any]] = []
    for rid in target_ids:
        resource = by_id[rid]
        backup_mult, sev_amp, d_note = _duration_factor(resource.category, req.duration_minutes)
        effective_severity = clamp(req.severity * sev_amp)
        mitigation = min(0.95, cover.get(resource.category, 0.0) * BACKUP_EFFECTIVENESS * backup_mult)
        effective = effective_severity * (1.0 - mitigation)
        target_effective[rid] = effective
        duration_notes.append(
            {
                "resource_id": rid,
                "resource_name": resource.name,
                "category": resource.category,
                "duration_minutes": req.duration_minutes,
                "nominal_backup_minutes": BACKUP_RUNTIME_MINUTES.get(resource.category, 240),
                "backup_effectiveness_multiplier": backup_mult,
                "severity_multiplier": sev_amp,
                "exhaustion_risk": "high" if req.duration_minutes > BACKUP_RUNTIME_MINUTES.get(resource.category, 240) else (
                    "moderate" if req.duration_minutes >= 0.7 * BACKUP_RUNTIME_MINUTES.get(resource.category, 240) else "low"
                ),
                "note": d_note,
            }
        )
        if effective > 0.001:
            key = node_key("resource", rid)
            propagation[key] = max(propagation.get(key, 0.0), effective)

    # 3. Cascade through the dependency graph (handles resource->resource, resource->activity AND activity->activity).
    all_impacts = propagate_impact(graph, propagation)

    raw_resource_impacts: dict[int, float] = {}
    resource_impacts: dict[int, float] = {}
    for r in resources:
        propagated = all_impacts.get(node_key("resource", r.id), 0.0)
        if r.id in target_ids:
            raw_resource_impacts[r.id] = round2(max(req.severity, base_impacts.get(r.id, 0.0)))
            resource_impacts[r.id] = round2(max(target_effective[r.id], base_impacts.get(r.id, 0.0)))
        else:
            value = round2(max(propagated, base_impacts.get(r.id, 0.0)))
            raw_resource_impacts[r.id] = value
            resource_impacts[r.id] = value

    # Track direct resource->activity links for counts & activity states.
    activity_resource_deps: dict[int, list[int]] = {a.id: [] for a in activities}
    resource_ids = set(by_id)
    activity_dependents: dict[int, int] = {}
    for dep in dependencies:
        if dep.source_type == "resource" and dep.source_id in resource_ids and dep.target_type == "activity":
            if dep.target_id in activity_resource_deps and dep.source_id not in activity_resource_deps[dep.target_id]:
                activity_resource_deps[dep.target_id].append(dep.source_id)
                activity_dependents[dep.source_id] = activity_dependents.get(dep.source_id, 0) + 1

    # Respect edge strength AND multi-hop activity->activity ('precedes') propagation.
    activity_impacts: dict[int, float] = {
        a.id: round2(all_impacts.get(node_key("activity", a.id), 0.0))
        for a in activities
    }

    # 4. States for visualisation (including 3D Digital Twin).
    resource_states = []
    for r in resources:
        impact = raw_resource_impacts.get(r.id, 0.0)
        effective_impact = resource_impacts.get(r.id, 0.0)
        state = classify_impact(impact)
        backup_active = r.id in activated_ids or (
            (not r.is_backup) and r.id in target_ids and r.category in activated_categories and effective_impact < 0.6
        )
        resource_states.append(
            {
                "id": r.id,
                "name": r.name,
                "category": r.category,
                "priority": r.priority,
                "location": r.location,
                "is_backup": bool(r.is_backup),
                "impact": round2(impact),
                "effective_impact": round2(effective_impact),
                "state": state,
                "is_target": r.id in target_ids,
                "backup_active": backup_active,
                "status": r.status,
            }
        )

    activity_states = []
    state_counts = {"operational": 0, "warning": 0, "degraded": 0, "failed": 0, "recovery": 0}
    for a in activities:
        impact = activity_impacts.get(a.id, 0.0)
        state = classify_impact(impact)
        dep_categories = {by_id[rid].category for rid in activity_resource_deps.get(a.id, []) if rid in by_id}
        recovering = bool(activated_ids) and bool(dep_categories & activated_categories) and state != "failed"
        if recovering and impact > 0.02:
            state = "recovery"
        state_counts[state] = state_counts.get(state, 0) + 1
        activity_states.append(
            {
                "id": a.id,
                "name": a.name,
                "room": a.room,
                "priority": a.priority,
                "start_time": a.start_time,
                "end_time": a.end_time,
                "impact": round2(impact),
                "state": state,
                "recovering": recovering,
                "required_resource_ids": activity_resource_deps.get(a.id, []),
            }
        )

    affected_resources = [s for s in resource_states if not s["is_backup"] and s["impact"] >= 0.25]
    affected_activities = [s for s in activity_states if s["impact"] >= 0.25]

    # Map affected rooms (for 3D Digital Twin & dashboard summaries)
    room_impact_map: dict[str, dict[str, Any]] = {}
    for a in activity_states:
        if a["room"]:
            entry = room_impact_map.setdefault(a["room"], {"room": a["room"], "max_impact": 0.0, "affected_activities": [], "state": "operational"})
            entry["max_impact"] = max(entry["max_impact"], a["impact"])
            if a["impact"] >= 0.25:
                entry["affected_activities"].append(a["name"])
            if a["state"] == "recovery" and entry["state"] != "failed":
                entry["state"] = "recovery"
            else:
                entry["state"] = classify_impact(entry["max_impact"])
    for r in resource_states:
        if r["category"] == "rooms" and not r["is_backup"]:
            entry = room_impact_map.setdefault(r["name"], {"room": r["name"], "max_impact": 0.0, "affected_activities": [], "state": "operational"})
            entry["max_impact"] = max(entry["max_impact"], r["effective_impact"])
            entry["resource_id"] = r["id"]
            if r["backup_active"] and entry["state"] != "failed":
                entry["state"] = "recovery"
            else:
                entry["state"] = classify_impact(entry["max_impact"])
    affected_rooms = sorted(
        [v for v in room_impact_map.values() if v["max_impact"] >= 0.02],
        key=lambda x: x["max_impact"],
        reverse=True,
    )

    # 5. Resilience scores (baseline, after, and unmitigated comparison).
    score_before = score_event(event, resources, activities, dependencies)
    score_after = score_event(event, resources, activities, dependencies, resource_impacts, activated_ids)
    score_unmitigated = score_after
    if activated_ids:
        raw_initial: dict[str, float] = {}
        for rid, value in base_impacts.items():
            if value > 0:
                raw_initial[node_key("resource", rid)] = value
        for rid in target_ids:
            key = node_key("resource", rid)
            raw_initial[key] = max(raw_initial.get(key, 0.0), req.severity)
        raw_all = propagate_impact(graph, raw_initial)
        unmitigated_impacts = {
            r.id: round2(max(raw_all.get(node_key("resource", r.id), 0.0), base_impacts.get(r.id, 0.0), req.severity if r.id in target_ids else 0.0))
            for r in resources
        }
        score_unmitigated = score_event(event, resources, activities, dependencies, unmitigated_impacts, [])

    # 6. Impact score (0..100): activities 70%, resources 30%.
    act_weight = sum(priority_weight(a.priority) for a in activities) or 1
    act_impact = sum(priority_weight(a.priority) * activity_impacts.get(a.id, 0.0) for a in activities) / act_weight
    primaries = [r for r in resources if not r.is_backup]
    res_weight = sum(priority_weight(r.priority) for r in primaries) or 1
    res_impact = sum(priority_weight(r.priority) * resource_impacts.get(r.id, 0.0) for r in primaries) / res_weight
    impact_score = round1(100 * (0.7 * act_impact + 0.3 * res_impact))

    # 7. Schedule (receives backup-mitigated impacts so backed-up rooms aren't falsely blocked) and gaps.
    schedule = build_schedule(event, activities, resources, dependencies, activity_impacts, resource_impacts, activated_ids)
    gaps = analyze_gaps(getattr(event, "expected_participants", 0), resources)

    # 8. Recovery plan.
    recovery_plan = generate_recovery_plan(
        event, resources, target_ids, raw_resource_impacts, activity_impacts,
        activated_ids, schedule, gaps, activity_dependents,
    )

    # 9. Overall state.
    if activated_ids and score_after["overall"] > score_unmitigated["overall"]:
        overall_state = "recovery"
    elif impact_score > 0.5 or affected_activities:
        overall_state = "failure"
    else:
        overall_state = "normal"

    # Full cascade edges impacted
    cascade = _cascade_paths(graph, target_ids)
    dep_analysis = analyze_dependencies(resources, activities, dependencies)

    target_names = ", ".join(by_id[i].name for i in target_ids)
    summary = (
        f"{req.scenario_name}: {target_names} at {int(round(req.severity * 100))}% severity for "
        f"{req.duration_minutes} minutes. {len(affected_resources)} resources and "
        f"{len(affected_activities)} of {len(activities)} activities are affected. "
        f"Resilience {score_before['overall']} -> {score_after['overall']}."
    )

    return {
        "scenario_name": req.scenario_name,
        "target_resource_ids": target_ids,
        "target_names": [by_id[i].name for i in target_ids],
        "severity": req.severity,
        "start_time": req.start_time,
        "duration_minutes": req.duration_minutes,
        "activated_backup_ids": activated_ids,
        "overall_state": overall_state,
        "summary": summary,
        "impact_score": impact_score,
        "affected_counts": {
            "resources": len(affected_resources),
            "activities": len(affected_activities),
            "rooms": len([r for r in affected_rooms if r["max_impact"] >= 0.25]),
            "total_activities": len(activities),
            "total_resources": len(primaries),
            "activity_states": state_counts,
        },
        "affected_activity_ids": [a["id"] for a in affected_activities],
        "affected_resource_ids": [r["id"] for r in affected_resources],
        "affected_rooms": affected_rooms,
        "resource_impacts": {str(k): v for k, v in resource_impacts.items()},
        "activity_impacts": {str(k): v for k, v in activity_impacts.items()},
        "resource_states": resource_states,
        "activity_states": activity_states,
        "resilience": {"before": score_before, "after": score_after, "without_backups": score_unmitigated},
        "resilience_before": score_before["overall"],
        "resilience_after": score_after["overall"],
        "backup_coverage": score_after["backup_coverage"],
        "duration_analysis": duration_notes,
        "schedule": schedule,
        "recovery_plan": recovery_plan,
        "cascade": cascade,
        "critical_paths": dep_analysis["critical_paths"],
        "shortage_items": gaps["shortage_items"],
        "assumptions": [
            "Downstream impact = upstream impact x dependency strength (0..1), taking the strongest path including 'precedes' links.",
            f"Activated backups reduce the initial loss of their category by {int(BACKUP_EFFECTIVENESS * 100)}% x coverage, adjusted by runtime window.",
            "Impact >= 60% = failed, >= 25% = degraded, > 2% = warning.",
            "Simulation uses configured data and deterministic rules. It is not a certified safety prediction.",
        ],
    }


def _cascade_paths(graph: Any, target_ids: list[int]) -> list[dict[str, Any]]:
    """List direct and multi-hop impacted edges from each target."""
    paths = []
    seen: set[tuple[str, str]] = set()
    for rid in target_ids:
        key = node_key("resource", rid)
        if key not in graph:
            continue
        for source, target in [(key, nxt) for nxt in graph.successors(key)]:
            if (source, target) in seen:
                continue
            seen.add((source, target))
            data = graph[source][target]
            node = graph.nodes[target]
            paths.append(
                {
                    "from": graph.nodes[source]["name"],
                    "from_key": source,
                    "to": node["name"],
                    "to_key": target,
                    "to_kind": node["kind"],
                    "to_id": node["node_id"],
                    "strength": round2(data.get("strength", 1.0)),
                    "dependency_type": data.get("dependency_type", "supports"),
                    "note": data.get("note", ""),
                }
            )
    return paths
