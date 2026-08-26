#!/usr/bin/env python3
"""DinGelSchwinG NEXUS-BUILDER – PTY/Terminal-Bridge (WS, Port 8765).

Echte serial (pyserial) und SSH (paramiko) Sessions hinter RBAC +
VID/PID-Interlock-Whitelist. Protokoll (JSON):

  Client → {op:'open', kind:'serial'|'ssh', target:'/dev/ttyACM0'|'host:22'}
           {op:'input', data:'<text|b64>'}
           {op:'resize', cols:int, rows:int}
           {op:'close'}
  Server → {t:'opened', session, kind, target}
           {t:'data', data:'<b64>'}
           {t:'err', error:'<msg>'}
           {t:'closed', code:int}

Ohne /sys (z. B. CI/macOS) meldet die Bridge ehrlich "nicht verfügbar" –
keine simulierten Sessions.
"""
from __future__ import annotations

import asyncio
import base64
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))

import websockets  # noqa: E402
from common import (  # noqa: E402
    PTY_PORT,
    ws_query,
    SSH_KEY_PATH,
    USB_VID_WHITELIST,
    audit,
    init_db,
    role_allows,
    set_status,
    verify_token,
)

MAX_SESSIONS = 4
_sessions: set[str] = set()


# ────────────────────────── USB / Serial ──────────────────────────

def find_serial_devices() -> list[dict]:
    """Echte serielle Geräte mit VID/PID aus /sys (leer auf Nicht-Linux)."""
    out: list[dict] = []
    base = "/sys/class/tty"
    if not os.path.isdir(base):
        return out
    for name in sorted(os.listdir(base)):
        uevent = os.path.join(base, name, "uevent")
        if not os.path.isfile(uevent):
            continue
        try:
            with open(uevent, "r", encoding="ascii", errors="ignore") as f:
                content = f.read()
            product = ""
            for line in content.splitlines():
                if line.startswith("PRODUCT="):
                    product = line.split("=", 1)[1].strip()
            if not product or ":" not in product:
                continue
            vid_s, pid_s = product.split(":", 1)
            vid, pid = int(vid_s, 16), int(pid_s, 16)
            out.append({"name": name, "vid": vid, "pid": pid, "autoBindable": vid in USB_VID_WHITELIST})
        except (OSError, ValueError):
            continue
    return out


def open_serial(target: str):
    """Öffnet nur ge-whitelistete Geräte (Interlock, strict-by-default)."""
    try:
        import serial  # pyserial
    except ImportError:
        return None, "pyserial nicht installiert"

    if not os.path.exists(target):
        return None, f"Gerät {target} nicht vorhanden"
    devices = find_serial_devices()
    dev = next((d for d in devices if d["name"] == os.path.basename(target)), None)
    if dev is None:
        return None, f"Kein serielles USB-Gerät hinter {target} (kein /sys-Eintrag)"
    if dev["vid"] not in USB_VID_WHITELIST:
        return None, f"VID 0x{dev['vid']:04x} nicht in Interlock-Whitelist (strict-by-default)"
    ser = serial.Serial(port=target, baudrate=115200, timeout=1)
    return ser, None


# ────────────────────────── SSH ──────────────────────────

def open_ssh(target: str):
    """SSH via paramiko mit Key aus SSH_KEY_PATH (Dev: AutoAddPolicy)."""
    try:
        import paramiko
    except ImportError:
        return None, "paramiko nicht installiert"
    if not os.path.exists(SSH_KEY_PATH):
        return None, f"SSH-Key nicht vorhanden: {SSH_KEY_PATH}"
    host = target.split("@")[-1].split(":")[0]
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())  # Produktion: StrictHostKeyChecking
    try:
        client.connect(
            hostname=host,
            username=target.split("@")[0] if "@" in target else "root",
            key_filename=SSH_KEY_PATH,
            timeout=8,
            look_for_keys=False,
            allow_agent=False,
        )
        channel = client.invoke_shell()
        channel.settimeout(0.2)
        return (client, channel), None
    except Exception as e:  # noqa: BLE001
        return None, f"SSH-Verbindung fehlgeschlagen: {e}"


# ────────────────────────── Session-Loop ──────────────────────────

async def _pump(reader, writer, session_id: str):
    loop = asyncio.get_running_loop()
    while True:
        data = await loop.run_in_executor(None, reader.read, 512)
        if not data:
            break
        await writer.send(json.dumps({"t": "data", "data": base64.b64encode(data).decode()}))


