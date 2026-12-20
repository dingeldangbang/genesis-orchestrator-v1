# 🛴 RollerGuard Pro – Universelle Ortungsplattform

Integration der RollerGuard-Pro-Spezifikation in dieses Projekt:
App-Modul (`src/lib/rollerguard/` + Panel 🛴) und FastAPI-Backend-
Referenz (`rollerguard-backend/`). Die APK arbeitet offline-first; das
Backend erweitert um globale Quellen und Push-Zustellung.

> **Repo-Hinweis:** Diese Session ist an `dingeldangbang/genesis-orchestrator-v1`
> gebunden — RollerGuard Pro ist daher als vollständiges Subsystem hier
> integriert statt als separates Repo `rollerguard-pro`.

## Architektur

| Schicht | Umsetzung |
|---|---|
| **App (APK)** | `src/lib/rollerguard/`: Quellen-Register, Such-Engine, rekursiver Lerner, Whitelist, Log-Trace, Universal-Agent |
| **UI** | `src/components/RollerGuardPanel.tsx`: Dashboard, Whitelist-Galerie, OSM-Karte, Agent-Config, Log |
| **Service Worker** | Push-Benachrichtigungen (real), Background-Sync (`rollerguard-agent-sync`) |
| **Backend (Host)** | `rollerguard-backend/`: FastAPI + Quellen-Manager + Lerner (Python-Referenz) |

## Quellen-Register (26 Quellen, ehrliche Verfügbarkeit)

Alle Quellen sind registriert mit Kategorie, Technologie und
Genauigkeit. **Ehrlichkeit statt Simulation:**

- **Real im Gerät** (`requirement: browser`): GPS/GNSS, BLE (gekoppelte
  Geräte), NFC, Magnetometer, Netzwerk-Status, Akustik — werden echt
  ausgeführt.
- **API-Key erforderlich** (`api-key`): Apple/Google Find My, Tile,
  OEM-Clouds, WiGle, Helium, ÖPNV, Ladesäulen, Laternen, Paketstationen,
  Wetter, AIS/ADS-B, Webcams/YOLO — melden den echten Grund der
  Nichtverfügbarkeit.
- **Hardware erforderlich** (`hardware`): NTN Direct-to-Cell, APRS.

## Such-Engine (`search.ts`)

`comprehensiveSearch(target)` führt die verfügbaren lokalen Quellen real
aus (GPS-Position, BLE-Geräte-Match gegen Kurzname/MAC, Netzwerk-Status),
meldet alle anderen Quellen ehrlich und wählt per `selectBestResult` das
Ergebnis mit der besten (lerngewichteten) Genauigkeit. **Ohne Quelle kein
Fund — es werden keine Positionen erfunden.**

## Rekursives Lernen (`learning.ts`)

Pro Quelle werden Versuche/Erfolge persistiert; das adaptive Gewicht
(0.5–2.0) fließt in die Best-Result-Auswahl ein:
`weight = clamp(0.5 + Erfolgsrate × 1.5)`. Echter Lernkreis aus realen
Suchergebnissen.

## Universal-Agent (`agent.ts`)

Konfigurierbarer Hintergrund-Loop (persistierte Konfiguration):
- **Dauer**: unbegrenzt oder Minuten (echter Auto-Stopp)
- **Intervall**: Sekunden zwischen Suchläufen
- **Priorität**: low/high (beeinflusst effektives Intervall)
- **Dynamische Priorität**: nach einem Fund wird bis zu 3× schneller gesucht
- **Lernmodus**: rekursives Lernen an/aus

Ereignisse (`started/stopped/found/not_found/cycle/error`) gehen an das
Panel und in den Log-Trace; Funde lösen Push-Benachrichtigungen aus
(reale Notification-API, Berechtigung wird angefragt).

## Whitelist-Galerie & Log-Trace

- Geräte mit Kurzname, Icon, optionaler MAC; pro Gerät `aktiv` und
  `Push` schaltbar — alles persistiert.
