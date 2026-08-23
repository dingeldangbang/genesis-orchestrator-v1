# Funktionsinventur und Aktionsketten

Stand: 2026-08-23

## Ergebnis

Die Prüfung auf Mock-/Demo-Daten ist abgeschlossen. Der Desktop-Statuspfad
liefert bei fehlendem Backend jetzt ausschließlich einen leeren Offline-Zustand
(statt erfundener Geräte, Clients, Workflows, Tests und Systemlast). Die
Frontend-Enterprise-Endpoint-Prüfung führt einen echten, abbrechbaren
Netzwerk-Request aus und meldet keinen Erfolg mehr pauschal.

## Inventur der ausgeführten Ketten

| Kette | Quelle → Aktion → Ergebnis | Status |
|---|---|---|
| Geräte | Web Bluetooth/WebUSB bzw. manuelle/QR-Erfassung → Registry → Dashboard/Agent | aktiv, leer ohne Quelle |
| Pairing | Kamera/Web Bluetooth/Web NFC → stabile Geräte-ID → Registry → Mesh/Dashboard | aktiv; native Anforderung ehrlich |
| Agent | Eingabe → Intent/LLM → Tool → Registry/Netzwerk/Skript → Audit/Antwort | aktiv |
| Skripte | registrierter Dateiname → Pfadschutz → Executor → Ergebnis/Audit | aktiv |
| Workflows | Start → Status-Registry → Stop/Update → Statusansicht | aktiv |
| Fleet/Mesh | QR/CSV/Advertising/JOIN_ME → persistenter Mesh-Knoten → TTL/Store-and-Forward | aktiv |
| Spionage-Sweep | echte Operator-Eingaben → Klassifikation/Fusion → Audit/Verdict | aktiv; keine Sensorwerte erfunden |
| Spatial | echte Punktwolke/RSSI/Anker → Filter/Fusion → Persistenz/Export | aktiv; ohne Messwerte kein Ergebnis |
| RollerGuard | registrierte Quellen → echte Abfragen/Check-in → Lernen/Whitelist/Push | aktiv; fehlende Quellen werden gemeldet |
| Enterprise-Knoten | Konfiguration → HTTP-Healthcheck → Status `true` nur bei Antwort < 500 | aktiv |
| Desktop-Status | REST/WS-Backend → Aggregator → Dashboard/Panel | aktiv; Backend fehlt = offline/leer |

## Bewusst nicht simulierbare Grenzen

Diese Punkte sind im Code nicht als scheinbar erfolgreiche Demo-Aktion
implementiert. Sie benötigen die genannte externe Infrastruktur:

- ADB, CAN, HV und Dongle-Flash: native UHAL-/Host-Bridge plus Berechtigungen
- mDNS, iPerf3 und WiFi-SSID/Join: native Bridge bzw. lokaler Dienst
- BLE/NFC/Kamera: Betriebssystemberechtigung und reale Hardware
- Enterprise-URLs: erreichbare, konfigurierte Endpoints und Authentisierung
- LLM: geladenes Modell oder erreichbares Ollama/OpenAI-kompatibles Backend

Der korrekte Offline-/Fehlerpfad bleibt dabei ausführbar und kennzeichnet die
fehlende Voraussetzung, statt Testdaten einzusetzen.

## To-do-Status

- [x] MockDataSource und Desktop-Offline-Fallback entfernt
- [x] Desktop-Anzeigen auf `offline` statt `mock` umgestellt
- [x] synthetische Statusdaten aus Tests entfernt; Offline-Verhalten getestet
- [x] Mesh-Handler von irreführendem `simulateJoin` in `joinNode` umbenannt
- [x] Enterprise-Endpoint-Validator von pauschalem Erfolg auf echten Healthcheck umgestellt
- [x] TypeScript-Typecheck, ESLint und Production-Build ausgeführt
- [x] Desktop-Unit-Tests ausgeführt (30 Tests erfolgreich)
- [ ] produktive Backend-URL, Credentials und native Bridge in der Zielumgebung bereitstellen
- [ ] Hardware-in-the-loop-Abnahme mit realen BLE/NFC/USB/CAN-Geräten durchführen

Die beiden letzten Punkte sind keine offenen Mock-/Demo-Implementierungen im
Repository; sie können ohne die Zielinfrastruktur nicht seriös im Sandbox-
Checkout abgeschlossen werden.
