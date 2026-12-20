#!/usr/bin/env python3
"""DinGelSchwinG NEXUS-BUILDER – Live-Status-Board (WS, Port 8767).

Präsenz (Join/Leave/Heartbeat) + Device-/Service-Status aus der
geteilten SQLite-Tabelle `device_status` (beschrieben u. a. von
PTY-Bridge und Discovery). Concurrent-safe: Broadcast iteriert über
Snapshots, Mutationen laufen unter asyncio.Lock (Fix nach
DictChangedSize-Resilienz-Test, siehe README Abschnitt 11).

Protokoll (JSON):
  Server → {t:'joined', you, clients:[…]}
           {t:'join'|{t:'leave', client}
           {t:'status', devices:{key: {value, ts}}}
  Client → {op:'heartbeat'} | {op:'status'}
RBAC: mindestens L1; bei zu vielen Clients: Close 1013 (BUSY).
"""
from __future__ import annotations

import asyncio
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import websockets  # noqa: E402
from common import (  # noqa: E402
    STATUS_PORT,
    ws_query,
    STATUS_MAX_CLIENTS,
    audit,
    get_status,
    init_db,
    role_allows,
    verify_token,
)

clients: dict = {}  # websocket -> {"id", "name"}
_lock = asyncio.Lock()


async def _broadcast(payload: dict, exclude=None):
    async with _lock:
        targets = [c for c in clients if c is not exclude]
    for client in targets:  # Snapshot-Iteration
        try:
            await client.send(json.dumps(payload))
        except Exception:  # noqa: BLE001
            async with _lock:
                clients.pop(client, None)


async def _status_loop():
    last = {}
    while True:
        try:
            current = get_status()
        except Exception:  # noqa: BLE001
            current = {}
        if current != last:
            last = current
            await _broadcast({"t": "status", "devices": current})
        await asyncio.sleep(2.0)


async def handler(websocket, path=None):
    token = ws_query(websocket, path).get("token", "")
    user = verify_token(token)
    if user is None or not role_allows(user["role"], "status.read"):
        try:
            await websocket.send(json.dumps({"t": "err", "error": "RBAC_DENIED"}))
        except Exception:  # noqa: BLE001
            pass
        await websocket.close(code=1008)
        return

    async with _lock:
        if len(clients) >= STATUS_MAX_CLIENTS:
            try:
                await websocket.send(json.dumps({"t": "err", "error": "BUSY"}))
            except Exception:  # noqa: BLE001
                pass
            await websocket.close(code=1013)
            return
        clients[websocket] = {"id": f"st-{id(websocket)}", "name": user["sub"]}
        joined_client = dict(clients[websocket])
        joined_snapshot = [dict(client) for client in clients.values()]
        existing_clients = [(client, dict(info)) for client, info in clients.items() if client is not websocket]

    try:
        await websocket.send(json.dumps({
            "t": "joined",
            "you": joined_client["id"],
            "clients": joined_snapshot,
        }))
        try:
            await websocket.send(json.dumps({"t": "status", "devices": get_status()}))
        except Exception:  # noqa: BLE001
            pass
        audit(user["sub"], user["role"], "status.join")
        for target, _info in existing_clients:  # immutable snapshot from locked insertion
            try:
                await target.send(json.dumps({"t": "join", "client": joined_client}))
            except Exception:  # noqa: BLE001
                async with _lock:
                    clients.pop(target, None)

        async for raw in websocket:
            try:
                msg = json.loads(raw)
            except (ValueError, TypeError):
                continue
            if msg.get("op") == "status":
                try:
                    await websocket.send(json.dumps({"t": "status", "devices": get_status()}))
                except Exception:  # noqa: BLE001
                    pass
            elif msg.get("op") == "heartbeat":
                pass
    finally:
        async with _lock:
            departed = clients.pop(websocket, None)
        audit(user["sub"], user["role"], "status.leave")
        if departed is not None:
            await _broadcast({"t": "leave", "client": departed})


async def main():
    init_db()
    print(f"Status-Board auf :{STATUS_PORT}")
    task = asyncio.create_task(_status_loop())
    try:
        async with websockets.serve(handler, "0.0.0.0", STATUS_PORT):
            await asyncio.Future()
    finally:
        task.cancel()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    except Exception as e:  # noqa: BLE001
        print(f"Status-Board-Fehler: {e}", file=sys.stderr)
        sys.exit(1)
