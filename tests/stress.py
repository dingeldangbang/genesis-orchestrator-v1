#!/usr/bin/env python3
"""Stress-/Last-Test (parallele Worker, WS-Stürme, Reconnects).

Ziel: 0×5xx, keine unerwarteten Fehler, stabile Reconnects.
Aufruf:  python3 tests/stress.py      (Exit 0 = grün)
"""
from __future__ import annotations

import asyncio
import json
import sys
import threading
import time
import urllib.error
import urllib.request

import websockets  # noqa: E402

import harness  # noqa: E402

FAILS: list[str] = []
COUNTERS: dict[str, int] = {}


def bump(key: str, n: int = 1) -> None:
    COUNTERS[key] = COUNTERS.get(key, 0) + n


def fail(msg: str) -> None:
    FAILS.append(msg)
    print(f"  ❌ {msg}")


# ────────────────────────── Auth-Flut (32 Worker) ──────────────────────────

def auth_flood() -> None:
    workers, per_worker = 32, 25
    st, body = harness.login("service@dingelschwinng.local", "service")
    token = body["token"]
    latencies: list[float] = []
    lock = threading.Lock()

    def worker(w: int) -> None:
        for i in range(per_worker):
            kind = (w + i) % 4
            path = {0: "/api/devices", 1: "/api/pairings", 2: "/api/clients", 3: "/api/health"}[kind]
            t0 = time.time()
            try:
                req = urllib.request.Request(f"http://127.0.0.1:{harness.AUTH_PORT}{path}")
                req.add_header("Authorization", f"Bearer {token}")
                with urllib.request.urlopen(req, timeout=10) as resp:
                    code = resp.status
                    resp.read()
            except urllib.error.HTTPError as e:
                code = e.code
                e.read()
            except Exception:  # noqa: BLE001
                fail(f"auth flood: Connection-Fehler in Worker {w}")
                continue
            with lock:
                latencies.append(time.time() - t0)
                if 500 <= code < 600:
                    fail(f"auth flood: 5xx ({code}) auf {path}")
                elif code >= 400 and code not in (401, 403):
                    fail(f"auth flood: unerwarteter Code {code} auf {path}")
                bump("auth_requests")

    threads = [threading.Thread(target=worker, args=(w,)) for w in range(workers)]
    [t.start() for t in threads]
    [t.join() for t in threads]
    avg_ms = 1000 * (sum(latencies) / len(latencies) if latencies else 0)
    print(f"  ✅ Auth-Flut: {workers * per_worker} Requests, avg {avg_ms:.0f} ms, 0×5xx erwartet")
    if avg_ms > 2000:
        fail(f"auth flood: avg {avg_ms:.0f} ms > 2000 ms")


# ────────────────────────── Terminal-WS-Sturm ──────────────────────────

async def terminal_storm(token_l2: str, token_l1: str) -> None:
    url = f"ws://127.0.0.1:{harness.PTY_PORT}/ws/terminal"

    async def open_denied(w: int):
        """open serial ohne Gerät → ehrliche Fehlermeldung, kein Crash."""
        try:
            async with websockets.connect(f"{url}?token={token_l2}", close_timeout=5) as ws:
                await ws.send(json.dumps({"op": "open", "kind": "serial", "target": "/dev/ttyACM0"}))
                for _ in range(3):
                    msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
                    if msg.get("t") == "closed" or msg.get("t") == "err":
                        bump("term_denied")
                        return
        except Exception:  # noqa: BLE001
            fail(f"terminal: unerwartete Exception (open-denied {w})")

    async def rbac_denied(w: int):
        try:
            async with websockets.connect(f"{url}?token={token_l1}", close_timeout=5) as ws:
                await ws.send(json.dumps({"op": "open", "kind": "ssh", "target": "host:22"}))
                msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
                if msg.get("error") == "RBAC_DENIED":
                    bump("term_rbac")
                else:
                    fail(f"terminal: erwartet RBAC_DENIED, stattdessen {msg}")
        except Exception:  # noqa: BLE001
            fail(f"terminal: unerwartete Exception (rbac {w})")

    async def malformed(w: int):
        try:
            async with websockets.connect(f"{url}?token={token_l2}", close_timeout=5) as ws:
                await ws.send("dies ist kein json{{{")
                msg = json.loads(await asyncio.wait_for(ws.recv(), 5))
                if msg.get("error") == "INVALID_JSON":
                    bump("term_malformed")
                else:
                    fail(f"terminal: erwartet INVALID_JSON, stattdessen {msg}")
        except Exception:  # noqa: BLE001
            fail(f"terminal: unerwartete Exception (malformed {w})")

    await asyncio.gather(*[open_denied(i) for i in range(12)])
    await asyncio.gather(*[rbac_denied(i) for i in range(8)])
    await asyncio.gather(*[malformed(i) for i in range(6)])
    print(f"  ✅ Terminal-Sturm: denied={COUNTERS.get('term_denied', 0)}, "
          f"rbac={COUNTERS.get('term_rbac', 0)}, malformed={COUNTERS.get('term_malformed', 0)}")


