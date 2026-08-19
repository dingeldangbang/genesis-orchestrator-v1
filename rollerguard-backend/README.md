# RollerGuard Pro – Backend-Referenz (FastAPI + MQTT)

Host-seitiges Pendant zur App-Implementierung in
`src/lib/rollerguard/`. Läuft auf einem Raspberry Pi 4 / VPS und stellt
REST-, WebSocket- und MQTT-Schnittstellen bereit. Die APK arbeitet
offline-first eigenständig; das Backend erweitert sie um globale Quellen
und Push-Zustellung.

## Struktur

```
rollerguard-backend/
├── main.py                 # FastAPI-App (REST + WebSocket)
├── agents/
│   └── universal_agent.py  # Hintergrund-Agent (Loop, Lernen, Aktionen)
├── services/
│   ├── source_manager.py   # Quellen-Verwaltung (ehrliche Verfügbarkeit)
│   └── learning_engine.py  # Rekursiver Lerner (Gewichts-Adaption)
└── requirements.txt
```

## Installation

```bash
cd rollerguard-backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

## Endpunkte

| Pfad | Funktion |
|---|---|
| `POST /api/search` | Umfassende Suche über alle verfügbaren Quellen |
| `POST /api/action` | Aktion auf Zielgerät (alarm, motor_off, …) |
| `GET  /api/hardware` | Hardware-Status aller Quellen |
| `GET  /api/logs` | Log-Trace (letzte N Einträge) |
| `GET/POST /api/whitelist` | Whitelist lesen/aktualisieren |
| `WS /ws/agent` | Echtzeit-Kommandos an den Agenten |

## Ehrliche Quellen

Quellen ohne Konfiguration (API-Schlüssel, Hardware, externe Dienste)
melden `available: false` mit dem echten Grund — es werden **keine
Fundpositionen erfunden**. Personenbezogene Quellen (Optik/Biometrie)
sind standardmäßig deaktiviert und erfordern eine dokumentierte
Rechtsgrundlage (z. B. Einwilligung bei der Vermisstensuche).
