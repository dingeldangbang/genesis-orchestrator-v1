# ToDo-Liste – Projekt 100 % fertigstellen

**Stand:** 2026-08-26 · **Ziel:** „vollständig“ — alle Parts, Anbindungen und Abhängigkeiten
**Legende:** ✅ erledigt · 🔶 teilweise · ⬜ offen · **P1** = blockiert Produktreife · **P2** = wichtig · **P3** = Polish

> **Definition of „100 % fertig“:**
> 1. Release-APK wird per GitHub-Release automatisch gebaut, **echt signiert** und angehängt (✅ Workflow steht, ⬜ Keystore-Secrets).
> 2. Alle Panels der Web-App laufen im Android-WebView **und** auf echtem Gerät (CT45P) — inkl. BLE/USB, die im WebView native Anbindung brauchen.
> 3. Backend-Anbindung (Flask-Plattform + RollerGuard-FastAPI) ist im Repo, getestet und per docker-compose startbar.
> 4. Desktop-Konsole ist getestet und paketierbar.
> 5. Alle Sub-Projekte (Flutter-UHAL, wasm-ble) sind entweder voll funktionsfähig oder eindeutig als Referenz markiert.
> 6. Tests (Frontend/Backend/Desktop) laufen in CI grün; Lizenz, CHANGELOG und Release-Prozess sind vollständig.

---

## 0️⃣ Ist-Zustand (was schon funktioniert)

- ✅ React/Vite-Frontend mit allen Panels: Agent Console, UHAL AgentDock, 88P3dKart (3D-Raum), Regulation Gate, Flotte/Mesh, RollerGuard Pro, Rosetta, Network-Dashboard
- ✅ Capacitor-Android-Plattform versioniert (`android/`), CI baut Debug- + Release-APK (Lint/Typecheck/Build grün, s. Actions-Historie)
- ✅ GitHub-Action `build-apk.yml`: Push/PR/Tag/Manual — bei **neuen Releases** baut der Workflow jetzt automatisch und hängt beide APKs an (diese Änderung)
- ✅ `docs/` (18 Doku-Dateien), `BUILD_INSTRUCTIONS.md`, `README.md`
- ✅ Desktop-Konsole (Python/CustomTkinter) mit Headless-Tests (`desktop/tests/test_core.py`)
- ✅ RollerGuard-Backend (FastAPI + MQTT + ESP32-Firmware) als Code vorhanden
- ✅ Monitoring-Stack-Configs (Prometheus/Loki/Grafana/Alertmanager/Promtail + Dashboard)

**Verifiziert OK (Audit 2026-08-26):**

| Prüfung | Ergebnis |
|---|---|
| Frontend: 144 relative Imports | ✅ alle auflösbar |
| Frontend: genutzte npm-Pakete | ✅ alle in `package.json` deklariert |
| i18n `de.json`/`en.json` | ✅ 1:1 deckungsgleich (11 Keys) |
| Doku-Links (README/BUILD_INSTRUCTIONS/desktop/docs/, 36 Stellen) | ✅ alle Ziel-Dateien vorhanden |
| Android: `gradle-wrapper.jar` + `gradlew` | ✅ vorhanden und versioniert |
| Android: Plugins | ✅ `capacitor-app/device/network` npm ↔ `capacitor.build.gradle` konsistent, MainActivity Standard |
| PWA | ✅ Manifest in `index.html` gelinkt, Service Worker registriert (`src/lib/pwa.ts`) |
| Desktop: Python-Imports vs. `requirements.txt` | ✅ alle gedeckt (`llama_cpp` optional via try/except, dokumentiert) |
| Compose-Dateien (RollerGuard-MQTT, Monitoring) | ✅ alle referenzierten Config-Dateien vorhanden |
| GitHub-Bot-Permissions | ✅ Branch-Push, PR, Kommentare · ❌ `.github/workflows/` (keine `workflows`-Scope) |

---

## 1️⃣ Android-App & APK

