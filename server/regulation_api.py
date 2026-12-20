"""Authenticated, audited server-side premises/geofence verification.

Location is client-reported and therefore not proof against GPS spoofing; this
API adds server-side policy enforcement but does not establish device integrity.
"""
from __future__ import annotations
import math
from flask import Blueprint, g, jsonify, request
from common import audit, db_exec, db_query, now_iso, role_allows

regulation_bp = Blueprint("regulation", __name__)

def init_regulation_tables() -> None:
    db_exec("CREATE TABLE IF NOT EXISTS reg_premises (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, radius_m REAL NOT NULL, updated_by TEXT NOT NULL, updated_at TEXT NOT NULL)")
    # No client-supplied binding is accepted: binding requires a verified native/WebAuthn flow.
    db_exec("CREATE TABLE IF NOT EXISTS reg_bindings (user_email TEXT PRIMARY KEY, binding_id TEXT NOT NULL, method TEXT NOT NULL, bound_at TEXT NOT NULL)")

def _haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r=6_371_000.0; p1,p2=math.radians(lat1),math.radians(lat2); dp=math.radians(lat2-lat1); dl=math.radians(lng2-lng1)
    a=math.sin(dp/2)**2+math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2*r*math.asin(math.sqrt(min(1.0,max(0.0,a))))

@regulation_bp.get("/api/regulation/status")
def regulation_status():
    init_regulation_tables()
    prem=db_query("SELECT name,lat,lng,radius_m,updated_by,updated_at FROM reg_premises WHERE id=1")
    binding=db_query("SELECT binding_id,method,bound_at FROM reg_bindings WHERE user_email=?",(g.user["sub"],))
    return jsonify(premises=prem[0] if prem else None,binding=binding[0] if binding else None),200

@regulation_bp.post("/api/regulation/premises")
def set_premises():
    if not role_allows(g.user["role"],"client.server"):
        audit(g.user["sub"],g.user["role"],"rbac.denied",target="regulation.premises_set")
        return jsonify(type="error",code="RBAC_DENIED",message="Mindestens Rolle L4 erforderlich"),403
    data=request.get_json(silent=True) or {}
    try:
        name=str(data["name"]).strip(); lat=float(data["lat"]); lng=float(data["lng"]); radius=float(data["radiusM"])
        if not all(math.isfinite(x) for x in (lat,lng,radius)): raise ValueError
    except (KeyError,TypeError,ValueError): return jsonify(type="error",code="BAD_REQUEST",message="name, lat, lng und radiusM erforderlich"),400
    if not name or len(name)>120 or not -90<=lat<=90 or not -180<=lng<=180 or not 10<=radius<=10000:
        return jsonify(type="error",code="OUT_OF_RANGE",message="Ungültige Koordinaten oder Radius (10–10.000 m)"),400
    init_regulation_tables(); now=now_iso()
    db_exec("INSERT INTO reg_premises (id,name,lat,lng,radius_m,updated_by,updated_at) VALUES (1,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,lat=excluded.lat,lng=excluded.lng,radius_m=excluded.radius_m,updated_by=excluded.updated_by,updated_at=excluded.updated_at",(name,lat,lng,radius,g.user["sub"],now))
    audit(g.user["sub"],g.user["role"],"regulation.premises_set",target=name,detail=f"r={radius}m")
    return jsonify(ok=True,name=name,radiusM=radius),200

@regulation_bp.post("/api/regulation/verify")
def verify_access():
    data=request.get_json(silent=True) or {}
    try:
        lat=float(data["lat"]); lng=float(data["lng"]); accuracy=float(data["accuracyM"])
        if not all(math.isfinite(x) for x in (lat,lng,accuracy)) or not -90<=lat<=90 or not -180<=lng<=180 or not 0<=accuracy<=100000: raise ValueError
    except (KeyError,TypeError,ValueError): return jsonify(ok=False,code="INVALID_POSITION",message="Gültige Position und Genauigkeit erforderlich (fail-closed)"),400
    init_regulation_tables(); prem=db_query("SELECT name,lat,lng,radius_m FROM reg_premises WHERE id=1")
    if not prem: return jsonify(ok=False,code="PREMISES_MISSING",message="Betriebsgelände serverseitig nicht konfiguriert"),403
    p=prem[0]; dist=_haversine_m(lat,lng,p["lat"],p["lng"])
    if accuracy>p["radius_m"]:
        audit(g.user["sub"],g.user["role"],"regulation.denied",detail=f"accuracy={accuracy:.0f}m"); return jsonify(ok=False,code="LOW_ACCURACY",distanceM=round(dist,1)),403
    if dist+accuracy>p["radius_m"]:
        audit(g.user["sub"],g.user["role"],"regulation.denied",detail=f"outside/uncertain={dist:.0f}m accuracy={accuracy:.0f}m"); return jsonify(ok=False,code="OUTSIDE_OR_UNCERTAIN",distanceM=round(dist,1)),403
    audit(g.user["sub"],g.user["role"],"regulation.verified",target=p["name"],detail=f"d={dist:.0f}m accuracy={accuracy:.0f}m")
    return jsonify(ok=True,premises=p["name"],distanceM=round(dist,1)),200
