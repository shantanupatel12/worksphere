from datetime import datetime, timezone
import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import get_service_key
from app.main import app
from app.processor import summarize_task_stream
from app.schemas import TaskAnalyticsItem


@pytest.fixture()
def client(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("ANALYTICS_SERVICE_KEY", "test-analytics-secret-key")
    get_service_key.cache_clear()
    with TestClient(app) as test_client:
        yield test_client
    get_service_key.cache_clear()


def test_health_and_readiness(client: TestClient):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "service": "worksphere-analytics"}

    ready = client.get("/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ready"
    assert ready.json()["customKeyConfigured"] is True


def test_rejects_missing_or_wrong_service_key(client: TestClient):
    payload = {"organizationId": "org-1", "tasks": []}

    missing = client.post("/api/v1/analytics/summary", json=payload)
    assert missing.status_code == 401

    wrong = client.post(
        "/api/v1/analytics/summary",
        json=payload,
        headers={"X-Service-Key": "wrong-key"},
    )
    assert wrong.status_code == 401


def test_fails_closed_in_production_when_service_key_missing(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.delenv("ANALYTICS_SERVICE_KEY", raising=False)
    monkeypatch.delenv("ANALYTICS_ENV", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    get_service_key.cache_clear()

    with TestClient(app) as prod_client:
        ready = prod_client.get("/ready")
        assert ready.status_code == 503
        assert ready.json()["status"] == "not_ready"

        res = prod_client.post(
            "/api/v1/analytics/summary",
            json={"organizationId": "org-1", "tasks": []},
            headers={"X-Service-Key": "worksphere-local-dev-analytics-key"},
        )
        assert res.status_code == 503

    get_service_key.cache_clear()


def test_allows_local_dev_fallback_only_when_explicitly_configured(
    monkeypatch: pytest.MonkeyPatch,
):
    monkeypatch.delenv("ANALYTICS_SERVICE_KEY", raising=False)
    monkeypatch.setenv("ANALYTICS_ENV", "development")
    get_service_key.cache_clear()

    with TestClient(app) as dev_client:
        ready = dev_client.get("/ready")
        assert ready.status_code == 200
        assert ready.json()["customKeyConfigured"] is False

        ok = dev_client.post(
            "/api/v1/analytics/summary",
            json={"organizationId": "org-1", "tasks": []},
            headers={"X-Service-Key": "worksphere-local-dev-analytics-key"},
        )
        assert ok.status_code == 200

    get_service_key.cache_clear()


def test_rejects_invalid_pydantic_payload_with_422(client: TestClient):
    res = client.post(
        "/api/v1/analytics/summary",
        json={
            "organizationId": "org-1",
            "tasks": [{"id": "1", "title": "Bad", "status": "unknown_status"}],
        },
        headers={"X-Service-Key": "test-analytics-secret-key"},
    )
    assert res.status_code == 422


def test_computes_summary_overdue_workload_and_cycle_time(client: TestClient):
    res = client.post(
        "/api/v1/analytics/summary",
        headers={"X-Service-Key": "test-analytics-secret-key"},
        json={
            "organizationId": "org-alpha",
            "asOf": "2026-12-05T12:00:00Z",
            "tasks": [
                {
                    "id": "1",
                    "title": "Completed task",
                    "status": "done",
                    "priority": "high",
                    "assignedTo": "u1",
                    "dueDate": "2026-12-03T12:00:00Z",
                    "createdAt": "2026-12-01T12:00:00Z",
                    "completedAt": "2026-12-02T12:00:00Z",
                },
                {
                    "id": "2",
                    "title": "Overdue task",
                    "status": "in_progress",
                    "priority": "urgent",
                    "assignedTo": "u1",
                    "dueDate": "2026-12-04T12:00:00Z",
                },
                {
                    "id": "3",
                    "title": "Upcoming task",
                    "status": "todo",
                    "priority": "low",
                    "assignedTo": "u2",
                    "dueDate": "2026-12-10T12:00:00Z",
                },
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["totalTasks"] == 3
    assert body["overdueCount"] == 1
    assert body["completionRate"] == 33.33
    assert body["avgCycleTimeHours"] == 24.0
    assert body["healthStatus"] == "at_risk"
    assert body["workloadByAssignee"] == [
        {"assignee": "u1", "total": 2, "open": 1, "done": 1, "overdue": 1},
        {"assignee": "u2", "total": 1, "open": 1, "done": 0, "overdue": 0},
    ]


def test_streams_csv_export_and_large_generator(client: TestClient):
    csv_res = client.post(
        "/api/v1/analytics/export.csv",
        headers={"X-Service-Key": "test-analytics-secret-key"},
        json={
            "organizationId": "org-csv",
            "asOf": "2026-12-05T12:00:00Z",
            "tasks": [
                {
                    "id": "t1",
                    "title": "Late task",
                    "status": "todo",
                    "priority": "high",
                    "assignedTo": "u1",
                    "dueDate": "2026-12-01T00:00:00Z",
                }
            ],
        },
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.headers["content-type"]
    lines = csv_res.text.strip().splitlines()
    assert lines[0] == "id,title,status,priority,assignedTo,overdue"
    assert lines[1] == "t1,Late task,todo,high,u1,true"

    # Generator stream test (no full dataset list materialized)
    stream = (
        TaskAnalyticsItem(
            id=f"s-{i}",
            title=f"Stream {i}",
            status="done" if i % 2 == 0 else "todo",
            priority="medium",
            dueDate=datetime(2026, 12, 1, tzinfo=timezone.utc),
        )
        for i in range(5000)
    )
    summary = summarize_task_stream(
        "stream-org",
        stream,
        as_of=datetime(2026, 12, 5, tzinfo=timezone.utc),
    )
    assert summary.totalTasks == 5000
    assert summary.overdueCount == 2500
    assert isinstance(httpx.__version__, str)
