"""FIDO2 registration and assertion helpers backed by the platform SQLite DB.

Challenges are single-use, short-lived and bound to the authenticated actor and
critical action. All cryptographic verification is delegated to python-fido2.
"""
from __future__ import annotations

import base64
import json
import os
import secrets
import time
from typing import Any

from common import audit, db_exec, db_query, now_iso

RP_ID = os.environ.get("WEBAUTHN_RP_ID", "localhost").strip()
RP_NAME = os.environ.get("WEBAUTHN_RP_NAME", "DinGelSchwinG")
TTL_REGISTER = 120
TTL_AUTH = 60


def _ensure_tables() -> None:
    db_exec("CREATE TABLE IF NOT EXISTS webauthn_credentials (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT NOT NULL, credential_id TEXT UNIQUE NOT NULL, public_key TEXT NOT NULL, sign_count INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)")
    db_exec("CREATE TABLE IF NOT EXISTS webauthn_states (state_id TEXT PRIMARY KEY, kind TEXT NOT NULL, actor TEXT NOT NULL, action TEXT, state_json TEXT NOT NULL, expires_at REAL NOT NULL)")
    db_exec("DELETE FROM webauthn_states WHERE expires_at < ?", (time.time(),))


def _server():
    from fido2.server import Fido2Server
    from fido2.webauthn import PublicKeyCredentialRpEntity
    if not RP_ID:
        raise RuntimeError("WEBAUTHN_RP_ID muss gesetzt sein.")
    return Fido2Server(PublicKeyCredentialRpEntity(id=RP_ID, name=RP_NAME))


def _jsonable(obj: Any) -> Any:
    if isinstance(obj, (bytes, bytearray)):
        return {"$bytes": base64.urlsafe_b64encode(bytes(obj)).decode("ascii").rstrip("=")}
    if isinstance(obj, dict):
        return {str(k): _jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_jsonable(v) for v in obj]
    if hasattr(obj, "value") and isinstance(obj.value, str):
        return obj.value
    return obj


def _restore(obj: Any) -> Any:
    if isinstance(obj, dict):
        if set(obj) == {"$bytes"}:
            v = obj["$bytes"]
            return base64.urlsafe_b64decode(v + "=" * (-len(v) % 4))
        return {k: _restore(v) for k, v in obj.items()}
    if isinstance(obj, list): return [_restore(v) for v in obj]
    return obj


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("ascii").rstrip("=")


def _credential_rows(email: str) -> list[dict]:
    _ensure_tables()
    return db_query("SELECT credential_id, public_key, sign_count, created_at FROM webauthn_credentials WHERE user_email=?", (email.lower(),))


def list_credentials(email: str) -> list[dict]:
    return [{"credentialId": r["credential_id"], "signCount": int(r["sign_count"]), "createdAt": r["created_at"]} for r in _credential_rows(email)]


def _store_state(kind: str, actor: str, action: str | None, state: dict, ttl: int) -> str:
    _ensure_tables()
    state_id = secrets.token_urlsafe(24)
    db_exec("INSERT INTO webauthn_states(state_id,kind,actor,action,state_json,expires_at) VALUES(?,?,?,?,?,?)", (state_id, kind, actor.lower(), action, json.dumps(_jsonable(state)), time.time() + ttl))
    return state_id


def _take_state(state_id: str, kind: str, actor: str, action: str | None = None) -> dict:
    _ensure_tables()
    args: tuple = (state_id, kind, actor.lower())
    sql = "SELECT state_json, expires_at FROM webauthn_states WHERE state_id=? AND kind=? AND actor=?"
    if action is not None:
        sql += " AND action=?"; args += (action,)
    rows = db_query(sql, args)
    if not rows or float(rows[0]["expires_at"]) < time.time():
        db_exec("DELETE FROM webauthn_states WHERE state_id=?", (state_id,))
        raise ValueError("STATE_INVALID_OR_EXPIRED")
    # Delete before verification: all attempts consume the state.
    db_exec("DELETE FROM webauthn_states WHERE state_id=?", (state_id,))
    return _restore(json.loads(rows[0]["state_json"]))


