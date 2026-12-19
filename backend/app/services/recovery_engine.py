"""Intelligent Recovery Planner.

Rule-based recommendations derived from the simulation result with constraint validation,
recovery time estimates, and unresolved problem reporting.
"""
from __future__ import annotations

from typing import Any

from ..utils.calculations import PRIORITY_ORDER, THRESHOLD_DEGRADED, round1

CATEGORY_LABEL = {
    "infrastructure": "infrastructure",
    "electricity": "electricity",
    "internet": "internet",
    "water": "water",
    "food": "food",
    "furniture": "furniture",
    "equipment": "equipment",
    "staff": "staff",
    "mentors": "mentors",
    "judges": "judges",
    "volunteers": "volunteers",
    "transportation": "transportation",
    "rooms": "rooms",
    "emergency": "emergency",
}

PLAYBOOK: dict[str, dict[str, Any]] = {
    "internet": {
        "action": "Switch registration and check-in to offline mode",
        "resources_required": ["Offline registration kits", "Pre-printed attendee lists"],
        "expected_impact": "Check-in continues without internet. Live streaming and cloud sync stay unavailable until the link returns.",
        "reason": "Registration computers depend on connectivity; an offline fallback removes the dependency on the internet link.",
        "eta": 10,
    },
    "electricity": {
        "action": "Shed non-essential electrical loads and protect critical circuits",
        "resources_required": ["Load schedule", "Facilities electrician"],
        "expected_impact": "Keeps life-safety lighting, PA announcements and registration powered while supply is unstable.",
        "reason": "When supply is limited, non-essential stage and decorative loads compete with critical equipment.",
        "eta": 15,
    },
    "water": {
        "action": "Activate reserve water and reduce non-essential use",
        "resources_required": ["Reserve water tanks", "Water tanker contact"],
        "expected_impact": "Drinking water and sanitation stay available for the disruption window.",
        "reason": "Water supports catering, sanitation and drinking stations; a reserve buffer covers the outage duration.",
        "eta": 25,
    },
    "food": {
        "action": "Open reserve food stock and re-sequence catering",
        "resources_required": ["Reserve food stock", "Catering coordinator"],
        "expected_impact": "Meal service continues for the highest-priority groups; menu variety may reduce.",
        "reason": "Food supply disruption affects catering activities; re-sequencing protects the main meal window.",
        "eta": 30,
    },
    "staff": {
        "action": "Reallocate staff from low-priority tasks and request mutual-aid support",
        "resources_required": ["Staff roster", "Volunteer coordinator"],
        "expected_impact": "Critical activities keep minimum staffing; low-priority activities run with reduced crew.",
        "reason": "Staff shortages cascade into every staffed activity, so priority-based reallocation limits the spread.",
        "eta": 20,
    },
    "mentors": {
        "action": "Switch mentoring rounds to shared group clinics",
        "resources_required": ["Mentor schedule", "Floor coordinator"],
        "expected_impact": "All teams retain mentor feedback despite fewer available mentors.",
        "reason": "Pooling mentor hours avoids blocking project checkpoints.",
        "eta": 15,
    },
    "judges": {
        "action": "Consolidate judging panels and stagger pitch slots",
        "resources_required": ["Scoring rubric", "Track lead"],
        "expected_impact": "Evaluation proceeds fairly with slightly extended judging windows.",
        "reason": "Staggering eliminates parallel panel demand on scarce judges.",
        "eta": 15,
    },
    "equipment": {
        "action": "Substitute failed equipment with spare units or manual procedure",
        "resources_required": ["Spare equipment inventory", "Technical lead"],
        "expected_impact": "Affected technical activities resume with reduced capacity.",
        "reason": "Equipment failures are local; substitution restores the dependent activities quickly.",
        "eta": 20,
    },
    "transportation": {
        "action": "Activate an alternative transport route and stagger participant arrival",
        "resources_required": ["Backup shuttle", "Traffic marshal"],
        "expected_impact": "Participant arrival spreads over a longer window and avoids a single point of congestion.",
        "reason": "Transport disruption delays arrivals and shifts the whole timetable; staggering reduces the peak.",
        "eta": 30,
    },
    "rooms": {
        "action": "Close the affected room and redirect attendees to an alternative space",
        "resources_required": ["Alternative room", "Signage and marshals"],
        "expected_impact": "Displaced activities run in another room; capacity may be reduced.",
        "reason": "A blocked room affects every activity scheduled in it.",
        "eta": 15,
    },
    "infrastructure": {
        "action": "Isolate the affected infrastructure and switch to a temporary arrangement",
        "resources_required": ["Facilities team", "Temporary equipment"],
        "expected_impact": "Dependent activities run at reduced capacity until the fault is cleared.",
        "reason": "Shared infrastructure is a common dependency for several activities.",
        "eta": 25,
    },
    "emergency": {
        "action": "Top up emergency supplies and confirm assembly points",
        "resources_required": ["Emergency kits", "Safety officer"],
        "expected_impact": "First-response capability is restored for the event.",
        "reason": "Emergency resource gaps reduce the ability to respond when other failures occur.",
        "eta": 10,
    },
}


