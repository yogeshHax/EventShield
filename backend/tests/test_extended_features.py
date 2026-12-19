"""Tests for extended EVENTSHIELD backend features, bug fixes and security hardening."""
from __future__ import annotations

import uuid
from types import SimpleNamespace

from app.schemas.simulation import SimulationRequest
from app.services.dependency_engine import analyze_dependencies
from app.services.scheduling_engine import build_schedule
from app.services.simulation_engine import run_simulation


def _new_user_headers(client):
    email = f"{uuid.uuid4().hex[:10]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"name": "Extended QA", "email": email, "organisation": "QA", "password": "strongpass123"},
    )
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_late_start_starter_template_has_valid_activity_times(client):
    headers = _new_user_headers(client)
    res = client.post(
        "/api/events",
        headers=headers,
        json={
            "name": "Afternoon Summit",
            "category": "Conference",
            "event_date": "2027-05-01",
            "start_time": "13:00",
            "end_time": "20:00",
            "expected_participants": 150,
            "venue_name": "Summit Hall",
            "venue_capacity": 200,
            "rooms_count": 2,
            "starter_template": True,
        },
    )
    assert res.status_code == 201, res.text
    eid = res.json()["id"]
    acts = client.get(f"/api/events/{eid}/activities", headers=headers).json()
    assert len(acts) == 5
    for a in acts:
        assert a["end_time"] > a["start_time"], f"Invalid times: {a}"
    venue = client.get(f"/api/events/{eid}/venue", headers=headers).json()
    assert len(venue["floors"]) == 1
    assert len(venue["rooms"]) >= 2


def test_password_change_requires_current_password(client):
    headers = _new_user_headers(client)
    bad = client.patch("/api/auth/me", headers=headers, json={"new_password": "newstrongpass456"})
    assert bad.status_code == 403
    wrong = client.patch(
        "/api/auth/me", headers=headers,
        json={"current_password": "wrong", "new_password": "newstrongpass456"},
    )
    assert wrong.status_code == 403
    ok = client.patch(
        "/api/auth/me", headers=headers,
        json={"current_password": "strongpass123", "new_password": "newstrongpass456"},
    )
    assert ok.status_code == 200


def test_unit_totals_never_mix_heterogeneous_units(client, demo_headers, demo_event):
    gaps = client.get(f"/api/events/{demo_event['id']}/gaps", headers=demo_headers).json()
    assert "unit_totals" in gaps
    units = {u["unit"] for u in gaps["unit_totals"]}
    assert {"kW", "Mbps", "litre", "meal", "seat"}.issubset(units)
    assert "required" not in gaps["totals"]  # heterogeneous sum removed


def test_activity_impact_respects_edge_strength_and_precedes():
    event = SimpleNamespace(start_time="09:00", end_time="18:00", venue_name="Hall", venue_capacity=200, expected_participants=100)
    resources = [SimpleNamespace(id=1, name="Power", category="electricity", unit="kW", available_quantity=50, required_quantity=50, allocated_quantity=50, priority="critical", status="operational", location="Power Room", is_backup=False, backup_for=None)]
    activities = [
        SimpleNamespace(id=1, name="Setup", room="Hall", start_time="09:00", end_time="10:00", priority="high", expected_attendance=50, description=""),
        SimpleNamespace(id=2, name="Demo", room="Hall", start_time="10:00", end_time="11:00", priority="high", expected_attendance=50, description=""),
    ]
    deps = [
        SimpleNamespace(id=1, event_id=1, source_type="resource", source_id=1, target_type="activity", target_id=1, dependency_type="supports", strength=0.4, note=""),
        SimpleNamespace(id=2, event_id=1, source_type="activity", source_id=1, target_type="activity", target_id=2, dependency_type="precedes", strength=1.0, note=""),
    ]
    res = run_simulation(event, resources, activities, deps, SimulationRequest(scenario_name="Partial", target_resource_ids=[1], severity=1.0, duration_minutes=60))
    assert abs(res["activity_impacts"]["1"] - 0.4) < 1e-6
    assert abs(res["activity_impacts"]["2"] - 0.4) < 1e-6  # cascaded through precedes


