# Audit – fehlende Teile, Komponenten, Attribute · Berechtigungen · Anbindungen

**Stand:** 2026-08-27 · **Branch:** `arena/01a042c5-genesis-orchestrator-v1` · **Prüfumfang:** ganzes Repo
(`src/`, `server/`, `rollerguard-backend/`, `desktop/`, `android/`, `integrations/`, `wasm-ble/`, `deploy/`, `docs/`, `tests/`)

**Methodik (reproduzierbar):**

```bash
npm ci && npx tsc --noEmit                      # → 0 Fehler (Typecheck grün)
npx eslint src --ext ts,tsx                     # → 0 Fehler/Warnungen
# TypeScript-Compiler-API: Import-/Export-Graph, Reachability ab src/main.tsx,
# Attribut-Nutzung je Interface (Skripte: Export-Referenzen, Aufrufstellen, Interface-Props)
python3 - <<'PY'  # OpenAPI ↔ Flask-Routen, Pydantic-Felder ↔ REST-Payloads, requirements ↔ Imports
```

Ergebnis: Der Code **kompiliert und lintet sauber** – alle offenen Punkte sind **inhaltliche** Lücken
(nicht verdrahtete Bausteine, fehlende Attribute/Validierungen, fehlende Gegenstücke über Modul-/Sprach-/
Systemgrenzen hinweg), keine Syntaxfehler.

### Schadenszusammenfassung

| Bereich | Befunde | P1 (blockiert Produktreife) | P2 | P3 |
|---|---|---|---|---|
| A – Berechtigungen (RBAC, Gate, Plattform) | 13 | 6 | 6 | 1 |
| B – Anbindungen (Integrationsmatrix) | 12 | 6 | 5 | 1 |
| C – Fehlende Teile / Komponenten | 17 | 4 | 11 | 2 |
| D – Fehlende Attribute in **Funktionen** | 10 | 2 | 7 | 1 |
| E – Fehlende Attribute in **Aktionen** | 8 | 4 | 4 | 0 |
| F – Doku, Tests, Prozess | 7 | 1 | 5 | 1 |
| **Summe** | **67** | **23** | **38** | **6** |

Legende: **P1** = Kernfunktion auf dem Zielgerät/Backend nicht ausführbar oder Sicherheit nur scheinbar vorhanden ·
**P2** = funktional sichtbar falsch/unausgelastet · **P3** = Politur.

---

## A – Berechtigungen (RBAC, Zugang, Plattform)

