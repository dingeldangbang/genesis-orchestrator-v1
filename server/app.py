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
from flask_cors import CORS  # noqa: E402
from werkzeug.exceptions import HTTPException  # noqa: E402
import threading  # noqa: E402

from token_revocation import init_revocation_table, is_revoked, revoke_token  # noqa: E402
from regulation_api import init_regulation_tables, regulation_bp  # noqa: E402

from webauthn_service import (  # noqa: E402
    authenticate_begin as fido2_authenticate_begin,
    authenticate_complete as fido2_authenticate_complete,
    list_credentials as fido2_list_credentials,
    register_begin as fido2_register_begin,
    register_complete as fido2_register_complete,
)

from common import (  # noqa: E402
    AUTH_PORT,
    WEBAUTHN_MODE,
    ALLOW_DEV_MODE,
    issue_webauthn_grant,
    CRITICAL_ACTIONS,
    SECRET_KEY,
    consume_grant,
    create_token,
    db_exec,
    db_query,
    gen_id,
    get_user,
    verify_password,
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
_allowed_origins = [origin.strip() for origin in os.environ.get("CORS_ORIGINS", "").split(",") if origin.strip()]
if _allowed_origins:
    CORS(app, origins=_allowed_origins, supports_credentials=False,
         allow_headers=["Authorization", "Content-Type"], methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"])
app.register_blueprint(regulation_bp)
_http_metrics: dict[tuple[str, int], int] = {}
_metrics_lock = threading.Lock()

@app.after_request
def _record_http_metric(response):
    if request.path != "/api/metrics":
        key = (request.method, response.status_code)
        with _metrics_lock:
            _http_metrics[key] = _http_metrics.get(key, 0) + 1
    return response

@app.errorhandler(HTTPException)
def _http_error(error):
    return jsonify(type="error", code=error.name.upper().replace(" ", "_"), message=error.description), error.code

@app.errorhandler(Exception)
def _unexpected_error(error):
    app.logger.exception("Unhandled request error", exc_info=error)
    return jsonify(type="error", code="INTERNAL_ERROR", message="Interner Serverfehler"), 500

@app.get("/api/metrics")
def metrics():
    rows = ["# HELP http_requests_total HTTP requests by method and status.", "# TYPE http_requests_total counter"]
    with _metrics_lock:
        for (method, status), count in sorted(_http_metrics.items()):
            rows.append(f'http_requests_total{{method="{method}",status="{status}"}} {count}')
    try:
        total = db_query("SELECT COUNT(*) AS n FROM devices")[0]["n"]
    except Exception:
        total = 0
    rows.extend(["# HELP nexus_devices_total Registered devices.", "# TYPE nexus_devices_total gauge", f"nexus_devices_total {total}"])
    return app.response_class("\\n".join(rows) + "\\n", mimetype="text/plain; version=0.0.4")


# ────────────────────────── Helpers ──────────────────────────

@app.before_request
def _auth():
    g.user = None
    path = request.path
    if request.method == "OPTIONS" and request.headers.get("Origin") in _allowed_origins:
        return None
    if path in ("/api/login", "/api/health"):
        return
    token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
    payload = verify_token(token)
    if payload is not None and is_revoked(payload.get("jti")):
        audit(payload.get("sub", "anon"), payload.get("role", "L0"), "auth.denied", target=path, detail="revoked token")
        return jsonify(error="TOKEN_REVOKED"), 401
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
    if not consume_grant(grant, action, g.user["sub"]):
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
    user = get_user(email)
    if user is None or not user["enabled"] or not verify_password(password, user["password_hash"]):
        audit(email, "L0", "login.failed", target=client_ip)
        return jsonify(error="BAD_CREDENTIALS"), 401

    token = create_token(email, user["role"])
    audit(email, user["role"], "login.ok", target=client_ip)
    decoded = verify_token(token)
    return jsonify(token=token, user={"email": email, "name": user["name"], "role": user["role"]}, expires_at=decoded.get("exp") if decoded else None), 200


@app.get("/api/health")
def health():
    return jsonify(ok=True, service="auth", ts=now_iso())


@app.get("/api/me")
def me():
    return jsonify(user={"email": g.user["sub"], "role": g.user["role"]})


@app.post("/api/logout")
def logout():
    revoke_token(str(g.user.get("jti", "")), float(g.user.get("exp", 0)), g.user["sub"], g.user["role"])
    return jsonify(ok=True), 200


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
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not isinstance(data.get("name"), str) or not data["name"].strip():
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


@app.patch("/api/devices/<dev_id>")
def update_device(dev_id: str):
    if not role_allows(g.user["role"], "device.update"):
        return _forbid("device.update")
    if not db_query("SELECT id FROM devices WHERE id=?", (dev_id,)):
        return jsonify(error="DEVICE_NOT_FOUND"), 404
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify(error="INVALID_BODY"), 400
    allowed = {"name", "kind", "vid", "pid", "mac"}
    if set(data) - allowed:
        return jsonify(error="INVALID_FIELDS"), 400
    values = {}
    for field in ("name", "kind", "mac"):
        if field in data:
            value = str(data[field]).strip()
            if not value or len(value) > 200:
                return jsonify(error="INVALID_FIELD", field=field), 400
            values[field] = value
    for field in ("vid", "pid"):
        if field in data:
            try:
                value = int(data[field])
            except (TypeError, ValueError):
                return jsonify(error="INVALID_FIELD", field=field), 400
            if not 0 <= value <= 65535:
                return jsonify(error="INVALID_FIELD", field=field), 400
            values[field] = value
    if not values:
        return jsonify(error="NO_UPDATES"), 400
    assignments = ",".join(f"{field}=?" for field in values)
    db_exec(f"UPDATE devices SET {assignments} WHERE id=?", (*values.values(), dev_id))
    audit(g.user["sub"], g.user["role"], "device.update", target=dev_id)
    return jsonify(device=db_query("SELECT * FROM devices WHERE id=?", (dev_id,))[0]), 200


@app.delete("/api/devices/<dev_id>")
def delete_device(dev_id: str):
    if not role_allows(g.user["role"], "device.delete"):
        return _forbid("device.delete")
    if not db_query("SELECT id FROM devices WHERE id=?", (dev_id,)):
        return jsonify(error="DEVICE_NOT_FOUND"), 404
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
@app.post("/api/clients/register")
def create_client():
    if not role_allows(g.user["role"], "client.create"):
        return _forbid("client.create")
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict) or not isinstance(data.get("name"), str) or not data["name"].strip() or len(data["name"]) > 200:
        return jsonify(error="NAME_REQUIRED"), 400
    requested_role = data.get("role", "L1")
    if requested_role not in ("L0", "L1", "L2", "L3", "L4", "L5"):
        return jsonify(error="INVALID_ROLE"), 400
    client_id = gen_id("cli")
    db_exec(
        "INSERT INTO clients (id,name,role,is_server,created_at) VALUES (?,?,?,?,?)",
        (client_id, data["name"].strip(), requested_role, 0, now_iso()),
    )
    audit(g.user["sub"], g.user["role"], "client.create", target=client_id)
    return jsonify(client=db_query("SELECT * FROM clients WHERE id=?", (client_id,))[0]), 201


@app.delete("/api/clients/<client_id>")
def delete_client(client_id: str):
    if not role_allows(g.user["role"], "client.delete"):
        return _forbid("client.delete")
    err = _critical_check("client.delete")
    if err:
        return err
    if not db_query("SELECT id FROM clients WHERE id=?", (client_id,)):
        return jsonify(error="CLIENT_NOT_FOUND"), 404
    db_exec("DELETE FROM pairings WHERE client_id=?", (client_id,))
    db_exec("DELETE FROM clients WHERE id=?", (client_id,))
    audit(g.user["sub"], g.user["role"], "client.delete", target=client_id, detail="webauthn grant consumed")
    return jsonify(ok=True, deleted=client_id), 200


@app.post("/api/clients/<client_id>/server")
@app.patch("/api/clients/<client_id>/server")
def client_as_server(client_id: str):
    """Client-als-Server (kritisch, WebAuthn)."""
    if not role_allows(g.user["role"], "client.server"):
        return _forbid("client.server")
    if not db_query("SELECT id FROM clients WHERE id=?", (client_id,)):
        return jsonify(error="CLIENT_NOT_FOUND"), 404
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

@app.get("/api/webauthn/credentials")
def webauthn_credentials():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    try:
        return jsonify(credentials=fido2_list_credentials(g.user["sub"])), 200
    except Exception as exc:  # noqa: BLE001
        return jsonify(error="WEBAUTHN_CREDENTIALS_FAILED", message=str(exc)), 400


@app.post("/api/webauthn/register/begin")
def webauthn_register_begin():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    if WEBAUTHN_MODE != "fido2":
        return jsonify(error="FIDO2_DISABLED"), 409
    try:
        user = db_query("SELECT name FROM users WHERE email=?", (g.user["sub"],))
        display_name = user[0]["name"] if user else g.user["sub"]
        return jsonify(fido2_register_begin(g.user["sub"], display_name, g.user["role"])), 200
    except Exception as exc:  # noqa: BLE001
        return jsonify(error="WEBAUTHN_REGISTER_BEGIN_FAILED", message=str(exc)), 400


@app.post("/api/webauthn/register/complete")
def webauthn_register_complete():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    if WEBAUTHN_MODE != "fido2":
        return jsonify(error="FIDO2_DISABLED"), 409
    data = request.get_json(silent=True) or {}
    try:
        result = fido2_register_complete(g.user["sub"], g.user["role"], str(data.get("stateId", "")), data.get("credential", {}))
        return jsonify(result), 200
    except Exception as exc:  # noqa: BLE001
        return jsonify(error="WEBAUTHN_REGISTER_FAILED", message=str(exc)), 400


@app.post("/api/webauthn/challenge")
def challenge():
    data = request.get_json(silent=True) or {}
    action = str(data.get("action", ""))
    if action not in CRITICAL_ACTIONS:
        return jsonify(error="NOT_CRITICAL", actions=sorted(CRITICAL_ACTIONS)), 400
    if not role_allows(g.user["role"], action):
        return _forbid(action)
    try:
        if WEBAUTHN_MODE == "fido2":
            return jsonify(fido2_authenticate_begin(g.user["sub"], action, g.user["role"])), 200
        if WEBAUTHN_MODE == "disabled-dev" and ALLOW_DEV_MODE:
            return jsonify(webauthn_challenge(action, g.user["sub"])), 200
        return jsonify(error="WEBAUTHN_NOT_CONFIGURED"), 503
    except Exception as exc:  # noqa: BLE001
        return jsonify(error="WEBAUTHN_CHALLENGE_FAILED", message=str(exc)), 400


@app.post("/api/webauthn/assert")
def assert_endpoint():
    data = request.get_json(silent=True) or {}
    action = str(data.get("action", ""))
    if action not in CRITICAL_ACTIONS or not role_allows(g.user["role"], action):
        return _forbid(action)
    try:
        if WEBAUTHN_MODE == "fido2":
            fido2_authenticate_complete(g.user["sub"], action, g.user["role"], str(data.get("stateId", "")), data.get("credential", {}))
            token = issue_webauthn_grant(g.user["sub"], action)
        elif WEBAUTHN_MODE == "disabled-dev" and ALLOW_DEV_MODE:
            token = webauthn_assert(str(data.get("challenge", "")), action, str(data.get("response", "")))
        else:
            token = None
        if not token:
            raise ValueError("ASSERTION_FAILED")
        return jsonify(token=token, grant=token, expires_in=30), 200
    except Exception as exc:  # noqa: BLE001
        audit(g.user["sub"], g.user["role"], "webauthn.assert_failed", target=action, detail=type(exc).__name__)
        return jsonify(error="WEBAUTHN_ASSERT_FAILED", message=str(exc)), 400


# ────────────────────────── Audit ──────────────────────────

@app.get("/api/audit")
def list_audit():
    if not role_allows(g.user["role"], "device.read"):
        return _forbid("device.read")
    raw_limit = request.args.get("limit", "100")
    try:
        limit = int(raw_limit)
    except (TypeError, ValueError):
        return jsonify(error="INVALID_LIMIT", message="limit muss eine Ganzzahl zwischen 1 und 500 sein"), 400
    if not 1 <= limit <= 500:
        return jsonify(error="INVALID_LIMIT", message="limit muss eine Ganzzahl zwischen 1 und 500 sein"), 400
    trace_id = request.args.get("trace_id", "").strip()
    if trace_id:
        return jsonify(audit=db_query("SELECT * FROM audit WHERE trace_id=? ORDER BY rowid DESC LIMIT ?", (trace_id, limit)))
    return jsonify(audit=db_query("SELECT * FROM audit ORDER BY rowid DESC LIMIT ?", (limit,)))


if __name__ == "__main__":
    if len(SECRET_KEY) < 32:
        raise RuntimeError("SECRET_KEY fehlt oder ist zu kurz (< 32 Zeichen).")
    if WEBAUTHN_MODE not in ("fido2", "disabled-dev"):
        raise RuntimeError("WEBAUTHN_MODE muss fido2 oder disabled-dev sein.")
    if WEBAUTHN_MODE == "disabled-dev" and not ALLOW_DEV_MODE:
        raise RuntimeError("disabled-dev erfordert ALLOW_DEV_MODE=1.")
    init_db()
    init_revocation_table()
    init_regulation_tables()
    print(f"Auth-Service auf :{AUTH_PORT} (WEBAUTHN_MODE={WEBAUTHN_MODE})")
    app.run(host="0.0.0.0", port=AUTH_PORT, debug=False)
