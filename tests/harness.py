"""Gemeinsame Test-Harness: startet alle 4 Plattform-Dienste auf Test-Ports.

Ports (per Env überschreibbar): Auth 18050 · PTY 18051 · Discovery 18052 · Status 18053
"""
from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

SERVER_DIR = os.path.join(os.path.dirname(__file__), "..", "server")
PY = sys.executable

# ≥32 Bytes: vermeidet PyJWT InsecureKeyLengthWarning in den Tests
TEST_SECRET = "test-secret-key-1234567890abcdef"

AUTH_PORT = int(os.environ.get("TEST_AUTH_PORT", "18050"))
PTY_PORT = int(os.environ.get("TEST_PTY_PORT", "18051"))
DISC_PORT = int(os.environ.get("TEST_DISC_PORT", "18052"))
STATUS_PORT = int(os.environ.get("TEST_STATUS_PORT", "18053"))

_processes: list[subprocess.Popen] = []
_tmpdir: str | None = None

# identisch zu common.RATE_MAX_HITS-Default (Tests laufen gegen Default-Konfig)
RATE_MAX = int(os.environ.get("RATE_MAX_HITS", "20"))


def db_path() -> str | None:
    return os.path.join(_tmpdir, "data.db") if _tmpdir else None


def start_all() -> None:
    global _tmpdir
    _tmpdir = tempfile.mkdtemp(prefix="dgs-test-")
    env = {
        **os.environ,
        "SECRET_KEY": TEST_SECRET,
        "DB_PATH": os.path.join(_tmpdir, "data.db"),
        "AUTH_PORT": str(AUTH_PORT),
        "PTY_PORT": str(PTY_PORT),
        "DISCOVERY_PORT": str(DISC_PORT),
        "STATUS_PORT": str(STATUS_PORT),
        "CORS_ORIGINS": "http://localhost:5173",
        # Deliberately isolated insecure mock mode for the legacy integration
        # tests only; production defaults remain FIDO2 + fail-closed.
        "WEBAUTHN_MODE": "disabled-dev",
        "ALLOW_DEV_MODE": "1",
    }
    bootstrap = """import sys; sys.path.insert(0, r'%s'); from common import init_db, db_exec, now_iso; from argon2 import PasswordHasher; init_db(); [(db_exec('INSERT OR REPLACE INTO users(email,name,role,password_hash,enabled,created_at) VALUES(?,?,?,?,1,?)', (n+'@dingelschwinng.local', n.title(), r, PasswordHasher().hash(n), now_iso()))) for n,r in [('admin','L5'),('dev','L3'),('service','L2'),('operator','L1'),('rate','L1')]]""" % SERVER_DIR
    subprocess.run([PY, "-c", bootstrap], env=env, check=True)
    for script in ("app.py", "pty_bridge.py", "discovery.py", "status_board.py"):
        _processes.append(
            subprocess.Popen([PY, os.path.join(SERVER_DIR, script)],
                             env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        )
    wait_ready()


def stop_all() -> None:
    for p in _processes:
        try:
            p.terminate()
        except OSError:
            pass
    for p in _processes:
        try:
            p.wait(timeout=5)
        except subprocess.TimeoutExpired:
            p.kill()
    _processes.clear()


def wait_ready(timeout: float = 25.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if all(_port_open(p) for p in (AUTH_PORT, PTY_PORT, DISC_PORT, STATUS_PORT)):
            return
        time.sleep(0.2)
    raise RuntimeError("Dienste nicht bereit: " + ", ".join(
        str(p) for p in (AUTH_PORT, PTY_PORT, DISC_PORT, STATUS_PORT) if not _port_open(p)
    ))


def _port_open(port: int) -> bool:
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1):
            return True
    except OSError:
        return False


def http(method: str, path: str, body: dict | None = None, token: str | None = None,
         headers: dict | None = None) -> tuple[int, dict]:
    url = f"http://127.0.0.1:{AUTH_PORT}{path}"
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode() or "{}")
        except ValueError:
            return e.code, {}


def login(email: str, password: str) -> tuple[int, dict]:
    return http("POST", "/api/login", {"email": email, "password": password})


def tokens() -> dict[str, str]:
    """Dev-Nutzer-Tokens für alle Rollen (Login: Vorname als E-Mail UND Passwort)."""
    out: dict[str, str] = {}
    for name in ("admin", "dev", "service", "operator"):
        email = f"{name}@dingelschwinng.local"
        status, body = login(email, name)
        assert status == 200, f"Login {email} fehlgeschlagen: {status} {body}"
        out[name] = body["token"]
    return out