| ID | Prio | Befund | Nachweis |
|---|---|---|---|
| A-01 | **P1** | **Client-RBAC wird nirgends angewendet.** `requireAction()` / `requireRole()` haben **0 Aufrufstellen** in `src/` – nur Definition + Re-Export. Jede Panels-Aktion läuft unkontrolliert. | `src/lib/regulation/rbac.ts:61`, `src/lib/regulation/index.ts:11` |
| A-02 | **P1** | **Zwei divergente Action-Matrizen ohne gemeinsame Namen.** Client: 9 Aktionen, Server: 16 Aktionen — **Überschneidung: 0** (Client `devices.read` ↔ Server `device.read`; Client `terminal.open` ↔ Server `terminal.serial`/`terminal.ssh`; Client `network.ssh` ↔ Server `terminal.ssh`). Jede der 9 Client-Aktionen fehlt auf dem Server, jede der 16 Server-Aktionen im Client. Gemeinsame Autoritätsquelle fehlt. | `src/lib/regulation/rbac.ts:30` ↔ `server/common.py:55` |
| A-03 | **P1** | **Rolle ist hart auf L2 fixiert → 5 Aktionen unerreichbar.** `fullCheck()` setzt immer `Role.service`; es gibt kein `getIdentity()`, `elevate()`, `setRole()`. Damit sind `dongle.flash` (L3), `network.ssh` (L3), `factory.reset` (L4), `hv.workflow` (L4), `emergency.override` (L5) **per Definition nie ausführbar**. `wipe()` (verlangt L5) ist aus der UI heraus nie erfüllbar. | `src/lib/regulation/gatekeeper.ts:270,291,301` |
| A-04 | **P1** | **Identität ist write-only.** `fullCheck()` persistiert `identity` (`writeJSON('identity', …)`), **kein Leser** im gesamten Code; `RegulationState.identity` wird nie befüllt (Interface existiert, aber keine `state()`-Methode). | `src/lib/regulation/gatekeeper.ts:73,266` |
| A-05 | **P1** | **Agent-Console läuft immer als `admin`.** `role` ist ein freier String, nicht an `Role`/`RbacIdentity` gekoppelt; `AgentEngine` prüft die Rolle nie (nur Anzeige/Audit). Paketbeschreibung „System-Critical Permission Guards" ist damit clientseitig wirkungslos. | `src/components/NetworkDashboard.tsx:400`, `src/lib/agent/agentEngine.ts:68,79,566` |
| A-06 | **P1** | **WebAuthn-Zweitfaktor fehlt komplett in der App.** Server verlangt `X-WebAuthn-Token` für `device.delete`, `pairing.delete`, `client.server`, `client.kick`; in `src/` gibt es **0 × `PublicKeyCredential`/`navigator.credentials`** und keinen Client, der den Header anhängt. README/Doku beschreiben den Flow – Implementierung fehlt. | `server/app.py:60`, `server/common.py:75`, `README.md:511` |
| A-07 | **P2** | **Server-WebAuthn ist ein Placebo.** `webauthn_assert()` akzeptiert **jede** Zeichenkette ≥ 16 Zeichen: keine Signatur-, Credential-, Origin- oder `sign_count`-Prüfung; Rollen-/Audit-Zuordnung nutzt Platzhalter `"L?"`. | `server/common.py:272-288` |
| A-08 | **P2** | **Rate-Limiting nur beim Login.** `rate_limit()` wird exakt einmal aufgerufen (`login:{ip}:{email}`); kritische Aktionen (`device.delete`, `client.kick`, WebAuthn-Challenge) sind unlimitiert. | `server/app.py:78`, `server/common.py:152` |
| A-09 | **P2** | **AgentDock-Tools haben keine Berechtigungsattribute.** `ToolConfig` kennt weder `requiredRole` noch `dangerous`/`sideEffect`/`timeoutMs`; `ToolRegistry.execute(name, input)` prüft nichts – `factory_reset`, `can_reader`, `hv_reader`, `adb_command` sind für jede Aufrufstelle ausführbar. Token-Stufe ≥ 3 gilt nur **innerhalb** eines Workflows über `token_verifier` (einzelner Schritt), nicht für Direktaufrufe. | `src/lib/agentdock/core/types.ts:24`, `src/lib/agentdock/tools/ToolRegistry.ts:34`, `src/lib/agentdock/AgentDock.ts:150` |
| A-10 | **P2** | **Sensor-Berechtigung meldet „erteilt" bei Fehler.** Im `catch`-Zweig von `requestPermission()` wird `permissionGranted: true` gesetzt → UI zeigt „aktiv", obwohl die Anforderung fehlschlug. Außerdem kann das Boolean `denied` nicht ausdrücken. | `src/hooks/useSensors.ts:36`, Interface `:3` |
| A-11 | **P2** | **Android-Manifest deckt die genutzten Fähigkeiten nicht ab.** Es fehlen: `android.permission.VIBRATE` (Code ruft `navigator.vibrate`), `android.permission.POST_NOTIFICATIONS` (Service-Worker `showNotification` + `Notification.requestPermission()`), `android.permission.NEARBY_WIFI_DEVICES` (WiFi-Scan-Pfad), `android.permission.RECORD_AUDIO` (falls Mikrofon genutzt wird) sowie `<uses-feature android:name="android.hardware.usb.host"/>` + `USB_DEVICE`-Intent-Filter. | `android/app/src/main/AndroidManifest.xml:44-60`, `src/lib/rollerguard/actions.ts:181`, `public/sw.js:115-135` |
| A-12 | **P2** | **Kein Cleartext-Pfad:** `androidScheme: "https"` + keine `network_security_config`/`usesCleartextTraffic` → alle HTTP-Direkt-Ports (5000/8765/8766/8767/8000) sind im APK blockiert; `DEFAULT_BACKEND_BASE = 'http://127.0.0.1:8000'` zeigt im APK auf das Gerät selbst. | `capacitor.config.json:6`, `src/config/rollerguardBackend.ts:12` |
| A-13 | **P3** | `SECURITY.md`, `CODEOWNERS`, Issue-/PR-Templates fehlen; Rollendoku (README L0–L5) nennt Aktionen, die weder in der einen noch in der anderen Matrix stehen. | Repo-Wurzel |

**Berechtigungen, die OK sind:** Server-RBAC pro Endpunkt (`role_allows` vor jeder Mutation), kritische Aktionen
grant-gebunden + Replay-geschützt (`consume_grant` poppt den Token), Audit-Trail `prev_id`-verkettet,
Terminal-/Discovery-WS behindert ohne gültiges JWT (`RBAC_DENIED`), VID-Interlock `strict-by-default`
in der PTY-Bridge, Lockout 5/15 min, Geofence fail-closed, Zertifikatsgültigkeit 365 Tage.

---

## B – Anbindungen (Integrationsmatrix)

Prüffrage je Zeile: *Existiert auf beiden Seiten ein realer Aufrufer mit deckungsgleichem Vertrag?*

