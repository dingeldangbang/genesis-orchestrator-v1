"""RollerGuard Pro – Rekursiver Lernmechanismus (host-seitig).

Protokolliert pro Quelle Erfolg/Fehlschlag und passt die Quell-Gewichte
adaptiv an. Zuverlässige Quellen gewinnen Einfluss auf die
Best-Result-Auswahl, unzuverlässige verlieren. Echter Lernkreis.
"""
import json
import os
from typing import Dict

STORE_PATH = os.environ.get("ROLLERGUARD_LEARNING_DB", "learning.json")


class RecursiveLearner:
    def __init__(self, path: str = STORE_PATH) -> None:
        self.path = path
        self.table: Dict[str, Dict[str, float]] = self._load()

    def _load(self) -> Dict[str, Dict[str, float]]:
        try:
            with open(self.path, "r", encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return {}

    def _save(self) -> None:
        try:
            with open(self.path, "w", encoding="utf-8") as fh:
                json.dump(self.table, fh)
        except OSError:
            pass

    def record(self, source_id: str, success: bool) -> Dict[str, float]:
        """Zeichnet ein Ergebnis auf und passt das Gewicht an."""
        stats = self.table.get(source_id, {"attempts": 0, "successes": 0, "weight": 1.0})
        attempts = stats["attempts"] + 1
        successes = stats["successes"] + (1 if success else 0)
        rate = successes / attempts
        weight = max(0.5, min(2.0, 0.5 + rate * 1.5))
        stats = {
            "attempts": attempts,
            "successes": successes,
            "weight": round(weight, 3),
        }
        self.table[source_id] = stats
        self._save()
        return stats

    def weight_for(self, source_id: str) -> float:
        return self.table.get(source_id, {}).get("weight", 1.0)

    def summary(self) -> Dict[str, Dict[str, float]]:
        return dict(self.table)

    def reset(self) -> None:
        self.table = {}
        self._save()
