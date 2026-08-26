"""DinGelSchwinG NEXUS-BUILDER – gemeinsame Bausteine der Plattformdienste.

Auth (Flask :5000), PTY-Bridge (:8765), Discovery (:8766) und
Status-Board (:8767) teilen Konfiguration, JWT, RBAC, Audit und SQLite.

Produktions-Hinweise (siehe docs/production-backend.md):
- SECRET_KEY muss per Env gesetzt sein (sonst startet Auth nicht).
- Nutzer-DB mit Passwort-Hashes (argon2) und WebAuthn-Credential-DB sind
  der Produktionsschritt; hier laufen Dev-Nutzer mit JWT-Verifikation.
"""
from __future__ import annotations

import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timezone

import jwt

# ────────────────────────── Konfiguration ──────────────────────────

SECRET_KEY = os.environ.get("SECRET_KEY", "")
DB_PATH = os.environ.get("DB_PATH", os.path.join(os.path.dirname(__file__), "..", "data.db"))
AUTH_PORT = int(os.environ.get("AUTH_PORT", "5000"))
PTY_PORT = int(os.environ.get("PTY_PORT", "8765"))
DISCOVERY_PORT = int(os.environ.get("DISCOVERY_PORT", "8766"))
STATUS_PORT = int(os.environ.get("STATUS_PORT", "8767"))

RATE_WINDOW = int(os.environ.get("RATE_WINDOW", "60"))   # Sekunden
RATE_MAX_HITS = int(os.environ.get("RATE_MAX_HITS", "20"))
SCAN_MAX_CLIENTS = int(os.environ.get("SCAN_MAX_CLIENTS", "8"))
STATUS_MAX_CLIENTS = int(os.environ.get("STATUS_MAX_CLIENTS", "16"))
SSH_KEY_PATH = os.environ.get("SSH_KEY_PATH", os.path.expanduser("~/.ssh/id_ed25519"))

# Interlock-Whitelist: nur diese USB-VIDs dürfen Terminal-Sessions öffnen.
# (deckungsgleich mit dem Client-Interlock runSafetyInterlockCheck)
USB_VID_WHITELIST = {0x2341, 0x16C0}

# Dev-Nutzer (Produktion: echte DB + argon2, docs/production-backend.md)
DEV_USERS = {
    "admin@dingelschwinng.local": {"password": "admin", "role": "L5", "name": "Admin"},
    "dev@dingelschwinng.local": {"password": "dev", "role": "L3", "name": "Developer"},
    "service@dingelschwinng.local": {"password": "service", "role": "L2", "name": "Service"},
    "operator@dingelschwinng.local": {"password": "operator", "role": "L1", "name": "Operator"},
    "rate@dingelschwinng.local": {"password": "rate", "role": "L1", "name": "Rate-Test"},
}

ROLE_RANK = {"L0": 0, "L1": 1, "L2": 2, "L3": 3, "L4": 4, "L5": 5}

# Action-Matrix: minimale Rolle je Aktion (single source of truth)
ACTION_MATRIX = {
    "device.read": "L1",
    "device.create": "L2",
    "device.update": "L2",
    "device.delete": "L3",
    "pairing.read": "L1",
    "pairing.create": "L2",
    "pairing.delete": "L3",
    "client.read": "L1",
    "client.create": "L3",
    "client.update": "L3",
    "client.server": "L4",
    "client.kick": "L4",
    "terminal.serial": "L2",
    "terminal.ssh": "L3",
    "discovery.read": "L1",
    "status.read": "L1",
}

# Kritische Aktionen: zusätzlich WebAuthn-Assertion erforderlich
CRITICAL_ACTIONS = {"device.delete", "pairing.delete", "client.server", "client.kick"}

_db_lock = threading.Lock()


def ws_query(websocket, path=None) -> dict:
    """Query-Parameter einer WS-Verbindung (websockets 13 legacy … 17+).

    - legacy (≤13): Handler erhält (connection, path); path enthält die Query.
    - neu (14+): connection.request.path ist der volle Pfad inkl. Query
      (query_params wurde in neueren Versionen entfernt).
    """
    from urllib.parse import parse_qsl
    raw = ""
    if path is not None:
        s = str(path)
        raw = s.split("?", 1)[1] if "?" in s else ""
    else:
        request = getattr(websocket, "request", None)
        candidate = None
        for attr in ("path", "uri"):
            candidate = getattr(request, attr, None)
            if isinstance(candidate, str):
                break
        if isinstance(candidate, str) and "?" in candidate:
            raw = candidate.split("?", 1)[1]
    return dict(parse_qsl(raw))


# ────────────────────────── Zeit & IDs ──────────────────────────

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def gen_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


# ────────────────────────── JWT ──────────────────────────

def create_token(email: str, role: str, ttl: int = 3600) -> str:
    payload = {
        "sub": email,
        "role": role,
        "iat": int(time.time()),
        "exp": int(time.time()) + ttl,
        "jti": uuid.uuid4().hex,
    }
    return jwt.encode(payload, SECRET_KEY or "dev-insecure-key", algorithm="HS256")


def verify_token(token: str) -> dict | None:
    if not token:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY or "dev-insecure-key", algorithms=["HS256"])
        if payload.get("role") not in ROLE_RANK:
            return None
        return payload
    except jwt.PyJWTError:
        return None


def role_allows(role: str, action: str) -> bool:
    minimum = ACTION_MATRIX.get(action)
    if minimum is None:
        return False
    return ROLE_RANK.get(role, 0) >= ROLE_RANK[minimum]


