"""RollerGuard Pro – FastAPI Backend (REST + WebSocket).

Host-seitiges Pendant zur App (src/lib/rollerguard/). Der Agent startet
beim Server-Start und durchsucht in einem echten Hintergrund-Loop alle
verfügbaren Quellen für die aktiven Whitelist-Geräte.
"""
import asyncio
import logging
from contextlib import asynccontextmanager
import os
import time

import jwt
from fastapi import Body, Depends, FastAPI, Header, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from agents.universal_agent import UniversalAgent
from models import DeviceAction, DeviceSearch
from services.source_manager import SourceManager

logging.basicConfig(level=logging.INFO)

SECRET_KEY = os.environ.get("SECRET_KEY", "").strip()
AUTH_REQUIRED = os.environ.get("ROLLERGUARD_AUTH_REQUIRED", "1") == "1"
ROLE_RANK = {"L0": 0, "L1": 1, "L2": 2, "L3": 3, "L4": 4, "L5": 5}
HIGH_RISK_ACTIONS = {"motor_off", "battery_disconnect"}
agent = UniversalAgent()

@asynccontextmanager
async def lifespan(_app: FastAPI):
    if AUTH_REQUIRED and len(SECRET_KEY) < 32:
        raise RuntimeError("SECRET_KEY fehlt (< 32 Zeichen); Auth bleibt fail-closed.")
    task = asyncio.create_task(agent.run_background_loop())
    logging.info("RollerGuard Agent started")
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass

app = FastAPI(title="RollerGuard Pro API", version="1.13.0", lifespan=lifespan)


def _verify_jwt(token: str | None) -> dict | None:
    if not token or len(SECRET_KEY) < 32:
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=["HS256"])
        return payload if payload.get("role") in ROLE_RANK and payload.get("sub") else None
    except jwt.PyJWTError:
        return None


def require_auth(authorization: str | None = Header(default=None)) -> dict:
    if not AUTH_REQUIRED:
        return {"sub": "test", "role": "L5"}
    user = _verify_jwt((authorization or "").removeprefix("Bearer ").strip())
    if user is None:
        raise HTTPException(status_code=401, detail="UNAUTHORIZED")
    return user


def require_role(min_role: str):
    def dependency(user: dict = Depends(require_auth)) -> dict:
        if ROLE_RANK.get(user.get("role", "L0"), 0) < ROLE_RANK[min_role]:
            raise HTTPException(status_code=403, detail=f"RBAC_DENIED: Rolle {min_role} erforderlich")
        return user
    return dependency

# Echte Basis-Kennzahlen für /health und /metrics (Prometheus-Textformat).
_START_TIME = time.time()
_REQUESTS_TOTAL = {"count": 0}


@app.middleware("http")
async def _count_requests(request, call_next):  # noqa: ANN001, ANN202
    _REQUESTS_TOTAL["count"] += 1
    return await call_next(request)


_cors_origins = [v.strip() for v in os.environ.get("CORS_ORIGINS", "").split(",") if v.strip()]
if _cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors_origins,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )


@app.get("/health")
async def health() -> dict:
    """Lebendigkeit + Laufzeit des Backends (echte Werte)."""
    return {
        "status": "ok",
        "service": "rollerguard-backend",
        "version": app.version,
        "uptime_s": round(time.time() - _START_TIME, 2),
    }


@app.get("/metrics")
async def metrics() -> PlainTextResponse:
    """Prometheus-Textformat mit echten Laufzeit-Kennzahlen."""
    uptime_s = time.time() - _START_TIME
    lines = [
        "# HELP rollerguard_uptime_seconds Laufzeit des Backends in Sekunden.",
        "# TYPE rollerguard_uptime_seconds counter",
        f"rollerguard_uptime_seconds {uptime_s:.2f}",
        "# HELP rollerguard_requests_total Verarbeitete HTTP-Anfragen.",
        "# TYPE rollerguard_requests_total counter",
        f"rollerguard_requests_total {_REQUESTS_TOTAL['count']}",
        "# HELP rollerguard_whitelist_devices Geräte in der Whitelist.",
        "# TYPE rollerguard_whitelist_devices gauge",
        f"rollerguard_whitelist_devices {len(agent.get_whitelist())}",
    ]
    return PlainTextResponse("\n".join(lines) + "\n", media_type="text/plain; version=0.0.4")


@app.post("/api/search")
async def search_device(search: DeviceSearch, _user: dict = Depends(require_role("L1"))) -> dict:
    """Durchsucht alle verfügbaren Quellen nach einem Gerät (real)."""
    return await agent.comprehensive_search(search.device_id, search.context)


@app.post("/api/action")
async def execute_action(action: DeviceAction, user: dict = Depends(require_role("L2"))) -> dict:
    if action.type in HIGH_RISK_ACTIONS and ROLE_RANK[user["role"]] < ROLE_RANK["L3"]:
        raise HTTPException(status_code=403, detail=f"RBAC_DENIED: {action.type} erfordert Rolle L3")
    """Führt eine Aktion auf dem Zielgerät aus (nur mit Freigabe)."""
    result = await agent.execute_action(action)
    await agent.log_action(action.model_dump(), result)
    return result


@app.websocket("/ws/agent")
async def agent_websocket(websocket: WebSocket) -> None:
    """Echtzeit-Kommunikation mit dem Agenten."""
    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_text()
            response = await agent.process_command(data)
            await websocket.send_json(response)
    except WebSocketDisconnect:
        logging.info("Agent-WebSocket getrennt (Client)")


@app.get("/api/hardware")
async def get_hardware_status() -> dict:
    """Ehrlicher Status aller Quellen (keine Simulation)."""
    return SourceManager().hardware_status()


@app.get("/api/logs")
async def get_logs(limit: int = 100, _user: dict = Depends(require_role("L1"))) -> list:
    return agent.get_logs(limit)


@app.get("/api/whitelist")
async def get_whitelist(_user: dict = Depends(require_role("L1"))) -> list:
    return agent.get_whitelist()


@app.post("/api/whitelist")
async def update_whitelist(devices: list = Body(..., embed=False), _user: dict = Depends(require_role("L2"))) -> dict:
    """Überschreibt/erweitert die Whitelist (Body: nackte Geräteliste)."""
    return agent.update_whitelist(devices)
