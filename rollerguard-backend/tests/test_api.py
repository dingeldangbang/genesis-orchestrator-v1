"""FastAPI-Endpunkte: Health/Metrics, Hardware-Status, Whitelist, Suche, Logs."""
from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient

# Explicitly isolated unauthenticated test mode; production defaults fail closed.
os.environ.setdefault("ROLLERGUARD_AUTH_REQUIRED", "0")

from main import app


@pytest.fixture()
def client() -> TestClient:
    # Kontext-Manager löst startup aus (Agent-Loop, sofort wieder beendet).
    with TestClient(app) as test_client:
        yield test_client


def test_health_endpoint(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "rollerguard-backend"
    assert data["uptime_s"] >= 0
    assert data["version"]


def test_metrics_endpoint_liefert_prometheus_text(client: TestClient) -> None:
    response = client.get("/metrics")
    assert response.status_code == 200
    assert "text/plain" in response.headers["content-type"]
    body = response.text
    assert "rollerguard_uptime_seconds" in body
    assert "rollerguard_requests_total" in body
    assert "rollerguard_whitelist_devices" in body
    # Der Request-Zähler muss echt mitzählen:
    before = _metric_value(body, "rollerguard_requests_total")
    client.get("/health")
    after = _metric_value(client.get("/metrics").text, "rollerguard_requests_total")
    assert after >= before + 2  # /health + /metrics selbst


def _metric_value(body: str, name: str) -> float:
    for line in body.splitlines():
        if line.startswith(name + " "):
            return float(line.split(" ")[1])
    raise AssertionError(f"Metrik {name} fehlt in:\n{body}")


def test_hardware_status_endpoint(client: TestClient) -> None:
    response = client.get("/api/hardware")
    assert response.status_code == 200
    status = response.json()
    assert status["ble"]["available"] is True
    assert status["findmy-apple"]["available"] is False


def test_whitelist_crud(client: TestClient) -> None:
    # Leer starten (isolierte Test-DB aus conftest)
    assert client.get("/api/whitelist").json() == []

    response = client.post(
        "/api/whitelist",
        json=[
            {
                "id": "tok-1",
                "short_name": "Alpha",
                "mac": "AA:BB:CC:DD:EE:FF",
                "active": True,
                "push_enabled": True,
            }
        ],
    )
    assert response.status_code == 200
    assert response.json() == {"updated": 1}

    whitelist = client.get("/api/whitelist").json()
    assert len(whitelist) == 1
    assert whitelist[0]["id"] == "tok-1"
    assert whitelist[0]["mac"] == "AA:BB:CC:DD:EE:FF"


def test_search_endpoint_meldet_ehrlich_ohne_funde(client: TestClient) -> None:
    response = client.post("/api/search", json={"device_id": "AA:BB:CC:DD:EE:FF", "context": {}})
    assert response.status_code == 200
    data = response.json()
    assert data["found"] is False
    assert data["best_location"] is None
    assert data["all_sources"]["findmy-apple"]["found"] is False
    assert data["timestamp"]


def test_logs_endpoint(client: TestClient) -> None:
    response = client.get("/api/logs")
    assert response.status_code == 200
    assert isinstance(response.json(), list)


def test_action_endpoint_protokolliert(client: TestClient) -> None:
    """Aktionen ohne Geräte-Verbindung schlagen ehrlich fehl und werden geloggt."""
    response = client.post(
        "/api/action",
        json={"type": "send_message", "device_id": "tok-9", "message": "Komm zurück"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is False
    assert "Geräte-Verbindung" in data["error"]
    logs = client.get("/api/logs").json()
    assert any("send_message" in entry["message"] for entry in logs)


def test_websocket_agent_echo(client: TestClient) -> None:
    with client.websocket_connect("/ws/agent") as websocket:
        websocket.send_text("ping")
        response = websocket.receive_json()
        assert response == {"received": "ping", "status": "ok"}
