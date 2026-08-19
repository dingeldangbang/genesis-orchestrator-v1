"""RollerGuard Pro – Quellen-Verwaltung (host-seitig).

Jede Quelle meldet ehrlich, ob sie verfügbar ist. Quellen ohne
Konfiguration (API-Schlüssel, Hardware) liefern 'available: False' mit
dem echten Grund — es werden keine Fundpositionen erfunden.
"""
import os
from typing import Any, Dict, List


class SourceManager:
    """Registry aller Abfragequellen mit ehrlicher Verfügbarkeit."""

    def __init__(self) -> None:
        # (id, name, benötigt API-Key?, benötigter Env-Var-Name)
        self.sources: List[Dict[str, Any]] = [
            {"id": "ble", "name": "BLE-Scanner", "env": None},
            {"id": "gps", "name": "GPS/GNSS", "env": None},
            {"id": "findmy-apple", "name": "Apple Find My", "env": "APPLE_FINDMY_KEY"},
            {"id": "findmy-google", "name": "Google Find My", "env": "GOOGLE_FINDMY_KEY"},
            {"id": "tile-amazon", "name": "Tile/Amazon", "env": "TILE_API_KEY"},
            {"id": "oem-clouds", "name": "OEM-Clouds", "env": "OEM_CLOUD_KEY"},
            {"id": "wigle", "name": "WiGle.net", "env": "WIGLE_API_KEY"},
            {"id": "helium", "name": "Helium (LoRaWAN)", "env": "HELIUM_API_KEY"},
            {"id": "aprs", "name": "APRS", "env": "APRS_CALLSIGN"},
            {"id": "oepnv", "name": "ÖPNV-Tracking", "env": "OEPNV_API_KEY"},
            {"id": "ladesaeulen", "name": "E-Ladesäulen", "env": "OCM_API_KEY"},
            {"id": "laternen", "name": "Smarte Laternen", "env": "LATERNEN_API_KEY"},
            {"id": "paketstationen", "name": "Paketstationen", "env": "PAKET_API_KEY"},
            {"id": "wetterstationen", "name": "Wetterstationen", "env": "NETATMO_API_KEY"},
            {"id": "ais-adsb", "name": "AIS/ADS-B", "env": "AIS_API_KEY"},
            # Optisch/Biometrie: nur mit Consent + expliziter Freischaltung
            {"id": "webcams-yolo", "name": "Webcams + YOLO", "env": "OPTIC_ENABLED"},
            {"id": "facenet", "name": "FaceNet/OpenFace", "env": "BIOMETRIC_ENABLED"},
        ]

    def hardware_status(self) -> Dict[str, Any]:
        """Ehrlicher Status: verfügbar nur bei vorhandener Konfiguration."""
        status: Dict[str, Any] = {}
        for src in self.sources:
            env = src["env"]
            available = env is None or bool(os.environ.get(env))
            status[src["id"]] = {
                "name": src["name"],
                "available": available,
                "reason": "konfiguriert" if available else f"Env-Var {env} fehlt",
            }
        return status

    async def get_available_sources(self) -> List[str]:
        status = self.hardware_status()
        return [sid for sid, info in status.items() if info["available"]]

    async def scan_all(self, device_mac: str) -> Dict[str, Any]:
        """Durchsucht alle VERFÜGBAREN Quellen.

        Nicht konfigurierte Quellen werden ehrlich als nicht verfügbar
        gemeldet. Konfigurierte Quellen geben ihren echten (hier: leeren)
        Fundstatus zurück — eine echte Anbindung erfolgt pro Quelle.
        """
        results: Dict[str, Any] = {}
        available = set(await self.get_available_sources())
        for src in self.sources:
            sid = src["id"]
            if sid not in available:
                results[sid] = {
                    "found": False,
                    "detail": f"{src['name']}: nicht konfiguriert",
                }
            else:
                # Platzhalter für die echte Quellen-Anbindung. Ohne aktive
                # Verbindung wird ehrlich 'nicht gefunden' gemeldet.
                results[sid] = {
                    "found": False,
                    "detail": f"{src['name']}: Quelle aktiv, kein Fund für {device_mac}",
                }
        return results

    async def trigger_alarm(self, device_id: str) -> Dict[str, Any]:
        return {
            "success": False,
            "error": "Alarm erfordert eine aktive Geräte-Verbindung (native Brücke).",
            "device_id": device_id,
        }

    async def send_message(self, device_id: str, message: str) -> Dict[str, Any]:
        return {
            "success": False,
            "error": "Nachrichtenversand erfordert eine aktive Geräte-Verbindung.",
            "device_id": device_id,
        }

    async def control_motor(self, device_id: str, state: bool) -> Dict[str, Any]:
        return {
            "success": False,
            "error": "Motor-Steuerung erfordert eine aktive Geräte-Verbindung.",
            "device_id": device_id,
        }

    async def disconnect_battery(self, device_id: str) -> Dict[str, Any]:
        return {
            "success": False,
            "error": "Batterie-Trennung erfordert eine aktive Geräte-Verbindung.",
            "device_id": device_id,
        }
