"""Integration tests for the simulation, recovery, comparison and report APIs."""
from __future__ import annotations


def _resource_by_name(resources, name):
    return next(r for r in resources if r["name"] == name)


def test_dependency_analysis_for_techfest(client, demo_headers, demo_event):
    eid = demo_event["id"]
    analysis = client.get(f"/api/events/{eid}/dependency-analysis", headers=demo_headers).json()
    assert analysis["counts"]["resources"] == 19
    assert analysis["counts"]["activities"] == 9
    assert analysis["counts"]["edges"] >= 30
    critical_names = [c["name"] for c in analysis["critical_resources"]]
    assert "Main electricity supply" in critical_names
    assert critical_names[0] == "Main electricity supply"
    spof_names = [s["name"] for s in analysis["single_points_of_failure"]]
    assert "Main electricity supply" in spof_names
    assert len(analysis["graph"]["nodes"]) == 28


def test_gaps_for_techfest(client, demo_headers, demo_event):
    gaps = client.get(f"/api/events/{demo_event['id']}/gaps", headers=demo_headers).json()
    shortages = {item["name"]: item for item in gaps["shortage_items"]}
    assert shortages["Main water supply"]["shortage"] == 500
    assert shortages["Food counters"]["shortage"] == 300
    assert shortages["Shuttle buses"]["shortage"] == 100
    assert shortages["First-aid kits"]["shortage"] == 10
    assert gaps["totals"]["items_with_shortage"] == 4
    assert len(gaps["backups"]) == 3


def test_electricity_failure_cascades_and_backup_recovers(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    electricity = _resource_by_name(resources, "Main electricity supply")
    generator = _resource_by_name(resources, "Backup generator")

    run = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={
            "scenario_name": "Main electricity failure",
            "target_resource_ids": [electricity["id"]],
            "severity": 1.0,
            "duration_minutes": 120,
            "activated_backup_ids": [],
        },
    )
    assert run.status_code == 201, run.text
    sim = run.json()
    result = sim["results"]

    # Target fails; downstream equipment and activities fail through the graph.
    states = {s["name"]: s for s in result["resource_states"]}
    assert states["Main electricity supply"]["state"] == "failed"
    assert states["Stage lighting"]["state"] == "failed"
    assert states["Sound system"]["state"] == "failed"
    assert states["Projector"]["state"] == "failed"
    assert states["Registration computers"]["state"] == "failed"
    assert states["Main Auditorium"]["state"] == "operational"  # not dependent on power

    act_states = {s["name"]: s for s in result["activity_states"]}
    assert act_states["Inauguration Ceremony"]["state"] == "failed"
    assert act_states["Cultural Night"]["state"] == "failed"
    assert act_states["Lunch and Networking"]["state"] == "operational"  # food and water still work
    assert result["affected_counts"]["activities"] >= 8
    assert result["impact_score"] > 50
    assert result["resilience_after"] < result["resilience_before"]
    assert result["overall_state"] == "failure"
    assert len(result["cascade"]) >= 4

    # Recovery plan recommends the standby generator.
    actions = [r["action"] for r in result["recovery_plan"]]
    assert any("Activate backup: Backup generator" in a for a in actions)
    assert any(r["status"] == "recommended" for r in result["recovery_plan"])
    for rec in result["recovery_plan"]:
        for key in ("problem", "action", "resources_required", "expected_impact", "priority", "reason"):
            assert rec[key]

    # Re-run the same scenario with the generator activated.
    recover = client.post(
        f"/api/events/{eid}/simulations/{sim['id']}/recover",
        headers=demo_headers,
        json={"activated_backup_ids": [generator["id"]]},
    )
    assert recover.status_code == 201, recover.text
    recovered = recover.json()
    r2 = recovered["results"]
    assert r2["overall_state"] == "recovery"
    assert r2["resilience_after"] > result["resilience_after"]
    assert r2["impact_score"] < result["impact_score"]
    assert r2["activated_backup_ids"] == [generator["id"]]
    r2_states = {s["name"]: s for s in r2["activity_states"]}
    assert r2_states["Inauguration Ceremony"]["state"] in ("recovery", "warning", "operational")
    assert recovered["resilience_after"] > recovered["resilience_before"] - 100  # sanity
    # The disabled primary resource is still reported as failed.
    r2_res = {s["name"]: s for s in r2["resource_states"]}
    assert r2_res["Main electricity supply"]["state"] == "failed"

    # Compare the two runs.
    comparison = client.post(
        f"/api/events/{eid}/simulations/compare",
        headers=demo_headers,
        json={"simulation_ids": [sim["id"], recovered["id"]]},
    )
    assert comparison.status_code == 200
    rows = comparison.json()["rows"]
    assert len(rows) == 2
    assert comparison.json()["lowest_impact_simulation_id"] == recovered["id"]


