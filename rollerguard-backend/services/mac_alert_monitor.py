"""RollerGuard Pro – mac_alert_monitor.

Subscribed am privaten MQTT-Broker (Mosquitto): schreibt Sichtungen der
Mesh-/Paxcounter-Knoten in die SQLite-Datenbank und löst bei Treffern auf
Whitelist-MACs einen Alert-Topic aus.

Ehrlichkeits-Prinzip: Es werden ausschliesslich echte MQTT-Nachrichten der
Knoten verarbeitet (Topic z.B. rollerguard/sighting/#). Ohne Broker/ohne
Nachrichten entsteht kein Eintrag – nichts wird simuliert.

Payload-Format (JSON, von esp32_paxcounter_node.ino gesendet):
{
  "node_id": "knoten_a",
  "mac": "AA:BB:CC:DD:EE:FF",
  "rssi": -65,
  "lat": 53.14, "lng": 8.21,
  "ts": 1735689600
}
"""

from __future__ import annotations

import json
import sqlite3
import time
from typing import Any, Dict, Optional

try:  # paho-mqtt ist in requirements.txt enthalten
    import paho.mqtt.client as mqtt
except ImportError:  # erlaubt Import des Moduls ohne Broker-Bibliothek
    mqtt = None  # type: ignore[assignment]

DB_PATH = "rollerguard.db"
SIGHTING_TOPIC = "rollerguard/sighting/#"
ALERT_TOPIC = "rollerguard/alert"


def init_db(db_path: str = DB_PATH) -> sqlite3.Connection:
    """Legt Schema an (Sichtungen + Whitelist) und liefert Verbindung."""
    conn = sqlite3.connect(db_path)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS sightings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            node_id TEXT NOT NULL,
            mac TEXT NOT NULL,
            rssi INTEGER,
            lat REAL,
            lng REAL,
            ts INTEGER NOT NULL,
            received_at INTEGER NOT NULL
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS whitelist (
            mac TEXT PRIMARY KEY,
            short_name TEXT NOT NULL,
            alert_sound TEXT DEFAULT 'laut',
            vibration INTEGER DEFAULT 1
        )
        """
    )
    conn.commit()
    return conn


class MacAlertMonitor:
    """Schreibt echte Knoten-Sichtungen in SQLite, Alerts bei Whitelist-Treffern."""

    def __init__(self, db_path: str = DB_PATH, broker_host: str = "localhost",
                 broker_port: int = 1883) -> None:
        self.conn = init_db(db_path)
        self.broker_host = broker_host
        self.broker_port = broker_port
        self.client: Optional[Any] = None

    def whitelist_macs(self) -> set:
        rows = self.conn.execute("SELECT mac FROM whitelist").fetchall()
        return {str(r[0]).upper() for r in rows}

    def store_sighting(self, payload: Dict[str, Any]) -> bool:
        """Validiert und speichert eine Sichtung; liefert True bei Whitelist-Alert."""
        mac = str(payload.get("mac", "")).upper().strip()
        node_id = str(payload.get("node_id", "unbekannt"))
        if not mac:
            return False
        rssi = payload.get("rssi")
        lat = payload.get("lat")
        lng = payload.get("lng")
        ts = int(payload.get("ts", time.time()))
        self.conn.execute(
            "INSERT INTO sightings (node_id, mac, rssi, lat, lng, ts, received_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (node_id, mac, rssi, lat, lng, ts, int(time.time())),
        )
        self.conn.commit()
        return mac in self.whitelist_macs()

    def _on_message(self, _client: Any, _userdata: Any, msg: Any) -> None:
        try:
            payload = json.loads(msg.payload.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return  # unlesbare Payload ehrlich verwerfen
        is_alert = self.store_sighting(payload)
        if is_alert and self.client is not None:
            device = self.conn.execute(
                "SELECT short_name, alert_sound, vibration FROM whitelist WHERE mac = ?",
                (str(payload.get("mac", "")).upper(),),
            ).fetchone()
            self.client.publish(
                ALERT_TOPIC,
                json.dumps({
                    "mac": payload.get("mac"),
                    "short_name": device[0] if device else "Gerät",
                    "alert_sound": device[1] if device else "laut",
                    "vibration": bool(device[2]) if device else True,
                    "node_id": payload.get("node_id"),
                    "rssi": payload.get("rssi"),
                    "lat": payload.get("lat"),
                    "lng": payload.get("lng"),
                }),
            )

    def start(self) -> None:
        """Verbindet zum Broker; ohne paho/Broker: ehrlicher Fehler."""
        if mqtt is None:
            raise RuntimeError("paho-mqtt nicht installiert – pip install paho-mqtt")
        self.client = mqtt.Client(client_id="rollerguard_mac_alert_monitor")
        self.client.on_message = self._on_message
        self.client.connect(self.broker_host, self.broker_port, keepalive=60)
        self.client.subscribe(SIGHTING_TOPIC)
        self.client.loop_start()

    def stop(self) -> None:
        if self.client is not None:
            self.client.loop_stop()
            self.client.disconnect()
        self.conn.close()


if __name__ == "__main__":
    monitor = MacAlertMonitor()
    monitor.start()
    print("mac_alert_monitor läuft – STRG+C beendet")
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        monitor.stop()