| ID | Anbindung | Status | Lücke / Nachweis |
|---|---|---|---|
| B-01 | **App → Auth-API (Login/JWT/CRUD)** | ❌ **P1** | In `src/` gibt es **keinen** `fetch('/api/login')`, keinen JWT-Speicher, keinen `Authorization`-Header. Geräte-/Pairing-/Client-CRUD ist aus der App **nicht nutzbar** (nur Health-Probe). |
| B-02 | **App → Terminal-WS `/api/ws/terminal`** | ❌ **P1** | Konfiguriert in `src/config/services.ts:43`, aber es existiert **kein Terminal-Panel und kein WS-Client** (`new WebSocket` nur in `src/lib/platform/services.ts:112` – Probe, sofortiges `close()`). PTY-Bridge (:8765) ist damit für die App leer. |
| B-03 | **App → Discovery-WS `/api/ws/discovery`** | ❌ **P1** | Wie B-02: kein Consumer für `usb-`/`mdns-`/`ble-`-Frames; Live-Scan-Panel nutzt ausschließlich Web Bluetooth/WebUSB lokal. |
| B-04 | **App → Status-Board `/api/ws/status`** | ❌ **P1** | Kein Abo; `devices`/`clients`-Payload des Status Boards (`server/status_board.py:62,94`) wird in keinem Panel angezeigt. |
| B-05 | **App → RollerGuard-Funktionen** | ❌ **P1** | `backendClient.ts` dokumentiert `POST /api/action`, `GET /api/logs`, `GET/POST /api/whitelist`, `WS /ws/agent` – implementiert sind nur **Health** + **Search**. `backendSearch()` und `agentWsUrl()` haben **0 Aufrufstellen** → UI nutzt das Backend nie. Zusätzlich Payload-Fehler: Client sendet `{ mac }`, Pydantic verlangt `device_id` (`rollerguard-backend/models.py:5`) → **422** bei jedem Aufruf. |
| B-06 | **App → Mesh/MQTT-Alerts** | ❌ **P2** | `mosquitto.conf` verspricht „die App abonniert Fund-Ereignisse", aber es gibt **keinen MQTT-WebSocket-Listener** (`9001`) in `rollerguard-backend/mqtt/mosquitto.conf` und keinen MQTT-/Alert-Consumer in `src/`. `ALERT_TOPIC = rollerguard/alert` (`mac_alert_monitor.py:33`) hat keinen Abnehmer. |
| B-07 | **`mac_alert_monitor` Startpfad** | ❌ **P2** | Dienst existiert, wird aber **nirgends gestartet**: weder in `rollerguard-backend/main.py`, noch im Compose (`rollerguard-backend/mqtt/docker-compose.yml` = nur Broker), noch in `start.sh`/`Makefile`. |
| B-08 | **Desktop → NEXUS-Plattform** | ❌ **P2** | `desktop/utils/api_client.py` erwartet `/api/workflows`, `/api/tests`, `/api/system`; die Flask-Auth implementiert das nicht (nur `desktop/backend.py:79-84`). `ws_url` zeigt auf `ws://localhost:5000/ws/status`, aber `desktop/backend.py` betreibt **keinen** WebSocket und Flask :5000 auch nicht → Live-Status läuft nur über Polling gegen den Zweitdienst auf demselben Port 5000 (Kollisionsrisiko). |
| B-09 | **Doku ↔ API-Vertrag** | ⚠️ **P2** | `docs/openapi.yaml` führt **8 Pfade, die der Server nicht implementiert**: `PATCH /api/devices/{id}`, `POST/DELETE /api/pairings/{pid}/devices[/{id}]`, `POST /api/pairings/{pid}/sync`, `DELETE /api/clients/{id}`, `POST /api/clients/register`, `GET /api/devices-status`, `GET /api/workflows`, `GET /api/tests`, `GET /api/system`. Umgekehrt undokumentiert: `GET /api/me`, `POST /api/clients/{id}/kick`; Methodenkonflikt: `/api/clients/{id}/server` ist als `PATCH` spezifiziert, implementiert als `POST`. `docs/api-websockets.md:98` bewirbt `POST /api/clients/register` – existiert nicht. |
| B-10 | **APK → native Hardware-Bridge (BLE/USB/CAN/ADB/mDNS/WiFi/NFC)** | ❌ **P1** | `capabilities.ts`/`nativeRequirement()` verweisen durchgängig auf `com.uhal.hardware`; das Android-Projekt hat **keine** Bridge: `MainActivity.java` = leer (`extends BridgeActivity {}`), kein Plugin, kein `MethodChannel`. `UhalChannelRegistrar.kt` liegt verwaist unter `integrations/uhal-flutter/android/` (kein Quellordner, antwortet ohnehin nur `NATIVE_REQUIRED`). Alle 24 Dart-Methoden (`integrations/uhal-flutter/lib/core/hardware/hardware_bridge.dart`) haben **kein** Web-APK-Gegenstück. |
| B-11 | **wasm-ble → App** | ❌ **P2** | `public/wasm/` enthält nur `README.txt`; Loader erwartet `ble_distance_bg.wasm` (`src/lib/bleWasm.ts:85`) → immer JS-Fallback. Zusätzlich instanziiert der Loader ohne wasm-bindgen-Glue (`WebAssembly.instantiate(mod, {})`, `:88`) und nutzt nur 1 von 6 Exporten (`calculate_distance`); `calculate_distance_env`, `calc_exact_distance`, `batch_distances` sind unbenutzt. |
| B-12 | **Rosetta → KI-Backend** | ⚠️ **P2** | `src/config/ai-models.ts` deklariert `endpoint: '/rosetta-ai/v1/chat/…'` (Agnes/GLM) – **weder Vite-Proxy noch NGINX noch ein Server** kennen `/rosetta-ai`; `RosettaConverter` führt **keinen** Request aus (gibt nur Routing-Metadaten zurück), `endpoint`/`maxTokens` werden nie gelesen. `modelPref` im Request wird ignoriert. |

**Anbindungen, die OK sind:** Vite-Dev-Proxy-Kette und NGINX-Gateway-Mapping stimmen überein
(`vite.config.ts:26-38` ↔ `deploy/nginx.conf:28-59`, inkl. `/rg/` → :8000); Diensterkennung prüft alle 5
Dienste automatisch (30 s Auto-Refresh); Capacitor-Plugins `app`/`device`/`network`/`splash-screen`/`status-bar`
sind npm-seitig deklariert **und** in `android/app/capacitor.build.gradle` registriert; `@capacitor/network`
wird im Netzwerkpfad real benutzt; alle relativen Imports auflösbar; jedes genutzte npm-Paket ist deklariert (einziger Rückläufer: `@capacitor/app` → C-16); Python-Imports der Server-Dienste durch `requirements.txt` gedeckt (`llama_cpp` optional/try-except,
dokumentiert); Flutter-Vertragsliste (7 AgentDock-Methoden) identisch mit `AgentDock`-Fassade.

---