def validate_recovery_actions(resources: list[Any], backup_ids: list[int]) -> dict[str, Any]:
    """Validate requested backup activations before applying a recovery plan."""
    by_id = {r.id: r for r in resources}
    valid_ids: list[int] = []
    rejected: list[dict[str, Any]] = []
    warnings: list[str] = []

    for bid in backup_ids:
        r = by_id.get(bid)
        if r is None:
            rejected.append({"backup_id": bid, "reason": "Resource does not exist on this event."})
            continue
        if not r.is_backup:
            rejected.append({"backup_id": bid, "name": r.name, "reason": "Resource is not configured as a backup."})
            continue
        if r.status == "failed":
            rejected.append({"backup_id": bid, "name": r.name, "reason": "Backup resource is currently marked failed."})
            continue
        if float(r.available_quantity or 0) <= 0:
            rejected.append({"backup_id": bid, "name": r.name, "reason": "Backup resource has zero available quantity."})
            continue
        if bid not in valid_ids:
            valid_ids.append(bid)
            if r.status == "degraded":
                warnings.append(f"Backup '{r.name}' is degraded and may provide reduced capacity.")

    return {
        "valid": len(rejected) == 0,
        "valid_backup_ids": valid_ids,
        "rejected": rejected,
        "warnings": warnings,
    }