def test_duration_aware_backup_exhaustion():
    event = SimpleNamespace(start_time="09:00", end_time="23:00", venue_name="Hall", venue_capacity=200, expected_participants=100)
    resources = [
        SimpleNamespace(id=1, name="Power", category="electricity", unit="kW", available_quantity=100, required_quantity=100, allocated_quantity=80, priority="critical", status="operational", location="PR", is_backup=False, backup_for=None),
        SimpleNamespace(id=2, name="Gen", category="electricity", unit="kW", available_quantity=90, required_quantity=0, allocated_quantity=0, priority="critical", status="standby", location="PR", is_backup=True, backup_for="electricity"),
    ]
    acts = [SimpleNamespace(id=1, name="Keynote", room="Hall", start_time="09:00", end_time="10:00", priority="critical", expected_attendance=100, description="")]
    deps = [SimpleNamespace(id=1, event_id=1, source_type="resource", source_id=1, target_type="activity", target_id=1, dependency_type="supports", strength=1.0, note="")]
    short_run = run_simulation(event, resources, acts, deps, SimulationRequest(scenario_name="Short", target_resource_ids=[1], severity=1.0, duration_minutes=60, activated_backup_ids=[2]))
    long_run = run_simulation(event, resources, acts, deps, SimulationRequest(scenario_name="Long", target_resource_ids=[1], severity=1.0, duration_minutes=480, activated_backup_ids=[2]))
    assert long_run["impact_score"] > short_run["impact_score"]
    assert long_run["duration_analysis"][0]["exhaustion_risk"] == "high"


def test_schedule_detects_room_overlap_and_precedes_conflicts():
    event = SimpleNamespace(start_time="09:00", end_time="18:00", venue_name="Hall", venue_capacity=200)
    resources = [SimpleNamespace(id=1, name="Hall A", category="rooms", unit="seat", available_quantity=100, required_quantity=100, priority="critical", status="operational", is_backup=False, backup_for=None)]
    activities = [
        SimpleNamespace(id=1, name="A", room="Hall A", start_time="09:00", end_time="11:00", priority="high", expected_attendance=80),
        SimpleNamespace(id=2, name="B", room="Hall A", start_time="10:00", end_time="12:00", priority="medium", expected_attendance=120),
    ]
    deps = [SimpleNamespace(id=1, source_type="activity", source_id=1, target_type="activity", target_id=2, dependency_type="precedes", strength=1.0)]
    sched = build_schedule(event, activities, resources, deps, {1: 0.0, 2: 0.0}, {1: 0.0})
    types = {c["type"] for c in sched["original_conflicts"]}
    assert "room_overlap" in types
    assert "capacity" in types
    assert "precedes_violation" in types


def test_dependency_cycle_detection():
    resources = []
    acts = [
        SimpleNamespace(id=1, name="A", room="H", priority="high"),
        SimpleNamespace(id=2, name="B", room="H", priority="high"),
    ]
    deps = [
        SimpleNamespace(id=1, source_type="activity", source_id=1, target_type="activity", target_id=2, dependency_type="precedes", strength=1.0, note=""),
        SimpleNamespace(id=2, source_type="activity", source_id=2, target_type="activity", target_id=1, dependency_type="precedes", strength=1.0, note=""),
    ]
    out = analyze_dependencies(resources, acts, deps)
    assert out["has_cycles"] is True
    assert out["counts"]["cycles"] >= 1


def test_stress_test_and_recovery_plan_endpoints(client, demo_headers, demo_event):
    eid = demo_event["id"]
    stress = client.post(
        f"/api/events/{eid}/stress-test",
        headers=demo_headers,
        json={"include_pairwise": True, "include_backup_failure": True, "max_pairs": 6, "severity": 1.0, "duration_minutes": 120},
    )
    assert stress.status_code == 200, stress.text
    sbody = stress.json()
    assert sbody["total_scenarios_run"] > 15
    assert sbody["vulnerability_ranking"][0]["name"] == "Main electricity supply"
    assert len(sbody["vulnerability_matrix"]) >= 4

    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    power = next(r for r in resources if r["name"] == "Main electricity supply")
    gen = next(r for r in resources if r["name"] == "Backup generator")
    sim = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Grid drop", "target_resource_ids": [power["id"]], "severity": 1.0, "duration_minutes": 120},
    ).json()

    plan_res = client.post(
        f"/api/events/{eid}/recovery-plans",
        headers=demo_headers,
        json={"simulation_id": sim["id"], "name": "Generator failover", "activated_backup_ids": [gen["id"]]},
    )
    assert plan_res.status_code == 201, plan_res.text
    plan = plan_res.json()
    assert plan["validation_summary"]["valid"] is True
    assert plan["resilience_after"] > plan["resilience_before"]

    applied = client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/apply", headers=demo_headers)
    assert applied.status_code == 200
    assert applied.json()["status"] == "applied"