async def handle_open(message: dict, writer, user: dict, session_id: str):
    kind = message.get("kind")
    target = str(message.get("target", ""))
    action = f"terminal.{kind}"
    if not role_allows(user["role"], action):
        audit(user["sub"], user["role"], "rbac.denied", target=f"{kind}:{target}")
        await writer.send(json.dumps({"t": "err", "error": "RBAC_DENIED"}))
        await writer.send(json.dumps({"t": "closed", "code": 1008}))
        return False

    if len(_sessions) >= MAX_SESSIONS:
        await writer.send(json.dumps({"t": "err", "error": "MAX_SESSIONS"}))
        return False

    error = None
    if kind == "serial":
        handle, error = open_serial(target)
    elif kind == "ssh":
        handle, error = open_ssh(target)
    else:
        error = f"Unbekannte Art: {kind}"

    if error:
        audit(user["sub"], user["role"], "terminal.denied", target=f"{kind}:{target}", detail=error)
        await writer.send(json.dumps({"t": "err", "error": error}))
        return False

    _sessions.add(session_id)
    set_status(f"pty:{session_id}", {"kind": kind, "target": target, "user": user["sub"], "state": "open"})
    audit(user["sub"], user["role"], "terminal.open", target=f"{kind}:{target}")
    await writer.send(json.dumps({"t": "opened", "session": session_id, "kind": kind, "target": target}))

    try:
        if kind == "serial":
            loop = asyncio.get_running_loop()
            pump = loop.create_task(_pump_serial(handle, writer))
            try:
                while True:
                    msg = json.loads(await writer.recv())
                    if msg.get("op") == "input":
                        handle.write((msg.get("data") or "").encode())
                        handle.flush()
                    elif msg.get("op") == "close":
                        break
            finally:
                pump.cancel()
        else:  # ssh
            client, channel = handle
            channel.setblocking(False)
            loop = asyncio.get_running_loop()
            pump = loop.create_task(_pump_ssh(channel, writer))
            try:
                while True:
                    msg = json.loads(await writer.recv())
                    if msg.get("op") == "input":
                        channel.sendall((msg.get("data") or "").encode())
                    elif msg.get("op") == "close":
                        break
            finally:
                pump.cancel()
                channel.close()
                client.close()
    except Exception as e:  # noqa: BLE001
        try:
            await writer.send(json.dumps({"t": "err", "error": str(e)}))
        except Exception:  # noqa: BLE001
            pass
    finally:
        _sessions.discard(session_id)
        set_status(f"pty:{session_id}", {"state": "closed"})
        try:
            await writer.send(json.dumps({"t": "closed", "code": 1000}))
        except Exception:  # noqa: BLE001
            pass
    return True


async def _pump_serial(ser, writer):
    loop = asyncio.get_running_loop()
    while True:
        data = await loop.run_in_executor(None, ser.read, 512)
        if data:
            await writer.send(json.dumps({"t": "data", "data": base64.b64encode(data).decode()}))
        await asyncio.sleep(0.01)


async def _pump_ssh(channel, writer):
    loop = asyncio.get_running_loop()
    while True:
        data = await loop.run_in_executor(None, channel.recv, 512)
        if not data:
            break
        await writer.send(json.dumps({"t": "data", "data": base64.b64encode(data).decode()}))


async def handler(websocket, path=None):
    token = ws_query(websocket, path).get("token", "")
    user = verify_token(token)
    if user is None:
        await websocket.send(json.dumps({"t": "err", "error": "UNAUTHORIZED"}))
        await websocket.close(code=1008)
        return
    session_id = f"sess-{os.urandom(4).hex()}"
    try:
        async for raw in websocket:
            try:
                msg = json.loads(raw)
            except (TypeError, ValueError):
                await websocket.send(json.dumps({"t": "err", "error": "INVALID_JSON"}))
                continue
            if msg.get("op") == "open":
                alive = await handle_open(msg, websocket, user, session_id)
                if not alive:
                    break
    finally:
        _sessions.discard(session_id)


async def main():
    init_db()
    print(f"PTY-Bridge auf :{PTY_PORT}")
    async with websockets.serve(handler, "0.0.0.0", PTY_PORT):
        await asyncio.Future()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except (KeyboardInterrupt, asyncio.CancelledError):
        pass
    except Exception as e:  # noqa: BLE001
        print(f"PTY-Bridge-Fehler: {e}", file=sys.stderr)
        sys.exit(1)