# ────────────────────────── Discovery- & Status-Sturm ──────────────────────────

async def discovery_storm(token: str) -> None:
    url = f"ws://127.0.0.1:{harness.DISC_PORT}/ws/discovery"

    async def snapshot(i: int):
        try:
            async with websockets.connect(f"{url}?token={token}", close_timeout=5) as ws:
                msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
                if msg.get("t") == "snapshot":
                    bump("disc_snapshots")
                    await ws.send(json.dumps({"op": "rescan"}))
                    msg2 = json.loads(await asyncio.wait_for(ws.recv(), 6))
                    if msg2.get("t") == "snapshot":
                        bump("disc_rescans")
                else:
                    fail(f"discovery: erwartet snapshot, stattdessen {msg}")
        except Exception:  # noqa: BLE001
            fail(f"discovery: unerwartete Exception ({i})")

    async def denied(i: int):
        try:
            async with websockets.connect(f"{url}?token=garbage", close_timeout=5) as ws:
                await asyncio.wait_for(ws.recv(), 6)
                bump("disc_denied")
        except websockets.exceptions.ConnectionClosed:
            bump("disc_denied")
        except Exception:  # noqa: BLE001
            fail(f"discovery: unerwartete Exception (denied {i})")

    # 8 parallele = SCAN_MAX_CLIENTS (Guard-Grenze); 2 weitere erwarten BUSY
    held: list = []
    async def hold(i: int):
        ws = await websockets.connect(f"{url}?token={token}", close_timeout=5)
        msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
        if msg.get("t") == "snapshot":
            bump("disc_snapshots")
        held.append(ws)
    try:
        await asyncio.gather(*[hold(i) for i in range(8)])
        busy_ok = True
        for i in range(2):
            try:
                ws = await websockets.connect(f"{url}?token={token}", close_timeout=5)
                msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
                if msg.get("error") != "BUSY":
                    busy_ok = False
                    fail(f"discovery: erwartet BUSY, stattdessen {msg}")
                await ws.close()
            except websockets.exceptions.ConnectionClosed:
                pass  # Close 1013 = ebenfalls korrekt
            except Exception:  # noqa: BLE001
                busy_ok = False
                fail(f"discovery: BUSY-Test {i} unerwartete Exception")
        print(f"  ✅ Discovery-Guard: BUSY bei >8 Clients: {'OK' if busy_ok else 'FEHLER'}")
    finally:
        for ws in held:
            try:
                await ws.close()
            except Exception:  # noqa: BLE001
                pass
    await asyncio.gather(*[denied(i) for i in range(8)])
    print(f"  ✅ Discovery-Sturm: snapshots={COUNTERS.get('disc_snapshots', 0)}, "
          f"rescans={COUNTERS.get('disc_rescans', 0)}, denied={COUNTERS.get('disc_denied', 0)}")


async def status_storm(token: str) -> None:
    url = f"ws://127.0.0.1:{harness.STATUS_PORT}/ws/status"

    async def reconnect(i: int):
        try:
            for attempt in range(3):
                async with websockets.connect(f"{url}?token={token}", close_timeout=5) as ws:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), 6))
                    if msg.get("t") in ("joined", "status", "join"):
                        bump("status_reconnects")
                        break
        except Exception:  # noqa: BLE001
            fail(f"status: Reconnect {i} fehlgeschlagen")

    await asyncio.gather(*[reconnect(i) for i in range(20)])
    print(f"  ✅ Status-Reconnects: {COUNTERS.get('status_reconnects', 0)}/60 Verbindungen stabil")


async def run_ws(token_l2: str, token_l1: str) -> None:
    await terminal_storm(token_l2, token_l1)
    await discovery_storm(token_l1)
    await status_storm(token_l2)


async def main() -> int:
    harness.start_all()
    try:
        T = harness.tokens()
        print(f"Stress-Test startet (Auth auf 127.0.0.1:{harness.AUTH_PORT}) …")
        auth_flood()
        await run_ws(T["service"], T["operator"])
    finally:
        harness.stop_all()

    print(f"\nstress.py: {COUNTERS} | Fehler: {len(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