def test_venue_studio_participants_and_scenario_crud(client, demo_headers, demo_event):
    eid = demo_event["id"]
    venue = client.get(f"/api/events/{eid}/venue", headers=demo_headers).json()
    assert len(venue["floors"]) == 2
    assert len(venue["rooms"]) >= 10
    assert len(venue["objects"]) >= 15

    # Participants CRUD
    people = client.get(f"/api/events/{eid}/participants", headers=demo_headers).json()
    assert len(people) >= 10
    created_p = client.post(
        f"/api/events/{eid}/participants", headers=demo_headers,
        json={"name": "Test Mentor", "email": "tm@example.com", "role": "mentor", "team_name": "AI"},
    )
    assert created_p.status_code == 201
    pid = created_p.json()["id"]
    assert client.patch(f"/api/events/{eid}/participants/{pid}", headers=demo_headers, json={"checked_in": True}).json()["checked_in"] is True
    assert client.delete(f"/api/events/{eid}/participants/{pid}", headers=demo_headers).status_code == 204

    # Floor-plan reference upload (minimal PNG bytes)
    floor_id = venue["floors"][0]["id"]
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    up = client.post(
        f"/api/events/{eid}/floors/{floor_id}/floor-plan",
        headers=demo_headers,
        files={"file": ("plan.png", png_bytes, "image/png")},
    )
    assert up.status_code == 200, up.text
    assert up.json()["floor_plan_filename"]
    dl = client.get(f"/api/events/{eid}/floors/{floor_id}/floor-plan", headers=demo_headers)
    assert dl.status_code == 200
    assert dl.headers["content-type"] == "image/png"

    # Scenario CRUD
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    sc = client.post(
        f"/api/events/{eid}/scenarios", headers=demo_headers,
        json={"name": "Custom outage", "target_resource_ids": [resources[0]["id"]], "severity": 0.7, "duration_minutes": 45},
    )
    assert sc.status_code == 201
    sid = sc.json()["id"]
    assert client.patch(f"/api/events/{eid}/scenarios/{sid}", headers=demo_headers, json={"severity": 0.9}).json()["severity"] == 0.9
    assert client.delete(f"/api/events/{eid}/scenarios/{sid}", headers=demo_headers).status_code == 204


def test_ai_status_and_deterministic_fallback(client, demo_headers, demo_event):
    st = client.get("/api/ai/status").json()
    assert st["env_var"] == "EVENTSHIELD_GEMINI_API_KEY"
    assert st["mode"] in ("deterministic", "gemini")
    parsed = client.post(
        "/api/ai/parse-event", headers=demo_headers,
        json={"prompt": "Create a two-day hackathon for 150 participants and 8 mentors"},
    )
    assert parsed.status_code == 200
    assert "ai_available" in parsed.json()
    assert "mode" in parsed.json()


def test_event_duplicate_and_single_gets(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    activities = client.get(f"/api/events/{eid}/activities", headers=demo_headers).json()
    assert client.get(f"/api/events/{eid}/resources/{resources[0]['id']}", headers=demo_headers).status_code == 200
    assert client.get(f"/api/events/{eid}/activities/{activities[0]['id']}", headers=demo_headers).status_code == 200

    dup = client.post(f"/api/events/{eid}/duplicate", headers=demo_headers)
    assert dup.status_code == 201, dup.text
    dup_id = dup.json()["id"]
    assert dup.json()["resource_count"] == demo_event["resource_count"]
    assert client.delete(f"/api/events/{dup_id}", headers=demo_headers).status_code == 204
