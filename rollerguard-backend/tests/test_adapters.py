"""Deterministic provider tests with httpx MockTransport; no live network."""
import json
import httpx
import pytest
from services.provider_adapters import ProviderAdapters, _is_allowed_url

def _adapter(handler): return ProviderAdapters(transport=httpx.MockTransport(handler))

async def test_wigle_hit(monkeypatch):
    monkeypatch.setenv('WIGLE_API_KEY','ZmFrZTpmYWtl')
    def handler(req):
        assert req.url.host=='api.wigle.net' and req.url.params['netid']=='AA:BB:CC:DD:EE:FF'
        assert req.headers['Authorization']=='Basic ZmFrZTpmYWtl'
        return httpx.Response(200,json={'success':True,'results':[{'trilat':53.14,'trilong':8.21,'ssid':'TestNet'}]})
    result=await _adapter(handler).query_wigle('aa:bb:cc:dd:ee:ff')
    assert result['found'] and result['lat']==53.14 and result['lng']==8.21

async def test_aprs_hit(monkeypatch):
    monkeypatch.setenv('APRS_API_KEY','test-key')
    def handler(req):
        assert req.url.host=='api.aprs.fi' and req.url.params['what']=='loc' and req.url.params['name']=='DL0ABC-1'
        return httpx.Response(200,json={'result':'ok','entries':[{'name':'DL0ABC-1','lat':'52.5','lng':'13.4'}]})
    result=await _adapter(handler).query_aprs('dl0abc-1')
    assert result['found'] and result['lat']==52.5 and result['lng']==13.4

async def test_ocm_requires_key(monkeypatch):
    monkeypatch.delenv('OCM_API_KEY',raising=False)
    result=await ProviderAdapters().query_open_charge_map({})
    assert not result['found'] and 'OCM_API_KEY' in result['detail']

async def test_ocm_key_header(monkeypatch):
    monkeypatch.setenv('OCM_API_KEY','test-key')
    def handler(req):
        assert req.headers['X-API-Key']=='test-key'
        return httpx.Response(200,json=[{'ID':1},{'ID':2}])
    result=await _adapter(handler).query_open_charge_map({'lat':53.1,'lng':8.2})
    assert not result['found'] and result['stations_count']==2

async def test_bridge_rejects_plain_http_external(monkeypatch):
    monkeypatch.setenv('APPLE_FINDMY_URL','http://evil.example/endpoint')
    monkeypatch.setenv('APPLE_FINDMY_KEY','token')
    result=await ProviderAdapters().query('findmy-apple','AA:BB:CC:DD:EE:FF')
    assert not result['found'] and 'HTTPS' in result['detail']

async def test_bridge_request_contract(monkeypatch):
    monkeypatch.setenv('TILE_API_URL','https://bridge.example/lookup')
    monkeypatch.setenv('TILE_API_KEY','test-bearer')
    def handler(req):
        assert req.headers['Authorization']=='Bearer test-bearer'
        body=json.loads(req.content)
        assert body['source']=='tile-amazon' and body['device_id']=='AA:BB'
        return httpx.Response(200,json={'found':True,'lat':53.15,'lng':8.22,'accuracy_m':12})
    result=await _adapter(handler).query('tile-amazon','AA:BB')
    assert result['found'] and result['lat']==53.15 and result['accuracyM']==12

async def test_optical_requires_opt_in(monkeypatch):
    monkeypatch.delenv('OPTIC_ENABLED',raising=False)
    monkeypatch.setenv('OPTIC_API_URL','https://bridge.example/optic')
    result=await ProviderAdapters().query('webcams-yolo','AA:BB')
    assert not result['found'] and 'Consent' in result['detail']

@pytest.mark.parametrize('url', ['http://localhost:8000/api','http://127.0.0.1/bridge','https://bridge.example/api'])
def test_url_allowlist_valid(url): assert _is_allowed_url(url)
@pytest.mark.parametrize('url', ['http://localhost.evil.example/x','http://127.0.0.1.evil/x','http://192.168.1.2/x','https://user:pass@bridge.example/x','https://bridge.example:444/x'])
def test_url_allowlist_rejects_unsafe(url): assert not _is_allowed_url(url)

async def test_bridge_rejects_invalid_found_coordinates(monkeypatch):
    monkeypatch.setenv('TILE_API_URL','https://bridge.example/lookup')
    monkeypatch.setenv('TILE_API_KEY','test-key')
    def handler(req): return httpx.Response(200,json={'found':True,'lat':999,'lng':0})
    result=await _adapter(handler).query('tile-amazon','AA:BB')
    assert not result['found'] and 'Koordinaten' in result['detail']
