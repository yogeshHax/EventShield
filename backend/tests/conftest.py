"""Pytest fixtures. Uses a temporary SQLite database and a test secret."""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

import pytest

TEST_DB = Path(__file__).parent / "test_eventshield.db"
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["EVENTSHIELD_DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ["EVENTSHIELD_SECRET_KEY"] = "test-secret-key-for-pytest-only-min-32-bytes-ok"
os.environ["EVENTSHIELD_SEED_DEMO"] = "true"
os.environ["EVENTSHIELD_DEMO_PASSWORD"] = "test-demo-password"
os.environ["EVENTSHIELD_ACCESS_TOKEN_EXPIRE_MINUTES"] = "60"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture(scope="session")
def demo_headers(client):
    response = client.post("/api/auth/demo")
    assert response.status_code == 200
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture(scope="session")
def demo_event(client, demo_headers):
    events = client.get("/api/events", headers=demo_headers).json()
    event = next(e for e in events if e["name"] == "TECHFEST 2027")
    return event


def pytest_sessionfinish(session, exitstatus):  # noqa: ARG001
    try:
        from app.database import engine

        engine.dispose()
        if TEST_DB.exists():
            TEST_DB.unlink()
    except Exception:
        pass