def generate_recovery_plan(
    event: Any,
    resources: list[Any],
    target_ids: list[int],
    resource_impacts: dict[int, float],
    activity_impacts: dict[int, float],
    activated_backup_ids: list[int],
    schedule: dict[str, Any],
    gaps: dict[str, Any],
    activity_dependents: dict[int, int] | None = None,
) -> list[dict[str, Any]]:
    activated = set(activated_backup_ids)
    dependents_map = activity_dependents or {}
    recommendations: list[dict[str, Any]] = []
    seen: set[str] = set()

    def add(item: dict[str, Any]) -> None:
        key = item["action"].lower()
        if key in seen:
            return
        seen.add(key)
        item["priority_rank"] = PRIORITY_ORDER.get(item["priority"], 2)
        recommendations.append(item)

    primaries = [r for r in resources if not r.is_backup]
    inventory_names = {str(getattr(r, "name", "")).strip().lower() for r in resources}
    impacted = [
        r for r in primaries
        if r.id in target_ids or resource_impacts.get(r.id, 0.0) >= THRESHOLD_DEGRADED or r.status in ("failed", "degraded")
    ]
    impacted.sort(key=lambda r: (PRIORITY_ORDER.get(r.priority, 2), -resource_impacts.get(r.id, 0.0)))

    for resource in impacted:
        impact = max(resource_impacts.get(resource.id, 0.0), 1.0 if resource.status == "failed" else 0.0)
        dependents = dependents_map.get(resource.id, 0)
        category = resource.category
        category_label = CATEGORY_LABEL.get(category, category)
        priority = "critical" if resource.priority == "critical" or impact >= 0.8 else "high"

        backups = [
            b for b in resources
            if b.is_backup and b.backup_for == category and b.status in ("standby", "operational") and float(b.available_quantity or 0) > 0
        ]
        for backup in backups:
            category_required = sum(float(r.required_quantity or 0) for r in primaries if r.category == category)
            if category_required <= 0:
                category_required = sum(float(r.available_quantity or 0) for r in primaries if r.category == category) or 1.0
            coverage = min(100.0, round1(float(backup.available_quantity or 0) / category_required * 100))
            constraints = []
            if coverage < 100:
                constraints.append(f"Covers ~{coverage}% of total {category_label} requirement; load shedding recommended.")
            if backup.id in activated:
                add(
                    {
                        "id": f"backup-active-{backup.id}",
                        "category": "backup",
                        "problem": f"{resource.name} is {round1(impact * 100)}% unavailable; backup '{backup.name}' is active.",
                        "action": f"Keep backup active: {backup.name}",
                        "resources_required": [backup.name],
                        "resource_available": True,
                        "expected_impact": (
                            f"Covers about {coverage}% of {category_label} demand and reduces the cascade on "
                            f"{dependents} dependent activities."
                        ),
                        "priority": priority,
                        "reason": (
                            f"'{backup.name}' is a standby {category_label} source with "
                            f"{round1(float(backup.available_quantity or 0))} {backup.unit} capacity."
                        ),
                        "constraints": constraints,
                        "estimated_recovery_minutes": 0,
                        "status": "active",
                    }
                )
            else:
                add(
                    {
                        "id": f"backup-{backup.id}-{resource.id}",
                        "category": "backup",
                        "problem": f"{resource.name} is {round1(impact * 100)}% unavailable; {dependents} activities depend on it.",
                        "action": f"Activate backup: {backup.name}",
                        "resources_required": [backup.name],
                        "resource_available": True,
                        "expected_impact": (
                            f"Restores about {coverage}% of {category_label} capacity and limits the cascade to "
                            f"{dependents} dependent activities."
                        ),
                        "priority": priority,
                        "reason": (
                            f"'{backup.name}' is on standby for {category_label} with "
                            f"{round1(float(backup.available_quantity or 0))} {backup.unit} available."
                        ),
                        "constraints": constraints,
                        "estimated_recovery_minutes": 15,
                        "status": "recommended",
                        "backup_id": backup.id,
                    }
                )

        playbook = PLAYBOOK.get(category)
        if playbook:
            # Only claim a required item is on hand when it matches a configured resource.
            playbook_available = all(
                req.strip().lower() in inventory_names for req in playbook["resources_required"]
            )
            add(
                {
                    "id": f"playbook-{category}-{resource.id}",
                    "category": category,
                    "problem": f"{resource.name} ({category_label}) is {round1(impact * 100)}% unavailable.",
                    "action": playbook["action"],
                    "resources_required": list(playbook["resources_required"]),
                    "resource_available": playbook_available,
                    "expected_impact": playbook["expected_impact"],
                    "priority": priority if not backups else "high",
                    "reason": playbook["reason"],
                    "constraints": [] if backups else [f"No standby backup configured for {category_label}."],
                    "estimated_recovery_minutes": playbook["eta"],
                    "status": "recommended",
                }
            )

    for change in schedule.get("changes", []):
        if change["change_type"] == "relocate":
            add(
                {
                    "id": f"schedule-{change['activity_id']}",
                    "category": "schedule",
                    "problem": f"'{change['name']}' cannot run in '{change['original']['room']}'.",
                    "action": f"Move '{change['name']}' to '{change['revised']['room']}' at {change['revised']['start_time']}",
                    "resources_required": [change["revised"]["room"]],
                    "resource_available": True,
                    "expected_impact": "Activity runs at the original time with minimal disruption to attendees.",
                    "priority": change["priority"],
                    "reason": change["reason"],
                    "constraints": ["Requires clear signage and usher guidance."],
                    "estimated_recovery_minutes": 10,
                    "status": "recommended",
                }
            )
        elif change["change_type"] == "reschedule":
            add(
                {
                    "id": f"schedule-{change['activity_id']}",
                    "category": "schedule",
                    "problem": f"'{change['name']}' is affected in '{change['original']['room']}'.",
                    "action": f"Reschedule '{change['name']}' to {change['revised']['start_time']} in '{change['revised']['room']}'",
                    "resources_required": [change["revised"]["room"]],
                    "resource_available": True,
                    "expected_impact": f"Delay of {change['delay_minutes']} minutes; activity still runs inside the event window.",
                    "priority": change["priority"],
                    "reason": change["reason"],
                    "constraints": ["Notify speakers and attendees of revised slot."],
                    "estimated_recovery_minutes": max(15, int(change["delay_minutes"])),
                    "status": "recommended",
                }
            )
        elif change["change_type"] == "unresolved":
            add(
                {
                    "id": f"schedule-{change['activity_id']}",
                    "category": "schedule",
                    "problem": f"No feasible slot was found for '{change['name']}'.",
                    "action": f"Escalate '{change['name']}' to the organiser for a manual decision",
                    "resources_required": ["Event organiser"],
                    "resource_available": True,
                    "expected_impact": "Organiser decides to cancel, shorten or run the activity at reduced scope.",
                    "priority": "critical" if change["priority"] in ("critical", "high") else "medium",
                    "reason": change["reason"],
                    "constraints": ["Unresolved scheduling constraint inside event window."],
                    "estimated_recovery_minutes": 30,
                    "status": "unresolved",
                }
            )

    impacted_ids = {r.id for r in impacted}
    for item in gaps.get("shortage_items", [])[:5]:
        # Only surface baseline gaps that belong to a resource affected by this scenario.
        if item["resource_id"] not in impacted_ids:
            continue
        add(
            {
                "id": f"gap-{item['resource_id']}",
                "category": "resource_gap",
                "problem": (
                    f"'{item['name']}' has a shortage of {item['shortage']:g} {item['unit']} "
                    f"(required {item['required']:g}, available {item['available']:g})."
                ),
                "action": item["suggested_action"],
                "resources_required": [f"{item['suggested_additional']:g} {item['unit']} of {item['name']}"],
                "resource_available": False,
                "expected_impact": "Closes the estimated gap for the configured participant count.",
                "priority": item["priority"],
                "reason": item["basis"],
                "constraints": ["External procurement or reallocation required."],
                "estimated_recovery_minutes": 45,
                "status": "recommended",
            }
        )

    recommendations.sort(key=lambda r: (r["priority_rank"], 0 if r["status"] == "recommended" else (1 if r["status"] == "unresolved" else 2)))
    for item in recommendations:
        item.pop("priority_rank", None)
    return recommendations
