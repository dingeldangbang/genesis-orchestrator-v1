"""Universal-Agent: Suche, Best-Result-Auswahl, Aktionen, Kommandos."""
from __future__ import annotations

import pytest

from agents.universal_agent import UniversalAgent
from services.knowledge_base import KnowledgeBase


@pytest.fixture()
def agent(tmp_path) -> UniversalAgent:
    fresh = UniversalAgent()
    # Isolierte Knowledge-DB pro Test (sonst leaken Einträge aus test_api.py).
    fresh.knowledge_base = KnowledgeBase(db_path=str(tmp_path / "kb.db"))
    return fresh


async def test_comprehensive_search_ohne_quellen_findet_nichts(agent: UniversalAgent) -> None:
    result = await agent.comprehensive_search("AA:BB:CC:DD:EE:FF")
    assert result["found"] is False
    assert result["best_location"] is None
    assert "ble" in result["all_sources"]
    assert result["all_sources"]["findmy-apple"]["found"] is False
    assert result["sources_checked"]
    assert result["timestamp"]


async def test_best_result_waehlt_genauere_quelle(agent: UniversalAgent) -> None:
    """Genauigkeits-/Gewichts-Auswahl: BLE (2 m) schlägt WiFi (20 m)."""
    results = {
        "wifi-probe": {"found": True, "lat": 52.5, "lng": 13.4},
        "ble": {"found": True, "lat": 52.51, "lng": 13.41},
        "gps": {"found": False},
    }
    best = agent._select_best_result(results)
    assert best is not None
    assert best["source"] == "ble"
    assert best["accuracy"] == 2


async def test_best_result_beruecksichtigt_gewicht(agent: UniversalAgent) -> None:
    """Score = Genauigkeit / Gewicht — schlechte Quellen verlieren an Einfluss."""
    # BLE entwerten (10 Misserfolge → Gewicht 0.5):
    for _ in range(10):
        agent.learning_engine.record("ble", success=False)
    results = {
        "wifi-probe": {"found": True},  # Genauigkeit 20 m, Gewicht 1.0 → Score 20
        "ble": {"found": True},         # Genauigkeit 2 m,  Gewicht 0.5 → Score 4
    }
    best = agent._select_best_result(results)
    assert best["source"] == "ble"

    # WiFi-Quelle als zuverlässig lernen (Gewicht 2.0 → Score 10): bleibt hinter BLE.
    for _ in range(10):
        agent.learning_engine.record("wifi-probe", success=True)
    best = agent._select_best_result(results)
    assert best["source"] == "ble"

    # Sehr genaue Magnetfeld-Quelle (0.5 m, Score 0.5) schlägt beide.
    results["magnetisch"] = {"found": True}
    best = agent._select_best_result(results)
    assert best["source"] == "magnetisch"


async def test_execute_action_unbekannter_typ(agent: UniversalAgent) -> None:
    class Unknown:
        type = "self_destruct"
        device_id = "tok-1"

    result = await agent.execute_action(Unknown())
    assert result == {"success": False, "error": "Unknown action"}


async def test_process_command_echo(agent: UniversalAgent) -> None:
    result = await agent.process_command("status?")
    assert result == {"received": "status?", "status": "ok"}


async def test_whitelist_roundtrip_ueber_agent(agent: UniversalAgent) -> None:
    assert agent.get_whitelist() == []
    result = agent.update_whitelist(
        [
            {
                "id": "tok-1",
                "short_name": "Alpha",
                "mac": "AA:BB:CC:DD:EE:FF",
                "active": True,
                "push_enabled": True,
            }
        ]
    )
    assert result == {"updated": 1}
    whitelist = agent.get_whitelist()
    assert len(whitelist) == 1
    assert whitelist[0]["id"] == "tok-1"
    assert whitelist[0]["short_name"] == "Alpha"
    assert whitelist[0]["mac"] == "AA:BB:CC:DD:EE:FF"
    assert whitelist[0]["active"] is True


async def test_log_und_get_logs(agent: UniversalAgent) -> None:
    agent.knowledge_base.add_log("2026-08-27T12:00:00", "info", "Test-Eintrag", "tok-1")
    logs = agent.get_logs(10)
    assert any(entry["message"] == "Test-Eintrag" for entry in logs)
    # Neueste zuerst
    assert logs[0]["message"] == "Test-Eintrag"


async def test_comprehensive_search_forwards_context(agent: UniversalAgent) -> None:
    class StubSourceManager:
        async def scan_all(self, device_mac, context=None):
            assert device_mac == "AA:BB"
            assert context == {"lat": 53.1, "lng": 8.2}
            return {"ble": {"found": False}}
    agent.source_manager = StubSourceManager()
    await agent.comprehensive_search("AA:BB", {"lat": 53.1, "lng": 8.2})


async def test_best_result_prefers_reported_accuracy(agent: UniversalAgent) -> None:
    results = {
        "wigle": {"found": True, "accuracyM": 80},
        "ble": {"found": True, "accuracyM": 1},
    }
    best = agent._select_best_result(results)
    assert best is not None and best["source"] == "ble" and best["accuracy"] == 1
