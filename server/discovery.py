#!/usr/bin/env python3
"""DinGelSchwinG NEXUS-BUILDER – Discovery-Scanner (WS, Port 8766).

Scan-Quellen (alle echt, ohne Hardware leer statt simuliert):
  - USB-Dongles: /sys uevent → VID/PID, autoBindable via Interlock-Whitelist
  - mDNS/SSDP:   Broadcast-Query (kürzt bei Socket-Fehlern leer ab)
  - BLE:         bluetoothctl (nur wenn vorhanden, sonst ehrlich übersprungen)

Protokoll (JSON):
  Server → {t:'snapshot', nodes:[…]}  bei Verbindungsstart
           {t:'update', node:{…}}     bei Änderungen (Label/RSSI/Neu/Weg)
  Client → {op:'rescan'}
RBAC: mindestens L1; bei zu vielen Clients: Close 1013 (BUSY).
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import socket
import subprocess
import sys

sys.path.insert(0, os.path.dirname(__file__))

import websockets  # noqa: E402
from common import (  # noqa: E402
    DISCOVERY_PORT,
    ws_query,
    SCAN_MAX_CLIENTS,
    USB_VID_WHITELIST,
    audit,
    init_db,
    role_allows,
    set_status,
    verify_token,
)

SCAN_INTERVAL = 5.0
_clients: set = set()
_lock = asyncio.Lock()


# ────────────────────────── Scan-Quellen ──────────────────────────

def scan_usb_dongles() -> list[dict]:
    nodes: list[dict] = []
    base = "/sys/class/tty"
    if not os.path.isdir(base):  # Nicht-Linux: leer statt Crash
        return nodes
    for name in sorted(os.listdir(base)):
        uevent = os.path.join(base, name, "uevent")
        if not os.path.isfile(uevent):
            continue
        try:
            with open(uevent, "r", encoding="ascii", errors="ignore") as f:
                content = f.read()
            product = next((l.split("=", 1)[1].strip() for l in content.splitlines() if l.startswith("PRODUCT=")), "")
            fields = product.replace(":", "/").split("/")
            if len(fields) < 2:
                continue
            vid, pid = int(fields[0], 16), int(fields[1], 16)
            nodes.append({
                "id": f"usb-{vid:04x}-{pid:04x}",
                "type": "usb_dongle",
                "label": f"ttyACM {vid:04x}:{pid:04x}",
                "vid": vid, "pid": pid,
                "autoBindable": vid in USB_VID_WHITELIST,
            })
        except (OSError, ValueError):
            continue
    return nodes


def scan_network_mdns(timeout: float = 2.0) -> list[dict]:
    """Minimale mDNS-Broadcast-Query; ohne Antworten: [] (ehrlich)."""
    nodes: list[dict] = []
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.setsockopt(socket.IPPROTO_IP, socket.IP_MULTICAST_TTL, 255)
        sock.settimeout(timeout)
        try:
            sock.bind(("", 5353))
            membership = socket.inet_aton("224.0.0.251") + socket.inet_aton("0.0.0.0")
            sock.setsockopt(socket.IPPROTO_IP, socket.IP_ADD_MEMBERSHIP, membership)
        except OSError:
            # Binding/join may be restricted in containers; sending remains best effort.
            pass
        # PTR-Query auf _services._dns-sd._udp.local (binär, RFC 6763)
        query = bytes.fromhex(
            "00000000 00000000 00000001 00000000".replace(" ", "")
        )
        # QNAME: _services._dns-sd._udp.local
        qname = b"".join(bytes([len(p)]) + p.encode() for p in
                         ["_services", "_dns-sd", "_udp", "local"]) + b"\x00"
        query += qname + bytes.fromhex("000f0001")  # TYPE PTR, CLASS IN
        sock.sendto(query, ("224.0.0.251", 5353))
        # Antworten sind in dieser Umgebung selten; wir warten kurz und
        # geben ehrlich leer zurück – der Socket wird IMMER geschlossen.
        try:
            while True:
                data, _ = sock.recvfrom(2048)
                if len(data) < 12:
                    continue
                nanswers = int.from_bytes(data[6:8], "big")
                if nanswers == 0:
                    continue
                # Nur Existenz signalisieren (volle Parsing = Feldausbau):
                nodes.append({"id": "mdns-services", "type": "mdns", "label": "mDNS-Dienste vorhanden"})
                break
        except socket.timeout:
            pass
        finally:
            sock.close()
    except OSError:
        pass  # z. B. kein Broadcast-Interface – ehrlich leer
    return nodes


def scan_ble(timeout: float = 4.0) -> list[dict]:
    if shutil.which("bluetoothctl") is None:
        return []
    try:
        out = subprocess.run(
            ["bluetoothctl", "devices", "Paired"],
            capture_output=True, text=True, timeout=timeout, check=False,
        ).stdout
    except (subprocess.SubprocessError, OSError):
        return []
    nodes: list[dict] = []
    for line in out.splitlines():
        parts = line.split(maxsplit=2)
        if len(parts) >= 3:
            nodes.append({"id": f"ble-{parts[0].lower()}", "type": "ble", "label": parts[2]})
    return nodes


def run_scan() -> list[dict]:
    nodes = scan_usb_dongles() + scan_network_mdns() + scan_ble()
    set_status("discovery:counts", {
        "usb": sum(1 for n in nodes if n["type"] == "usb_dongle"),
        "mdns": sum(1 for n in nodes if n["type"] == "mdns"),
        "ble": sum(1 for n in nodes if n["type"] == "ble"),
    })
    return nodes


# ────────────────────────── Server ──────────────────────────

async def _scan_loop(state: dict):
    while True:
        try:
            nodes = await asyncio.get_running_loop().run_in_executor(None, run_scan)
        except Exception:  # noqa: BLE001
            nodes = []
        previous = {n["id"]: n for n in state.get("nodes", [])}
        current = {n["id"]: n for n in nodes}
        changed = [node for node_id, node in current.items() if previous.get(node_id) != node]
        removed = sorted(set(previous) - set(current))
        async with _lock:
            state["nodes"] = nodes
            clients = list(_clients)
        for client in clients:
            try:
                for node in changed:
                    await client.send(json.dumps({"t": "update", "node": node}))
                for node_id in removed:
                    await client.send(json.dumps({"t": "remove", "id": node_id}))
            except Exception:  # noqa: BLE001
                async with _lock:
                    _clients.discard(client)
        await asyncio.sleep(SCAN_INTERVAL)


async def handler(websocket, path=None):
    token = ws_query(websocket, path).get("token", "")
    user = verify_token(token)
    if user is None or not role_allows(user["role"], "discovery.read"):
        try:
            await websocket.send(json.dumps({"t": "err", "error": "RBAC_DENIED"}))
        except Exception:  # noqa: BLE001
            pass
        await websocket.close(code=1008)
        return

    state = globals().get("_scan_state", {})
    async with _lock:
        if len(_clients) >= SCAN_MAX_CLIENTS:
            try:
                await websocket.send(json.dumps({"t": "err", "error": "BUSY"}))
            except Exception:  # noqa: BLE001
                pass
            await websocket.close(code=1013)
            return
        _clients.add(websocket)
        snapshot = list(state.get("nodes") or [])

    try:
        if state.get("nodes") is not None:
            await websocket.send(json.dumps({"t": "snapshot", "nodes": snapshot}))
        audit(user["sub"], user["role"], "discovery.connect")
        async for raw in websocket:
            try:
                if json.loads(raw).get("op") == "rescan":
                    nodes = await asyncio.get_running_loop().run_in_executor(None, run_scan)
                    async with _lock:
                        state["nodes"] = nodes
                    await websocket.send(json.dumps({"t": "snapshot", "nodes": nodes}))
            except (ValueError, TypeError):
                continue
    finally:
        async with _lock:
            _clients.discard(websocket)
        audit(user["sub"], user["role"], "discovery.disconnect")


async def main():
    global _scan_state
    _scan_state = {"nodes": None}
    init_db()
    print(f"Discovery-Scanner auf :{DISCOVERY_PORT}")
    _scan_state["nodes"] = await asyncio.get_running_loop().run_in_executor(None, run_scan)
    task = asyncio.create_task(_scan_loop(_scan_state))
    try:
        async with websockets.serve(handler, "0.0.0.0", DISCOVERY_PORT):
            await asyncio.Future()
    finally:
        task.cancel()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    except Exception as e:  # noqa: BLE001
        print(f"Discovery-Fehler: {e}", file=sys.stderr)
        sys.exit(1)
