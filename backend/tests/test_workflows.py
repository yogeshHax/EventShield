"""End-to-end workflow tests: full event lifecycle, all failure types, recovery apply/restore."""
from __future__ import annotations

import math
import uuid

PERSONNEL = {"staff", "mentors", "judges", "volunteers"}


def _to_min(value: str) -> int:
    hours, minutes = value.split(":")
    return int(hours) * 60 + int(minutes)


def _resource_by_name(resources, name):
    return next(r for r in resources if r["name"] == name)


def _verify_revised_schedule(result, resources, activities, dependencies):
    """Independently check the revised schedule against real constraints. Returns a list of issues."""
    issues: list[str] = []
    schedule = result["schedule"]
    res_by_name = {r["name"]: r for r in resources}
    res_by_id = {r["id"]: r for r in resources}
    states_by_name = {s["name"]: s for s in result["resource_states"]}
    room_caps = {r["name"]: r["available_quantity"] for r in resources if r["category"] == "rooms" and not r["is_backup"]}
    blocked_rooms = {
        s["name"] for s in result["resource_states"]
        if s["category"] == "rooms" and not s["is_backup"] and s["effective_impact"] >= 0.6
    }
    act_meta = {a["id"]: a for a in activities}
    act_res: dict[int, set[int]] = {}
    for dep in dependencies:
        if dep["source_type"] == "resource" and dep["target_type"] == "activity":
            act_res.setdefault(dep["target_id"], set()).add(dep["source_id"])

    resolved = [row for row in schedule["revised"] if row.get("change_type") != "unresolved"]
    placed: dict[str, list[tuple[int, int, str]]] = {}
    by_id = {row["activity_id"]: row for row in resolved}
    for row in resolved:
        room = row["room"]
        start, end = _to_min(row["start_time"]), _to_min(row["end_time"])
        if room in blocked_rooms:
            issues.append(f"{row['name']}: placed in blocked room {room}")
        capacity = room_caps.get(room)
        attendance = act_meta.get(row["activity_id"], {}).get("expected_attendance", row.get("expected_attendance", 0))
        if capacity is not None and attendance > capacity:
            issues.append(f"{row['name']}: attendance {attendance} exceeds capacity {capacity} of {room}")
        if start >= end:
            issues.append(f"{row['name']}: end time is not after start time")
        for other_start, other_end, other_id in placed.get(room, []):
            if start < other_end and end > other_start:
                issues.append(f"room overlap in {room}: {row['name']} and activity {other_id}")
        placed.setdefault(room, []).append((start, end, row["activity_id"]))

    for dep in dependencies:
        if dep["source_type"] == "activity" and dep["target_type"] == "activity" and dep["dependency_type"] == "precedes":
            pred, succ = by_id.get(dep["source_id"]), by_id.get(dep["target_id"])
            if pred and succ and _to_min(succ["start_time"]) < _to_min(pred["end_time"]):
                issues.append(f"precedes violated: {succ['name']} starts before {pred['name']} ends")

    for rid, res in res_by_id.items():
        if res["is_backup"] or (res["category"] != "equipment" and res["category"] not in PERSONNEL):
            continue
        impact = float(states_by_name.get(res["name"], {}).get("effective_impact", 0.0))
        units = math.ceil(round(res["available_quantity"] * max(0.0, 1.0 - impact), 6))
        users = [by_id[aid] for aid in by_id if rid in act_res.get(aid, set())]
        for entry in users:
            start, end = _to_min(entry["start_time"]), _to_min(entry["end_time"])
            overlapping = [
                other for other in users
                if other is not entry and start < _to_min(other["end_time"]) and end > _to_min(other["start_time"])
            ]
            if len(overlapping) + 1 > units:
                issues.append(
                    f"{res['name']} over capacity ({units} usable): {entry['name']} overlaps {len(overlapping)} other session(s)"
                )
    return sorted(set(issues))


def _auth_headers(client):
    email = f"audit-{uuid.uuid4().hex[:10]}@example.com"
    res = client.post("/api/auth/register", json={"name": "Audit Organiser", "email": email, "password": "AuditPass123!", "organisation": "Audit"})
    assert res.status_code == 201, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