## C – Fehlende Teile & Komponenten

| ID | Prio | Fehlendes Bauteil | Wo es hingehört / Beleg |
|---|---|---|---|
| C-01 | **P1** | **Terminal-Komponente** (seriell/SSH, xterm-artige Konsole, VID-Interlock-Anzeige) – Backend existiert bereits (:8765), Client fehlt vollständig. | neu: `src/components/TerminalPanel.tsx` + `src/lib/platform/terminal.ts`; Einstiegspunkt im Header (`NetworkDashboard.tsx:365+`) |
| C-02 | **P1** | **Auth-/Sitzungs-Komponente**: Login-Dialog, JWT-Ablage/Refresh, `useAuth()`-Hook, Rollen-Umschalter, `Authorization`-/`X-WebAuthn-Token`-Client. | neu: `src/lib/platform/authClient.ts`, `src/components/AuthPanel.tsx` |
| C-03 | **P1** | **Native Capacitor-Bridge für BLE/USB/CAN/ADB** (Plugin + `MainActivity.configureFlutterEngine`-Registrierung + Feature-Detection Web→native→ehrlicher Fehler). | `android/app/src/main/java/com/dingelschwinng/moeagent/MainActivity.java` (leer) |
| C-04 | **P1** | **Enterprise-Knoten-Anbindung**: `src/config/enterprise-nodes.ts` ist vom App-Graphen **nicht erreichbar** (0 Importe); `getNodeConfig`, `getAllNodeConfigs`, `validateNodeEndpoint` (realer HTTP-Check!) haben keine Aufrufer; `config/enterprise-nodes.csv` (6 Zeilen) wird nie eingelesen. Es fehlt ein Panel/Knoten-Healthcheck. | `src/config/enterprise-nodes.ts` (Orphan), `docs/enterprise-node-database.md:45` |
| C-05 | **P2** | **`network_tool` nicht registriert.** 24 Tool-Klassen definieren Namen, `index.ts` registriert 23 – `NetworkTool` (`name: 'network_tool'`) fehlt in der Registry; `dock.executeTool({toolName:'network_tool'})` ⇒ „Tool nicht registriert". | `src/lib/agentdock/index.ts:75-110`, `src/lib/agentdock/tools/NetworkTool.ts:14` |
| C-06 | **P2** | **Agent-Schicht nicht verdrahtet.** `UhalHardwareAgent`/`UhalNetworkAgent` werden konstruiert, aber `getDeviceStatus()`, `getConnectedDevices()`, Scan-/Start-/Stop-Methoden haben 0 Aufrufstellen; `AgentDock.status()` (vollständiger Statusbericht) wird von keinem Panel benutzt. | `src/lib/agentdock/agents/*.ts:325-337`, `src/lib/agentdock/AgentDock.ts:169` |
| C-07 | **P2** | **Provisionierungs-UI fehlt.** `validateDeviceConfig`, `buildGattWrites`, `detectDeviceType`, GATT-Konstanten sind exportiert, aber nirgends benutzt; `bleWriteCharacteristic` (echter GATT-Write) hat 0 Aufrufer → Geräte-Provisionierung ist berechnet, aber nicht ausführbar. | `src/lib/fleet/provisioning.ts:44,88,134`, `src/lib/agentdock/platform/ble.ts:124` |
| C-08 | **P2** | **Polar-HRV-Anzeige fehlt.** `parseHeartRateMeasurement` und `rmssd` (Implementierung vorhanden) haben keine Aufrufstelle; `GATT_HEART_RATE_SERVICE`/`_MEASUREMENT_CHAR` werden nie verwendet. | `src/lib/fleet/tokenPayload.ts:195,230` |
| C-09 | **P2** | **Akustischer Rückkanal („Chirp & Listen") nie verdrahtet** – `chirpAndListen()` 0 Aufrufe; `removeSearchPattern()` (Muster löschen) und `dispatchToLog()` (Chunking/Rate-Limit-Plan) ebenfalls ohne Aufrufer, obwohl RollerGuard-Panel „Dispatch-Plan"- und Muster-UI besitzt. | `src/lib/rollerguard/acoustic.ts:115`, `channels.ts:376`, `engine.ts:269` |
| C-10 | **P2** | **Agent-Konfiguration ohne UI:** `loadAgentConfig`/`saveAgentConfig`/`DEFAULT_AGENT_CONFIG` ungenutzt → `duration`/`interval`/`priority`/`learning_mode` sind im Web nicht editierbar (nur Desktop). | `src/lib/rollerguard/agent.ts:26,36,46` |
| C-11 | **P2** | **Netzwerk-Einstellungen sind eine Attrappe:** `NetworkSettings` wird mit hartem Literal gefüttert und `onChange={() => {}}` verworfen → keine Persistenz, **keine** der 11 Einstellungen erreicht eine Engine. | `src/components/NetworkDashboard.tsx:392` |
| C-12 | **P2** | **Push-Zustellung unvollständig:** SW hat `push`/`notificationclick`, aber nirgends `pushManager.subscribe()`, kein VAPID-Schlüssel, kein Server-Sender, kein `POST_NOTIFICATIONS`-Request. | `public/sw.js:115-141`, `src/components/RollerGuardPanel.tsx:158` |
| C-13 | **P2** | **Periodic-Sync-Tag verwaist:** App registriert `p3dkart-shell-sync`; `public/sw.js:143` behandelt zusätzlich `rollerguard-agent-sync` – dieser Tag wird **nie** registriert; zusätzlich sind beide Handler identisch (doppelter Listener). | `src/lib/pwa.ts:41` ↔ `public/sw.js:92,143` |
| C-14 | **P2** | **PWA-/Branding-Teile:** Manifest-Icon ist `vite.svg` (kein `192/512`, kein `maskable`, kein `apple-touch-icon`); Launcher-Icons/Splash im Android-Projekt sind Capacitor-Standard-Assets. | `public/manifest.webmanifest`, `android/app/src/main/res/mipmap-*` |
| C-15 | **P3** | **Desktop-Datei fehlt:** `desktop/data/system_instruction_custom.txt` wird in `SKILLZ_PATHS`/`SYSTEM_INSTRUCTION_PATHS` referenziert, existiert aber nicht → Custom-Modus fällt auf Default zurück. | `desktop/utils/skill_loader.py:20` |
| C-16 | **P3** | **App-Lifecycle nicht verdrahtet:** `@capacitor/app` ist deklariert, hat aber **0 Referenzen** in `src/` – kein `App.addListener('backButton')` (Back-Button beendet die App auch mitten im Workflow), kein `appStateChange`-Handler. Dadurch ist auch `Gatekeeper.closeSession(reason)` **ohne jeden Aufrufer** → die Sitzung endet nie automatisch beim Verlassen der App/des Geländes. | `package.json:19`, `src/lib/regulation/gatekeeper.ts:295` |
| C-17 | **P2** | **Regelwerk-Funktionen ohne Aufrufer:** `Gatekeeper.stateChecksum()` (Integritätsnachweis der Regelwerks-Konfiguration), `Gatekeeper.getFailedAttempts()` (Versuchszähler vor Lockout anzeigen) und das komplette Fehler-Mapping `toUserMessage()` (`errors.ts:44`) werden nirgends benutzt – die UI zeigt stattdessen `e.message` roh. | `src/lib/regulation/gatekeeper.ts:131,311`, `src/lib/regulation/errors.ts:44` |

---

## D – Fehlende Attribute in Funktionen (Signaturen, Typen, Validierung)

| ID | Prio | Funktion / Typ | Fehlende Attribute · Auswirkung |
|---|---|---|---|
| D-01 | **P1** | `Tool.execute(input: any)`, `ToolRegistry.execute(name, input: any)`, `Agent.execute(input: any)` | Kein `inputSchema`/`parameters` → **keine** Eingabevalidierung; `NodeInput`/`NodeOutput`/`ToolResult` nutzen `[key: string]: any`/`data?: any`. Ergänzen: `parameters: JsonSchema`, `required: string[]`, `returns`, `errors: string[]`, `timeoutMs`, `idempotent`, `sideEffect`. |
| D-02 | **P1** | `ToolRegistry.execute()` / `Tool`-Basis | Kein `actor`/`identity`-Parameter ⇒ Berechtigung nicht prüfbar (siehe A-09). Benötigt Signaturen `execute(name, input, ctx: { identity, sessionId, traceId })`; `metadata.actor`/`traceId` fehlen auch in `AuditEntry` (`platform/storage.ts:126` – `actor` wird geschrieben, aber nie ausgewertet/gefiltert). |
| D-03 | **P2** | `Gatekeeper` | `getIdentity()`, `state(): RegulationState`, `elevate()/grantRole()` und `clearLockout()` fehlen → `RegulationState` (5 Attribute) und `AccessDecision.geofence/presence/knowledgeValid` sind Sackgassen; die Prüfungsergebnisse können nicht angezeigt oder an Backend-Aktionen übergeben werden. |
| D-04 | **P2** | `DeviceRegistry.addOperatorDevice({ id, name })` | Signature zu schmal: `rssi`, `txPower`, `mac`, `kind`, `vid`, `pid` fehlen, obwohl `RegistryDevice` sie trägt und `calculate_distance(rssi, txPower)` sie braucht → Distanz bleibt immer `undefined`. `setRssi()`/`setBound()`/`removeDevice()` haben 0 UI-Aufrufe. |
| D-05 | **P2** | `useSensors()` | Rückgabe ohne `permissionState` mit den Zuständen granted / denied / prompt / unsupported, ohne `error`, ohne `samplingRateHz`; `requestPermission()` ignoriert `prompt`/`denied` (A-10). |
| D-06 | **P2** | `detectCapabilities()` / `PlatformCapabilities` | Es fehlen die tatsächlich genutzten Fähigkeiten: `geolocation`, `camera` (`mediaDevices`), `webAudio`, `vibrate`, `sensors` (DeviceMotion/Orientation, Magnetometer), `serviceWorker`, `periodicSync`, `notifications`, `push`, `webAuthn` (`PublicKeyCredential`), `webCrypto`, `wakeLock`, `bluetoothGattWrite`, `secureContext` ist da, aber `runtime` kennt `capacitor-native` ohne Plugin-Liste. |
| D-07 | **P2** | `probeService`/`usePlatformServices` | Keine `requiresAuth`-/`tokenProvider`-Behandlung (401 gilt als „online"), kein `lastError`/`retryAfter`, `ServiceDef` ohne `method`, `timeoutMs`, `wsSubprotocols`, `healthPath` vs. Funktionspfad → Health-Check und Funktionstest sind nicht trennbar. |
| D-08 | **P2** | `RosettaConverter.request/stream` | `ConverterRequest.modelPref` ungenutzt; `ConverterResponse` ohne `error`-Feld (Fehler landen in `result`); `stream()` ohne `AbortSignal`/`cancel()`, `streamControllers` wird nie zum Beenden genutzt; `maxTokens`/`endpoint` (AIBackend) ohne Verwendung. |
| D-09 | **P3** | `AgentDock`-Fassade | `getSession`/`closeSession`/`executeHardwareNode`/`executeDiagnoseNode`/`executeWorkshopNode` haben keine UI-Aufrufer; `createSession(vehicleId, metadata)` ohne `role`/`subject`/`traceId` → Sitzungen sind nicht auditierbar zuordenbar. |
| D-10 | **P2** | Python/Backend-Signaturen | `POST /api/whitelist` nimmt `devices: list` (kein Pydantic-Modell, keine Feldprüfung); `DeviceSearch` ohne `mac`/`radiusM`/`sources`; `DeviceAction` ohne `approval`, `approved_by`, `expires_at`, `channel`, `id`; `agent.process_command(data: str)` parst nicht (Quittung ohne Kommando-Typ); `webauthn_assert(challenge, action, response)` ohne `origin`/`credential_id`/`user_handle`. |

---

## E – Fehlende Attribute in Aktionen

| ID | Prio | Aktionsliste | Was fehlt |
|---|---|---|---|
| E-01 | **P1** | `ACTION_MATRIX` (Client, `rbac.ts:30`) | Wert ist nur `Role`. Es fehlen: `critical` (2. Faktor), `webauthn`, `audit` (Kategorie), `scopes`, `serverAction` (Abgleich `server/common.py:55`), `channel` (BLE/USB/WS), `minAge`. Alle 16 Server-Aktionen fehlen im Client (`device.create/update/delete`, `pairing.read/create/delete`, `client.read/create/update/server/kick`, `terminal.serial`, `terminal.ssh`, `discovery.read`, `status.read`); alle 9 Client-Aktionen fehlen im Server (`app.view`, `devices.read`, `terminal.open`, `device.interactive`, `dongle.flash`, `network.ssh`, `factory.reset`, `hv.workflow`, `emergency.override`). |
| E-02 | **P1** | `DeviceActionRequest` (RollerGuard, `actions.ts:13`) | Für `motor_off`, `battery_disconnect`, `alarm` fehlen `requiresRole`, `requiresConfirmation`, `confirmationText`, `ttl/expiresAt`, `traceId`, `channel`, `dryRun`. `executeAction()` prüft zudem **weder** `deviceId`-Format noch Rolle; `ActionResult` hat kein `auditId`/`requiresEscalation`. |
| E-03 | **P1** | `/api/action` Backend (`main.py:43`) | Dokukommentar „nur mit Freigabe", aber kein Feld dafür vorhanden; keine Auth-Prüfung, kein Freigabe-/Approval-Token, keine Ratendrossel, keine Idempotenz-Kennung (`requestId`). |
| E-04 | **P1** | `WorkflowStep` / `WorkflowConfig` (`core/Workflow.ts:10,17`) | Schritte ohne `requiresTokenLevel`/`requiredRole`, `onFailure` (abort / continue / rollback), `timeoutMs`, `retries`, `condition`, `writes: boolean`; Config ohne `version`, `category`, `estimatedDurationSec`, `rollback`, `confirmation`. Folge: HV-/Factory-Workflows erzwingen Freigabe nur als *ersten Tool-Schritt*, nicht pro Schritt; `startedAt`/`finishedAt` werden nie zur Laufzeit-Auswertung genutzt. |
| E-05 | **P2** | `ActionButton` (`agentEngine.ts:27`) + `BUTTON_DEFAULTS/BUTTON_LABELS` | Ohne `requiredRole`, `dangerous`, `confirm`, `icon`, `persistence`. Beide Konstanten sind ungenutzt (Buttons werden nur im Engine-Objekt gepflegt) → Belegung überlebt keinen Neustart, Rollenabhängigkeit unmöglich. |
| E-06 | **P2** | `Skill` (TS + Python identisch: `name, description, calls, params, example`) | Es fehlen `mode` (chat / adb / custom – der Loader kennt Modi, das Skill-Objekt nicht), `requiredRole`, `dangerous`, `requiresApproval`, `timeout`, `sideEffect`. Damit kann `run_script`/ADB-Skills nicht rollenabhängig gefiltert werden. |
| E-07 | **P2** | `MeshMessage`/`MeshConfig`, `TokenQrPayload`, Provisionierungs-Aktionen | `MeshConfig` ohne `requiredRole`/`ttlDefault`/`maxHops`-Durchsetzung im Broadcast, `serviceName` ungenutzt; `MeshReceiveResult` (`duplicate/expired/forMe/needsForward`) wird der UI nie übergeben; Token-QR-Aktion ohne `issuedBy`/`role`/`scope`. |
| E-08 | **P3** | `ChirpOptions`/`playAlertForDevice` | Ohne `volume`, `patternId`, `deviceId`/`targetId`, `audit`-Rückverweis; `playChirp` (die eigentliche Aktion) wird vom Panel nie direkt adressierbar gemacht. |

---

## F – Tests, Doku, Prozess

| ID | Prio | Befund |
|---|---|---|
| F-01 | **P1** | **Keine Frontend-Tests** (0 Dateien, kein `test`-Script in `package.json`, keine Vitest-/Playwright-Konfiguration) – ausgerechnet die sicherheitskritischen Module (`rbac`, `gatekeeper`, `geofence`, `meshEngine`, `toolRegistry`) sind ungetestet. |
| F-02 | **P2** | CI (`.github/workflows/build-apk.yml`) führt Lint/Typecheck/Build aus, aber **keinen** Python-Job (`tests/suite.py`, `stress.py`, `chain.py`), **keinen** Desktop-Job, **keinen** `npm audit`/`pip-audit`/`cargo audit`, **keinen** APK-Smoke (`apksigner verify`, `aapt dump badging`). |
| F-03 | **P2** | Die **aktive** Workflow-Datei ist gegenüber `deploy/ci/build-apk.yml` veraltet: `release:`-Trigger, `concurrency`-Gruppe, Early-Exit-Schritt und „Version aus `package.json`"-Logik fehlen → TODO/README-Behauptung „Workflow bei neuen Releases" ist im aktiven Pfad **nicht erfüllt**. |
| F-04 | **P2** | `rollerguard-backend/` hat **keine** Tests (TODO §5 offen) und keinen Docker-/Health-/`/metrics`-Pfad; `deploy/.env.example` wird von `docker-compose.yml` nicht geladen (kein `env_file:`), nur `SECRET_KEY` wird durchgereicht – `AUTH_PORT`, `RATE_*`, `SCAN_MAX_CLIENTS`, `STATUS_MAX_CLIENTS`, `DATABASE_URL`, LDAP/OIDC-Platzhalter verpuffen; Compose enthält weder RollerGuard-FastAPI, Mosquitto noch NGINX. Default-Widerspruch: `SCAN_MAX_CLIENTS` 8 (Code) vs. 50 (`.env.example`). |
| F-05 | **P2** | i18n-Rollout nicht begonnen: 11 Keys definiert, **2** benutzt, nur `AppChrome.tsx` nutzt `t()`; alle 15 übrigen Komponenten inkl. `RegulationGate`, `FleetPanel`, `RollerGuardPanel` (größtes Panel) sind hart deutsch. |
| F-06 | **P3** | `CHANGELOG.md`, `SECURITY.md`, `LICENSE`-Verweis im README (Platzhalter „[Lizenzangabe hier einfügen]"), Versionsschema README „v2.2" vs. `package.json` 1.12.0 vs. Android `versionName`-Fallback `1.0`. |
| F-07 | **P2** | `rollerguard-backend/requirements.txt` deklariert `aiohttp` und `sqlalchemy` (0 Imports) sowie `python-multipart` „für Form-Daten", obwohl `POST /api/whitelist` ein JSON-`list`-Body ist; `flask-cors` ist in `server/requirements.txt`, wird aber **nirgends** importiert → die Auth-API sendet **keine CORS-Header**, während FastAPI `allow_origins=["*"]` setzt. |

---

## G – Behebungsliste (priorisiert, einzeln abarbeitbar)

**Sprint 1 – Sicherheit echt machen (P1)**

1. `ACTION_MATRIX` vereinheitlichen: eine Quelle (`config/actions.json` o. ä.), geteilt von `src/lib/regulation/rbac.ts` und `server/common.py`; Werte als Objekte `{ minRole, critical, audit, serverRoute }` (A-02, E-01).
2. `requireAction(identity, action)` in **jeder** sicherheitsrelevanten UI-Aktion aufrufen (Factory-Reset, HV, Dongle-Flash, Terminal, Whitelist-Änderung, Agent-Buttons) + Vitest-Test je Aktion (A-01, A-05, F-01).
3. `Gatekeeper.getIdentity()` / `.state()` / `.grantRole(role, {via:'webauthn'})` ergänzen; `wipe()` über L5-Nachweis freigeben; `AccessDecision`-Felder in `RegulationGate` anzeigen (A-03, A-04, D-03).
4. WebAuthn-Client bauen (`navigator.credentials.get()` → `X-WebAuthn-Token`), Server-Assertion auf echte Signatur-/Origin-/Counter-Prüfung härten; `rate_limit()` auf kritische Routen erweitern (A-06, A-07, A-08).
5. `AuthClient` (Login/JWT/Refresh) + `TerminalPanel`/`DiscoveryPanel`/`StatusPanel` als WS-Consumer; `ServiceDef.requiresAuth` + `healthPath`/`path` trennen (B-01…B-04, C-01, C-02, D-07).
6. Native Capacitor-Bridge `UhalHardware` (BLE/USB) mit Web→Native→Fallback-Reihenfolge + AndroidManifest-Vervollständigung (`VIBRATE`, `POST_NOTIFICATIONS`, `usb.host`-Feature, USB-Intent-Filter, `network_security_config`) (B-10, C-03, A-11, A-12).
7. `ToolConfig`/`Tool` mit `inputSchema`, `requiredRole`, `sideEffects`, `timeoutMs`; Durchsetzung in `ToolRegistry.execute(name, input, ctx)`; `NetworkTool` registrieren (A-09, C-05, D-01, D-02).

**Sprint 2 – Backend-/App-Verträge schließen (P1/P2)**

8. `backendClient.ts` vervollständigen: `backendAction()`, `backendLogs()`, `whitelistList()/whitelistAdd()`, `agentWs()`; Payload-Feld `device_id` (statt `mac`) senden und in `RollerGuardPanel` verdrahten (B-05, D-10).
9. Backend modellseitig nachziehen: `WhitelistEntry`-Pydantic-Modell, `DeviceAction.approval/expires_at`, Approval-Guard in `/api/action`, Health-/`/metrics`-Endpunkte, CORS-Liste statt `*` (E-03, D-10, F-07).
10. `DeviceActionRequest` + `executeAction()` um `requiresRole`/`requiresConfirmation`/`ttl`/`traceId` erweitern; `deviceId`-Validierung (MAC/ID-Format) (E-02, D-04).
11. `WorkflowStep.requiresTokenLevel`/`onFailure`/`timeoutMs` einführen und im `token_verifier`-Pfad erzwingen; Laufzeit aus `startedAt`/`finishedAt` im Panel anzeigen (E-04).
12. `mac_alert_monitor` als Compose-Dienst + `start.sh`-Zweig; Mosquitto-`listener 9001` (WS) + Alert-Consumer in der App (B-06, B-07).
13. `desktop`: `system_instruction_custom.txt` anlegen, `backend_url` auf den Flask-Dienst richten und `/api/workflows|tests|system` **im Server** implementieren (oder Doku auf `backend.py` umstellen), WS-Default auf :8767 (B-08, C-15).

**Sprint 3 – Ausgelagerte Bausteine anbinden (P2)**

14. `enterprise-nodes.ts` an ein neues Panel („🌐 Knoten") anbinden, `validateNodeEndpoint()` als Healthcheck, CSV-Import optional (C-04).
15. Provisionierung + HRV: `validateDeviceConfig`/`buildGattWrites`/`detectDeviceType` + `bleWriteCharacteristic` und `parseHeartRateMeasurement`/`rmssd` in `FleetPanel` benutzen (C-07, C-08).
16. Akustik-/Dispatch-Aktionen verdrahten: `chirpAndListen`, `dispatchToLog`, `removeSearchPattern`, `loadAgentConfig`/`saveAgentConfig` (C-09, C-10).
17. `NetworkSettings` an State + `localStorage` binden und Werte an `useSensors`/`bleWasm`-Kalibrierung/`meshSingleton` durchreichen (C-11, D-04).
18. PWA: Push-Abo (`pushManager.subscribe` + VAPID), `POST_NOTIFICATIONS`-Anfrage, Manifest-Icons (`192/512/maskable`, `apple-touch-icon`), doppelten `periodicsync`-Listener bereinigen, Tag `rollerguard-agent-sync` registrieren oder entfernen (C-12, C-13, C-14).
19. `wasm-ble` bauen (`wasm-pack --target web`) + `bleWasm.ts` auf `init()`-Glue umstellen; Paritätstest WASM↔JS; alle 6 Exporte nutzen (B-11).
20. i18n-Rollout in 15 Komponenten, `common.*`-Keys consuming; `t()`-Lint-Regel (F-05).

**Sprint 4 – CI, Tests, Prozess (P2/P3)**

21. Vitest + RTL für `rbac`/`gatekeeper`/`geofence`/`meshEngine`/`toolRegistry`/`actions`; Playwright-Pfad Regulation Gate → Agent → Panel (F-01).
22. CI-Jobs: Python-Tests (suite/stress/chain), Desktop-unittest, `flutter test`, Rust `cargo test`, `docker compose config -q`/`promtool`, `npm audit`/`pip-audit`/`cargo audit`, APK-Smoke (F-02).
23. `deploy/ci/build-apk.yml` in `.github/workflows/` übernehmen (Release-Trigger, Concurrency, Early-Exit, `package.json`-Version), Keystore-Secrets (F-03).
24. `env_file` im Compose, Compose-Services für FastAPI/Mosquitto/NGINX, `requirements.txt` entrümpeln, `flask-cors` aktivieren oder Dep entfernen, `openapi.yaml` mit `schemathesis`/Snapshot gegen die Flask-Routen prüfen lassen (F-04, B-09, F-07).
25. `CHANGELOG.md`, `SECURITY.md`, `CODEOWNERS`, PR-/Issue-Templates, Lizenzverweis im README, einheitliches Versionsschema (F-06, A-13).

---

## H – Geprüft und in Ordnung (keine Befunde)

- `npx tsc --noEmit` und `npx eslint src --ext ts,tsx` laufen **fehlerfrei** (strict, `noUnusedParameters`).
- Alle relativen Imports lösen auf (0 offene Pfad-Ziele); Export-Waisen sind nur `enterprise-nodes.ts` (C-04) und der beabsichtigte `onnxRuntimeNodeStub.ts` (Vite-Alias).
- 16 Panels/Unter-Komponenten werden über `NetworkDashboard` erreicht; kein Panel ist verwaist.
- `de.json`/`en.json` 1:1 deckungsgleich (11 Keys), keine fehlenden Keys für die 2 benutzten.
- i18n-, PWA-, Splash-/StatusBar-Konfiguration widerspruchsfrei; alle benutzten npm-Pakete sind deklariert (keine Import-Lücken in `package.json`).
- Vite-Proxy und NGINX-Kette sind identisch gemappt (5 Dienste), `docs/production-backend.md`-Ports stimmen.
- `tests/`-Suiten (suite 17, chain 46, stress) decken Auth/RBAC/WebAuthn-Replay/Rate-Limit/WS ab – gegen den
  gelieferten Flask-Stack grün (letzter Stand laut TODO, 2026-08-26).
- `desktop/data/skillz.md` ↔ `src/config/skills.ts`: 11 = 11 Skills, identische Namen und Felder.
- Flutter-Vertrag: 7 AgentDock-Methoden deckungsgleich; 24 Hardware-Methoden in Dart ↔ Kotlin-Registrierer identisch.
- `docs/functional-inventory.md`: keine Mock-/Demo-Datenpfade auffindbar; „native erforderlich"-Meldungen statt Simulation.
