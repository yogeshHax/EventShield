"""Unit tests for the dependency, resource gap and scheduling engines."""
from __future__ import annotations

from types import SimpleNamespace

from app.services.dependency_engine import build_graph, classify_impact, propagate_impact
from app.services.resource_engine import analyze_gaps
from app.services.scheduling_engine import build_schedule
from app.services.scoring_engine import score_event


def R(rid, name, category, available, required, priority="high", **extra):
    return SimpleNamespace(
        id=rid, name=name, category=category, unit=extra.get("unit", "unit"),
        available_quantity=available, required_quantity=required, priority=priority,
        status=extra.get("status", "operational"), location=extra.get("location", ""),
        is_backup=extra.get("is_backup", False), backup_for=extra.get("backup_for"),
    )


def A(aid, name, room, start, end, priority="high", attendance=100):
    return SimpleNamespace(
        id=aid, name=name, room=room, start_time=start, end_time=end,
        priority=priority, expected_attendance=attendance, description="",
    )


def D(sid, tid, strength=1.0, source_type="resource", target_type="activity"):
    return SimpleNamespace(
        id=sid * 100 + tid, event_id=1, source_type=source_type, source_id=sid,
        target_type=target_type, target_id=tid, dependency_type="supports", strength=strength, note="",
    )


def test_cascade_propagation_multiplies_strength():
    resources = [R(1, "Power", "electricity", 100, 100, "critical"), R(2, "Projector", "equipment", 1, 1)]
    activities = [A(1, "Talk", "Hall", "10:00", "11:00")]
    deps = [D(1, 2, 1.0, "resource", "resource"), D(2, 1, 0.9, "resource", "activity")]
    graph = build_graph(resources, activities, deps)
    impacts = propagate_impact(graph, {"resource:1": 1.0})
    assert impacts["resource:2"] == 1.0
    assert abs(impacts["activity:1"] - 0.9) < 1e-6
    assert classify_impact(impacts["activity:1"]) == "failed"


def test_partial_strength_and_thresholds():
    assert classify_impact(0.0) == "operational"
    assert classify_impact(0.05) == "warning"
    assert classify_impact(0.3) == "degraded"
    assert classify_impact(0.75) == "failed"


def test_resource_gap_uses_standard_and_reports_shortage():
    resources = [
        R(1, "Water", "water", 2500, 0, "critical", unit="litre"),
        R(2, "Food", "food", 2000, 0, "high", unit="meal"),
        R(3, "Generator", "electricity", 850, 0, "critical", is_backup=True, backup_for="electricity", status="standby", unit="kW"),
    ]
    gaps = analyze_gaps(1000, resources)
    water = next(i for i in gaps["items"] if i["name"] == "Water")
    assert water["required"] == 3000
    assert water["shortage"] == 500
    assert water["suggested_additional"] == 500
    assert water["utilisation_percent"] == 83.3
    food = next(i for i in gaps["items"] if i["name"] == "Food")
    assert food["required"] == 1500
    assert food["shortage"] == 0
    assert len(gaps["backups"]) == 1
    assert gaps["totals"]["items_with_shortage"] == 1


def test_configured_requirement_wins_when_higher():
    resources = [R(1, "Water", "water", 100, 500, "critical", unit="litre")]
    gaps = analyze_gaps(10, resources)
    item = gaps["items"][0]
    assert item["required"] == 500
    assert item["shortage"] == 400
    assert item["requirement_source"] == "configured"


def test_schedule_relocates_activity_from_blocked_room():
    event = SimpleNamespace(start_time="09:00", end_time="18:00", venue_name="Venue", venue_capacity=500)
    resources = [
        R(1, "Main Hall", "rooms", 300, 300, "critical"),
        R(2, "Hall B", "rooms", 150, 150, "high"),
    ]
    activities = [
        A(1, "Opening", "Main Hall", "09:00", "10:00", "critical", 120),
        A(2, "Small Talk", "Hall B", "09:00", "10:00", "medium", 100),
    ]
    deps = []
    # Main Hall fails, Opening requires it; Small Talk unaffected.
    activity_impacts = {1: 1.0, 2: 0.0}
    resource_impacts = {1: 1.0, 2: 0.0}
    schedule = build_schedule(event, activities, resources, deps, activity_impacts, resource_impacts, [])
    opening = next(c for c in schedule["changes"] if c["activity_id"] == 1)
    assert opening["change_type"] in ("relocate", "reschedule")
    assert opening["revised"]["room"] == "Hall B"
    assert opening["delay_minutes"] > 0  # Hall B is occupied at 09:00
    small = next(c for c in schedule["changes"] if c["activity_id"] == 2)
    assert small["change_type"] == "unchanged"


def test_schedule_respects_capacity_and_never_double_books():
    event = SimpleNamespace(start_time="09:00", end_time="12:00", venue_name="Venue", venue_capacity=500)
    resources = [R(1, "Big Hall", "rooms", 400, 400, "critical"), R(2, "Tiny Room", "rooms", 50, 50, "low")]
    activities = [A(1, "Big Event", "Big Hall", "09:00", "10:00", "critical", 300)]
    schedule = build_schedule(event, activities, resources, [], {1: 1.0}, {1: 1.0}, [])
    change = schedule["changes"][0]
    assert change["change_type"] == "unresolved"  # Tiny Room cannot fit 300 attendees


def test_score_drops_when_resources_fail_and_recovers_with_backup():
    event = SimpleNamespace(start_time="09:00", end_time="18:00", venue_name="Venue", venue_capacity=500)
    resources = [
        R(1, "Power", "electricity", 1000, 1000, "critical"),
        R(2, "Generator", "electricity", 850, 0, "critical", is_backup=True, backup_for="electricity", status="standby"),
        R(3, "Hall", "rooms", 500, 500, "critical"),
    ]
    activities = [A(1, "Opening", "Hall", "09:00", "10:00", "critical", 300)]
    deps = [D(1, 1, 1.0), D(3, 1, 1.0)]
    baseline = score_event(event, resources, activities, deps)
    assert 0 <= baseline["overall"] <= 100
    failed = score_event(event, resources, activities, deps, {1: 1.0, 2: 0.0, 3: 0.0}, [])
    recovered = score_event(event, resources, activities, deps, {1: 0.235, 2: 0.0, 3: 0.0}, [2])
    assert failed["overall"] < baseline["overall"]
    assert recovered["overall"] > failed["overall"]
    assert set(baseline["components"].keys()) == {
        "resource_readiness", "infrastructure_readiness", "operational_readiness", "recovery_readiness"
    }
