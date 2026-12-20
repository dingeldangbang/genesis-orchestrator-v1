"""SQLite-backed JWT revocation by `jti` for immediate logout."""
from __future__ import annotations
import threading
import time
from common import audit, db_exec, db_query

_init_lock = threading.Lock()
_initialized = False

def init_revocation_table() -> None:
    global _initialized
    if _initialized: return
    with _init_lock:
        if _initialized: return
        db_exec('''CREATE TABLE IF NOT EXISTS revoked_tokens (
            jti TEXT PRIMARY KEY, actor TEXT NOT NULL, expires_at REAL NOT NULL)''')
        _initialized = True

def prune_expired() -> None:
    init_revocation_table()
    db_exec('DELETE FROM revoked_tokens WHERE expires_at < ?', (time.time(),))

def revoke_token(jti: str, expires_at: float, actor: str, role: str) -> None:
    if not jti: return
    init_revocation_table()
    if float(expires_at) <= time.time(): return
    db_exec('INSERT OR REPLACE INTO revoked_tokens (jti,actor,expires_at) VALUES (?,?,?)', (jti, actor, float(expires_at)))
    audit(actor, role, 'auth.logout', target=jti[:12])

def is_revoked(jti: str | None) -> bool:
    if not jti: return False
    init_revocation_table()
    rows = db_query('SELECT 1 FROM revoked_tokens WHERE jti=? AND expires_at>?', (jti, time.time()))
    return bool(rows)
