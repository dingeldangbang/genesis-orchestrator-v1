#!/bin/bash
# DinGelSchwinG NEXUS-BUILDER – Reproduzierbarer Start
#
# Startet alle Plattform-Dienste (Auth :5000, PTY :8765, Discovery :8766,
# Status :8767) mit PID-/Log-Dateien. `./start.sh stop` beendet sie,
# `./start.sh status` zeigt den Zustand.
set -e
cd "$(dirname "$0")"

VENV=".gui-venv"
PIDDIR=".pids"
LOGDIR=".logs"
mkdir -p "$PIDDIR" "$LOGDIR"

export SECRET_KEY="${SECRET_KEY:-$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')}"
export AUTH_PORT="${AUTH_PORT:-5000}"
export PTY_PORT="${PTY_PORT:-8765}"
export DISCOVERY_PORT="${DISCOVERY_PORT:-8766}"
export STATUS_PORT="${STATUS_PORT:-8767}"

ensure_venv() {
  if [ ! -x "$VENV/bin/python" ]; then
    echo "→ Anlege virtuelle Umgebung …"
    python3 -m venv "$VENV"
    "$VENV/bin/pip" install --quiet --upgrade pip
    "$VENV/bin/pip" install --quiet -r server/requirements.txt
  fi
}

ensure_frontend() {
  if [ ! -d "node_modules" ]; then
    echo "→ npm ci …"
    npm ci
  fi
}

start_service() {
  local name="$1" script="$2"
  local pidfile="$PIDDIR/$name.pid"
  if [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "  · $name läuft bereits (PID $(cat "$pidfile"))"
    return 0
  fi
  "$VENV/bin/python" "server/$script" > "$LOGDIR/$name.log" 2>&1 &
  echo $! > "$pidfile"
  echo "  ✓ $name gestartet (PID $(cat "$pidfile"), Log: $LOGDIR/$name.log)"
}

stop_all() {
  for pidfile in "$PIDDIR"/*.pid; do
    [ -f "$pidfile" ] || continue
    local pid
    pid="$(cat "$pidfile")"
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      echo "  ✗ gestoppt (PID $pid)"
    fi
    rm -f "$pidfile"
  done
  echo "Alle Dienste gestoppt."
}

case "${1:-start}" in
  start)
    ensure_venv
    ensure_frontend
    start_service auth app.py
    start_service pty pty_bridge.py
    start_service discovery discovery.py
    start_service status status_board.py
    sleep 1
    echo ""
    echo "Plattform läuft:"
    echo "  Auth      → http://127.0.0.1:$AUTH_PORT  (Login: admin/admin, dev/dev, service/service, operator/operator)"
    echo "  PTY       → ws://127.0.0.1:$PTY_PORT/ws/terminal?token=<JWT>"
    echo "  Discovery → ws://127.0.0.1:$DISCOVERY_PORT/ws/discovery?token=<JWT>"
    echo "  Status    → ws://127.0.0.1:$STATUS_PORT/ws/status?token=<JWT>"
    echo ""
    echo "Frontend (separat): npm run dev  → http://localhost:5173  (proxied /api → Plattform)"
    ;;
  stop)
    stop_all
    ;;
  status)
    for pidfile in "$PIDDIR"/*.pid; do
      [ -f "$pidfile" ] || continue
      name="$(basename "$pidfile" .pid)"
      pid="$(cat "$pidfile")"
      if kill -0 "$pid" 2>/dev/null; then
        echo "  ✓ $name (PID $pid)"
      else
        echo "  ✗ $name (gestoppt)"
      fi
    done
    ;;
  *)
    echo "Usage: ./start.sh [start|stop|status]"
    exit 1
    ;;
esac
