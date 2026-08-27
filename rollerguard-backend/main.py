"""RollerGuard Pro – FastAPI Backend (REST + WebSocket).

Host-seitiges Pendant zur App (src/lib/rollerguard/). Der Agent startet
beim Server-Start und durchsucht in einem echten Hintergrund-Loop alle
verfügbaren Quellen für die aktiven Whitelist-Geräte.
"""
import asyncio
import logging
import time

from fastapi import Body, FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from agents.universal_agent import UniversalAgent
from models import DeviceAction, DeviceSearch
from services.source_manager import SourceManager

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="RollerGuard Pro API", version="1.0.0")
agent = UniversalAgent()

# Echte Basis-Kennzahlen für /health und /metrics (Prometheus-Textformat).
_START_TIME = time.time()
_REQUESTS_TOTAL = {"count": 0}


@app.middleware("http")
async def _count_requests(request, call_next):  # noqa: ANN001, ANN202
    _REQUESTS_TOTAL["count"] += 1
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup_event() -> None:
    """Agent startet beim Server-Start (echter Hintergrund-Loop)."""
    asyncio.create_task(agent.run_background_loop())
    logging.info("RollerGuard Agent started")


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
async def search_device(search: DeviceSearch) -> dict:
    """Durchsucht alle verfügbaren Quellen nach einem Gerät (real)."""
    return await agent.comprehensive_search(search.device_id, search.context)


@app.post("/api/action")
async def execute_action(action: DeviceAction) -> dict:
    """Führt eine Aktion auf dem Zielgerät aus (nur mit Freigabe)."""
    result = await agent.execute_action(action)
    await agent.log_action(action.dict(), result)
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
async def get_logs(limit: int = 100) -> list:
    return agent.get_logs(limit)


@app.get("/api/whitelist")
async def get_whitelist() -> list:
    return agent.get_whitelist()


@app.post("/api/whitelist")
async def update_whitelist(devices: list = Body(..., embed=False)) -> dict:
    """Überschreibt/erweitert die Whitelist (Body: nackte Geräteliste)."""
    return agent.update_whitelist(devices)
