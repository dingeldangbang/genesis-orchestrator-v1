"""HTTP-Client für die Backend-API.

Der Desktop-Client verwendet ausschließlich Daten vom konfigurierten Backend.
Wenn die Verbindung fehlt, werden leere Zustände geliefert und die Oberfläche
zeigt den Offline-Status; es werden niemals Geräte, Workflows oder Messwerte
erfunden.
"""
from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any

BASE_URL = "http://localhost:5000"
TIMEOUT = 3.0


class APIClient:
    """Kapselt REST-Aufrufe ohne Mock- oder Demo-Fallback."""

    base_url = BASE_URL

    @classmethod
    def configure(cls, base_url: str) -> None:
        """Setzt die produktive Backend-URL aus der Desktop-Konfiguration."""
        normalized = base_url.strip().rstrip('/')
        if not normalized.startswith(('http://', 'https://')):
            raise ValueError('backend_url muss mit http:// oder https:// beginnen')
        cls.base_url = normalized

    @classmethod
    def _request(cls, method: str, path: str, payload: dict | None = None,
                 timeout: float = TIMEOUT) -> Any:
        url = cls.base_url + path
        data = None
        headers = {"Accept": "application/json"}
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 (konfiguriertes Backend)
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}

    @staticmethod
    def _safe(fn, *args, **kwargs) -> Any:
        try:
            return fn(*args, **kwargs)
        except (urllib.error.URLError, OSError, ValueError, json.JSONDecodeError):
            return None

    @classmethod
    def get_devices(cls) -> list[dict]:
        data = cls._safe(cls._request, "GET", "/api/devices")
        return data if isinstance(data, list) else []

    @classmethod
    def get_clients(cls) -> list[dict]:
        data = cls._safe(cls._request, "GET", "/api/clients")
        return data if isinstance(data, list) else []

    @classmethod
    def get_workflows(cls) -> list[dict]:
        data = cls._safe(cls._request, "GET", "/api/workflows")
        return data if isinstance(data, list) else []

    @classmethod
    def get_test_results(cls) -> list[dict]:
        data = cls._safe(cls._request, "GET", "/api/tests")
        return data if isinstance(data, list) else []

    @classmethod
    def get_system_load(cls) -> dict:
        data = cls._safe(cls._request, "GET", "/api/system")
        return data if isinstance(data, dict) else {}

    @classmethod
    def backend_online(cls) -> bool:
        return cls._safe(cls._request, "GET", "/api/health") is not None