# --------------------------------------------------------------------------- Full lifecycle
def test_full_event_workflow_apply_and_restore(client):
    H = _auth_headers(client)

    # Event creation, editing and overview.
    created = client.post(
        "/api/events",
        headers=H,
        json={
            "name": "Audit Summit 2026", "category": "Conference", "description": "End-to-end audit event",
            "event_date": "2026-12-20", "start_time": "09:00", "end_time": "18:00",
            "expected_participants": 160, "venue_name": "Civic Hall", "venue_capacity": 200,
            "rooms_count": 2, "starter_template": False,
        },
    )
    assert created.status_code == 201, created.text
    eid = created.json()["id"]
    assert created.json()["name"] == "Audit Summit 2026"

    patched = client.patch(f"/api/events/{eid}", headers=H, json={"name": "Audit Summit 2026 — Revised", "status": "planned"})
    assert patched.status_code == 200
    assert patched.json()["name"] == "Audit Summit 2026 — Revised"
    assert any(e["id"] == eid for e in client.get("/api/events", headers=H).json())
    listed = next(e for e in client.get("/api/events", headers=H).json() if e["id"] == eid)
    assert listed["resource_count"] == 0  # no starter template data was invented
    assert client.patch(f"/api/events/{eid}", headers=H, json={"end_time": "08:00"}).status_code == 422

    # Resources: create, update, delete.
    def make_resource(**payload):
        res = client.post(f"/api/events/{eid}/resources", headers=H, json=payload)
        assert res.status_code == 201, res.text
        return res.json()

    hall = make_resource(name="Civic Hall", category="rooms", unit="seat", available_quantity=100, required_quantity=100, allocated_quantity=100, priority="critical")
    annex = make_resource(name="Annex Room", category="rooms", unit="seat", available_quantity=60, required_quantity=50, allocated_quantity=50, priority="high")
    power = make_resource(name="Power line", category="electricity", unit="kW", available_quantity=100, required_quantity=100, allocated_quantity=100, priority="critical")
    battery = make_resource(name="Backup battery", category="electricity", unit="kW", available_quantity=60, required_quantity=0, allocated_quantity=0, priority="critical", status="standby", is_backup=True, backup_for="electricity")
    av = make_resource(name="AV kit", category="equipment", unit="unit", available_quantity=1, required_quantity=1, allocated_quantity=1, priority="high")
    ushers = make_resource(name="Usher team", category="staff", unit="person", available_quantity=1, required_quantity=1, allocated_quantity=1, priority="high")
    water = make_resource(name="Water", category="water", unit="litre", available_quantity=500, required_quantity=400, allocated_quantity=400, priority="critical")
    temp = make_resource(name="Temporary item", category="furniture", unit="unit", available_quantity=2)
    assert client.delete(f"/api/events/{eid}/resources/{temp['id']}", headers=H).status_code == 204
    updated = client.patch(f"/api/events/{eid}/resources/{water['id']}", headers=H, json={"available_quantity": 450, "location": "Utility room"})
    assert updated.status_code == 200 and updated.json()["available_quantity"] == 450 and updated.json()["location"] == "Utility room"
    no_for = client.post(f"/api/events/{eid}/resources", headers=H, json={"name": "Broken backup", "category": "water", "is_backup": True})
    assert no_for.status_code == 422
    charger = make_resource(name="Spare charger", category="equipment", unit="unit", available_quantity=1)
    bad_backup_patch = client.patch(f"/api/events/{eid}/resources/{charger['id']}", headers=H, json={"is_backup": True})
    assert bad_backup_patch.status_code == 422
    assert client.delete(f"/api/events/{eid}/resources/{charger['id']}", headers=H).status_code == 204

    # Activities: create, update, reject invalid times.
    def make_activity(**payload):
        res = client.post(f"/api/events/{eid}/activities", headers=H, json=payload)
        assert res.status_code == 201, res.text
        return res.json()

    opening = make_activity(name="Opening", room="Civic Hall", start_time="09:00", end_time="10:00", priority="critical", expected_attendance=80)
    workshop = make_activity(name="Workshop", room="Civic Hall", start_time="10:00", end_time="11:00", priority="high", expected_attendance=80)
    annex_session = make_activity(name="Annex Session", room="Annex Room", start_time="10:30", end_time="11:30", priority="high", expected_attendance=50)
    closing = make_activity(name="Closing", room="Civic Hall", start_time="11:30", end_time="12:30", priority="medium", expected_attendance=80)
    assert client.post(f"/api/events/{eid}/activities", headers=H, json={"name": "Bad", "room": "Civic Hall", "start_time": "12:00", "end_time": "11:00"}).status_code == 422
    assert client.patch(f"/api/events/{eid}/activities/{closing['id']}", headers=H, json={"end_time": "11:00"}).status_code == 422
    moved = client.patch(f"/api/events/{eid}/activities/{closing['id']}", headers=H, json={"description": "Final remarks"})
    assert moved.status_code == 200 and moved.json()["description"] == "Final remarks"

    # Dependencies: resource links + precedences, duplicate rejected.
    def link(source_type, source_id, target_type, target_id, dep_type="supports", strength=1.0):
        res = client.post(
            f"/api/events/{eid}/dependencies", headers=H,
            json={"source_type": source_type, "source_id": source_id, "target_type": target_type, "target_id": target_id, "dependency_type": dep_type, "strength": strength},
        )
        assert res.status_code == 201, res.text
        return res.json()

    link("resource", power["id"], "resource", av["id"], strength=1.0)
    link("resource", power["id"], "activity", opening["id"], dep_type="requires")
    link("resource", ushers["id"], "activity", annex_session["id"], dep_type="requires")
    link("resource", water["id"], "activity", closing["id"], dep_type="supports")
    link("activity", opening["id"], "activity", workshop["id"], dep_type="precedes")
    dup = client.post(
        f"/api/events/{eid}/dependencies", headers=H,
        json={"source_type": "activity", "source_id": opening["id"], "target_type": "activity", "target_id": workshop["id"], "dependency_type": "precedes"},
    )
    assert dup.status_code == 409
    bad_dir = client.post(
        f"/api/events/{eid}/dependencies", headers=H,
        json={"source_type": "activity", "source_id": opening["id"], "target_type": "resource", "target_id": power["id"], "dependency_type": "supports"},
    )
    assert bad_dir.status_code in (409, 422)

    # Venue: floor, room with dimensions, furniture placement, edits.
    floor_res = client.post(f"/api/events/{eid}/floors", headers=H, json={"name": "Ground Floor", "level": 0, "width_m": 40, "depth_m": 30, "height_m": 5})
    assert floor_res.status_code == 201, floor_res.text
    floor = floor_res.json()
    room_res = client.post(
        f"/api/events/{eid}/venue-rooms", headers=H,
        json={"floor_id": floor["id"], "resource_id": hall["id"], "name": "Civic Hall", "room_type": "hall", "x": 2, "y": 2, "width": 20, "depth": 12, "height": 4.5, "capacity": 100, "doors": [{"wall": "south", "offset": 0.5, "width": 2.4}]},
    )
    assert room_res.status_code == 201, room_res.text
    vroom = room_res.json()
    room_patch = client.patch(f"/api/events/{eid}/venue-rooms/{vroom['id']}", headers=H, json={"width": 24, "height": 5.0, "rotation": 0})
    assert room_patch.status_code == 200 and room_patch.json()["width"] == 24 and room_patch.json()["height"] == 5.0
    obj_res = client.post(
        f"/api/events/{eid}/venue-objects", headers=H,
        json={"floor_id": floor["id"], "room_id": vroom["id"], "name": "Head table", "object_type": "table", "x": 4, "y": 3, "z": 0, "width": 2.4, "depth": 0.9, "height": 0.8, "quantity": 2},
    )
    assert obj_res.status_code == 201, obj_res.text
    obj = obj_res.json()
    obj_patch = client.patch(f"/api/events/{eid}/venue-objects/{obj['id']}", headers=H, json={"x": 6.5, "y": 4.5})
    assert obj_patch.status_code == 200 and obj_patch.json()["x"] == 6.5
    layout = client.get(f"/api/events/{eid}/venue", headers=H).json()
    assert len(layout["floors"]) == 1 and len(layout["rooms"]) == 1 and len(layout["objects"]) == 1
    assert layout["rooms"][0]["width"] == 24 and layout["objects"][0]["x"] == 6.5
    assert client.post(f"/api/events/{eid}/venue-rooms", headers=H, json={"floor_id": 999999, "name": "Orphan"}).status_code == 404

    analysis = client.get(f"/api/events/{eid}/dependency-analysis", headers=H).json()
    node_keys = [n["node_id"] for n in analysis["graph"]["nodes"]]
    assert len(set(node_keys)) == len(node_keys)  # unique string keys, no duplicates
    assert "activity:{}".format(opening["id"]) in node_keys
    assert all(isinstance(k, str) for k in node_keys)

    baseline_activities = {a["name"]: a for a in client.get(f"/api/events/{eid}/activities", headers=H).json()}
    baseline_schedule = client.get(f"/api/events/{eid}/schedule", headers=H).json()

    # Failure simulation: power line fails -> AV kit and Opening/Workshop fail, Annex follows precedence, Closing stays.
    sim_res = client.post(
        f"/api/events/{eid}/simulations", headers=H,
        json={"scenario_name": "Power outage", "target_resource_ids": [power["id"]], "severity": 1.0, "duration_minutes": 120, "activated_backup_ids": []},
    )
    assert sim_res.status_code == 201, sim_res.text
    sim = sim_res.json()
    result = sim["results"]
    states = {s["name"]: s for s in result["resource_states"]}
    assert states["Power line"]["state"] == "failed"
    assert states["AV kit"]["state"] == "failed"
    assert states["Backup battery"]["status"] == "standby" and states["Backup battery"]["backup_active"] is False
    act_states = {s["name"]: s for s in result["activity_states"]}
    assert act_states["Opening"]["state"] == "failed"
    assert act_states["Workshop"]["state"] == "failed"
    assert act_states["Closing"]["state"] == "operational"
    assert act_states["Annex Session"]["state"] == "operational"  # no power dependency and no precedes chain
    assert result["affected_counts"]["resources"] == 2
    assert result["recovery_plan"]
    assert any("Activate backup: Backup battery" in r["action"] for r in result["recovery_plan"])
    assert any(r["resource_available"] is False for r in result["recovery_plan"])  # does not claim spare kit on hand
    resources_now = client.get(f"/api/events/{eid}/resources", headers=H).json()
    activities_now = client.get(f"/api/events/{eid}/activities", headers=H).json()
    deps_now = client.get(f"/api/events/{eid}/dependencies", headers=H).json()
    issues = _verify_revised_schedule(result, resources_now, activities_now, deps_now)
    assert issues == [], issues
    changes = {c["name"]: c for c in result["schedule"]["changes"]}
    assert result["schedule"]["revised_conflicts"] == []
    assert changes["Opening"]["change_type"] == "reschedule"
    assert changes["Opening"]["revised"]["start_time"] == "09:30"
    assert changes["Opening"]["revised"]["end_time"] == "10:30"
    # Workshop is pulled later because it must follow Opening; the slot at 10:30 is feasible.
    assert changes["Workshop"]["change_type"] == "reschedule"
    assert changes["Workshop"]["revised"]["start_time"] == "10:30"
    assert changes["Workshop"]["revised"]["end_time"] == "11:30"
    assert result["schedule"]["counts"]["unresolved"] == 0
    assert changes["Annex Session"]["change_type"] == "unchanged"
    assert changes["Closing"]["change_type"] == "unchanged"

    # Recovery plan (no backup): applying must persist room/time changes.
    plan_res = client.post(
        f"/api/events/{eid}/recovery-plans", headers=H,
        json={"simulation_id": sim["id"], "name": "Power outage plan", "activated_backup_ids": [], "notes": "Shift affected sessions"},
    )
    assert plan_res.status_code == 201, plan_res.text
    plan = plan_res.json()
    applied = client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/apply", headers=H)
    assert applied.status_code == 200, applied.text
    assert applied.json()["status"] == "applied"
    applied_changes = applied.json()["validation_summary"]["applied_changes"]
    assert {c["name"] for c in applied_changes} == {"Opening", "Workshop"}
    assert "Annex Session" not in {c["name"] for c in applied_changes}  # unchanged activities are not rewritten

    after_apply = {a["name"]: a for a in client.get(f"/api/events/{eid}/activities", headers=H).json()}
    assert after_apply["Opening"]["start_time"] == "09:30" and after_apply["Opening"]["end_time"] == "10:30"
    assert after_apply["Workshop"]["start_time"] == "10:30" and after_apply["Workshop"]["end_time"] == "11:30"
    assert after_apply["Workshop"]["room"] == "Civic Hall"
    assert after_apply["Annex Session"]["start_time"] == "10:30" and after_apply["Annex Session"]["end_time"] == "11:30"
    assert after_apply["Closing"]["start_time"] == "11:30" and after_apply["Closing"]["room"] == "Civic Hall"
    # No data lost: resources, dependencies, venue and participants are untouched.
    assert len(client.get(f"/api/events/{eid}/resources", headers=H).json()) == len(resources_now)
    assert len(client.get(f"/api/events/{eid}/dependencies", headers=H).json()) == len(deps_now)
    assert client.get(f"/api/events/{eid}/venue", headers=H).json()["rooms"][0]["width"] == 24
    schedule_after = client.get(f"/api/events/{eid}/schedule", headers=H).json()
    opening_row = next(a for a in schedule_after["revised"] if a["name"] == "Opening")
    assert opening_row["start_time"] == "09:30"
    assert not any("room_overlap" in c["type"] for c in schedule_after["revised_conflicts"])
    graph_after = client.get(f"/api/events/{eid}/dependency-analysis", headers=H).json()
    assert any(n["node_id"] == f"activity:{opening['id']}" and n["name"] == "Opening" for n in graph_after["graph"]["nodes"])
    # Applying twice is idempotent.
    assert client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/apply", headers=H).status_code == 200

    # Restore original: all schedule values return to baseline, plan is marked restored.
    restored = client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/restore", headers=H)
    assert restored.status_code == 200, restored.text
    assert restored.json()["status"] == "restored"
    after_restore = {a["name"]: a for a in client.get(f"/api/events/{eid}/activities", headers=H).json()}
    for name in ("Opening", "Workshop", "Annex Session", "Closing"):
        assert after_restore[name]["start_time"] == baseline_activities[name]["start_time"]
        assert after_restore[name]["end_time"] == baseline_activities[name]["end_time"]
        assert after_restore[name]["room"] == baseline_activities[name]["room"]
    schedule_restored = client.get(f"/api/events/{eid}/schedule", headers=H).json()
    assert [a["start_time"] for a in schedule_restored["revised"]] == [a["start_time"] for a in baseline_schedule["revised"]]
    assert [a["room"] for a in schedule_restored["revised"]] == [a["room"] for a in baseline_schedule["revised"]]
    assert client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/restore", headers=H).status_code == 422

    # Recovery run with the backup battery: improves resilience, primary stays failed, backup is evaluated.
    recover = client.post(f"/api/events/{eid}/simulations/{sim['id']}/recover", headers=H, json={"activated_backup_ids": [battery["id"]]})
    assert recover.status_code == 201, recover.text
    rec_result = recover.json()["results"]
    rec_states = {s["name"]: s for s in rec_result["resource_states"]}
    assert rec_states["Power line"]["state"] == "failed"
    assert rec_states["Backup battery"]["backup_active"] is True
    assert rec_result["resilience_after"] > result["resilience_after"]
    assert rec_result["impact_score"] < result["impact_score"]
    assert rec_result["overall_state"] in ("recovery", "warning")
    assert _verify_revised_schedule(rec_result, resources_now, activities_now, deps_now) == []

    # Reject backup that does not exist or wrong event.
    bad_recover = client.post(f"/api/events/{eid}/simulations/{sim['id']}/recover", headers=H, json={"activated_backup_ids": [power["id"]]})
    assert bad_recover.status_code == 422

    # Planning apply with backup: backup becomes operational, restore returns it to standby.
    plan_b = client.post(
        f"/api/events/{eid}/recovery-plans", headers=H,
        json={"simulation_id": sim["id"], "name": "Generator plan", "activated_backup_ids": [battery["id"]], "notes": ""},
    ).json()
    applied_b = client.post(f"/api/events/{eid}/recovery-plans/{plan_b['id']}/apply", headers=H)
    assert applied_b.status_code == 200, applied_b.text
    assert _resource_by_name(client.get(f"/api/events/{eid}/resources", headers=H).json(), "Backup battery")["status"] == "operational"
    assert client.post(f"/api/events/{eid}/recovery-plans/{plan_b['id']}/restore", headers=H).status_code == 200
    assert _resource_by_name(client.get(f"/api/events/{eid}/resources", headers=H).json(), "Backup battery")["status"] == "standby"

    # Analytics, gaps, dependency exploration and report export endpoints.
    assert client.get(f"/api/events/{eid}/dependency-analysis", headers=H).status_code == 200
    assert client.get(f"/api/events/{eid}/gaps", headers=H).status_code == 200
    analytics = client.get(f"/api/events/{eid}/analytics", headers=H)
    assert analytics.status_code == 200 and analytics.json()["quick_stats"]["activities"] == 4
    report = client.get(f"/api/events/{eid}/report", headers=H)
    assert report.status_code == 200 and report.json()["event"]["name"] == "Audit Summit 2026 — Revised"

    # Ownership isolation: another user cannot read this event.
    other = _auth_headers(client)
    assert client.get(f"/api/events/{eid}", headers=other).status_code == 404
    assert client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/restore", headers=other).status_code == 404

    # Cleanup via delete works for the owner.
    assert client.delete(f"/api/events/{eid}", headers=H).status_code == 204
    assert client.get(f"/api/events/{eid}", headers=H).status_code == 404


