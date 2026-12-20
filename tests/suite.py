#!/usr/bin/env python3
"""Funktionale Test-Suite (16 Checks: Auth/CRUD/Pairing/Audit/WebAuthn/RBAC/WS).

Aufruf:  python3 tests/suite.py      (Exit 0 = grün)
"""
from __future__ import annotations

import asyncio
import json
import sqlite3
import sys

import websockets  # noqa: E402

import harness  # noqa: E402
import jwt as pyjwt  # noqa: E402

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


async def main() -> int:
    harness.start_all()
    try:
        T = harness.tokens()
        admin, dev, service, operator = T["admin"], T["dev"], T["service"], T["operator"]

        # 1) Health (alle 4 Dienste)
        st1, _ = harness.http("GET", "/api/health")
        check("1. Health: Auth erreichbar", st1 == 200)
        check("1. Health: PTY/Discovery/Status lauschen",
              all(harness._port_open(p) for p in (harness.PTY_PORT, harness.DISC_PORT, harness.STATUS_PORT)))

        # 2) Login OK + JWT-Attribute
        st, body = harness.login("admin@dingelschwinng.local", "admin")
        payload = pyjwt.decode(body.get("token", ""), harness.TEST_SECRET, algorithms=["HS256"])
        check("2. Login OK + JWT sub/role/iat/exp",
              st == 200 and payload.get("sub") == "admin@dingelschwinng.local"
              and payload.get("role") == "L5" and "iat" in payload and "exp" in payload and bool(payload.get("jti")))
        st_prem, prem_body = harness.http("POST", "/api/regulation/premises", {"name":"Testgelände","lat":53.0,"lng":13.0,"radiusM":100}, token=body.get("token", ""))
        st_inside, inside = harness.http("POST", "/api/regulation/verify", {"lat":53.0,"lng":13.0,"accuracyM":5}, token=body.get("token", ""))
        st_uncertain, _ = harness.http("POST", "/api/regulation/verify", {"lat":53.001,"lng":13.0,"accuracyM":20}, token=body.get("token", ""))
        check("2b. Regelwerk: Geofence serverseitig und Genauigkeit fail-closed", st_prem == 200 and prem_body.get("ok") and st_inside == 200 and inside.get("ok") and st_uncertain == 403, f"prem={st_prem}:{prem_body} inside={st_inside}:{inside} uncertain={st_uncertain}")
        st_logout, logout_body = harness.http("POST", "/api/logout", token=body.get("token", ""))
        st_revoked, _ = harness.http("GET", "/api/me", token=body.get("token", ""))
        check("2a. Logout widerruft jti sofort", st_logout == 200 and logout_body.get("ok") and st_revoked == 401)

        # 3) Login mit falschen Credentials
        st, _ = harness.login("admin@dingelschwinng.local", "falsch")
        check("3. Login falsches Passwort → 401", st == 401)

        # 4) Unauthentifiziert
        st, _ = harness.http("GET", "/api/devices")
        check("4. Ohne Token → 401", st == 401)
        st_preflight, _ = harness.http("OPTIONS", "/api/devices", headers={"Origin":"http://localhost:5173", "Access-Control-Request-Method":"GET", "Access-Control-Request-Headers":"authorization"})
        st_unknown, unknown = harness.http("GET", "/api/not-a-route", token=admin)
        check("4a. CORS-Preflight für konfigurierte Origin", st_preflight == 200)
        check("4b. unbekannte Route liefert JSON statt HTML", st_unknown == 404 and unknown.get("type") == "error")

        # 5) RBAC: L1 darf kein device.delete
        st, body = harness.http("POST", "/api/devices", {"name": "rbac-dev"}, token=service)
        dev_id = body.get("device", {}).get("id", "")
        st_rbac, _ = harness.http("DELETE", f"/api/devices/{dev_id}", token=operator)
        check("5. RBAC: L1 DELETE device → 403", st_rbac == 403)

        # 6) CRUD device (L2 create)
        check("6. Device create (L2) → 201", st == 201 and bool(dev_id))
        st_update, updated = harness.http("PATCH", f"/api/devices/{dev_id}", {"name":"rbac-dev-updated"}, token=admin)
        st_missing_patch, _ = harness.http("PATCH", "/api/devices/no-such-device", {"name":"missing"}, token=admin)
        st_bad_limit, _ = harness.http("GET", "/api/audit?limit=not-a-number", token=admin)
        check("6a. PATCH device updates existing resource; unknown ID → 404", st_update == 200 and updated.get("device", {}).get("name") == "rbac-dev-updated" and st_missing_patch == 404)
        check("6b. Audit limit rejects malformed input with 400", st_bad_limit == 400)

        # 7) Rate-Limiting: 21. Login → 429
        codes = [harness.login("rate@dingelschwinng.local", "rate")[0] for _ in range(harness.RATE_MAX + 1)]
        check("7. Rate-Limit: 21. Login → 429", codes[0] == 200 and 429 in codes)

        # 8) Kritische Aktion ohne WebAuthn
        st, wbody = harness.http("DELETE", f"/api/devices/{dev_id}", token=dev)
        check("8. device.delete ohne WebAuthn → 403 WEBAUTHN_REQUIRED",
              st == 403 and wbody.get("error") == "WEBAUTHN_REQUIRED")

        # 9) WebAuthn Challenge
        st, ch = harness.http("POST", "/api/webauthn/challenge", {"action": "device.delete"}, token=dev)
        check("9. WebAuthn Challenge → challenge+expires", st == 200 and len(ch.get("challenge", "")) >= 20)

        # 10) Assert mit falscher Aktion
        st, _ = harness.http("POST", "/api/webauthn/assert",
                             {"challenge": ch.get("challenge", ""), "action": "client.kick", "response": "x" * 32},
                             token=dev)
        check("10. WebAuthn assert mit falscher Aktion/Rolle → verweigert", st in (400, 403))

        # 11) Assert OK → Grant-Token
        st, ch2 = harness.http("POST", "/api/webauthn/challenge", {"action": "device.delete"}, token=dev)
        st, grant = harness.http("POST", "/api/webauthn/assert",
                                 {"challenge": ch2.get("challenge", ""), "action": "device.delete",
                                  "response": "x" * 32}, token=dev)
        check("11. WebAuthn assert OK → Grant-Token", st == 200 and len(grant.get("token", "")) >= 20)

        # 12) Kritische Aktion mit Grant + Audit
        st, _ = harness.http("DELETE", f"/api/devices/{dev_id}", token=dev,
                             headers={"X-WebAuthn-Token": grant.get("token", "")})
        st2, audit_body = harness.http("GET", "/api/audit?limit=50", token=admin)
        audited = any(e["action"] == "device.delete" for e in audit_body.get("audit", []))
        check("12. device.delete mit Grant → 200 + Audit-Eintrag", st == 200 and st2 == 200 and audited)

        # 13) Grant-Reuse (Replay-Schutz)
        st, body = harness.http("POST", "/api/devices", {"name": "replay-dev"}, token=service)
        replay_id = body.get("device", {}).get("id", "")
        st, _ = harness.http("DELETE", f"/api/devices/{replay_id}", token=dev,
                             headers={"X-WebAuthn-Token": grant.get("token", "")})
        check("13. Grant-Reuse → 403 (Replay-Schutz)", st == 403)

        # 14) Pairing CRUD (create L2, delete L3+WebAuthn)
        st, cbody = harness.http("POST", "/api/clients", {"name": "test-client"}, token=admin)
        client_id = cbody.get("client", {}).get("id", "")
        st, db2 = harness.http("POST", "/api/devices", {"name": "pair-dev"}, token=service)
        pair_dev = db2.get("device", {}).get("id", "")
        st, pbody = harness.http("POST", "/api/pairings", {"device_id": pair_dev, "client_id": client_id}, token=service)
        pair_id = pbody.get("pairing", {}).get("id", "")
        stc, ch3 = harness.http("POST", "/api/webauthn/challenge", {"action": "pairing.delete"}, token=dev)
        sta, ast = harness.http("POST", "/api/webauthn/assert",
                                {"challenge": ch3.get("challenge", ""), "action": "pairing.delete",
                                 "response": "x" * 32}, token=dev)
        stp, _ = harness.http("DELETE", f"/api/pairings/{pair_id}", token=dev,
                              headers={"X-WebAuthn-Token": ast.get("token", "")})
        check("14. Pairing create (L2) + delete (L3+WebAuthn)", st == 201 and stp == 200)

        # 15) Discovery WS: Snapshot (L1) + Verweigerung (invalid token)
        snap_ok, denied = await discovery_checks(operator)
        check("15. Discovery WS: Snapshot (L1) + Verweigerung (invalid)", snap_ok and denied)

        # 16) Status WS: Join-Broadcast + Status-Payload (echte DB-Anbindung)
        status_ok = await status_checks(operator, admin)
        check("16. Status WS: Join + Status-Payload", status_ok)
    finally:
        harness.stop_all()

    print(f"\nsuite.py: {PASSED} Checks bestanden, {FAILED} Fehler")
    return 1 if FAILED else 0