def register_begin(email: str, display_name: str, role: str) -> dict:
    from fido2.webauthn import PublicKeyCredentialUserEntity, UserVerificationRequirement
    server = _server()
    rows = _credential_rows(email)
    from fido2.webauthn import AttestedCredentialData
    existing = [AttestedCredentialData(base64.b64decode(r["public_key"])) for r in rows]
    user = PublicKeyCredentialUserEntity(id=email.lower().encode(), name=email.lower(), display_name=display_name or email)
    options, state = server.register_begin(user, credentials=existing, user_verification=UserVerificationRequirement.PREFERRED)
    state_id = _store_state("register", email, None, state, TTL_REGISTER)
    audit(email, role, "webauthn.register_begin")
    return {"stateId": state_id, "publicKey": dict(options)["publicKey"]}


def register_complete(email: str, role: str, state_id: str, response: dict) -> dict:
    from fido2.webauthn import AttestedCredentialData
    state = _take_state(state_id, "register", email)
    result = _server().register_complete(state, response)
    credential = result.credential_data
    if credential is None: raise ValueError("CREDENTIAL_DATA_MISSING")
    credential_id = _b64(bytes(credential.credential_id))
    public_data = base64.b64encode(bytes(credential)).decode("ascii")
    try:
        db_exec("INSERT INTO webauthn_credentials(user_email,credential_id,public_key,sign_count,created_at) VALUES(?,?,?,?,?)", (email.lower(), credential_id, public_data, int(result.counter), now_iso()))
    except Exception as exc:
        raise ValueError("CREDENTIAL_ALREADY_REGISTERED") from exc
    audit(email, role, "webauthn.register_complete", target=credential_id[:16])
    return {"ok": True, "credentialId": credential_id, "signCount": int(result.counter)}


def authenticate_begin(email: str, action: str, role: str) -> dict:
    from fido2.webauthn import AttestedCredentialData, UserVerificationRequirement
    rows = _credential_rows(email)
    if not rows: raise ValueError("CREDENTIAL_NOT_ENROLLED")
    credentials = [AttestedCredentialData(base64.b64decode(r["public_key"])) for r in rows]
    options, state = _server().authenticate_begin(credentials=credentials, user_verification=UserVerificationRequirement.PREFERRED)
    state_id = _store_state("authenticate", email, action, state, TTL_AUTH)
    audit(email, role, "webauthn.authenticate_begin", target=action)
    return {"stateId": state_id, "publicKey": dict(options)["publicKey"]}


def authenticate_complete(email: str, action: str, role: str, state_id: str, response: dict) -> bool:
    from fido2.webauthn import AttestedCredentialData, AuthenticatorData
    state = _take_state(state_id, "authenticate", email, action)
    rows = _credential_rows(email)
    if not rows: raise ValueError("CREDENTIAL_NOT_ENROLLED")
    credentials = [AttestedCredentialData(base64.b64decode(r["public_key"])) for r in rows]
    matched = _server().authenticate_complete(state, credentials, response)
    credential_id = _b64(bytes(matched.credential_id))
    row = next((r for r in rows if r["credential_id"] == credential_id), None)
    if row is None: raise ValueError("CREDENTIAL_UNKNOWN")
    auth_data = response.get("response", {}).get("authenticatorData", "")
    if not isinstance(auth_data, str): raise ValueError("ASSERTION_INVALID")
    raw = base64.urlsafe_b64decode(auth_data + "=" * (-len(auth_data) % 4))
    count = int(AuthenticatorData(raw).counter)
    old = int(row["sign_count"])
    if not (count > old or (count == 0 and old == 0)):
        raise ValueError("REPLAY_SIGN_COUNT")
    db_exec("UPDATE webauthn_credentials SET sign_count=? WHERE credential_id=?", (count, credential_id))
    audit(email, role, "webauthn.authenticate_complete", target=action)
    return True