def test_main_hall_unavailable_escalates_without_invalid_relocation(client, demo_headers, demo_event):
    """No configured room can hold 500-800 attendees, so the engine must escalate, not invent capacity."""
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    hall = _resource_by_name(resources, "Main Auditorium")
    room_caps = {r["name"]: r["available_quantity"] for r in resources if r["category"] == "rooms" and not r["is_backup"]}
    run = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Main hall unavailable", "target_resource_ids": [hall["id"]], "severity": 1.0, "duration_minutes": 240, "activated_backup_ids": []},
    )
    assert run.status_code == 201, run.text
    result = run.json()["results"]
    schedule = result["schedule"]
    assert schedule["counts"]["relocate"] == 0
    assert schedule["counts"]["reschedule"] == 0
    assert schedule["counts"]["unresolved"] == 5
    changes = {c["name"]: c for c in schedule["changes"]}
    inaugural = changes["Inauguration Ceremony"]
    assert inaugural["change_type"] == "unresolved"
    assert inaugural["revised"]["room"] == "Main Auditorium"
    assert inaugural["reason"]
    # Any proposed relocation must target a configured room that fits the attendance.
    attendance = {c["activity_id"]: c["expected_attendance"] for c in schedule["original"]}
    for change in schedule["changes"]:
        if change["change_type"] in ("relocate", "reschedule"):
            room = change["revised"]["room"]
            assert room in room_caps
            assert room_caps[room] >= attendance[change["activity_id"]]
    # Recovery actions escalate instead of inventing a room.
    actions = [r["action"] for r in result["recovery_plan"]]
    assert not any("Food Court" in a for a in actions)
    assert any("Escalate 'Inauguration Ceremony'" in a for a in actions)
    assert len(schedule["original"]) == 9
    assert len(schedule["revised"]) == 9


def test_blocked_workshop_moves_to_verified_room(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    rooms = {r["name"]: r for r in resources if r["category"] == "rooms" and not r["is_backup"]}
    workshop = rooms["Workshop Lab"]
    activities = {a["name"]: a for a in client.get(f"/api/events/{eid}/activities", headers=demo_headers).json()}
    run = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Workshop lab closed", "target_resource_ids": [workshop["id"]], "severity": 1.0, "duration_minutes": 120, "activated_backup_ids": []},
    )
    assert run.status_code == 201, run.text
    schedule = run.json()["results"]["schedule"]
    changes = {c["name"]: c for c in schedule["changes"]}
    robotics = changes["Robotics Challenge"]
    assert robotics["change_type"] in ("relocate", "reschedule")
    new_room = robotics["revised"]["room"]
    assert new_room != "Workshop Lab"
    assert new_room in rooms
    assert rooms[new_room]["available_quantity"] >= activities["Robotics Challenge"]["expected_attendance"]
    assert schedule["counts"]["relocate"] + schedule["counts"]["reschedule"] >= 1
    assert schedule["revised_conflicts"] == []
    assert "Workshop Lab" in robotics["reason"]


def test_multi_failure_and_validation(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    power = _resource_by_name(resources, "Main electricity supply")
    internet = _resource_by_name(resources, "Internet connection")
    generator = _resource_by_name(resources, "Backup generator")

    multi = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Multi-system failure", "target_resource_ids": [power["id"], internet["id"]], "severity": 1.0, "duration_minutes": 60, "activated_backup_ids": []},
    )
    assert multi.status_code == 201, multi.text
    assert multi.json()["results"]["affected_counts"]["resources"] >= 6

    # Backups cannot be disabled as targets.
    bad = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Bad", "target_resource_ids": [generator["id"]], "severity": 1.0, "duration_minutes": 60, "activated_backup_ids": []},
    )
    assert bad.status_code == 422

    missing = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Missing", "target_resource_ids": [999999], "severity": 1.0, "duration_minutes": 60, "activated_backup_ids": []},
    )
    assert missing.status_code == 422

    bad_severity = client.post(
        f"/api/events/{eid}/simulations",
        headers=demo_headers,
        json={"scenario_name": "Too high", "target_resource_ids": [power["id"]], "severity": 5, "duration_minutes": 60, "activated_backup_ids": []},
    )
    assert bad_severity.status_code == 422


def test_simulation_history_is_deterministic_and_persisted(client, demo_headers, demo_event):
    eid = demo_event["id"]
    resources = client.get(f"/api/events/{eid}/resources", headers=demo_headers).json()
    water = _resource_by_name(resources, "Main water supply")
    payload = {"scenario_name": "Water supply disruption", "target_resource_ids": [water["id"]], "severity": 1.0, "duration_minutes": 180, "activated_backup_ids": []}
    first = client.post(f"/api/events/{eid}/simulations", headers=demo_headers, json=payload).json()
    second = client.post(f"/api/events/{eid}/simulations", headers=demo_headers, json=payload).json()
    assert first["results"]["impact_score"] == second["results"]["impact_score"]
    assert first["results"]["resource_impacts"] == second["results"]["resource_impacts"]
    assert first["id"] != second["id"]

    history = client.get(f"/api/events/{eid}/simulations", headers=demo_headers).json()
    assert len(history) >= 2
    assert any(s["id"] == first["id"] for s in history)

    fetched = client.get(f"/api/events/{eid}/simulations/{first['id']}", headers=demo_headers)
    assert fetched.status_code == 200
    assert fetched.json()["scenario_name"] == "Water supply disruption"

    # Deleting a simulation works and removes it from history.
    assert client.delete(f"/api/events/{eid}/simulations/{second['id']}", headers=demo_headers).status_code == 204
    assert client.get(f"/api/events/{eid}/simulations/{second['id']}", headers=demo_headers).status_code == 404


def test_analytics_and_report(client, demo_headers, demo_event):
    eid = demo_event["id"]
    analytics = client.get(f"/api/events/{eid}/analytics", headers=demo_headers)
    assert analytics.status_code == 200
    body = analytics.json()
    for key in ("resilience", "gaps", "dependency", "simulations", "activities", "quick_stats"):
        assert key in body
    assert body["quick_stats"]["activities"] == 9
    assert body["resilience"]["components"]["resource_readiness"]["score"] > 0

    report = client.get(f"/api/events/{eid}/report", headers=demo_headers)
    assert report.status_code == 200
    rep = report.json()
    assert rep["event"]["name"] == "TECHFEST 2027"
    assert "not certified" in rep["disclaimer"].lower() or "illustrative" in rep["disclaimer"].lower()
    assert rep["resilience"]["method"]
    assert rep["gaps"]["shortage_items"]
