"""HTTP adapters for configured providers. Calls are real, bounded, and fail-honest.

Never logs credentials. External requests disclose the query identifiers/context to
the provider; operators must establish lawful basis and configure consent first.
"""
from __future__ import annotations
import ipaddress
import math
import os
from typing import Any, Dict, Optional
from urllib.parse import urlsplit
import httpx

DEFAULT_TIMEOUT_S = 8.0

def _is_allowed_url(url: str) -> bool:
    try:
        p=urlsplit(url.strip())
        if p.username or p.password or p.query or p.fragment: return False
        if p.scheme == 'https' and p.hostname and p.port in (None,443): return True
        if p.scheme != 'http' or not p.hostname: return False
        host=p.hostname.rstrip('.').lower()
        if host == 'localhost': return True
        ip=ipaddress.ip_address(host)
        return ip.is_loopback
    except (ValueError, TypeError): return False

def _err(detail: str) -> Dict[str, Any]: return {'found':False,'detail':detail}
def _coordinate(value: Any, low: float, high: float) -> Optional[float]:
    try:
        number=float(value)
        return number if math.isfinite(number) and low <= number <= high else None
    except (TypeError,ValueError): return None

class ProviderAdapters:
    def __init__(self, timeout: float = DEFAULT_TIMEOUT_S, transport: Any = None) -> None:
        self.timeout=max(0.1,min(float(timeout),30.0)); self.transport=transport
    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(timeout=self.timeout,transport=self.transport,headers={'User-Agent':'DinGelSchwinG-RollerGuard/1.13.0'})

    async def query(self, source_id: str, device_mac: str, context: Optional[Dict[str,Any]]=None) -> Dict[str,Any]:
        ctx=context or {}
        if source_id=='wigle': return await self.query_wigle(device_mac)
        if source_id=='aprs': return await self.query_aprs(str(ctx.get('callsign') or os.environ.get('APRS_CALLSIGN','')))
        if source_id=='ladesaeulen': return await self.query_open_charge_map(ctx)
        if source_id=='wetterstationen': return await self.query_netatmo(ctx)
        bridges={
            'findmy-apple':('APPLE_FINDMY_URL','APPLE_FINDMY_KEY'), 'findmy-google':('GOOGLE_FINDMY_URL','GOOGLE_FINDMY_KEY'),
            'tile-amazon':('TILE_API_URL','TILE_API_KEY'), 'oem-clouds':('OEM_CLOUD_URL','OEM_CLOUD_KEY'),
            'oepnv':('OEPNV_API_URL','OEPNV_API_KEY'), 'laternen':('LATERNEN_API_URL','LATERNEN_API_KEY'),
            'paketstationen':('PAKET_API_URL','PAKET_API_KEY'), 'ais-adsb':('AIS_API_URL','AIS_API_KEY'),
        }
        if source_id=='helium':
            if os.environ.get('HELIUM_API_URL'): return await self.query_bridge(source_id,'HELIUM_API_URL','HELIUM_API_KEY',device_mac,ctx)
            return await self.query_helium_entity()
        if source_id in bridges: return await self.query_bridge(source_id,*bridges[source_id],device_mac,ctx)
        if source_id=='webcams-yolo':
            if os.environ.get('OPTIC_ENABLED')!='1': return _err('Optik deaktiviert (Consent/OPTIC_ENABLED=1 erforderlich)')
            return await self.query_bridge(source_id,'OPTIC_API_URL','OPTIC_API_KEY',device_mac,ctx)
        if source_id=='facenet':
            if os.environ.get('BIOMETRIC_ENABLED')!='1': return _err('Biometrie deaktiviert (Consent/BIOMETRIC_ENABLED=1 erforderlich)')
            return await self.query_bridge(source_id,'BIOMETRIC_API_URL','BIOMETRIC_API_KEY',device_mac,ctx)
        return _err(f"Kein externer Adapter für Quelle '{source_id}'")

    async def query_wigle(self,bssid: str) -> Dict[str,Any]:
        token=os.environ.get('WIGLE_API_KEY','').strip(); mac=bssid.strip().upper()
        if not token: return _err('WIGLE_API_KEY fehlt')
        if not mac: return _err('WiGle benötigt eine BSSID/MAC')
        try:
            async with self._client() as c: r=await c.get('https://api.wigle.net/api/v2/network/search',params={'netid':mac},headers={'Accept':'application/json','Authorization':f'Basic {token}'})
            if r.status_code!=200: return _err(f'WiGle HTTP {r.status_code}')
            d=r.json(); hits=d.get('results') or []
            if not d.get('success'): return _err(f"WiGle-Fehler: {d.get('message','unbekannt')}")
            if not hits: return _err(f'WiGle: kein Treffer für {mac}')
            h=hits[0]; lat=_coordinate(h.get('trilat'),-90,90); lng=_coordinate(h.get('trilong'),-180,180)
            if lat is None or lng is None: return _err('WiGle: ungültige Koordinaten')
            return {'found':True,'lat':lat,'lng':lng,'ssid':h.get('ssid'),'lastupdt':h.get('lastupdt'),'detail':f"WiGle Treffer für {mac} (SSID: {h.get('ssid') or 'versteckt'})"}
        except (httpx.HTTPError,ValueError,TypeError,KeyError) as exc: return _err(f'WiGle Anfrage fehlgeschlagen: {type(exc).__name__}')

    async def query_aprs(self,callsign: str) -> Dict[str,Any]:
        key=os.environ.get('APRS_API_KEY','').strip(); target=callsign.strip().upper()
        if not key: return _err('APRS_API_KEY fehlt')
        if not target: return _err('APRS_CALLSIGN fehlt')
        try:
            async with self._client() as c: r=await c.get('https://api.aprs.fi/api/get',params={'name':target,'what':'loc','apikey':key,'format':'json'})
            if r.status_code!=200: return _err(f'aprs.fi HTTP {r.status_code}')
            d=r.json(); entries=d.get('entries') or []
            if d.get('result')!='ok': return _err(f"aprs.fi Fehler: {d.get('description','unbekannt')}")
            if not entries: return _err(f'aprs.fi: keine Position für {target}')
            e=entries[0]; lat=_coordinate(e.get('lat'),-90,90); lng=_coordinate(e.get('lng'),-180,180)
            if lat is None or lng is None: return _err('aprs.fi: ungültige Koordinaten')
            return {'found':True,'lat':lat,'lng':lng,'lasttime':e.get('lasttime'),'detail':f"APRS-Position für {e.get('name',target)}"}
        except (httpx.HTTPError,ValueError,TypeError,KeyError) as exc: return _err(f'aprs.fi Anfrage fehlgeschlagen: {type(exc).__name__}')

    async def query_open_charge_map(self,ctx: Dict[str,Any]) -> Dict[str,Any]:
        key=os.environ.get('OCM_API_KEY','').strip()
        if not key: return _err('OCM_API_KEY fehlt')
        lat=_coordinate(ctx.get('lat',os.environ.get('DEFAULT_LAT','53.1435')),-90,90); lng=_coordinate(ctx.get('lng',os.environ.get('DEFAULT_LNG','8.2146')),-180,180)
        dist=_coordinate(ctx.get('distance_km',5),0.1,100)
        if lat is None or lng is None or dist is None: return _err('Open Charge Map: ungültiger Suchbereich')
        try:
            async with self._client() as c: r=await c.get('https://api.openchargemap.io/v3/poi/',params={'output':'json','latitude':lat,'longitude':lng,'distance':dist,'distanceunit':'KM','maxresults':10},headers={'X-API-Key':key})
            if r.status_code!=200: return _err(f'Open Charge Map HTTP {r.status_code}')
            items=r.json()
            if not isinstance(items,list): return _err('Open Charge Map: ungültige JSON-Antwort')
            return {'found':False,'stations_count':len(items),'detail':f'Open Charge Map: {len(items)} Ladesäule(n) im Umkreis von {dist:g} km'}
        except (httpx.HTTPError,ValueError,TypeError) as exc: return _err(f'Open Charge Map fehlgeschlagen: {type(exc).__name__}')

    async def query_netatmo(self,ctx: Dict[str,Any]) -> Dict[str,Any]:
        token=os.environ.get('NETATMO_API_KEY','').strip()
        if not token: return _err('NETATMO_API_KEY fehlt')
        lat=_coordinate(ctx.get('lat',os.environ.get('DEFAULT_LAT','53.1435')),-89.95,89.95); lng=_coordinate(ctx.get('lng',os.environ.get('DEFAULT_LNG','8.2146')),-179.95,179.95)
        if lat is None or lng is None: return _err('Netatmo: ungültige Koordinaten')
        d=.05
        try:
            async with self._client() as c: r=await c.get('https://api.netatmo.com/api/getpublicdata',params={'lat_ne':lat+d,'lon_ne':lng+d,'lat_sw':lat-d,'lon_sw':lng-d},headers={'Authorization':f'Bearer {token}'})
            if r.status_code!=200: return _err(f'Netatmo HTTP {r.status_code}')
            body=r.json().get('body') or []
            if not isinstance(body,list): return _err('Netatmo: ungültige JSON-Antwort')
            return {'found':False,'stations_count':len(body),'detail':f'Netatmo: {len(body)} öffentliche Station(en) im Suchbereich'}
        except (httpx.HTTPError,ValueError,TypeError) as exc: return _err(f'Netatmo Anfrage fehlgeschlagen: {type(exc).__name__}')

    async def query_helium_entity(self) -> Dict[str,Any]:
        wallet=os.environ.get('HELIUM_WALLET_PUBKEY','').strip()
        if not wallet: return _err('HELIUM_WALLET_PUBKEY oder HELIUM_API_URL (LNS/ChirpStack-Bridge) fehlt')
        try:
            async with self._client() as c: r=await c.get(f'https://entities.nft.helium.io/v2/wallet/{wallet}')
            if r.status_code!=200: return _err(f'Helium Entity API HTTP {r.status_code}')
            data=r.json(); hotspots=data.get('hotspots') or []
            return {'found':False,'hotspots_count':len(hotspots),'detail':f'Helium Entity API: {len(hotspots)} Hotspot(s), kein Tracker-GPS'}
        except (httpx.HTTPError,ValueError,TypeError) as exc: return _err(f'Helium Entity API fehlgeschlagen: {type(exc).__name__}')

    async def query_bridge(self,source_id: str,url_env: str,key_env: str,device_mac: str,ctx: Dict[str,Any]) -> Dict[str,Any]:
        url=os.environ.get(url_env,'').strip(); token=os.environ.get(key_env,'').strip()
        if not url: return _err(f'{source_id}: Bridge-URL {url_env} fehlt')
        if not token: return _err(f'{source_id}: Bearer-Key {key_env} fehlt')
        if not _is_allowed_url(url): return _err(f'{source_id}: {url_env} muss HTTPS verwenden (oder Loopback-HTTP)')
        headers={'Content-Type':'application/json'}
        if token: headers['Authorization']=f'Bearer {token}'
        try:
            async with self._client() as c: r=await c.post(url,json={'source':source_id,'device_id':device_mac,'context':ctx},headers=headers)
            if r.status_code!=200: return _err(f'{source_id} Bridge HTTP {r.status_code}')
            data=r.json()
            if not isinstance(data,dict): return _err(f'{source_id} Bridge: ungültige JSON-Antwort')
            found=data.get('found') is True
            lat=_coordinate(data.get('lat'),-90,90); lng=_coordinate(data.get('lng'),-180,180)
            if found and (lat is None or lng is None): return _err(f'{source_id} Bridge: Fund ohne gültige Koordinaten verworfen')
            accuracy=_coordinate(data.get('accuracy_m'),0,10_000_000)
            return {'found':found,'lat':lat if found else None,'lng':lng if found else None,'accuracyM':accuracy,'detail':str(data.get('detail') or f'{source_id} Bridge abgefragt')[:500]}
        except (httpx.HTTPError,ValueError,TypeError) as exc: return _err(f'{source_id} Bridge fehlgeschlagen: {type(exc).__name__}')
