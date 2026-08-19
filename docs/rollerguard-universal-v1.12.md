# RollerGuard Pro v1.12.0 – Universelle Kanäle, Urban+ & Agent-Engine

Diese Version integriert die bislang fehlenden Spezifikationsteile
(urbane Infrastruktur, erweiterte urbane Knoten, optische/magnetische/
Sub-GHz-/Satelliten-Kanäle, Agent-Engine mit QualityGate/2FA/Dispatcher/
Security, Backend-Monitor & Mesh-Firmware) und bindet **alle aktiv im
Gerät lauffähigen Teile echt** ein. Alles andere meldet ehrlich seine
Anforderung (API-Key / native Brücke / Hardware) – es gibt weiterhin
**keine simulierten oder erfundenen Funde**.

## 📦 Neue/erweiterte Module

| Datei | Inhalt | Status |
| :--- | :--- | :--- |
| `src/lib/rollerguard/urban.ts` | Urban/Urban+ Matrix (ÖPNV, Bibliotheken, Einkaufszentren, Ampeln, Gebäude, Ladesäulen, Laternen, Paketstationen, Wetter, AIS/ADS-B, CKAN), RSSI→Distanz (FSPL), gewichtete Beacon-Triangulation, Brotkrumen-Spur (persistiert) mit OUI-Auflösung, echter CKAN-`package_search`-Abruf | ✅ aktiv |
| `src/lib/rollerguard/channels.ts` | Kanal-Matrix (optisch/magnetisch/Sub-GHz/Satellit), echter Magnetometer-Scan mit Basislinien-/Anomalieberechnung, visuelle Merkmalsextraktion (HSV-Histogramm 8×8×8 + LBP) mit Kosinus-Abgleich ≥ 0.75 (Re-ID-Suchmuster) | ✅ aktiv |
| `src/lib/rollerguard/engine.ts` | SessionManager, LongTermMemory (Geräteprofile), ToolRouter auf echte Werkzeuge, ActionDispatcher (Chunking 200 Zeichen an Satzgrenzen, Rate-Limit DM 5 s / Broadcast 15 s), TwoFactorAction (60 s), QualityGate (Tier-1 + CI ≥ 0.80), StrategyOptimizer (EMA 0.8/0.2, Pruning 0.3), Autonomous Engagement (Relevanz > 0.8 & Dringlichkeit > 0.7), SecurityManager (Bootstrap-Admin-Claim) | ✅ aktiv |
| `src/lib/rollerguard/actions.ts` | + Last-Action-Speicher & `resendLastAction` (Skizze: Reconnect/Resend) | ✅ aktiv |
| `src/lib/rollerguard/sources.ts` | + Bibliotheken/Unis, Einkaufszentren, Ampeln, Gebäude, CKAN (keylos, echt), RTL-SDR; CKAN-Verfügbarkeit real erkannt | ✅ aktiv |
| `rollerguard-backend/services/mac_alert_monitor.py` | MQTT→SQLite-Monitor: schreibt echte Knoten-Sichtungen, Alert-Topic bei Whitelist-Treffer (paho-mqtt) | ✅ Referenz-Backend |
| `rollerguard-backend/firmware/esp32_paxcounter_node.ino` | Referenz-Firmware: passiver BLE-Scan + MQTT-Publish an privaten Broker (eigene Knoten) | ✅ Referenz-Firmware |
| `src/components/RollerGuardPanel.tsx` | Neuer Tab „🛰️ Kanäle & Engine“, Dashboard-Karte „Vom Netzwerk erkannte Geräte“ (gekoppelte BLE-Geräte → Whitelist), Resend-Button in der Galerie | ✅ aktiv |

## 🧭 Ehrlichkeits-Matrix (Auszug)

| Quelle/Kanal | Läuft real im WebView? | Ehrliche Meldung |
| :--- | :--- | :--- |
| CKAN Open Data (keylose Portale) | ✅ echter `fetch`-Abruf | Fehlerstatus ohne Netz |
| Beacon-Triangulation (iBeacon) | ✅ Berechnung auf Nutzer-Eingaben | Erfassung nativ (BLE) |
| Brotkrumen-Spur | ✅ Speicher + OUI (maclookup, keylos) | WiGle-GPS: „API-Schlüssel erforderlich“ |
| Magnetometer | ✅ sofern Sensor-API existiert | sonst „Hardware-Sensor-Zugriff erforderlich“ |
| Visuelle Merkmalsanalyse (HSV+LBP) | ✅ auf Nutzer-Bildern (Canvas) | keine Fremd-Streams/Webcams |
| Webcam+OpenCV / VIN-OCR | ❌ | „native Brücke/Backend erforderlich“ |
| Helium / Open Charge Map / Netatmo / DHL | ❌ | „API-Schlüssel erforderlich“ |
| APRS / RTL-SDR (AIS/ADS-B) / NTN | ❌ | „dedizierte Hardware erforderlich“ |
| SNMP (Bibliotheken/Gebäude) | ❌ | „native Brücke erforderlich“ |
| GNSS (GPS/GLONASS/Galileo) | ✅ Geolocation API | – |

