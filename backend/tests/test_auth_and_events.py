"""Auth, event CRUD and security checks."""
from __future__ import annotations

import uuid


def _register(client, name="Test User"):
    email = f"{uuid.uuid4().hex[:10]}@example.com"
    return client.post(
        "/api/auth/register",
        json={"name": name, "email": email, "organisation": "QA", "password": "strongpass123"},
    )


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_register_login_me_and_no_password_leak(client):
    email = f"{uuid.uuid4().hex[:10]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"name": "Asha QA", "email": email, "organisation": "QA Team", "password": "strongpass123"},
    )
    assert reg.status_code == 201
    body = reg.json()
    assert body["token_type"] == "bearer"
    assert "password" not in str(body).lower() or "password_hash" not in body["user"]
    assert body["user"]["email"] == email

    login = client.post("/api/auth/login", json={"email": email, "password": "strongpass123"})
    assert login.status_code == 200
    token = login.json()["access_token"]
    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["name"] == "Asha QA"

    bad = client.post("/api/auth/login", json={"email": email, "password": "wrong-password"})
    assert bad.status_code == 401


def test_duplicate_email_and_weak_password_rejected(client):
    email = f"{uuid.uuid4().hex[:10]}@example.com"
    payload = {"name": "Dup User", "email": email, "organisation": "", "password": "strongpass123"}
    assert client.post("/api/auth/register", json=payload).status_code == 201
    assert client.post("/api/auth/register", json=payload).status_code == 409
    short = {"name": "Short", "email": f"x{uuid.uuid4().hex[:8]}@example.com", "password": "123"}
    assert client.post("/api/auth/register", json=short).status_code == 422


def test_demo_login_and_demo_event(client):
    demo = client.post("/api/auth/demo")
    assert demo.status_code == 200
    assert demo.json()["user"]["is_demo"] is True
    headers = {"Authorization": f"Bearer {demo.json()['access_token']}"}
    events = client.get("/api/events", headers=headers).json()
    techfest = next(e for e in events if e["name"] == "TECHFEST 2027")
    assert techfest["expected_participants"] == 1000
    assert techfest["resource_count"] >= 15
    assert techfest["activity_count"] == 9
    assert techfest["resilience_score"] is not None


def test_protected_routes_require_token(client):
    assert client.get("/api/events").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.get("/api/events/1/gaps", headers={"Authorization": "Bearer not-a-real-token"}).status_code == 401


def test_event_crud_with_starter_template(client):
    reg = _register(client)
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    payload = {
        "name": "Robotics Meetup 2027",
        "category": "Workshop",
        "description": "Fictional test event",
        "event_date": "2027-03-15",
        "start_time": "09:00",
        "end_time": "17:00",
        "expected_participants": 200,
        "venue_name": "Test Hall",
        "venue_capacity": 250,
        "rooms_count": 1,
        "organiser_name": "Asha",
        "organiser_email": "asha@example.com",
        "organiser_phone": "+00-0000",
        "starter_template": True,
    }
    created = client.post("/api/events", headers=headers, json=payload)
    assert created.status_code == 201, created.text
    event = created.json()
    assert event["resource_count"] >= 9
    assert event["activity_count"] == 5
    assert event["resilience_score"] is not None

    fetched = client.get(f"/api/events/{event['id']}", headers=headers)
    assert fetched.status_code == 200

    updated = client.patch(f"/api/events/{event['id']}", headers=headers, json={"expected_participants": 300})
    assert updated.status_code == 200
    assert updated.json()["expected_participants"] == 300

    bad_times = client.patch(f"/api/events/{event['id']}", headers=headers, json={"end_time": "08:00"})
    assert bad_times.status_code == 422

    # Another user cannot read or delete the event.
    other = _register(client, "Other User")
    other_headers = {"Authorization": f"Bearer {other.json()['access_token']}"}
    assert client.get(f"/api/events/{event['id']}", headers=other_headers).status_code == 404
    assert client.delete(f"/api/events/{event['id']}", headers=other_headers).status_code == 404

    deleted = client.delete(f"/api/events/{event['id']}", headers=headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/events/{event['id']}", headers=headers).status_code == 404
