"""RollerGuard Pro – Universal-Agent (host-seitig).

Echter Hintergrund-Loop über die aktiven Whitelist-Geräte, rekursives
Lernen und Aktions-Ausführung. Quellen ohne Verfügbarkeit werden nicht
simuliert, sondern mit ihrer echten Anforderung gemeldet.
"""
import asyncio
import logging
import math
from datetime import datetime
from typing import Any, Dict, List, Optional

from services.knowledge_base import KnowledgeBase
from services.learning_engine import RecursiveLearner
from services.source_manager import SourceManager

logger = logging.getLogger(__name__)

# Genauigkeits-Tabelle (Meter) für die Best-Result-Auswahl
ACCURACY_MAP = {
    "ble": 2,
    "gps": 5,
    "magnetisch": 0.5,
    "nfc": 0.04,
    "wifi-probe": 20,
    "urban": 10,
    "optisch": 50,
    "biometrie": 50,
    "subghz": 100,
    "satellit": 5,
    "global": 10,
}


class UniversalAgent:
    def __init__(self) -> None:
        self.source_manager = SourceManager()
        self.learning_engine = RecursiveLearner()
        self.knowledge_base = KnowledgeBase()
        self.is_running = False
        self.config: Dict[str, Any] = {
            "duration": "unlimited",
            "interval": 30,
            "priority": "high",
            "dynamic_priority": True,
            "learning_mode": True,
        }

    async def run_background_loop(self) -> None:
        """Hauptloop des Agenten (läuft, bis der Server stoppt)."""
        self.is_running = True
        while self.is_running:
            try:
                available = await self.source_manager.get_available_sources()
                for device in self.get_whitelist():
                    if not device.get("active", True):
                        continue
                    result = await self.comprehensive_search(
                        device.get("mac") or device.get("id", ""), {"sources": available}
                    )
                    if result.get("found"):
                        self.knowledge_base.add_log(
                            datetime.now().isoformat(),
                            "found",
                            f"{device.get('short_name', device.get('id'))} gefunden",
                            device.get("id"),
                        )
                    if self.config["learning_mode"]:
                        for source_id, data in result.get("all_sources", {}).items():
                            self.learning_engine.record(source_id, bool(data.get("found")))
                await asyncio.sleep(self.config["interval"])
            except Exception as exc:  # noqa: BLE001
                logger.error("Agent loop error: %s", exc)
                await asyncio.sleep(60)

    async def comprehensive_search(
        self, device_mac: str, context: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """Durchsucht alle verfügbaren Quellen (real, keine Simulation)."""
        results = await self.source_manager.scan_all(device_mac, context)
        best = self._select_best_result(results)
        return {
            "found": best is not None,
            "best_location": best,
            "all_sources": results,
            "sources_checked": list(results.keys()),
            "timestamp": datetime.now().isoformat(),
        }

    def _select_best_result(self, results: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        best = None
        best_accuracy = float("inf")
        for source_id, data in results.items():
            if not isinstance(data, dict) or not data.get("found"):
                continue
            reported = data.get("accuracyM")
            try:
                reported_accuracy = float(reported)
            except (TypeError, ValueError):
                reported_accuracy = float("nan")
            accuracy = reported_accuracy if math.isfinite(reported_accuracy) and reported_accuracy >= 0 else ACCURACY_MAP.get(source_id, 100)
            weight = self.learning_engine.weight_for(source_id)
            score = accuracy / max(0.1, weight)
            if score < best_accuracy:
                best_accuracy = score
                best = dict(data)
                best["source"] = source_id
                best["accuracy"] = accuracy
        return best

    async def execute_action(self, action: Any) -> Dict[str, Any]:
        """Führt eine Aktion aus (nur explizit freigegebene Typen)."""
        atype = getattr(action, "type", None)
        device_id = getattr(action, "device_id", None)
        if atype == "alarm":
            return await self.source_manager.trigger_alarm(device_id)
        if atype == "send_message":
            return await self.source_manager.send_message(device_id, getattr(action, "message", ""))
        return {"success": False, "error": "Unknown action"}

    async def process_command(self, data: str) -> Dict[str, Any]:
        return {"received": data, "status": "ok"}

    async def log_action(self, action: Dict[str, Any], result: Dict[str, Any]) -> None:
        self.knowledge_base.add_log(
            datetime.now().isoformat(),
            "action",
            f"{action.get('type')} → {result.get('success', False)}",
            action.get("device_id"),
        )

    def get_logs(self, limit: int = 100) -> List[Dict[str, Any]]:
        return self.knowledge_base.get_logs(limit)

    def get_whitelist(self) -> List[Dict[str, Any]]:
        return self.knowledge_base.get_whitelist()

    def update_whitelist(self, devices: List[Dict[str, Any]]) -> Dict[str, Any]:
        for device in devices:
            self.knowledge_base.upsert_device(device)
        return {"updated": len(devices)}
