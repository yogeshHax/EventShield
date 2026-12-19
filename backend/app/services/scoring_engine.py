"""EVENTSHIELD Resilience Score.

A transparent, illustrative project metric built from four weighted components:
  resource readiness (30%), infrastructure readiness (25%),
  operational readiness (25%), recovery readiness (20%).
It is NOT a validated safety certification.
"""
from __future__ import annotations

from typing import Any

from ..utils.calculations import clamp, priority_weight, round1

WEIGHTS = {
    "resource_readiness": 0.30,
    "infrastructure_readiness": 0.25,
    "operational_readiness": 0.25,
    "recovery_readiness": 0.20,
}
INFRA_CATEGORIES = {"electricity", "internet", "water", "rooms", "transportation", "infrastructure"}
STATUS_FACTOR = {"operational": 1.0, "standby": 1.0, "degraded": 0.5, "failed": 0.0}


def baseline_impacts(resources: list[Any]) -> dict[int, float]:
    """Impact map implied by the configured resource status alone."""
    out: dict[int, float] = {}
    for resource in resources:
        if resource.status == "failed":
            out[resource.id] = 1.0
        elif resource.status == "degraded":
            out[resource.id] = 0.5
        else:
            out[resource.id] = 0.0
    return out


def category_cover(resources: list[Any], backup_ids: list[int] | None) -> dict[str, float]:
    """Share of each category's requirement that the selected backups can cover."""
    by_id = {r.id: r for r in resources}
    cover: dict[str, float] = {}
    if not backup_ids:
        return cover
    for backup_id in backup_ids:
        backup = by_id.get(backup_id)
        if backup is None or not backup.is_backup or not backup.backup_for:
            continue
        if backup.status == "failed":
            continue
        category_required = sum(
            float(r.required_quantity or 0)
            for r in resources
            if not r.is_backup and r.category == backup.backup_for
        )
        if category_required <= 0:
            category_required = sum(
                float(r.available_quantity or 0)
                for r in resources
                if not r.is_backup and r.category == backup.backup_for
            )
        if category_required <= 0:
            continue
        share = clamp(float(backup.available_quantity or 0) / category_required)
        cover[backup.backup_for] = min(1.0, cover.get(backup.backup_for, 0.0) + share)
    return cover


def _static_backup_ids(resources: list[Any]) -> list[int]:
    return [r.id for r in resources if r.is_backup and r.status in ("standby", "operational")]