async def discovery_checks(token: str) -> tuple[bool, bool]:
    snap_ok = False
    try:
        async with websockets.connect(f"ws://127.0.0.1:{harness.DISC_PORT}/ws/discovery?token={token}") as ws:
            msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
            snap_ok = msg.get("t") == "snapshot" and "nodes" in msg
    except Exception:  # noqa: BLE001
        snap_ok = False
    denied = False
    try:
        async with websockets.connect(f"ws://127.0.0.1:{harness.DISC_PORT}/ws/discovery?token=garbage") as ws:
            msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
            denied = msg.get("error") in ("RBAC_DENIED", "UNAUTHORIZED")
    except websockets.exceptions.ConnectionClosed as e:
        denied = e.rcvd is not None and e.rcvd.code == 1008
    except Exception:  # noqa: BLE001
        denied = False
    return snap_ok, denied


async def status_checks(token_a: str, token_b: str) -> bool:
    db = harness.db_path()
    if db:
        conn = sqlite3.connect(db)
        conn.execute("INSERT OR REPLACE INTO device_status (key,value,ts) VALUES ('chain.test','\"ok\"','2026-01-01T00:00:00Z')")
        conn.commit()
        conn.close()

    result = {"join_seen": False, "status_seen": False}

    async def watcher():
        async with websockets.connect(f"ws://127.0.0.1:{harness.STATUS_PORT}/ws/status?token={token_a}") as ws_a:
            async with websockets.connect(f"ws://127.0.0.1:{harness.STATUS_PORT}/ws/status?token={token_b}") as ws_b:
                while not (result["join_seen"] and result["status_seen"]):
                    raw = await asyncio.wait_for(ws_a.recv(), 8)
                    msg = json.loads(raw)
                    if msg.get("t") == "join":
                        result["join_seen"] = True
                    if msg.get("t") == "status" and "devices" in msg:
                        result["status_seen"] = True

    try:
        await asyncio.wait_for(watcher(), timeout=12)
    except Exception:  # noqa: BLE001
        pass
    return result["join_seen"] and result["status_seen"]


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
