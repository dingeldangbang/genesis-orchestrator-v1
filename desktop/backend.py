#!/usr/bin/env python3
"""Lokaler Live-Status-Adapter für die Desktop-Konsole.

Dieser Dienst stellt ausschließlich Messwerte des laufenden Rechners bereit.
Er ist kein Demo-Backend: Geräte werden nicht erfunden, sondern nur der
aktuelle Host und die im Prozess bekannten Sessions werden ausgegeben.
Für Geräte im Netz bleibt eine produktive Discovery-/UHAL-Bridge erforderlich.

Start:
    python backend.py --host 127.0.0.1 --port 5000
"""
from __future__ import annotations

import argparse
import json
import os
import socket
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

STARTED = time.time()


def _json(handler: BaseHTTPRequestHandler, payload: Any, status: int = 200) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


def _memory_percent() -> float | None:
    try:
        values: dict[str, int] = {}
        with open("/proc/meminfo", encoding="utf-8") as stream:
            for line in stream:
                key, value = line.split(":", 1)
                values[key] = int(value.strip().split()[0])
        total = values["MemTotal"]
        available = values["MemAvailable"]
        return round((total - available) * 100 / total, 1)
    except (OSError, KeyError, ValueError, ZeroDivisionError):
        return None


def status_snapshot() -> dict[str, Any]:
    hostname = socket.gethostname()
    device = {
        "name": hostname,
        "hostname": hostname,
        "type": "desktop-host",
        "online": True,
        "source": "local-os",
        "last_seen": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    try:
        load = os.getloadavg()[0]
        cpu = round(min(100.0, load * 100 / max(1, os.cpu_count() or 1)), 1)
    except (AttributeError, OSError):
        cpu = None
    ram = _memory_percent()
    return {
        "devices": [device],
        "clients": [],
        "workflows": [],
        "tests": [],
        "system": {"cpu": cpu, "ram": ram,
                   "uptime_seconds": round(time.time() - STARTED)},
    }


class Handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:  # noqa: N802 (stdlib API)
        snapshot = status_snapshot()
        routes: dict[str, Any] = {
            "/api/health": {"ok": True, "service": "desktop-live-status"},
            "/api/devices": snapshot["devices"],
            "/api/clients": snapshot["clients"],
            "/api/workflows": snapshot["workflows"],
            "/api/tests": snapshot["tests"],
            "/api/system": snapshot["system"],
        }
        payload = routes.get(self.path)
        if payload is None:
            _json(self, {"error": "route not found"}, 404)
            return
        _json(self, payload)

    def log_message(self, fmt: str, *args: object) -> None:
        print(f"[live-status] {fmt % args}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Live-Status-Backend ohne Demodaten")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5000)
    args = parser.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Live-Status aktiv auf http://{args.host}:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