## 🤖 Agent-Engine (Spezifikation → Umsetzung)

- **QualityGate:** bewertet echte Suchläufe (source_quality, verification,
  coverage, agreement, recency) mit Tier-1-Schwellwerten und Composite
  CI ≥ 0.80 – sichtbar im Tab „Kanäle & Engine“.
- **Two-Factor:** sicherheitskritische Aktionen verlangen 6-stelligen Code
  (60 s gültig); Zustellung an Admin-Knoten ehrlich als „native Brücke
  erforderlich“ markiert, Code lokal einsehbar.
- **Dispatcher:** zerlegt Nachrichten an Satzgrenzen (≤ 200 Zeichen) und
  plant Offsets nach Rate-Limit (DM 5 s / Broadcast 15 s); Mesh-Versand
  erfordert native Brücke.
- **Security:** Bootstrap-Modus erlaubt genau einen Admin-Claim; sensible
  Befehle (`config_update`, `provider_switch`, `whitelist_purge`) danach
  nur für Admins.
- **Self-Improvement:** Contribution-Scores pro Strategie (EMA 0.8/0.2),
  Pruning unter 0.3 nach ≥ 3 Erfahrungen; Langzeitgedächtnis persistiert
  Geräteprofile (Funde, Fehlläufe, typische Quellen).
- **Autonomous Engagement:** bewertet Agent-Ereignisse (Relevanz/
  Dringlichkeit) und schlägt nur bei Schwellwertüberschreitung Aktionen vor.

## 📱 Android-Architektur-Mapping (Diagramm Jetpack Compose)

Die APK ist ein WebView-Container (Capacitor-Android-Projekt). Das
Diagramm „Benutzeroberfläche → ViewModels → Repository → Retrofit/MQTT/
Room“ wird ehrlich abgebildet:

| Diagramm-Komponente | Umsetzung in dieser APK |
| :--- | :--- |
| Benutzeroberfläche (Compose) | React-UI im WebView (RollerGuardPanel) |
| ViewModels/State | React-State + persistierte Stores (localStorage) |
| Repository (Datenquellen) | `src/lib/rollerguard/*` (Quellen-Register, Suche, Engine) |
| Retrofit Client (REST/WS) | echte `fetch`-Abrufe (ip-api, maclookup, CKAN); Backend-REST per `rollerguard-backend/main.py` |
| MQTT-Client (Paho) | Backend-Seite (`mac_alert_monitor.py`, Mosquitto) – im WebView: „native Brücke erforderlich“ |
| Room Database (Offline-Cache) | localStorage-Persistenz (Whitelist, Log, Lerner, Profile, Trail) |

## 🛰️ Backend-Topologie (Diagramm Backend-Server)

```
Android-App/Web ─ HTTP/WS ─▶ FastAPI (meshBroker, main.py)
LoRa-Mesh (ESP32 Paxcounter, Meshtastic-Gateway) ─ MQTT ─▶ Mosquitto
Mosquitto ─▶ mac_alert_monitor.py ─▶ SQLite (Detections)
Mosquitto ─▶ Node-RED Dashboard (HTTP)
FastAPI ─ Steuerbefehle ─▶ Mosquitto ─▶ Gateways
```

Node-RED ist ein externes Dashboard (HTTP auf Broker-Daten); die APK
spricht ausschließlich mit dem eigenen Backend – keine Cloud-Abhängigkeit.

## ✅ Verifikation

- `npm run lint` (0 Warnings), `npm run type-check`, `npm run build`
- Python-Syntax aller Backend-Dateien (`py_compile`)
- Node-Smoke: Triangulation, Chunking/Rate-Limit, 2FA, QualityGate,
  Security-Bootstrap, Strategy-Pruning, Kosinus-Signatur, Brotkrumen,
  CKAN-Fehlerpfad (ohne Netz) – alle ehrlich ohne erfundene Daten.