# --------------------------------------------------------------------------- Failure matrix
def test_all_demo_failure_scenarios(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    activities = client.get(f"/api/events/{eid}/activities", headers=demo_headers).json()
    dependencies = client.get(f"/api/events/{eid}/dependencies", headers=demo_headers).json()
    attendance = {a["name"]: a["expected_attendance"] for a in activities}
    room_caps = {r["name"]: r["available_quantity"] for r in resources if r["category"] == "rooms" and not r["is_backup"]}

    def run(names, severity, duration, backups=None):
        res = client.post(
            f"/api/events/{eid}/simulations", headers=demo_headers,
            json={
                "scenario_name": "Audit " + "+".join(names), "target_resource_ids": [_resource_by_name(resources, n)["id"] for n in names],
                "severity": severity, "duration_minutes": duration, "activated_backup_ids": backups or [],
            },
        )
        assert res.status_code == 201, res.text
        result = res.json()["results"]
        assert _verify_revised_schedule(result, resources, activities, dependencies) == []
        return res.json()

    def check_room_targets(result):
        schedule = result["schedule"]
        for change in schedule["changes"]:
            if change["change_type"] in ("relocate", "reschedule"):
                room = change["revised"]["room"]
                assert room in room_caps, f"{change['name']} moved into unconfigured room {room}"
                assert room_caps[room] >= attendance[change["name"]]
        return schedule

    def states(result):
        return ({s["name"]: s for s in result["resource_states"]}, {s["name"]: s for s in result["activity_states"]})

    # 1. Internet failure.
    sim = run(["Internet connection"], 1.0, 90)
    res_s, act_s = states(sim["results"])
    assert res_s["Internet connection"]["state"] == "failed"
    assert res_s["Registration computers"]["state"] == "failed"
    assert res_s["Main electricity supply"]["state"] == "operational"
    for name in ("Coding Hackathon", "Robotics Challenge", "Tech Talks: Cloud Native", "Esports Showcase"):
        assert act_s[name]["state"] != "operational"
    for name in ("Inauguration Ceremony", "Keynote: Future of AI", "Lunch and Networking", "Startup Pitch Finals", "Cultural Night"):
        assert act_s[name]["state"] == "operational"
    assert any("Activate backup: Backup 4G internet link" in r["action"] for r in sim["results"]["recovery_plan"])
    assert any(r["category"] == "backup" and r["backup_id"] == _resource_by_name(resources, "Backup 4G internet link")["id"] for r in sim["results"]["recovery_plan"])
    check_room_targets(sim["results"])
    # Recovery with the 4G link: no failed activities remain from the outage.
    rec = client.post(f"/api/events/{eid}/simulations/{sim['id']}/recover", headers=demo_headers, json={"activated_backup_ids": [_resource_by_name(resources, "Backup 4G internet link")["id"]]})
    assert rec.status_code == 201
    rec_res, rec_act = states(rec.json()["results"])
    assert rec_res["Internet connection"]["state"] == "failed"
    assert rec_res["Backup 4G internet link"]["backup_active"] is True
    assert rec.json()["results"]["overall_state"] in ("recovery", "warning")
    assert rec.json()["results"]["impact_score"] < sim["results"]["impact_score"]
    assert rec.json()["results"]["resilience_after"] > sim["results"]["resilience_after"]
    # The 4G link only partly covers demand, so at least one activity must improve but not all are restored.
    assert all(v["state"] != "operational" for v in rec_res.values() if v["name"] == "Internet connection")
    improved = [name for name, st in rec_act.items() if act_s[name]["state"] == "failed" and st["state"] != "failed"]
    assert improved, rec_act

    # 2. Electricity failure.
    sim = run(["Main electricity supply"], 1.0, 120)
    res_s, act_s = states(sim["results"])
    for name in ("Main electricity supply", "Stage lighting", "Sound system", "Projector", "Registration computers"):
        assert res_s[name]["state"] == "failed"
    assert res_s["Main Auditorium"]["state"] == "operational"
    assert res_s["Backup generator"]["state"] == "operational" and res_s["Backup generator"]["backup_active"] is False
    assert res_s["Backup 4G internet link"]["backup_active"] is False
    assert res_s["Backup water tanker"]["backup_active"] is False
    assert act_s["Inauguration Ceremony"]["state"] == "failed"
    assert act_s["Lunch and Networking"]["state"] == "operational"
    assert sim["results"]["overall_state"] == "failure"
    assert any("Activate backup: Backup generator" in r["action"] for r in sim["results"]["recovery_plan"])
    check_room_targets(sim["results"])
    rec = client.post(f"/api/events/{eid}/simulations/{sim['id']}/recover", headers=demo_headers, json={"activated_backup_ids": [_resource_by_name(resources, "Backup generator")["id"]]})
    assert rec.status_code == 201
    rec_out = rec.json()["results"]
    rec_res, _ = states(rec_out)
    assert rec_res["Main electricity supply"]["state"] == "failed"
    assert rec_out["impact_score"] < sim["results"]["impact_score"]
    assert rec_out["resilience_after"] > sim["results"]["resilience_after"]
    assert rec_out["schedule"]["counts"]["reschedule"] == 0 and rec_out["schedule"]["counts"]["unresolved"] == 0

    # 3. Room unavailable (Main Auditorium): all 5 sessions affected, no invalid room is invented.
    sim = run(["Main Auditorium"], 1.0, 240)
    res_s, act_s = states(sim["results"])
    assert res_s["Main Auditorium"]["state"] == "failed"
    for name in ("Inauguration Ceremony", "Keynote: Future of AI", "Esports Showcase", "Startup Pitch Finals", "Cultural Night"):
        assert act_s[name]["state"] == "failed"
    for name in ("Coding Hackathon", "Robotics Challenge", "Tech Talks: Cloud Native", "Lunch and Networking"):
        assert act_s[name]["state"] == "operational"
    schedule = check_room_targets(sim["results"])
    assert schedule["counts"]["unresolved"] == 5
    assert all(c["change_type"] != "relocate" for c in schedule["changes"])
    assert not any("Food Court" in r["action"] for r in sim["results"]["recovery_plan"])
    assert any("Escalate" in r["action"] for r in sim["results"]["recovery_plan"])
    assert any(r["category"] == "rooms" for r in sim["results"]["recovery_plan"])

    # 3b. Room unavailable (Workshop Lab): smaller session relocates to a verified room that fits.
    sim = run(["Workshop Lab"], 1.0, 120)
    schedule = check_room_targets(sim["results"])
    rob = next(c for c in schedule["changes"] if c["name"] == "Robotics Challenge")
    assert rob["change_type"] in ("relocate", "reschedule")
    assert rob["revised"]["room"] != "Workshop Lab"
    res_s, act_s = states(sim["results"])
    assert act_s["Robotics Challenge"]["state"] == "failed"  # still disrupted, but relocation is feasible
    assert act_s["Inauguration Ceremony"]["state"] == "operational"

    # 4. Food shortage: only food-dependent Lunch is affected; only food gap is suggested.
    sim = run(["Food counters"], 0.8, 120)
    res_s, act_s = states(sim["results"])
    assert res_s["Food counters"]["state"] in ("failed", "degraded")
    assert act_s["Lunch and Networking"]["state"] != "operational"
    for name in ("Inauguration Ceremony", "Coding Hackathon", "Keynote: Future of AI", "Robotics Challenge", "Tech Talks: Cloud Native", "Esports Showcase", "Startup Pitch Finals", "Cultural Night"):
        assert act_s[name]["state"] == "operational"
    gap_actions = [r for r in sim["results"]["recovery_plan"] if r["category"] == "resource_gap"]
    assert gap_actions and all("Food counters" in r["action"] for r in gap_actions)
    assert any(r["category"] == "food" for r in sim["results"]["recovery_plan"])
    check_room_targets(sim["results"])

    # 5. Equipment failure (Sound system): sessions needing sound are affected, others are not.
    sim = run(["Sound system"], 1.0, 120)
    res_s, act_s = states(sim["results"])
    assert res_s["Sound system"]["state"] == "failed"
    assert res_s["Main Auditorium"]["state"] == "operational"
    for name in ("Inauguration Ceremony", "Keynote: Future of AI", "Startup Pitch Finals", "Cultural Night"):
        assert act_s[name]["state"] == "failed"
    for name in ("Coding Hackathon", "Robotics Challenge", "Tech Talks: Cloud Native", "Esports Showcase", "Lunch and Networking"):
        assert act_s[name]["state"] == "operational"
    assert any(r["category"] == "equipment" for r in sim["results"]["recovery_plan"])
    check_room_targets(sim["results"])

    # 6. Staff shortage: resource state reflects the shortage, no fake activity cascade.
    sim = run(["Technical staff"], 0.7, 240)
    res_s, act_s = states(sim["results"])
    assert res_s["Technical staff"]["state"] == "failed"
    assert all(v["state"] == "operational" for v in act_s.values())
    assert any(r["category"] == "staff" for r in sim["results"]["recovery_plan"])
    assert not any(r["category"] == "resource_gap" for r in sim["results"]["recovery_plan"])

    # 7. Combined failure: all three backups recommended and together restore most of the event.
    targets = ["Main electricity supply", "Internet connection", "Main water supply"]
    sim = run(targets, 1.0, 120)
    res_s, act_s = states(sim["results"])
    for name in targets + ["Stage lighting", "Sound system", "Projector", "Registration computers"]:
        assert res_s[name]["state"] == "failed"
    assert all(v["state"] != "operational" for v in act_s.values())
    backup_ids = [r["backup_id"] for r in sim["results"]["recovery_plan"] if r["category"] == "backup" and r.get("backup_id")]
    assert set(backup_ids) == {
        _resource_by_name(resources, "Backup generator")["id"],
        _resource_by_name(resources, "Backup 4G internet link")["id"],
        _resource_by_name(resources, "Backup water tanker")["id"],
    }
    check_room_targets(sim["results"])
    rec = client.post(f"/api/events/{eid}/simulations/{sim['id']}/recover", headers=demo_headers, json={"activated_backup_ids": backup_ids})
    assert rec.status_code == 201, rec.text
    rec_out = rec.json()["results"]
    rec_res, _ = states(rec_out)
    assert all(rec_res[name]["state"] == "failed" for name in targets)  # primaries are still damaged
    assert all(rec_res[b]["backup_active"] is True for b in ("Backup generator", "Backup 4G internet link", "Backup water tanker"))
    assert rec_out["impact_score"] < sim["results"]["impact_score"]
    assert rec_out["resilience_after"] > sim["results"]["resilience_after"]
    assert rec_out["resilience_after"] > sim["results"]["resilience_before"] - 25
    assert _verify_revised_schedule(rec_out, resources, activities, dependencies) == []
    # A plan built from a recovery run still compares the unmitigated outcome against the recovered one.
    plan = client.post(
        f"/api/events/{eid}/recovery-plans", headers=demo_headers,
        json={"simulation_id": rec.json()["id"], "name": "Audit combined plan", "activated_backup_ids": backup_ids},
    )
    assert plan.status_code == 201, plan.text
    plan_body = plan.json()
    unmitigated = sim["results"]["resilience"]["without_backups"]["overall"]
    assert abs(plan_body["resilience_before"] - unmitigated) < 0.01
    assert abs(plan_body["resilience_after"] - rec_out["resilience_after"]) < 0.2
    assert plan_body["resilience_after"] > plan_body["resilience_before"]


# --------------------------------------------------------------------------- Scheduler constraint
def test_scheduler_respects_personnel_limit_and_precedence(client):
    H = _auth_headers(client)
    eid = client.post(
        "/api/events", headers=H,
        json={"name": "Constraint Check 2026", "event_date": "2026-12-21", "start_time": "09:00", "end_time": "17:00", "expected_participants": 100, "venue_capacity": 200, "venue_name": "Room A", "starter_template": False},
    ).json()["id"]

    def make_res(**payload):
        return client.post(f"/api/events/{eid}/resources", headers=H, json=payload).json()

    room_a = make_res(name="Room A", category="rooms", unit="seat", available_quantity=100, required_quantity=100, allocated_quantity=100, priority="critical")
    room_b = make_res(name="Room B", category="rooms", unit="seat", available_quantity=100, required_quantity=100, allocated_quantity=100, priority="high")
    staff = make_res(name="Crew", category="staff", unit="person", available_quantity=1, required_quantity=1, allocated_quantity=1, priority="high")

    def make_act(**payload):
        return client.post(f"/api/events/{eid}/activities", headers=H, json=payload).json()

    x = make_act(name="Session X", room="Room A", start_time="10:00", end_time="11:00", priority="critical", expected_attendance=50)
    y = make_act(name="Session Y", room="Room B", start_time="10:00", end_time="11:00", priority="high", expected_attendance=50)
    for act in (x, y):
        assert client.post(
            f"/api/events/{eid}/dependencies", headers=H,
            json={"source_type": "resource", "source_id": staff["id"], "target_type": "activity", "target_id": act["id"], "dependency_type": "requires"},
        ).status_code == 201

    baseline = client.get(f"/api/events/{eid}/schedule", headers=H).json()
    assert any(c["type"] == "personnel_conflict" for c in baseline["original_conflicts"])

    resources = client.get(f"/api/events/{eid}/resources", headers=H).json()
    activities = client.get(f"/api/events/{eid}/activities", headers=H).json()
    dependencies = client.get(f"/api/events/{eid}/dependencies", headers=H).json()
    run = client.post(
        f"/api/events/{eid}/simulations", headers=H,
        json={"scenario_name": "Room A closed", "target_resource_ids": [room_a["id"]], "severity": 1.0, "duration_minutes": 120, "activated_backup_ids": []},
    )
    assert run.status_code == 201, run.text
    result = run.json()["results"]
    assert _verify_revised_schedule(result, resources, activities, dependencies) == []
    changes = {c["name"]: c for c in result["schedule"]["changes"]}
    assert changes["Session X"]["change_type"] == "reschedule"
    assert changes["Session X"]["revised"]["start_time"] >= "11:00"  # cannot overlap Session Y with one crew member
    assert result["schedule"]["revised_conflicts"] == []

    # Precedence: add Z after X; when X is delayed, Z must follow it even though Z has no failed resource.
    z = make_act(name="Session Z", room="Room B", start_time="11:00", end_time="12:00", priority="medium", expected_attendance=50)
    assert client.post(
        f"/api/events/{eid}/dependencies", headers=H,
        json={"source_type": "activity", "source_id": x["id"], "target_type": "activity", "target_id": z["id"], "dependency_type": "precedes"},
    ).status_code == 201
    run2 = client.post(
        f"/api/events/{eid}/simulations", headers=H,
        json={"scenario_name": "Room A closed again", "target_resource_ids": [room_a["id"]], "severity": 1.0, "duration_minutes": 120, "activated_backup_ids": []},
    )
    result2 = run2.json()["results"]
    changes2 = {c["name"]: c for c in result2["schedule"]["changes"]}
    assert changes2["Session Z"]["change_type"] == "reschedule"
    assert changes2["Session Z"]["revised"]["start_time"] >= changes2["Session X"]["revised"]["end_time"]
    activities = client.get(f"/api/events/{eid}/activities", headers=H).json()
    dependencies = client.get(f"/api/events/{eid}/dependencies", headers=H).json()
    assert _verify_revised_schedule(result2, resources, activities, dependencies) == []


def test_apply_rejects_plan_that_would_double_book(client):
    """If unresolved sessions would clash with moved ones, apply must refuse and change nothing."""
    H = _auth_headers(client)
    eid = client.post(
        "/api/events", headers=H,
        json={"name": "Apply Guard 2026", "event_date": "2026-12-22", "start_time": "09:00", "end_time": "17:00", "expected_participants": 80, "venue_capacity": 100, "venue_name": "Room A", "starter_template": False},
    ).json()["id"]

    def make_res(**payload):
        return client.post(f"/api/events/{eid}/resources", headers=H, json=payload).json()

    room = make_res(name="Room A", category="rooms", unit="seat", available_quantity=100, required_quantity=100, allocated_quantity=100, priority="critical")
    power = make_res(name="Power", category="electricity", unit="kW", available_quantity=50, required_quantity=50, allocated_quantity=50, priority="critical")
    av = make_res(name="AV kit", category="equipment", unit="unit", available_quantity=1, required_quantity=1, allocated_quantity=1, priority="high")

    def make_act(**payload):
        return client.post(f"/api/events/{eid}/activities", headers=H, json=payload).json()

    opening = make_act(name="Opening", room="Room A", start_time="09:00", end_time="10:00", priority="critical", expected_attendance=50)
    workshop = make_act(name="Workshop", room="Room A", start_time="10:00", end_time="11:00", priority="high", expected_attendance=50)
    for resource, activity in ((power, opening), (av, workshop)):
        assert client.post(
            f"/api/events/{eid}/dependencies", headers=H,
            json={"source_type": "resource", "source_id": resource["id"], "target_type": "activity", "target_id": activity["id"], "dependency_type": "requires"},
        ).status_code == 201

    sim = client.post(
        f"/api/events/{eid}/simulations", headers=H,
        json={"scenario_name": "Both fail", "target_resource_ids": [power["id"], av["id"]], "severity": 1.0, "duration_minutes": 90, "activated_backup_ids": []},
    ).json()
    changes = {c["name"]: c for c in sim["results"]["schedule"]["changes"]}
    assert changes["Opening"]["change_type"] == "reschedule"
    assert changes["Opening"]["revised"]["start_time"] == "09:30"
    assert changes["Workshop"]["change_type"] == "unresolved"

    plan = client.post(
        f"/api/events/{eid}/recovery-plans", headers=H,
        json={"simulation_id": sim["id"], "name": "Partial plan", "activated_backup_ids": []},
    ).json()
    rejected = client.post(f"/api/events/{eid}/recovery-plans/{plan['id']}/apply", headers=H)
    assert rejected.status_code == 422, rejected.text
    assert "conflict" in rejected.json()["detail"].lower()
    # Nothing changed in the database.
    after = {a["name"]: a for a in client.get(f"/api/events/{eid}/activities", headers=H).json()}
    assert after["Opening"]["start_time"] == "09:00" and after["Opening"]["end_time"] == "10:00"
    assert after["Workshop"]["start_time"] == "10:00"
    plans = client.get(f"/api/events/{eid}/recovery-plans", headers=H).json()
    assert next(p for p in plans if p["id"] == plan["id"])["status"] == "draft"
