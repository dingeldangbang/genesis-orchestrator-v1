"""Quellen-Verwaltung: ehrliche Verfügbarkeit, keine simulierten Funde."""
from __future__ import annotations

import pytest
import sqlite3

from services.source_manager import SourceManager


@pytest.fixture()
def manager(tmp_path) -> SourceManager:
    return SourceManager(db_path=str(tmp_path / "rollerguard.db"))


async def test_hardware_status_meldet_alle_quellen(manager: SourceManager) -> None:
    status = manager.hardware_status()
    assert len(status) == len(manager.sources)
    for sid, info in status.items():
        assert info["name"], f"Quelle {sid} ohne Namen"
        assert isinstance(info["available"], bool)
        assert info["reason"], f"Quelle {sid} ohne Grundangabe"


async def test_hardware_quellen_ohne_env_sind_nicht_verfuegbar(manager: SourceManager) -> None:
    """Fail-honest: API-Schlüssel-Quellen melden 'nicht verfügbar' mit Env-Grund."""
    status = manager.hardware_status()
    assert status["ble"]["available"] is True  # lokale Hardware, kein Key nötig
    assert status["gps"]["available"] is True
    assert status["findmy-apple"]["available"] is False
    assert "APPLE_FINDMY_KEY" in status["findmy-apple"]["reason"]
    assert status["wigle"]["available"] is False
    assert status["helium"]["available"] is False


async def test_konfigurierte_env_var_schaltet_quelle_frei(
    manager: SourceManager, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("WIGLE_API_KEY", "test-key")
    monkeypatch.setenv("OPTIC_ENABLED", "1")
    monkeypatch.setenv("OPTIC_API_URL", "https://bridge.example/optic")
    monkeypatch.setenv("OPTIC_API_KEY", "test-key")
    status = manager.hardware_status()
    assert status["wigle"]["available"] is True
    assert status["wigle"]["reason"] == "konfiguriert"
    assert status["webcams-yolo"]["available"] is True


async def test_get_available_sources_enthaelt_nur_verfuegbare(manager: SourceManager) -> None:
    available = await manager.get_available_sources()
    assert "ble" in available
    assert "gps" in available
    assert "findmy-apple" not in available
    assert "tile-amazon" not in available


async def test_scan_all_ohne_konfiguration_findet_nichts_ehrlich(manager: SourceManager) -> None:
    """Keine Quelle darf einen Fund erfinden — found bleibt False."""
    results = await manager.scan_all("AA:BB:CC:DD:EE:FF")
    assert results, "Ergebnis darf nicht leer sein"
    for sid, data in results.items():
        assert data["found"] is False, f"Quelle {sid} hat ohne Anbindung einen Fund erfunden"
        assert data["detail"], f"Quelle {sid} ohne Begründung"


async def test_scan_all_meldet_nicht_konfigurierte_quellen_eksplizit(
    manager: SourceManager,
) -> None:
    results = await manager.scan_all("AA:BB:CC:DD:EE:FF")
    assert "nicht konfiguriert" in results["findmy-apple"]["detail"]
    assert "Quelle aktiv" in results["ble"]["detail"]


async def test_scan_reads_real_latest_mqtt_sighting(manager: SourceManager, tmp_path) -> None:
    with sqlite3.connect(manager.db_path) as conn:
        conn.execute("CREATE TABLE sightings (node_id TEXT, mac TEXT, rssi INTEGER, lat REAL, lng REAL, ts INTEGER, received_at INTEGER)")
        conn.executemany("INSERT INTO sightings VALUES (?,?,?,?,?,?,?)", [("node-old","aa:bb:cc:dd:ee:ff",-80,1,2,10,100),("node-new","AA:BB:CC:DD:EE:FF",-50,3,4,11,200)])
    result = await manager.scan_all("aa:bb:cc:dd:ee:ff")
    assert result["ble"]["found"] is True
    assert result["ble"]["node_id"] == "node-new"
    assert result["ble"]["rssi"] == -50


async def test_aktionen_ohne_gerteverbindung_fehlermeldung(manager: SourceManager) -> None:
    """Alarm/Nachricht/Motor/Batterie: ehrlicher Fehler statt Fake-Erfolg."""
    result = await manager.trigger_alarm("tok-1")
    assert result["success"] is False
    assert "aktive Geräte-Verbindung" in result["error"]

    result = await manager.send_message("tok-1", "Hallo")
    assert result["success"] is False
    assert result["device_id"] == "tok-1"

    assert (await manager.control_motor("tok-1", True))["success"] is False
    assert (await manager.disconnect_battery("tok-1"))["success"] is False
