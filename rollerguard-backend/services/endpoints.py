"""RollerGuard Pro – Öffentliche Abfrageknotenpunkte (host-seitig).

Frei zugängliche, key-lose Endpunkte werden echt abgefragt (httpx):
 - ip-api.com: IP-Geolokalisierung (45 Anfragen/Minute, ohne Key)
 - api.maclookup.app: MAC-OUI-Auflösung (frei, rate-limited)
Key-pflichtige Quellen (WiGle, Google Geolocation, OEM-Clouds) melden
ehrlich ihre Anforderung. Es werden keine Ergebnisse erfunden.
"""
from typing import Any, Dict, Optional

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None

IP_API_URL = "http://ip-api.com/json/?fields=status,lat,lon,city,country,isp,query"
MACLOOKUP_URL = "https://api.maclookup.app/v2/macs/{mac}"


class PublicEndpoints:
    def __init__(self, timeout: float = 8.0) -> None:
        self.timeout = timeout

    async def ip_geolocate(self) -> Dict[str, Any]:
        """Echte IP-Geolokalisierung über ip-api.com (ohne Key)."""
        if httpx is None:
            return {"ok": False, "error": "httpx nicht installiert"}
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(IP_API_URL)
            if resp.status_code != 200:
                return {"ok": False, "error": f"HTTP {resp.status_code}"}
            data = resp.json()
            if data.get("status") != "success":
                return {"ok": False, "error": data.get("message", "ip-api-Fehler")}
            return {
                "ok": True,
                "lat": data.get("lat"),
                "lon": data.get("lon"),
                "city": data.get("city"),
                "country": data.get("country"),
                "isp": data.get("isp"),
                "query": data.get("query"),
            }
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "error": str(exc)}

    async def mac_oui_lookup(self, mac: str) -> Dict[str, Any]:
        """Echte MAC-OUI-Auflösung über maclookup.app (frei)."""
        if httpx is None:
            return {"ok": False, "error": "httpx nicht installiert"}
        clean = mac.strip().lower()
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                resp = await client.get(MACLOOKUP_URL.format(mac=clean))
            if resp.status_code == 404:
                return {"ok": False, "mac": clean, "error": "OUI nicht in Datenbank"}
            if resp.status_code != 200:
                return {"ok": False, "mac": clean, "error": f"HTTP {resp.status_code}"}
            data = resp.json()
            return {
                "ok": True,
                "mac": data.get("macPrefix", clean),
                "company": data.get("company", "unbekannt"),
                "country": data.get("country"),
            }
        except Exception as exc:  # noqa: BLE001
            return {"ok": False, "mac": clean, "error": str(exc)}