- Log-Trace: vollständige Historie (Ringpuffer 200), Level
  `info/found/error/action`.

## OSM-Karte

Echte OpenStreetMap-Kacheln (© OSM-Mitwirkende) mit Web-Mercator-
Projektion und Fund-Markern. **Offline werden keine Kacheln geladen und
keine Fake-Karte gezeichnet** — ehrlicher Offline-Zustand.

## Datenschutz & Personenbezug

- Personenbezogene Quellen (Optik/Biometrie) sind **opt-in** und
  erfordern eine dokumentierte Rechtsgrundlage (z. B. Einwilligung bei
  Vermisstensuche). Sie werden als `api-key`-Quellen geführt und sind
  ohne Schlüssel inaktiv.
- Fund-/Suchdaten bleiben lokal (localStorage); keine Cloud-Übertragung
  aus der App.

## Backend-Referenz

`rollerguard-backend/` (FastAPI): `POST /api/search`, `POST /api/action`,
`GET /api/hardware`, `GET /api/logs`, `GET/POST /api/whitelist`,
`WS /ws/agent`. Quellen melden auch hier ehrliche Verfügbarkeit
(Env-Vars als Schlüssel-Gate). Details: `rollerguard-backend/README.md`.

## Status der Spezifikations-Anforderungen

| Anforderung | Status |
|---|---|
| Quellen-Register (lokal/global/sat/subghz/urban/optisch/biometrie/magnetisch) | ✅ real registriert, ehrliche Verfügbarkeit |
| Rekursiver Lernmechanismus | ✅ echt (persistierte Gewichte) |
| Whitelist-Galerie mit Kurznamen & Icons | ✅ real |
| OSM-Integration mit Echtzeit-Position | ✅ echte Tiles + Marker |
| Push-Benachrichtigungen pro Gerät | ✅ Notification-API + Service-Worker-Push |
| Agent-Konfiguration (Dauer/Intervall/Priorität) | ✅ real, persistiert |
| Vollständiger Log-Trace | ✅ real |
| Service Worker (Offline + Background Sync) | ✅ real |
| APK-Bereitstellung | ✅ Actions-Artifact nach erfolgreichem CI-Build; Release-Anhang erst nach expliziter Veröffentlichung |
| FastAPI-Backend (Host) | ✅ Referenz-Implementierung |
| MQTT-Broker mit SSL | ⚠️ Host-Setup (siehe Spezifikation Phase 1, nicht Teil der APK) |

## Aktionen auf Zielgeräten (`actions.ts`)

| Aktion | Umsetzung |
|---|---|
| `chirp` / `alarm` | **Realer akustischer Chirp** über WebAudio (Frequenz-Sweep, tatsächlich hörbar); ohne AudioContext ehrliche Meldung |
| `send_message` | Erfordert aktive Geräte-Verbindung → ehrliche native-Anforderung |
| `motor_off` / `battery_disconnect` | Erfordert aktive Geräte-Verbindung → ehrliche native-Anforderung |

UI: Pro Whitelist-Gerät Aktions-Buttons (🔔 Alarm/Chirp, 💬 Nachricht,
⚙ Motor aus, 🔋 Batterie trennen) mit Log-Trace-Eintrag.

## Individuelle Push-Benachrichtigungen

`shouldNotifyDevice(device, eventType)`: Benachrichtigungen nur für
**aktive** Geräte mit **aktiviertem** Push und nur bei **Funden** —
keine pauschalen Benachrichtigungen (Spezifikation: „individuell pro
Gerät").

## Backend-Erweiterung

- `models.py`: gemeinsame Pydantic-Modelle (`DeviceSearch`, `DeviceAction`)
- `services/knowledge_base.py`: SQLite-Persistenz für Whitelist + Logs
  (CRUD/Upsert getestet)
- `mqtt/`: Mosquitto-Referenz mit SSL (Port 8883) als Host-Setup
