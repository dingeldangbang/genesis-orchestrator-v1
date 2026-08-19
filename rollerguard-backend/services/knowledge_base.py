"""RollerGuard Pro – Knowledge Base (SQLite-Persistenz).

Speichert Whitelist und Log-Trace dauerhaft. Keine Personen-/Tierdaten:
Die Knowledge Base hält ausschließlich Geräte-Metadaten und Protokolle.
"""
import json
import os
import sqlite3
from typing import Any, Dict, List

DB_PATH = os.environ.get("ROLLERGUARD_DB", "rollerguard.db")


class KnowledgeBase:
    def __init__(self, db_path: str = DB_PATH) -> None:
        self.db_path = db_path
        self._init_db()

    def _conn(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path)

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS whitelist (
                    id TEXT PRIMARY KEY,
                    short_name TEXT NOT NULL,
                    icon TEXT,
                    mac TEXT,
                    push_enabled INTEGER DEFAULT 1,
                    active INTEGER DEFAULT 1,
                    created_at TEXT
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    time TEXT,
                    level TEXT,
                    message TEXT,
                    target_id TEXT
                )
                """
            )

    # ── Whitelist ──
    def get_whitelist(self) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT id, short_name, icon, mac, push_enabled, active, created_at FROM whitelist"
            ).fetchall()
        return [
            {
                "id": r[0],
                "short_name": r[1],
                "icon": r[2],
                "mac": r[3],
                "push_enabled": bool(r[4]),
                "active": bool(r[5]),
                "created_at": r[6],
            }
            for r in rows
        ]

    def upsert_device(self, device: Dict[str, Any]) -> None:
        with self._conn() as conn:
            conn.execute(
                """
                INSERT INTO whitelist (id, short_name, icon, mac, push_enabled, active, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    short_name=excluded.short_name,
                    icon=excluded.icon,
                    mac=excluded.mac,
                    push_enabled=excluded.push_enabled,
                    active=excluded.active
                """,
                (
                    device["id"],
                    device.get("short_name", ""),
                    device.get("icon"),
                    device.get("mac"),
                    int(device.get("push_enabled", True)),
                    int(device.get("active", True)),
                    device.get("created_at"),
                ),
            )

    def remove_device(self, device_id: str) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM whitelist WHERE id = ?", (device_id,))

    # ── Logs ──
    def add_log(self, time: str, level: str, message: str, target_id: str | None = None) -> None:
        with self._conn() as conn:
            conn.execute(
                "INSERT INTO logs (time, level, message, target_id) VALUES (?, ?, ?, ?)",
                (time, level, message, target_id),
            )

    def get_logs(self, limit: int = 100) -> List[Dict[str, Any]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT time, level, message, target_id FROM logs ORDER BY id DESC LIMIT ?",
                (limit,),
            ).fetchall()
        return [
            {"time": r[0], "level": r[1], "message": r[2], "target_id": r[3]} for r in rows
        ]
