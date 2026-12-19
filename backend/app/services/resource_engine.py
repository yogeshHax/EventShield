"""ENGINE 2 - Resource Gap Prediction Engine.

Transparent arithmetic: demand comes from configured required quantities and from
per-participant planning standards. Never sums heterogeneous physical units into a single total.
"""
from __future__ import annotations

import math
from typing import Any

from ..utils.calculations import round1

STANDARDS: dict[str, dict[str, Any]] = {
    "water": {
        "per_person": 3.0,
        "unit": "litre",
        "basis": "3 litres per participant per day (drinking, catering and basic sanitation)",
    },
    "food": {
        "per_person": 1.5,
        "unit": "meal",
        "basis": "1.5 meal servings per participant (snack + main meal)",
    },
    "staff": {
        "per_person": 1 / 40,
        "unit": "person",
        "basis": "1 staff member per 40 participants",
    },
    "mentors": {
        "per_person": 1 / 20,
        "unit": "person",
        "basis": "1 mentor per 20 participants",
    },
    "judges": {
        "per_person": 1 / 40,
        "unit": "person",
        "basis": "1 judge per 40 participants",
    },
    "volunteers": {
        "per_person": 1 / 25,
        "unit": "person",
        "basis": "1 volunteer per 25 participants",
    },
    "rooms": {
        "per_person": 1.0,
        "unit": "seat",
        "basis": "1 seat per participant",
    },
    "furniture": {
        "per_person": 1.0,
        "unit": "seat",
        "basis": "1 seating unit per participant",
    },
    "transportation": {
        "per_person": 0.5,
        "unit": "seat",
        "basis": "0.5 shuttle seats per participant (two-way trips)",
    },
    "electricity": {
        "per_person": 0.15,
        "unit": "kW",
        "basis": "0.15 kW per participant for stage, AV and registration loads",
    },
    "internet": {
        "per_person": 0.05,
        "unit": "Mbps",
        "basis": "0.05 Mbps per participant for registration, POS and streaming",
    },
    "emergency": {
        "per_person": 0.02,
        "unit": "kit",
        "basis": "2 emergency kits per 100 participants",
    },
}

CATEGORY_LABELS = {
    "infrastructure": "Infrastructure",
    "electricity": "Electricity",
    "internet": "Internet",
    "water": "Water",
    "food": "Food",
    "furniture": "Furniture",
    "equipment": "Equipment",
    "staff": "Staff",
    "mentors": "Mentors",
    "judges": "Judges",
    "volunteers": "Volunteers",
    "transportation": "Transportation",
    "rooms": "Rooms",
    "emergency": "Emergency",
}


def _ceil_to(value: float, step: float = 1.0) -> float:
    if value <= 0:
        return 0.0
    return math.ceil(value / step - 1e-9) * step