def score_event(
    event: Any,
    resources: list[Any],
    activities: list[Any],
    dependencies: list[Any],
    impacts: dict[int, float] | None = None,
    activated_backup_ids: list[int] | None = None,
) -> dict[str, Any]:
    """Calculate the resilience score.

    - impacts=None, activated_backup_ids=None: baseline score from configured data
      (standby backups count towards recovery readiness only).
    - impacts given: score after a simulation with the listed activated backups.
    """
    simulation_mode = impacts is not None
    effective_impacts = dict(baseline_impacts(resources)) if impacts is None else dict(impacts)
    for resource in resources:
        effective_impacts.setdefault(resource.id, 0.0)

    if simulation_mode:
        cover = category_cover(resources, activated_backup_ids or [])
        recovery_cover = cover
    else:
        cover = {}
        recovery_cover = category_cover(resources, _static_backup_ids(resources))

    primaries = [r for r in resources if not r.is_backup]

    def availability_factor(resource: Any) -> float:
        base = STATUS_FACTOR.get(resource.status, 1.0)
        impact = clamp(effective_impacts.get(resource.id, 0.0))
        cat_cov = cover.get(resource.category, 0.0)
        return clamp(base * (1.0 - impact) + cat_cov * impact * (1.0 if base > 0 else 0.0))

    def supply_factor(resource: Any) -> float:
        required = float(resource.required_quantity or 0)
        if required <= 0:
            return 1.0
        return clamp(float(resource.available_quantity or 0) / required)

    # 1. Resource readiness
    weight_sum = sum(priority_weight(r.priority) for r in primaries) or 1
    resource_score = 0.0
    for r in primaries:
        item = availability_factor(r) * (0.6 + 0.4 * supply_factor(r))
        resource_score += priority_weight(r.priority) * item
    resource_readiness = 100 * resource_score / weight_sum

    # 2. Infrastructure readiness
    infra = [r for r in primaries if r.category in INFRA_CATEGORIES] or primaries
    infra_weight = sum(priority_weight(r.priority) for r in infra) or 1
    infra_score = sum(priority_weight(r.priority) * availability_factor(r) * (0.6 + 0.4 * supply_factor(r)) for r in infra)
    infrastructure_readiness = 100 * infra_score / infra_weight

    # 3. Operational readiness
    activity_required: dict[int, list[int]] = {a.id: [] for a in activities}
    resource_ids = {r.id for r in resources}
    for dep in dependencies:
        if dep.target_type == "activity" and dep.source_type == "resource" and dep.source_id in resource_ids:
            if dep.target_id in activity_required:
                activity_required[dep.target_id].append(dep.source_id)
    act_weight = sum(priority_weight(a.priority) for a in activities) or 1
    act_score = 0.0
    for activity in activities:
        required_ids = activity_required.get(activity.id, [])
        act_impact = max((clamp(effective_impacts.get(rid, 0.0)) for rid in required_ids), default=0.0)
        act_score += priority_weight(activity.priority) * (1.0 - act_impact)
    activity_readiness = act_score / act_weight

    room_resources = [r for r in resources if r.category == "rooms" and not r.is_backup]
    spare_rooms = max(0, len(room_resources) - 1)
    flexibility = clamp(spare_rooms / 3.0)
    operational_readiness = 100 * (0.8 * activity_readiness + 0.2 * flexibility)

    # 4. Recovery readiness
    key_resources = [r for r in primaries if r.priority in ("critical", "high")]
    if key_resources:
        key_weight = sum(priority_weight(r.priority) for r in key_resources) or 1
        rec_score = sum(
            priority_weight(r.priority) * clamp(recovery_cover.get(r.category, 0.0)) for r in key_resources
        )
        recovery_readiness = 100 * rec_score / key_weight
    else:
        recovery_readiness = 50.0

    components = {
        "resource_readiness": {
            "score": round1(resource_readiness),
            "weight": WEIGHTS["resource_readiness"],
            "label": "Resource readiness",
            "explanation": (
                "Priority-weighted average over primary resources of "
                "availability (status x remaining capability + activated backup coverage) "
                "times supply adequacy (0.6 + 0.4 x min(1, available / required))."
            ),
        },
        "infrastructure_readiness": {
            "score": round1(infrastructure_readiness),
            "weight": WEIGHTS["infrastructure_readiness"],
            "label": "Infrastructure readiness",
            "explanation": (
                "Same item formula as resource readiness, limited to electricity, internet, water, "
                "rooms, transportation and general infrastructure resources."
            ),
        },
        "operational_readiness": {
            "score": round1(operational_readiness),
            "weight": WEIGHTS["operational_readiness"],
            "label": "Operational readiness",
            "explanation": (
                "80% x priority-weighted share of activities whose required resources are operational, "
                "plus 20% x schedule flexibility (spare rooms relative to 4 rooms for full marks)."
            ),
        },
        "recovery_readiness": {
            "score": round1(recovery_readiness),
            "weight": WEIGHTS["recovery_readiness"],
            "label": "Recovery readiness",
            "explanation": (
                "Priority-weighted backup coverage for critical and high priority resources. "
                "Coverage = backup capacity / category requirement. In a simulation only activated "
                "backups count; in the baseline, standby backups count."
            ),
        },
    }

    overall = sum(c["score"] * c["weight"] for c in components.values())
    overall = round1(overall)
    if overall >= 85:
        label = "Resilient"
    elif overall >= 70:
        label = "Prepared"
    elif overall >= 50:
        label = "Vulnerable"
    else:
        label = "Fragile"

    return {
        "overall": overall,
        "label": label,
        "components": components,
        "weights": WEIGHTS,
        "backup_coverage": {k: round1(v * 100) for k, v in sorted(cover.items())},
        "method": (
            "Illustrative project-specific metric: overall = 0.30 x resource + 0.25 x infrastructure "
            "+ 0.25 x operational + 0.20 x recovery readiness. It is not an officially validated "
            "safety certification."
        ),
    }