# ────────────────────────── Rate-Limiting (Sliding Window) ──────────────────────────

_rate_buckets: dict[str, list[float]] = {}
_rate_lock = threading.Lock()


def rate_limit(key: str) -> bool:
    """True = erlaubte Hits verbraucht (ablehnen)."""
    now = time.time()
    with _rate_lock:
        hits = [t for t in _rate_buckets.get(key, []) if now - t < RATE_WINDOW]
        if len(hits) >= RATE_MAX_HITS:
            _rate_buckets[key] = hits
            return True
        hits.append(now)
        _rate_buckets[key] = hits
        return False


# ────────────────────────── SQLite-Persistenz ──────────────────────────

def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    return conn


def init_db() -> None:
    with _db_lock, _connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS devices (
                id TEXT PRIMARY KEY, name TEXT, kind TEXT,
                vid INTEGER, pid INTEGER, mac TEXT,
                added_by TEXT, created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS pairings (
                id TEXT PRIMARY KEY, device_id TEXT, client_id TEXT,
                token_hash TEXT, created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS clients (
                id TEXT PRIMARY KEY, name TEXT, role TEXT,
                is_server INTEGER DEFAULT 0, created_at TEXT
            );
            CREATE TABLE IF NOT EXISTS audit (
                id TEXT PRIMARY KEY, trace_id TEXT, prev_id TEXT,
                actor TEXT, role TEXT, action TEXT,
                target TEXT, detail TEXT, ts TEXT
            );
            CREATE TABLE IF NOT EXISTS device_status (
                key TEXT PRIMARY KEY, value TEXT, ts TEXT
            );
            """
        )


def db_query(sql: str, args: tuple = ()) -> list[dict]:
    with _db_lock, _connect() as conn:
        rows = conn.execute(sql, args).fetchall()
        return [dict(r) for r in rows]


def db_exec(sql: str, args: tuple = ()) -> None:
    with _db_lock, _connect() as conn:
        conn.execute(sql, args)


def set_status(key: str, value) -> None:
    """Geräte-/Service-Status persistieren (wird vom Status-Board gelesen)."""
    db_exec(
        "INSERT INTO device_status (key, value, ts) VALUES (?,?,?) "
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value, ts=excluded.ts",
        (key, json.dumps(value), now_iso()),
    )


def get_status() -> dict:
    rows = db_query("SELECT key, value, ts FROM device_status ORDER BY ts DESC")
    out: dict[str, dict] = {}
    for r in rows:
        if r["key"] in out:
            continue
        try:
            out[r["key"]] = {"value": json.loads(r["value"]), "ts": r["ts"]}
        except (TypeError, ValueError):
            out[r["key"]] = {"value": r["value"], "ts": r["ts"]}
    return out


# ────────────────────────── Audit-Trail (Kette mit trace_id) ──────────────────────────

def audit(actor: str, role: str, action: str, target: str = "", detail: str = "",
          trace_id: str | None = None) -> str:
    tid = trace_id or gen_id("trace")
    with _db_lock, _connect() as conn:
        row = conn.execute("SELECT id FROM audit WHERE trace_id=? ORDER BY rowid DESC LIMIT 1", (tid,)).fetchone()
        audit_id = gen_id("audit")
        conn.execute(
            "INSERT INTO audit (id, trace_id, prev_id, actor, role, action, target, detail, ts) "
            "VALUES (?,?,?,?,?,?,?,?,?)",
            (audit_id, tid, row["id"] if row else None, actor, role, action, target, detail, now_iso()),
        )
    return audit_id


# ────────────────────────── WebAuthn (Challenge/Grant-Token) ──────────────────────────
#
# Protokollform ist echt (Challenge/Response, Replay-Schutz, einmalige
# Grant-Tokens, Audit). Die vollständige FIDO2-Signaturverifikation
# (COSE-Keys, Credential-DB) ist der Produktionsschritt – siehe
# docs/production-backend.md.

_challenges: dict[str, dict] = {}
_grants: dict[str, dict] = {}


def webauthn_challenge(action: str, actor: str) -> dict:
    if action not in CRITICAL_ACTIONS:
        raise ValueError(f"Aktion {action} benötigt keine WebAuthn-Assertion")
    challenge = secrets.token_urlsafe(32)
    _challenges[challenge] = {"action": action, "actor": actor, "ts": time.time(), "used": False}
    audit(actor, "L?", "webauthn.challenge", target=action)
    return {"challenge": challenge, "action": action, "expires_in": 60}


def webauthn_assert(challenge: str, action: str, response: str) -> str | None:
    """Validiert Challenge (frisch, einmalig, passende Aktion) und issuing
    ein einmaliges Grant-Token (30 s). Ohne valide Assertion: None."""
    entry = _challenges.pop(challenge, None)
    if entry is None or entry["used"]:
        return None
    if time.time() - entry["ts"] > 60:
        return None
    if entry["action"] != action:
        return None
    if not response or len(response) < 16:
        return None
    entry["used"] = True
    token = secrets.token_urlsafe(32)
    _grants[token] = {"action": action, "actor": entry["actor"], "ts": time.time(), "used": False}
    audit(entry["actor"], "L?", "webauthn.assert", target=action, detail="grant issued")
    return token


def consume_grant(token: str | None, action: str) -> bool:
    if not token:
        return False
    entry = _grants.get(token)
    if entry is None or entry["used"]:
        return False
    if time.time() - entry["ts"] > 30:
        return False
    if entry["action"] != action:
        return False
    entry["used"] = True
    return True
