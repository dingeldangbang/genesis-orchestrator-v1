"""RollerGuard Pro – Pydantic-Modelle für das FastAPI-Backend."""
from pydantic import BaseModel


class DeviceSearch(BaseModel):
    device_id: str
    context: dict = {}


class DeviceAction(BaseModel):
    type: str  # alarm | motor_off | battery_disconnect | send_message
    device_id: str
    message: str | None = None
