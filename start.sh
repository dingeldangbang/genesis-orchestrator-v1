#!/usr/bin/env bash
# DinGelSchwinG – Genesis Orchestrator v1.13.0 – Startskript
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"; cd "$ROOT"
PIDDIR="$ROOT/.pids"; LOGDIR="$ROOT/.logs"; VENV="$ROOT/.gui-venv"; PY="$VENV/bin/python"
if [ "${1:-}" = stop ]; then
  if [ -d "$PIDDIR" ]; then
    for pf in "$PIDDIR"/*.pid; do
      [ -f "$pf" ] || continue
      PID="$(cat "$pf")"
      if kill -0 "$PID" 2>/dev/null; then kill "$PID" 2>/dev/null || true; echo "Gestoppt: $(basename "$pf" .pid) (PID $PID)"; fi
      rm -f "$pf"
    done
  fi
  exit 0
fi
if [ -f "$ROOT/deploy/.env" ]; then set -a; . "$ROOT/deploy/.env"; set +a; fi
if [ -z "${SECRET_KEY:-}" ] || [ "${#SECRET_KEY}" -lt 32 ]; then
  echo "FEHLER: SECRET_KEY fehlt oder ist < 32 Zeichen. Kopiere deploy/.env.example und setze ein Secret." >&2; exit 1
fi
if [ "${1:-}" = --docker ]; then docker compose --env-file deploy/.env up -d --build; echo "✅ Docker-Stack gestartet."; exit 0; fi
mkdir -p "$PIDDIR" "$LOGDIR"
if [ ! -x "$PY" ]; then python3 -m venv "$VENV"; "$VENV/bin/pip" install --upgrade pip; "$VENV/bin/pip" install -r server/requirements.txt; fi
start_svc() {
  local name="$1"; shift; local pidfile="$PIDDIR/${name}.pid"
  if [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then echo "Läuft bereits: $name (PID $(cat "$pidfile"))"; return; fi
  nohup "$@" >"$LOGDIR/${name}.log" 2>&1 & echo $! >"$pidfile"
  echo "Gestartet: $name (PID $!, Log: .logs/${name}.log)"
}
start_svc auth "$PY" server/app.py
start_svc pty_bridge "$PY" server/pty_bridge.py
start_svc discovery "$PY" server/discovery.py
start_svc status_board "$PY" server/status_board.py
if [ -d node_modules ] && [ -d dist ]; then start_svc frontend npm run preview -- --host 0.0.0.0 --port 4173; else echo "Hinweis: npm ci && npm run build für das Frontend ausführen."; fi
echo "✅ Plattform-Dienste gestartet. Logs: make logs · Stop: ./start.sh stop"
