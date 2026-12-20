#!/usr/bin/env python3
"""Anbindungs-/Abhängigkeits-Kette (statische + live Checks).

A) JS/Python-Dependency-Kette (Deklaration == Import)
B) Ports/Erreichbarkeit
C) Proxy-Kette (REST+WS: vite.config.ts + nginx.conf deckungsgleich)
D) JWT/RBAC-Attribute
E) Datenfluss (Status-Board ← geteilte SQLite-Status-Tabelle)
F) WebAuthn-Challenge-Attribute

Aufruf:  python3 tests/chain.py      (Exit 0 = grün)
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import sqlite3
import sys

import websockets  # noqa: E402

import harness  # noqa: E402
import jwt as pyjwt  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
PASSED = 0
FAILED = 0


def check(name: str, ok: bool, detail: str = "") -> None:
    global PASSED, FAILED
    if ok:
        PASSED += 1
        print(f"  ✅ {name}")
    else:
        FAILED += 1
        print(f"  ❌ {name}  {detail}")


# ────────────────────────── A) JS-/Python-Dependency-Kette ──────────────────────────

def js_dependency_chain() -> None:
    pkg = json.load(open(os.path.join(ROOT, "package.json")))
    declared = set(pkg.get("dependencies", {})) | set(pkg.get("devDependencies", {}))

    used: set[str] = set()
    for base, _dirs, files in os.walk(os.path.join(ROOT, "src")):
        for f in files:
            if not (f.endswith(".ts") or f.endswith(".tsx")):
                continue
            src = open(os.path.join(base, f), encoding="utf-8").read()
            for m in re.finditer(r"""(?:import[^'\"]*?from\s*|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]""", src):
                spec = m.group(1)
                if spec.startswith("."):
                    continue
                root = "/".join(spec.split("/")[:2]) if spec.startswith("@") else spec.split("/")[0]
                if not root.startswith("node:"):
                    used.add(root)
    undeclared = used - declared
    for dep in sorted(used):
        check(f"A. JS-Dep {dep} deklariert", dep in declared)
    check("A. JS: keine undeklarierten Pakete", not undeclared, str(undeclared))

    for proj in ("server", "rollerguard-backend"):
        req_path = os.path.join(ROOT, proj, "requirements.txt")
        if proj == "rollerguard-backend" and os.path.exists(os.path.join(ROOT, proj, "requirements-dev.txt")):
            req_path = os.path.join(ROOT, proj, "requirements-dev.txt")
        req_files = [req_path]
        for line in open(req_path, encoding="utf-8"):
            if line.strip().startswith("-r "):
                req_files.append(os.path.join(ROOT, proj, line.strip()[3:]))
        reqs = set()
        for file_path in req_files:
            for line in open(file_path, encoding="utf-8"):
                value = line.strip()
                if value and not value.startswith("#") and not value.startswith("-"):
                    reqs.add(value.split("/")[0].lower().replace("_", "-"))
        imports: set[str] = set()
        for base, _dirs, files in os.walk(os.path.join(ROOT, proj)):
            for f in files:
                if not f.endswith(".py"):
                    continue
                src = open(os.path.join(base, f), encoding="utf-8").read()
                for m in re.finditer(r"^\s*(?:import|from)\s+([A-Za-z_][A-Za-z0-9_]*)", src, re.M):
                    imports.add(m.group(1).lower())
        std = {"os", "sys", "json", "time", "threading", "logging", "subprocess", "tempfile", "shutil",
               "glob", "re", "io", "math", "random", "socket", "struct", "hashlib", "base64", "asyncio",
               "collections", "functools", "itertools", "pathlib", "typing", "dataclasses", "enum", "abc",
               "copy", "csv", "datetime", "uuid", "warnings", "contextlib", "argparse", "sqlite3",
               "string", "traceback", "types", "platform", "signal", "secrets", "urllib", "http", "ssl",
               "select", "queue", "pickle", "importlib", "inspect", "stat", "zipfile", "zlib", "wave",
               "array", "bisect", "heapq", "numbers", "decimal", "statistics", "ipaddress", "shlex",
               "tkinter", "configparser", "hashlib", "unicodedata", "textwrap", "linecache", "graphlib",
               "tomllib", "zoneinfo", "multiprocessing", "ctypes", "email", "html", "abc", "weakref",
               "gc", "atexit", "builtins", "__future__", "pprint", "timeit", "codecs", "encodings", "getpass"}
        third = {i for i in imports if i not in std and not i.startswith(("common", "harness"))
                 and i not in ("agents", "services", "models", "utils", "views", "app", "webauthn_service", "token_revocation", "regulation_api", "main")}
        alias = {"websocket": "websocket-client", "paho": "paho-mqtt", "llama_cpp": "llama-cpp-python", "flask_cors": "flask-cors"}
        for imp in sorted(third):
            pkg_name = alias.get(imp, imp)
            check(f"A. {proj}-Dep {pkg_name} deklariert",
                  pkg_name in reqs or any(pkg_name in r for r in reqs), f"fehlt in {req_path}")


# ────────────────────────── B) Ports/Erreichbarkeit ──────────────────────────

def ports() -> None:
    for name, port in (("Auth", harness.AUTH_PORT), ("PTY", harness.PTY_PORT),
                       ("Discovery", harness.DISC_PORT), ("Status", harness.STATUS_PORT)):
        check(f"B. {name} lauscht auf :{port}", harness._port_open(port))


# ────────────────────────── C) Proxy-Kette ──────────────────────────

PROXY_MAP = {
    "/api/ws/terminal": "8765",
    "/api/ws/discovery": "8766",
    "/api/ws/status": "8767",
    "/rg": "8000",
    "/api": "5000",
}


def proxy_chain() -> None:
    vite = open(os.path.join(ROOT, "vite.config.ts"), encoding="utf-8").read()
    nginx_path = os.path.join(ROOT, "deploy", "nginx.conf")
    nginx = open(nginx_path, encoding="utf-8").read() if os.path.exists(nginx_path) else ""
    for route, port in PROXY_MAP.items():
        check(f"C. Vite-Proxy {route} → :{port}",
              re.search(re.escape(route) + r"[^\n]*?target[^\n]*?" + port, vite) is not None
              or (route in vite and port in vite), "nicht in vite.config.ts")
    for route, port in PROXY_MAP.items():
        check(f"C. NGINX {route} → :{port}",
              (route in nginx and port in nginx), "nicht in deploy/nginx.conf")


# ────────────────────────── D) JWT/RBAC ──────────────────────────

def jwt_rbac() -> None:
    st, body = harness.login("admin@dingelschwinng.local", "admin")
    token = body.get("token", "")
    payload = pyjwt.decode(token, harness.TEST_SECRET, algorithms=["HS256"])
    for attr in ("sub", "role", "iat", "exp"):
        check(f"D. JWT-Attribut {attr}", attr in payload)
    st, _ = harness.http("GET", "/api/devices", token=token)
    check("D. RBAC: L5 darf device.read", st == 200)
    st, _ = harness.http("GET", "/api/devices")
    check("D. RBAC: ohne Token → 401", st == 401)


# ────────────────────────── E) Datenfluss ──────────────────────────

async def dataflow(token: str) -> None:
    db = harness.db_path()
    conn = sqlite3.connect(db)
    conn.execute("INSERT OR REPLACE INTO device_status (key,value,ts) VALUES ('chain.live','\"e2e\"','2026-01-01T00:00:00Z')")
    conn.commit()
    conn.close()
    check("E. Status-Schreibzugriff (SQLite device_status)", True)

    seen = {"key": False}

    async def watch():
        async with websockets.connect(f"ws://127.0.0.1:{harness.STATUS_PORT}/ws/status?token={token}") as ws:
            for _ in range(20):
                msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
                if msg.get("t") == "status" and "chain.live" in msg.get("devices", {}):
                    seen["key"] = True
                    break

    try:
        await asyncio.wait_for(watch(), timeout=12)
    except Exception:  # noqa: BLE001
        pass
    check("E. Datenfluss: Status-Board liefert chain.live", seen["key"])

    disc_ok = False
    try:
        async with websockets.connect(f"ws://127.0.0.1:{harness.DISC_PORT}/ws/discovery?token={token}") as ws:
            msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
            disc_ok = msg.get("t") == "snapshot" and isinstance(msg.get("nodes"), list)
    except Exception:  # noqa: BLE001
        disc_ok = False
    check("E. Discovery-Snapshot hat nodes-Liste", disc_ok)


# ────────────────────────── F) WebAuthn ──────────────────────────

def webauthn() -> None:
    st, ch = harness.http("POST", "/api/webauthn/challenge", {"action": "client.kick"},
                          token=harness.tokens()["admin"])
    check("F. Challenge: action-echo", st == 200 and ch.get("action") == "client.kick")
    check("F. Challenge: challenge ≥ 20 Zeichen", len(ch.get("challenge", "")) >= 20)
    check("F. Challenge: expires_in gesetzt", ch.get("expires_in", 0) >= 30)
    st, _ = harness.http("POST", "/api/webauthn/challenge", {"action": "device.read"},
                         token=harness.tokens()["admin"])
    check("F. Challenge: Nicht-Kritik-Action → 400", st == 400)


async def main() -> int:
    harness.start_all()
    try:
        T = harness.tokens()
        js_dependency_chain()
        ports()
        proxy_chain()
        jwt_rbac()
        await dataflow(T["operator"])
        webauthn()
    finally:
        harness.stop_all()

    print(f"\nchain.py: {PASSED} Checks bestanden, {FAILED} Fehler")
    return 1 if FAILED else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
