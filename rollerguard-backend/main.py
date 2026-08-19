"""RollerGuard Pro – FastAPI Backend (REST + WebSocket).

Host-seitiges Pendant zur App (src/lib/rollerguard/). Der Agent startet
beim Server-Start und durchsucht in einem echten Hintergrund-Loop alle
verfügbaren Quellen für die aktiven Whitelist-Geräte.
"""
import asyncio
import logging

from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from agents.universal_agent import UniversalAgent
from services.source_manager import SourceManager

logging.basicConfig(level=logging.INFO)

app = FastAPI(title="RollerGuard Pro API", version="1.0.0")
agent = UniversalAgent()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class DeviceSearch(BaseModel):
    device_id: str
    context: dict = {}


class DeviceAction(BaseModel):
    type: str
    device_id: str
    message: str | None = None


@app.on_event("startup")
async def startup_event() -> None:
    """Agent startet beim Server-Start (echter Hintergrund-Loop)."""
    asyncio.create_task(agent.run_background_loop())
    logging.info("RollerGuard Agent started")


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
    while True:
        data = await websocket.receive_text()
        response = await agent.process_command(data)
        await websocket.send_json(response)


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
async def update_whitelist(devices: list) -> dict:
    return agent.update_whitelist(devices)
