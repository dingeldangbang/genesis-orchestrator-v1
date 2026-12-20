"""Source registry; BLE results are read only from persisted MQTT sightings."""
from __future__ import annotations
import os
import sqlite3
from typing import Any, Dict, List, Optional

from services.provider_adapters import ProviderAdapters

class SourceManager:
    def __init__(self, db_path: Optional[str] = None, adapters: Optional[ProviderAdapters] = None) -> None:
        self.db_path = db_path or os.environ.get("ROLLERGUARD_DB", "rollerguard.db")
        self.adapters = adapters or ProviderAdapters()
        self.sources: List[Dict[str, Any]] = [
            {"id":"ble","name":"BLE-Scanner","env":None}, {"id":"gps","name":"GPS/GNSS","env":None},
            {"id":"findmy-apple","name":"Apple Find My","env":"APPLE_FINDMY_KEY"}, {"id":"findmy-google","name":"Google Find My","env":"GOOGLE_FINDMY_KEY"},
            {"id":"tile-amazon","name":"Tile/Amazon","env":"TILE_API_KEY"}, {"id":"oem-clouds","name":"OEM-Clouds","env":"OEM_CLOUD_KEY"},
            {"id":"wigle","name":"WiGle.net","env":"WIGLE_API_KEY"}, {"id":"helium","name":"Helium (LoRaWAN)","env":"HELIUM_API_KEY"},
            {"id":"aprs","name":"APRS","env":"APRS_CALLSIGN"}, {"id":"oepnv","name":"ÖPNV-Tracking","env":"OEPNV_API_KEY"},
            {"id":"ladesaeulen","name":"E-Ladesäulen","env":"OCM_API_KEY"}, {"id":"laternen","name":"Smarte Laternen","env":"LATERNEN_API_KEY"},
            {"id":"paketstationen","name":"Paketstationen","env":"PAKET_API_KEY"}, {"id":"wetterstationen","name":"Wetterstationen","env":"NETATMO_API_KEY"},
            {"id":"ais-adsb","name":"AIS/ADS-B","env":"AIS_API_KEY"}, {"id":"webcams-yolo","name":"Webcams + YOLO","env":"OPTIC_ENABLED"}, {"id":"facenet","name":"FaceNet/OpenFace","env":"BIOMETRIC_ENABLED"},
        ]

    def _latest_ble_sighting(self, device_mac: str) -> Optional[Dict[str, Any]]:
        mac = device_mac.strip().upper()
        if not mac or not os.path.isfile(self.db_path): return None
        try:
            with sqlite3.connect(self.db_path, timeout=5) as conn:
                row = conn.execute("SELECT node_id,mac,rssi,lat,lng,ts,received_at FROM sightings WHERE UPPER(mac)=? ORDER BY received_at DESC LIMIT 1", (mac,)).fetchone()
            if not row: return None
            return {"found":True,"node_id":row[0],"mac":row[1],"rssi":row[2],"lat":row[3],"lng":row[4],"ts":row[5],"received_at":row[6],"detail":f"BLE-Sichtung über Knoten {row[0]} (RSSI {row[2]} dBm)"}
        except sqlite3.Error:
            return None

    def hardware_status(self) -> Dict[str, Any]:
        required = {
            "aprs": ("APRS_API_KEY", "APRS_CALLSIGN"),
            "findmy-apple": ("APPLE_FINDMY_URL", "APPLE_FINDMY_KEY"),
            "findmy-google": ("GOOGLE_FINDMY_URL", "GOOGLE_FINDMY_KEY"),
            "tile-amazon": ("TILE_API_URL", "TILE_API_KEY"),
            "oem-clouds": ("OEM_CLOUD_URL", "OEM_CLOUD_KEY"),
            "oepnv": ("OEPNV_API_URL", "OEPNV_API_KEY"),
            "laternen": ("LATERNEN_API_URL", "LATERNEN_API_KEY"),
            "paketstationen": ("PAKET_API_URL", "PAKET_API_KEY"),
            "ais-adsb": ("AIS_API_URL", "AIS_API_KEY"),
        }
        status: Dict[str, Any] = {}
        for src in self.sources:
            sid, env = src["id"], src["env"]
            if sid == "helium":
                available = bool(os.environ.get("HELIUM_WALLET_PUBKEY") or (os.environ.get("HELIUM_API_URL") and os.environ.get("HELIUM_API_KEY")))
                missing = "HELIUM_WALLET_PUBKEY oder HELIUM_API_URL plus HELIUM_API_KEY"
            elif sid == "webcams-yolo":
                available = os.environ.get("OPTIC_ENABLED") == "1" and bool(os.environ.get("OPTIC_API_URL")) and bool(os.environ.get("OPTIC_API_KEY"))
                missing = "OPTIC_ENABLED=1, OPTIC_API_URL und OPTIC_API_KEY"
            elif sid == "facenet":
                available = os.environ.get("BIOMETRIC_ENABLED") == "1" and bool(os.environ.get("BIOMETRIC_API_URL")) and bool(os.environ.get("BIOMETRIC_API_KEY"))
                missing = "BIOMETRIC_ENABLED=1, BIOMETRIC_API_URL und BIOMETRIC_API_KEY"
            elif sid == "ladesaeulen":
                available = bool(os.environ.get("OCM_API_KEY")); missing = "OCM_API_KEY"
            elif sid == "wetterstationen":
                available = bool(os.environ.get("NETATMO_API_KEY")); missing = "NETATMO_API_KEY"
            elif sid == "wigle":
                available = bool(os.environ.get("WIGLE_API_KEY")); missing = "WIGLE_API_KEY"
            elif sid in required:
                missing_values = [name for name in required[sid] if not os.environ.get(name)]
                available = not missing_values; missing = ", ".join(missing_values)
            else:
                available = env is None or bool(os.environ.get(env)); missing = env or ""
            status[sid] = {"name": src["name"], "available": available,
                           "reason": "konfiguriert" if available else f"Env-Var fehlt: {missing}"}
        return status
    async def get_available_sources(self) -> List[str]:
        return [sid for sid, info in self.hardware_status().items() if info["available"]]
    async def scan_all(self, device_mac: str, context: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        results: Dict[str, Any] = {}; available=set(await self.get_available_sources())
        for src in self.sources:
            sid=src["id"]
            if sid not in available: results[sid]={"found":False,"detail":f"{src['name']}: nicht konfiguriert"}
            elif sid == "ble": results[sid]=self._latest_ble_sighting(device_mac) or {"found":False,"detail":f"{src['name']}: Quelle aktiv, kein Fund für {device_mac}"}
            elif sid == "gps": results[sid]={"found":False,"detail":f"{src['name']}: Quelle aktiv, kein Fund für {device_mac}"}
            else: results[sid]=await self.adapters.query(sid,device_mac,context)
        return results
    async def trigger_alarm(self, device_id: str) -> Dict[str, Any]: return {"success":False,"error":"Alarm erfordert eine aktive Geräte-Verbindung (native Brücke).","device_id":device_id}
    async def send_message(self, device_id: str, message: str) -> Dict[str, Any]: return {"success":False,"error":"Nachrichtenversand erfordert eine aktive Geräte-Verbindung.","device_id":device_id}
    async def control_motor(self, device_id: str, state: bool) -> Dict[str, Any]: return {"success":False,"error":"Motor-Steuerung erfordert eine aktive Geräte-Verbindung.","device_id":device_id}
    async def disconnect_battery(self, device_id: str) -> Dict[str, Any]: return {"success":False,"error":"Batterie-Trennung erfordert eine aktive Geräte-Verbindung.","device_id":device_id}
