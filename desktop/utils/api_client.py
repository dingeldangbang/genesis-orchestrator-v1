"""HTTP-Client für die Plattform-API (mit optionalem Bearer-JWT)."""
from __future__ import annotations
import json
import urllib.error
import urllib.request
from typing import Any

BASE_URL = "http://localhost:5000"
TIMEOUT = 3.0

class APIClient:
    """Kapselt REST-Aufrufe ohne Demo-Fallback."""
    base_url = BASE_URL
    token = ""

    @classmethod
    def configure(cls, base_url: str, token: str = "") -> None:
        normalized = base_url.strip().rstrip("/")
        if not normalized.startswith(("http://", "https://")):
            raise ValueError("backend_url muss mit http:// oder https:// beginnen")
        cls.base_url = normalized
        if token:
            cls.token = token

    @classmethod
    def set_token(cls, token: str) -> None:
        cls.token = token.strip()

    @classmethod
    def login(cls, email: str, password: str, timeout: float = TIMEOUT) -> tuple[bool, str]:
        try:
            data = cls._request("POST", "/api/login", {"email": email, "password": password}, timeout=timeout)
            token = str(data.get("token", ""))
            if token:
                cls.token = token
                return True, token
            return False, "Kein Token in der Antwort"
        except (urllib.error.URLError, OSError, ValueError, json.JSONDecodeError) as exc:
            return False, str(exc)

    @classmethod
    def _request(cls, method: str, path: str, payload: dict | None = None, timeout: float = TIMEOUT) -> Any:
        headers = {"Accept": "application/json"}
        if cls.token:
            headers["Authorization"] = f"Bearer {cls.token}"
        data = None
        if payload is not None:
            data = json.dumps(payload).encode("utf-8")
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(cls.base_url + path, data=data, headers=headers, method=method)
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw else {}

    @staticmethod
    def _safe(fn, *args, **kwargs) -> Any:
        try:
            return fn(*args, **kwargs)
        except (urllib.error.URLError, OSError, ValueError, json.JSONDecodeError):
            return None

    @classmethod
    def _list(cls, path: str, key: str) -> list[dict]:
        data = cls._safe(cls._request, "GET", path)
        if isinstance(data, dict) and isinstance(data.get(key), list): return data[key]
        return data if isinstance(data, list) else []
    @classmethod
    def get_devices(cls) -> list[dict]: return cls._list("/api/devices", "devices")
    @classmethod
    def get_clients(cls) -> list[dict]: return cls._list("/api/clients", "clients")
    @classmethod
    def get_workflows(cls) -> list[dict]: return cls._list("/api/workflows", "workflows")
    @classmethod
    def get_test_results(cls) -> list[dict]: return cls._list("/api/tests", "tests")
    @classmethod
    def get_system_load(cls) -> dict:
        data = cls._safe(cls._request, "GET", "/api/system")
        return data if isinstance(data, dict) else {}
    @classmethod
    def backend_online(cls) -> bool: return cls._safe(cls._request, "GET", "/api/health") is not None
