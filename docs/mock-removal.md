# ✅ Mock-/Demo-/Simulations-Bereinigung

Vollständige Entfernung aller Mock-, Demo- und Simulations-Templates aus
dem Projekt. Jedes ersetzte Teil ist jetzt **aktiv und ausführbar** —
mit echten Datenquellen, echten Aktionen oder einer ehrlichen
„native erforderlich"-Meldung (niemals erfundene Daten).

## Entfernte Dateien

| Datei | Ersatz |
|---|---|
| `src/mocks/devices.mock.ts` | `src/lib/agent/deviceRegistry.ts` (echte Geräte-Registry) |
| `src/mocks/sensors.mock.ts` | bereits ungenutzt — `useSensors` nutzt echte DeviceOrientation/Motion-APIs |
| `src/mocks/pairing.mock.ts` | bereits ungenutzt — echte Kopplung in `PairingPanel` |
| `src/mocks/bleWasm.mock.ts` | bereits ungenutzt — `bleWasm.ts` enthält die 1:1-JS-Implementierung |
| `src/components/MoEChatInterface.tsx` | toter Demo-Code („Close (Demo Only)") — entfernt |
| `src/components/AdvancedResearchChat.tsx` | toter Demo-Code — entfernt |

## Ersetzte Simulations-Logik

| Ort | Vorher | Nachher (aktiv) |
|---|---|---|
| `agentEngine.ts` `intentDevices` | `MOCK_DEVICES` (6 Fantasy-Geräte) | Echte Registry (Web Bluetooth/USB, Operator, QR); leer → ehrliche Meldung |
| `agentEngine.ts` `intentClients` | 2 hartkodierte Clients | Echte Sitzungs-Registry (`clientRegistry`), aus realen Aktionen |
| `agentEngine.ts` `summary` | `Clients: 2` hartkodiert | Reale Zähler aus beiden Registries |
| `agentEngine.ts` `intentScan` | „Simulation: 8 s" | Echte Prüfung: Verbindungsstatus + HTTP-Erreichbarkeit des Gateways |
| `agentEngine.ts` `intentRunScript` | „gestartet" (fiktiv) | Echtes Skript aus `ADB_SCRIPTS`-Registry + Hinweis native Ausführung; unbekannt → Fehler |
| `NetworkDashboard` | 6 Demo-Geräte im State | Echte Erkennung + BLE-Kopplung (User-Geste) + manuelle Erfassung; leerer Zustand ehrlich |
| `PairingPanel` BLE/NFC/WiFi | `setTimeout` + Zufallsgeräte | Echtes Web-Bluetooth-`requestDevice`, WebNFC-`NDEFReader`, WiFi → native-Anforderung |
| `PairingPanel` QR | Fake-RSSI −55, Zufallsname | Echter QR-Inhalt, stabile Hash-ID, RSSI ehrlich `null` |
| `bleWasm.ts` | `JS_SIMULATION`, `get_learned_n` → konstant 2.0 | `JS_IMPLEMENTATION` mit echtem lernfähigem, persistiertem Umgebungsfaktor n |
| `MeshControl` | 3 Demo-Knoten + Zufalls-Drift | Echte `fleetMesh`-Knoten (JOIN_ME), reales TTL-Pruning, Store-and-Forward |
| `ReplayEditor` | Zufalls-Signale bei „Aufnahme", 3 Demo-Punkte | Aufnahme nur aus echten RSSI-Messwerten der Registry; persistierte Aufzeichnungen; ohne Messwerte → Verweigerung |
| `NetworkDiagnostics` iPerf | Zufalls-Mbps/Pakete | Ehrliche native-Anforderung (iPerf3-Server nötig) |
| `NetworkDiagnostics` Speed | Synthetisches 1-MB-Blob | Echte Download-Messung eines real geladenen App-Assets |
| `rosettaConverter` | `confidence: 0.92` + Fake-Stream-Chunks | Reales Routing + Metadaten; Modell-Inferenz nur mit geladenem Backend; keine Synthetik-Token |
| `UhalNetworkAgent` ADB | „ausgeführt (Mock)" | Fehler mit echter native-Anforderung (WebView kann kein ADB) |

## Funktions- & Aktionsketten verifiziert (Smoke-Tests)

- **Registrys** (18 Checks): Leerstart, Operator-Erfassung, Bindung, RSSI,
  QR mit `rssi=null`, Client-Aufzeichnung/-Update
- **Agent-Engine** (8 Checks): leerer/realer Geräte-Intent, Client-Protokoll,
  Summary-Zähler, Skript-Registry (bekannt/unbekannt), echte Scan-Prüfung
- **bleWasm**: Distanzformel, `learn_from_feedback` verändert n, `get_learned_n`
- **Mesh**: JOIN_ME, Flood-Fill, TTL, Duplikat-Ablehnung, Store-and-Forward
- Lint (0 Warnungen), Type-Check, Production-Build

## Ehrliche Grenzen (nativ erforderlich, keine Simulation)

| Funktion | Grund | Zuständigkeit |
|---|---|---|
| ADB-Befehle | Host-Prozess nötig | UHAL-Brücke (`adbShell`) |
| mDNS-Discovery | Multicast-Sockets im Browser gesperrt | UHAL-Brücke (`mdnsDiscover`) |
| iPerf3-Durchsatz | iPerf3-Server + native Ausführung | Host/Mesh |
| WiFi-SSID-Scan/-Join | Browser-API fehlt | UHAL-Brücke (`wifiScan/wifiConnect`) |
| CAN-Bus | Hardware-Zugriff | UHAL-Brücke (`canConnect/canReadPid`) |
| BLE-Scans auf Android 11 | Berechtigungen erforderlich | Manifest ergänzt (FINE_LOCATION, BLUETOOTH_*) |

## Android-11-Kompatibilität

`minSdkVersion 22` → die APK läuft auf **Android 11 (API 30)**. Für die
realen BLE-/NFC-/Kamera-Funktionen wurden die Manifest-Berechtigungen
ergänzt (`BLUETOOTH`, `ACCESS_FINE_LOCATION`, `BLUETOOTH_SCAN/CONNECT`
ab Android 12, `CAMERA`, `NFC`; BLE/NFC/Kamera als optionale Features).