- ⬜ **P1** Release-APK mit eigenem Keystore signieren — Secrets anlegen: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` (Repo → Settings → Secrets & variables → Actions). Aktuell: Release-APK mit Debug-Schlüssel signiert (installierbar, aber nicht Play-tauglich, Update-Kette nicht möglich).
- ⬜ **P1** **BLE nativ anbinden:** Web Bluetooth (`navigator.bluetooth`) ist im Android-WebView **nicht verfügbar** → AgentDock-BLE (BMS-Service `ffe0`) und BLE-Token-Scan liefern im APK „nicht verfügbar“. Lösung: Capacitor-BLE-Plugin (z. B. `@capacitor-community/bluetooth-le`/`ble`) mit derselben API-Fläche wie `src/lib/agentdock/platform/ble.ts` + Feature-Detection (Web Bluetooth → native Bridge → ehrlicher Fallback).
- ⬜ **P1** **USB-Dongles (WebUSB) anbinden:** `AndroidManifest.xml` braucht `<uses-feature android:name="android.hardware.usb.host"/>` + USB_DEVICE-Intent-Filter an `MainActivity` + Android-USB-Prompt-Handling; sonst können Dongles (VID/PID 0x2341/0x16c0) im APK nicht geclaimt werden.
- ⬜ **P2** Version aus `package.json` auch für lokale Builds (aktuell CI-only über Tag; lokal fällt `versionName` auf `1.0` zurück) — z. B. `prebuild`-Hook, der `android/app/build.gradle` per `cap sync`-Skript injiziert.
- ⬜ **P2** `targetSdkVersion`/`compileSdkVersion` von 33 auf 34+ erhöhen (Play-Store-Vorgabe, Android 14+) + Android 15/16-Prüfung.
- ⬜ **P2** Push-Benachrichtigungen nativ: `@capacitor/push-notifications` (Web Push/Service-Worker ist im WebView eingeschränkt) — RollerGuard-Alerts (`mac_alert_monitor`) wirklich zuverlässig liefern.
- ⬜ **P2** ONNX-Modell (~400 MB, Qwen2.5-0.5B) nur einmal herunterladen: Cache/Offline-Option über Capacitor `FileSystem` oder vor-locales `assets`-Bundle; Fortschritt + Stornierung schon da.
- ⬜ **P3** Audit-2026-08-26: `qrcode.react` ist in `package.json` deklariert, aber **im Code nicht genutzt** (0 Referenzen) → entfernen oder einsetzen (z. B. QR-Anzeige für BLE-Token/Pairing-Links).
- ⬜ **P3** Audit-2026-08-26: `capacitor.config.json` referenziert die Plugins `SplashScreen` + `StatusBar`, aber `@capacitor/splash-screen`/`@capacitor/status-bar` sind **nicht installiert** → Config ist Waisen (Plugins installieren oder Config-Blöcke entfernen).
- ⬜ **P2** AAB bauen (`assembleBundle`) für den Play Store — Workflow-Step ergänzen + optional hochladen (Play-SDK) bzw. als Artifact.
- ⬜ **P2** Play-Store-Release: Developer-Account, Datenschutzerklärung, Data-Safety-Formular, Staged Rollout.
- ⬜ **P2** Branding prüfen: Launcher-Icons (`mipmap-*/ic_launcher*.png`) sind Capacitor-Standard-Assets — eigenes Logo in allen Dichten + Splash (`ic_splash`) setzen.
- ⬜ **P3** On-Device-Test auf CT45P (Honeywell): Runtime-Permissions (Location/BLE/Camera/NFC), Performance three.js-Scene, Akku unter Last.
- ⬜ **P3** `releases/`-Output-Ordner von `build-apk.sh` in `.gitignore` aufnehmen.

## 2️⃣ CI/CD & Release-Prozess

- ✅ **Workflow bei neuen Releases:** `.github/workflows/build-apk.yml` reagiert jetzt auf `release: created/published` — baut Debug- + Release-APK aus dem Release-Tag/Ref und hängt sie (ohne Duplikate) an das Release; Tag-Push-Release-Erstellung bleibt für `git push --tags` erhalten (mit Bestands-Check gegen doppelte Anhängen).
- ⬜ **P1** Keystore-Secrets anlegen (siehe 1.) — nur dann ist der Release-Flow produktionsreif.
- ⬜ **P2** `CHANGELOG.md` anlegen + Versioning-Disziplin: `package.json` (aktuell 1.12.0) als Single Source of Truth, Tag `vX.Y.Z` immer identisch, Minor-Bump pro Feature-Release.
- ⬜ **P2** APK-Smoke-Test im Workflow: `apksigner verify` + `aapt dump badging` (Version/MinSdk/Package-Name prüfen), damit ein kaputter Build das Release nicht „grün“ verlässt.
- ⬜ **P2** Branch-Protection auf `main`: PR + „Build APK“-Status erforderlich.
- ⬜ **P3** Dependency-Update: Dependabot/Renovate für npm + GitHub Actions aktivieren.
- ⬜ **P3** `npm audit` (SCA) als Job-Schritt ergänzen.

## 3️⃣ Web-Frontend (`src/`)

- ⬜ **P1** Frontend-Tests aufbauen: Vitest + React Testing Library für `src/lib/*` (spatial/Filter, fusion, discrimination, rbac, meshEngine, rollerguard/learning …) — aktuell **gar keine** Tests im Frontend.
- ⬜ **P2** E2E-Test (Playwright) für Kritische Pfade: App-Start → Regulation Gate → Agent-Chat → Panel-Switch (kann auch als CI-Step gegen `vite preview` laufen).
- ⬜ **P2** i18n-Rollout abschließen: alle Komponenten von Deutsch auf `t()` umstellen (de/en) — Gerüst + Shell sind da, Rollout-Plan in `docs/i18n.md`.
- ⬜ **P2** PWA polieren: echtes App-Icon im `manifest.webmanifest` (aktuell `vite.svg`-Platzhalter), `apple-touch-icon`, `maskable`-Icons; SW-Cache-Verhalten im APK-WebView verifizieren.
- ⬜ **P3** Bundle-Size-Budget: three.js + transformers.js per Preload-Analyse beobachten (Vite-Report), Code-Splitting der Panels prüfen.

## 4️⃣ Backend-Plattform (NEXUS-BUILDER v2.2) — **im Repo fehlt**

Der README-Dokumentationsstand (Auth :5000, PTY-Bridge :8765, Discovery :8766, Status :8767) existiert in **diesem** Repo nicht. Entweder portieren (empfohlen, damit „vollständig“ greift) oder den README-Abschnitt auf das eigentliche Backend-Repo verweisen:

- ⬜ **P1** `server/` anlegen/portieren: Flask-Auth (JWT, RBAC-L0–L5, SQLite, WebAuthn-Challenge/Assert), Rate-Limiting, Audit-Trail.
- ⬜ **P1** `pty_bridge.py` (:8765): echte serial/socat-Bridge (kein `cat`-Stub) + SSH (paramiko) + SSH-Key-Pfad.
- ⬜ **P1** Discovery-Scanner (:8766): mDNS/SSDP, USB VID/PID-Whitelist, BLE-Scan via `bluetoothctl`.
- ⬜ **P1** Status-Board (:8767): Live-Präsenz + Device-Status (WS).
- ⬜ **P1** `tests/` portieren: `suite.py` (16 Checks), `stress.py`, `chain.py` (53 Checks) — und als CI-Job (python) anbinden.
- ⬜ **P1** `docker-compose.yml` + `start.sh` + `Makefile` gemäß README erstellen (install/build/up/down/logs/reset/test).
- ⬜ **P2** NGINX-Reverse-Proxy-Konfig (HSTS, WS-Upgrade) als versionierte Datei mitliefern.
- ⬜ **P2** Produktionshärtung laut `docs/production-backend.md`: PostgreSQL (SQLAlchemy), argon2-Passwort-Hashes, WebAuthn-Credential-DB, LDAP & OAuth2/OIDC.
- ⬜ **P2** **Anbindung an die APK:** `VITE_API_BASE`/`WS_BASE` als Build-Arg/Config (`src/config`) — APK zeigt ehrlichen Offline-Zustand ohne Backend; mit Backend: Login/Status/Terminal/Discovery wie in der Verbindungsmatrix (README Abschnitt 9).

## 5️⃣ RollerGuard-Backend (FastAPI, `rollerguard-backend/`)

- ✅ Code, MQTT (Mosquitto-Compose), ESP32-Firmware, REST/WS-Endpunkte vorhanden
- ⬜ **P1** `requirements.txt` pinnen (aktuell unpinned: `fastapi`, `uvicorn`, `paho-mqtt`, …) + `requirements.lock`/`uv.lock`.
- ⬜ **P1** Audit-2026-08-26: `httpx` wird in `services/endpoints.py` genutzt (key-lose Endpunkte echt abfragen) und `pydantic` in `models.py` — beide sind **nicht** in `requirements.txt` (httpx ist zwar via try/except abgefangen, bricht aber die Funktion). → Ergänzen (wurde in diesem Lauf bereits nachgereicht).
- ⬜ **P1** Audit-2026-08-26: **App→Backend-Anbindung fehlt.** Die APK (`src/lib/rollerguard/endpoints.ts`) fragt nur key-lose Public-Endpunkte (ip-api, maclookup) — die lokalen Backend-Endpunkte `/api/search`, `/api/action`, `/api/hardware`, `/api/logs`, `/api/whitelist`, `/ws/agent` werden **nirgends** angesprochen und es gibt **keine** Base-URL-Config in `src`. → `VITE_ROLLERGUARD_API_BASE`/`WS_BASE`-Config + Adapter, der die lokalen Endpunkte nutzt, wenn ein Backend erreichbar ist (sonst Offline-Modus).
- ⬜ **P2** `Dockerfile` + vollständiges Compose (FastAPI + Mosquitto) → „ein Befehl = startbar“; Health-Endpoint + `/metrics`.
- ⬜ **P2** **Anbindung an die App:** API-Basiss-URL konfigurierbar machen (App-Settings/RollerGuard-Panel), TLS + Auth-Header; Push-Zustellung über Backend prüfen.
- ⬜ **P2** Pytest-Suite: `source_manager` (ehrliche Verfügbarkeit), `learning_engine` (Gewichts-Adaption), `whitelist`-CRUD, `universal_agent`-Loop (mit Fake-MQTT).
- ⬜ **P3** Deploy-Doku für Pi/VPS: systemd-Units, Log-Rotation, Backup der SQLAlchemy-DB.
- ⬜ **P3** ESP32: Flash-Anleitung (Arduino CLI) + OTA-Pfad dokumentieren; `esp32_paxcounter_node.ino` gegen echte Firmware-Release versionieren.

## 6️⃣ Desktop-Konsole (`desktop/`)

- ✅ App (CustomTkinter) + Headless-Tests vorhanden
- ⬜ **P1** Desktop-Tests in CI: Python-Job (setup-python, `pip install -r requirements.txt`, `python -m unittest discover -s desktop/tests`) — läuft headless, ohne Display.
- ⬜ **P2** Packaging: PyInstaller-Builds für Windows/Linux/macOS + `desktop/tools/make_packages.sh` + README-Abschnitt (inkl. `llama-cpp-python`-Hinweis).
- ⬜ **P2** `tools/download_model.py` verifizieren (Hash/Checksumme des ~400-MB-GGUF, Fortschritt, Abbruch) — aktuell nicht getestet.
- ⬜ **P3** Status-Panel-Anbindung an Flask-Backend (§4) verifizieren; ehrlicher Offline-Zustand ist schon korrekt.

## 7️⃣ UHAL-Flutter-Integration (`integrations/uhal-flutter/`)

- 🔶 **P1** Projekt ist **nicht buildbar**: `pubspec.yaml`, `lib/main.dart`, `analysis_options.yaml`, `test/` fehlen — nur Teilauszug von `lib/` (Theme, Hardware-Bridge, AgentDock-Screen).
- ⬜ **P1** either: (a) Projekt vollenden (pubspec mit Riverpod/flutter_riverpod, main.dart, fehlende Features, MethodChannel-`UhalChannelRegistrar.kt` anbinden) + `flutter build apk`-Test, **oder** (b) als Referenz deklarieren: `README`-Status auf „Referenz-Code, kein buildbares Projekt“ und ggf. nach `docs/reference/uhal-flutter/` verschieben — Entscheidung fällen und umsetzen.
- ⬜ **P2** API-Vertrags-Test: MethodChannel-Verträge (`com.uhal.agentdock`, `com.uhal.hardware`) gegen die Web-APK-API deckungsgleich prüfen (gemeinsames JSON-Schema oder Kontrakt-Test).

## 8️⃣ wasm-ble (Rust → WASM)

- ⬜ **P1** Modul bauen: `cd wasm-ble && wasm-pack build --target web --out-dir ../public/wasm` → `public/wasm/ble_distance_bg.wasm` liegt **aktuell nicht** im Repo (nur `README.txt`) — die App läuft daher immer auf dem JS-Fallback.
- ⬜ **P2** Build in CI ergänzen (Rust-Toolchain + wasm-pack, Artifact/Commit der `.wasm`) oder Artefakt versionieren; Paritäts-Test WASM↔JS (Algorithmen sind identisch — Test sollte das beweisen).

## 9️⃣ Monitoring & Deploy (`deploy/monitoring/`)

- ✅ Configs: Prometheus, Loki, Grafana (Dashboard + Provisioning), Alertmanager, Promtail
- ⬜ **P2** CI-Check: `docker compose config -q` + `promtool check config/rules` + `loki`-Validierung der YML-Configs.
- ⬜ **P2** Deploy-Doku `docs/monitoring.md` um „so starten wir es wirklich“ ergänzen (Compose-Up, Ports, TLS, woher die App-Backend-Metriken kommen — Metrik-Endpoints in §4/§5 anlegen).
- ⬜ **P3** Alert-Rules an reale Endpunkte der Backend-Dienste anpassen (aktuell generische Schwelle).

## 🔟 Sicherheit & Reglementierung

- ✅ Client-seitig: RBAC L0–L5 + Action-Matrix, Regulation Gate (Geofence/EDM-Bindung/Kenntnisnachweis), Lockout, Audit, Interlock-VID-Whitelist
- ⬜ **P1** Server-seitig: Guard gegen echte DB + WebAuthn-Assertion für kritische Aktionen (mit §4 umsetzbar).
- ⬜ **P2** `SECURITY.md` + Schwachstellen-Meldeweg anlegen.
- ⬜ **P2** Abhängigkeits-Hygiene: `npm audit`, `pip-audit`, `cargo audit` in CI (nachdem §4/§5/§6 in CI sind).
- ⬜ **P2** **Lizenz:** entscheiden + `LICENSE`-Datei einfügen (README-Platzhalter „[Lizenzangabe hier einfügen]“ schließen); Sub-Projekte (Flutter/Rust/Python) lizenzkonsistent kennzeichnen.
- ⬜ **P3** WebAuthn im Android-WebView prüfen (eingeschränkt) — ggf. native Fallback-Strategie für L3+-Aktionen im APK.

## 1️⃣1️⃣ Hardware (echt, ohne Simulation)

- ⬜ **P1** USB-C-Dongles: udev-Regeln (VID/PID-Whitelist) auf Zielmaschine anwenden, PTY-Bridge real verifizieren (`docs/hardware-setup.md` ist die Vorlage).
- ⬜ **P1** BLE-Token (Advertising-Parser 0x0059, IMU/Batterie) + Polar H10-HRV auf **echten** Geräten verifizieren (Android: erst nach §1-BLE nativ).
- ⬜ **P2** CAN/ADB/HV auf CT45P: native Pfad definieren (Capacitor-Native-Plugin oder ADB-Shell über SSH-Bridge) **oder** Scope ehrlich auf „Host-Side via PTY/SSH“ festlegen und dokumentieren.
- ⬜ **P2** mDNS/SSDP-Discovery im Feld (Real-Umgebung, nicht LAN-Labor) testen.
- ⬜ **P3** BVLOS/88P3dKart: UWB-Handshake (DS-TWR) und mmWave/Thermik-Sensoren an realer Hardware — aktuell korrekt als „native erforderlich“ gemeldet.

## 1️⃣2️⃣ Doku & Prozess

- ✅ 18 Doku-Dateien in `docs/`, `BUILD_INSTRUCTIONS.md`, `README.md` (Release-Abschnitt jetzt auf den neuen Release-Trigger aktualisiert)
- ⬜ **P1** README-Konsistenz: Abschnitte, die auf `server/`, `tests/`, `Makefile`, `start.sh`, `docker-compose.yml` verweisen, mit §4 abgleichen (portieren → README stimmt; sonst Verweis auf Backend-Repo setzen).
- ⬜ **P2** `CODEOWNERS`, Issue-/PR-Templates anlegen.
- ⬜ **P3** Versionen synchron halten: `package.json` ↔ Android `versionName` ↔ Doku-Fußzeilen (aktuell README „v2.2“, package.json 1.12.0 — bewusst zwei Schemata, aber im README explizit erklären).

---

## ⚡ Empfohlene Reihenfolge (kritischer Pfad)

1. **Keystore-Secrets** anlegen → erste echt signierte Release-APK (§1, §2)
2. **BLE + USB nativ** in der APK (§1) — ohne das sind zwei Kern-Panels auf dem Zielgerät nicht funktionsfähig
3. **Backend-Plattform ins Repo + Tests + Compose** (§4) inkl. `tests/` aus dem README-Stand
4. **RollerGuard: Pinning + Docker + App-Anbindung** (§5)
5. **Frontend-Tests + CI für Desktop** (§3, §6)
6. **wasm-ble bauen** (§8), **Flutter-Entscheidung** (§7)
7. **Play-Store-Pfad** (AAB, targetSdk, Push) (§1)
8. **Hardware-Verifikation auf CT45P + Feld** (§11)
9. **Polish:** i18n, PWA-Icons, Doku/Lizenz/Changelog (§3, §10, §12)
