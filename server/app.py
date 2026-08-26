#!/usr/bin/env python3
"""DinGelSchwinG NEXUS-BUILDER – Auth-Service (Flask, Port 5000).

Login/JWT, RBAC (L0–L5), CRUD (Devices/Pairings/Clients), WebAuthn-Flow
für kritische Aktionen, Rate-Limiting, Audit-Trail, SQLite-Persistenz.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

from flask import Flask, g, jsonify, request  # noqa: E402

from common import (  # noqa: E402
    AUTH_PORT,
    CRITICAL_ACTIONS,
    DEV_USERS,
    SECRET_KEY,
    consume_grant,
    create_token,
    db_exec,
    db_query,
    gen_id,
    now_iso,
    rate_limit,
    role_allows,
    audit,
    init_db,
    verify_token,
    webauthn_assert,
    webauthn_challenge,
)

app = Flask(__name__)


# ────────────────────────── Helpers ──────────────────────────

@app.before_request
def _auth():
    g.user = None
    path = request.path
    if path in ("/api/login", "/api/health"):
        return
    token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    payload = verify_token(token)
    if payload is None:
        audit("anon", "L0", "auth.denied", target=path, detail="invalid/missing token")
        return jsonify(error="UNAUTHORIZED"), 401
    g.user = payload


def _forbid(action: str):
    audit(g.user["sub"], g.user["role"], "rbac.denied", target=action)
    return jsonify(error="RBAC_DENIED", required=action), 403


def _critical_check(action: str):
    """WebAuthn-Grant-Token für kritische Aktionen (Replay-geschützt)."""
    grant = request.headers.get("X-WebAuthn-Token", "").strip()
    if not consume_grant(grant, action):
        audit(g.user["sub"], g.user["role"], "webauthn.denied", target=action, detail="missing/invalid grant")
        return jsonify(error="WEBAUTHN_REQUIRED", challenge_action=action), 403
    return None


# ────────────────────────── Auth ──────────────────────────

@app.post("/api/login")
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).lower()
    password = str(data.get("password", ""))
    client_ip = request.remote_addr or "?"

    if rate_limit(f"login:{client_ip}:{email}"):
        audit(email, "L0", "login.rate_limited", target=client_ip)
        return jsonify(error="RATE_LIMITED"), 429
    user = DEV_USERS.get(email)
    if user is None or user["password"] != password:
        audit(email, "L0", "login.failed", target=client_ip)
        return jsonify(error="BAD_CREDENTIALS"), 401

    token = create_token(email, user["role"])
    audit(email, user["role"], "login.ok", target=client_ip)
    return jsonify(
        token=token,
        user={"email": email, "name": user["name"], "role": user["role"]},
    ), 200


@app.get("/api/health")
def health():
    return jsonify(ok=True, service="auth", ts=now_iso())


@app.get("/api/me")
def me():
    return jsonify(user={"email": g.user["sub"], "role": g.user["role"]})


# ────────────────────────── Devices ──────────────────────────

@app.get("/api/devices")
def list_devices():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    return jsonify(devices=db_query("SELECT * FROM devices ORDER BY created_at DESC"))


@app.post("/api/devices")
def create_device():
    if not role_allows(g.user["role"], "device.create"):
        return _forbid("device.create")
    data = request.get_json(silent=True) or {}
    if not data.get("name"):
        return jsonify(error="NAME_REQUIRED"), 400
    dev_id = gen_id("dev")
    db_exec(
        "INSERT INTO devices (id,name,kind,vid,pid,mac,added_by,created_at) VALUES (?,?,?,?,?,?,?,?)",
        (dev_id, data["name"], data.get("kind", "unknown"),
         data.get("vid"), data.get("pid"), data.get("mac"),
         g.user["sub"], now_iso()),
    )
    audit(g.user["sub"], g.user["role"], "device.create", target=dev_id)
    return jsonify(device=db_query("SELECT * FROM devices WHERE id=?", (dev_id,))[0]), 201


@app.delete("/api/devices/<dev_id>")
def delete_device(dev_id: str):
    if not role_allows(g.user["role"], "device.delete"):
        return _forbid("device.delete")
    err = _critical_check("device.delete")
    if err:
        return err
    db_exec("DELETE FROM pairings WHERE device_id=?", (dev_id,))
    db_exec("DELETE FROM devices WHERE id=?", (dev_id,))
    audit(g.user["sub"], g.user["role"], "device.delete", target=dev_id, detail="webauthn grant consumed")
    return jsonify(ok=True, deleted=dev_id)


# ────────────────────────── Pairings ──────────────────────────

@app.get("/api/pairings")
def list_pairings():
    if not role_allows(g.user["role"], "pairing.read"):
        return _forbid("pairing.read")
    return jsonify(pairings=db_query("SELECT * FROM pairings ORDER BY created_at DESC"))


@app.post("/api/pairings")
def create_pairing():
    if not role_allows(g.user["role"], "pairing.create"):
        return _forbid("pairing.create")
    data = request.get_json(silent=True) or {}
    if not data.get("device_id") or not data.get("client_id"):
        return jsonify(error="DEVICE_AND_CLIENT_REQUIRED"), 400
    pair_id = gen_id("pair")
    db_exec(
        "INSERT INTO pairings (id,device_id,client_id,token_hash,created_at) VALUES (?,?,?,?,?)",
        (pair_id, data["device_id"], data["client_id"], data.get("token_hash", ""), now_iso()),
    )
    audit(g.user["sub"], g.user["role"], "pairing.create", target=pair_id)
    return jsonify(pairing=db_query("SELECT * FROM pairings WHERE id=?", (pair_id,))[0]), 201


@app.delete("/api/pairings/<pair_id>")
def delete_pairing(pair_id: str):
    if not role_allows(g.user["role"], "pairing.delete"):
        return _forbid("pairing.delete")
    err = _critical_check("pairing.delete")
    if err:
        return err
    db_exec("DELETE FROM pairings WHERE id=?", (pair_id,))
    audit(g.user["sub"], g.user["role"], "pairing.delete", target=pair_id, detail="webauthn grant consumed")
    return jsonify(ok=True, deleted=pair_id)


# ────────────────────────── Clients ──────────────────────────

@app.get("/api/clients")
def list_clients():
    if not role_allows(g.user["role"], "client.read"):
        return _forbid("client.read")
    return jsonify(clients=db_query("SELECT * FROM clients ORDER BY created_at DESC"))


@app.post("/api/clients")
def create_client():
    if not role_allows(g.user["role"], "client.create"):
        return _forbid("client.create")
    data = request.get_json(silent=True) or {}
    if not data.get("name"):
        return jsonify(error="NAME_REQUIRED"), 400
    client_id = gen_id("cli")
    db_exec(
        "INSERT INTO clients (id,name,role,is_server,created_at) VALUES (?,?,?,?,?)",
        (client_id, data["name"], data.get("role", "L1"), 0, now_iso()),
    )
    audit(g.user["sub"], g.user["role"], "client.create", target=client_id)
    return jsonify(client=db_query("SELECT * FROM clients WHERE id=?", (client_id,))[0]), 201


@app.post("/api/clients/<client_id>/server")
def client_as_server(client_id: str):
    """Client-als-Server (kritisch, WebAuthn)."""
    if not role_allows(g.user["role"], "client.server"):
        return _forbid("client.server")
    err = _critical_check("client.server")
    if err:
        return err
    db_exec("UPDATE clients SET is_server=1 WHERE id=?", (client_id,))
    audit(g.user["sub"], g.user["role"], "client.server", target=client_id, detail="webauthn grant consumed")
    return jsonify(ok=True, client_id=client_id, is_server=True)


@app.post("/api/clients/<client_id>/kick")
def kick_client(client_id: str):
    """Client kicken (kritisch, WebAuthn)."""
    if not role_allows(g.user["role"], "client.kick"):
        return _forbid("client.kick")
    err = _critical_check("client.kick")
    if err:
        return err
    audit(g.user["sub"], g.user["role"], "client.kick", target=client_id, detail="webauthn grant consumed")
    return jsonify(ok=True, kicked=client_id)


# ────────────────────────── WebAuthn ──────────────────────────

@app.post("/api/webauthn/challenge")
def challenge():
    data = request.get_json(silent=True) or {}
    action = data.get("action", "")
    if action not in CRITICAL_ACTIONS:
        return jsonify(error="NOT_CRITICAL", actions=sorted(CRITICAL_ACTIONS)), 400
    try:
        result = webauthn_challenge(action, g.user["sub"])
        return jsonify(result)
    except ValueError as e:
        return jsonify(error=str(e)), 400


@app.post("/api/webauthn/assert")
def assert_endpoint():
    data = request.get_json(silent=True) or {}
    token = webauthn_assert(
        data.get("challenge", ""),
        data.get("action", ""),
        str(data.get("response", "")),
    )
    if token is None:
        audit(g.user["sub"], g.user["role"], "webauthn.assert_failed",
              target=data.get("action", ""), detail="invalid challenge/response")
        return jsonify(error="ASSERT_FAILED"), 400
    return jsonify(token=token, expires_in=30)


# ────────────────────────── Audit ──────────────────────────

@app.get("/api/audit")
def list_audit():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    limit = min(int(request.args.get("limit", "100")), 500)
    return jsonify(audit=db_query("SELECT * FROM audit ORDER BY rowid DESC LIMIT ?", (limit,)))


if __name__ == "__main__":
    if not SECRET_KEY:
        print("FEHLEND: SECRET_KEY setzen (openssl rand -hex 32) – starte trotzdem im Dev-Modus", file=sys.stderr)
    init_db()
    print(f"Auth-Service auf :{AUTH_PORT}")
    app.run(host="0.0.0.0", port=AUTH_PORT, debug=False)