def analyze_gaps(participants: int, resources: list[Any]) -> dict[str, Any]:
    """Compare demand and supply for every primary resource, grouped safely by unit."""
    items: list[dict[str, Any]] = []
    backups: list[dict[str, Any]] = []
    category_counts: dict[str, int] = {}
    for resource in resources:
        if not resource.is_backup:
            category_counts[resource.category] = category_counts.get(resource.category, 0) + 1

    for resource in resources:
        if resource.is_backup:
            backups.append(
                {
                    "resource_id": resource.id,
                    "name": resource.name,
                    "backup_for": resource.backup_for,
                    "available": round1(resource.available_quantity),
                    "unit": resource.unit,
                    "status": resource.status,
                }
            )
            continue

        standard = STANDARDS.get(resource.category)
        configured = float(resource.required_quantity or 0)
        standard_required = 0.0
        basis = "Configured requirement (no participant-based standard for this category)."
        share = category_counts.get(resource.category, 1)
        if standard and share == 1:
            total_standard = standard["per_person"] * participants
            standard_required = _ceil_to(total_standard, 0.1)
            basis = f"{standard['basis']} -> {standard['per_person']:g} x {participants} participants = {standard_required:g} {resource.unit}."
        elif standard:
            basis = (
                f"Configured requirement. This category has {share} primary resources, so the participant "
                f"standard ({standard['per_person']:g} x {participants} = {_ceil_to(standard['per_person'] * participants, 0.1):g} {resource.unit} in total) "
                "is checked on the category total."
            )

        required = max(configured, standard_required)
        source_of_requirement = "configured" if configured >= standard_required and configured > 0 else "standard"
        if configured > 0 and standard_required > 0 and configured == standard_required:
            source_of_requirement = "both"
        if required <= 0:
            required = max(float(resource.available_quantity or 0), 0.0)

        available = float(resource.available_quantity or 0)
        allocated = float(getattr(resource, "allocated_quantity", 0) or 0)
        shortage = max(0.0, required - available)
        surplus = max(0.0, available - required)
        utilisation = round1(available / required * 100) if required > 0 else 0.0
        allocation_utilisation = round1(allocated / available * 100) if available > 0 else 0.0
        severity = "shortage" if shortage > 0.001 else ("surplus" if utilisation >= 120 else "adequate")

        suggested = _ceil_to(shortage, 1.0)
        action = (
            "Supply meets estimated demand."
            if shortage <= 0
            else f"Add {suggested:g} {resource.unit} of '{resource.name}' (covers {shortage:g} {resource.unit} gap)."
        )

        items.append(
            {
                "resource_id": resource.id,
                "name": resource.name,
                "category": resource.category,
                "category_label": CATEGORY_LABELS.get(resource.category, resource.category.title()),
                "unit": resource.unit,
                "priority": resource.priority,
                "status": resource.status,
                "location": resource.location,
                "available": round1(available),
                "allocated": round1(allocated),
                "required_configured": round1(configured),
                "required_standard": round1(standard_required),
                "required": round1(required),
                "gap": round1(required - available),
                "shortage": round1(shortage),
                "surplus": round1(surplus),
                "utilisation_percent": utilisation,
                "allocation_utilisation_percent": allocation_utilisation,
                "severity": severity,
                "suggested_additional": round1(suggested),
                "suggested_action": action,
                "requirement_source": source_of_requirement,
                "basis": basis,
            }
        )

    # Category rollup (per category, sharing unit)
    categories: dict[str, dict[str, Any]] = {}
    for item in items:
        cat = categories.setdefault(
            item["category"],
            {
                "category": item["category"],
                "label": item["category_label"],
                "required": 0.0,
                "available": 0.0,
                "allocated": 0.0,
                "shortage": 0.0,
                "unit": item["unit"],
                "item_count": 0,
                "mixed_units": False,
            },
        )
        if cat["unit"] != item["unit"]:
            cat["mixed_units"] = True
        cat["required"] += item["required"]
        cat["available"] += item["available"]
        cat["allocated"] += item["allocated"]
        cat["shortage"] += item["shortage"]
        cat["item_count"] += 1

    cat_list = []
    for cat in categories.values():
        standard = STANDARDS.get(cat["category"])
        standard_total = _ceil_to(standard["per_person"] * participants, 0.1) if standard else 0.0
        cat_required = max(cat["required"], standard_total) if not cat["mixed_units"] else cat["required"]
        cat_shortage = max(0.0, cat_required - cat["available"])
        cat["required"] = round1(cat_required)
        cat["available"] = round1(cat["available"])
        cat["allocated"] = round1(cat["allocated"])
        cat["shortage"] = round1(cat_shortage)
        cat["utilisation_percent"] = round1(cat["available"] / cat_required * 100) if cat_required > 0 else 0.0
        cat["allocation_utilisation_percent"] = round1(cat["allocated"] / cat["available"] * 100) if cat["available"] > 0 else 0.0
        cat["status"] = "shortage" if cat_shortage > 0.001 else "adequate"
        cat_list.append(cat)
    cat_list.sort(key=lambda c: c["shortage"], reverse=True)

    # Unit-specific totals (NEVER mix heterogeneous units like kW + litre + meal)
    unit_groups: dict[str, dict[str, Any]] = {}
    for item in items:
        u = item["unit"] or "unit"
        g = unit_groups.setdefault(
            u,
            {"unit": u, "required": 0.0, "available": 0.0, "allocated": 0.0, "shortage": 0.0, "item_count": 0},
        )
        g["required"] += item["required"]
        g["available"] += item["available"]
        g["allocated"] += item["allocated"]
        g["shortage"] += item["shortage"]
        g["item_count"] += 1
    unit_totals = []
    for g in sorted(unit_groups.values(), key=lambda x: x["unit"]):
        req = g["required"]
        avail = g["available"]
        g["required"] = round1(req)
        g["available"] = round1(avail)
        g["allocated"] = round1(g["allocated"])
        g["shortage"] = round1(g["shortage"])
        g["coverage_percent"] = round1(min(req, avail) / req * 100) if req > 0 else 100.0
        unit_totals.append(g)

    # Dimensionless sufficiency = average of per-category capped coverage ratios
    if cat_list:
        cat_ratios = [
            (min(c["available"], c["required"]) / c["required"]) if c["required"] > 0 else 1.0
            for c in cat_list
        ]
        sufficiency = round1(100.0 * sum(cat_ratios) / len(cat_ratios))
    else:
        sufficiency = 100.0

    shortage_items = sorted(
        [i for i in items if i["shortage"] > 0.001],
        key=lambda i: ({"critical": 0, "high": 1, "medium": 2, "low": 3}.get(i["priority"], 2), -i["shortage"]),
    )

    return {
        "expected_participants": participants,
        "items": items,
        "categories": cat_list,
        "unit_totals": unit_totals,
        "backups": backups,
        "shortage_items": shortage_items,
        "totals": {
            "primary_items": len(items),
            "categories_total": len(cat_list),
            "categories_with_shortage": sum(1 for c in cat_list if c["status"] == "shortage"),
            "sufficiency_percent": sufficiency,
            "items_with_shortage": len(shortage_items),
            "backup_count": len(backups),
        },
        "method": (
            "Item required = max(configured requirement, participant-based standard) for single-resource "
            "categories, and configured requirement otherwise. Shortage = max(0, required - available). "
            "Coverage utilisation = available / required x 100; allocation utilisation = allocated / available x 100. "
            "Heterogeneous physical units (kW, Mbps, litre, meal, seat, person, kit) are never summed together; "
            "totals are grouped per unit in unit_totals. Overall sufficiency_percent is the dimensionless mean "
            "of per-category coverage percentages."
        ),
    }
