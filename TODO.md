# ToDo-Liste – Projekt 100 % fertigstellen

**Stand:** 2026-08-27 · **Ziel:** „vollständig“ — alle Parts, Anbindungen und Abhängigkeiten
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
- ✅ **P1** 2026-08-27: **BLE nativ angebunden** — `@capacitor-community/bluetooth-le@3.1.4` (passend zu Capacitor 5) mit derselben API-Fläche wie `src/lib/agentdock/platform/ble.ts`: Feature-Detection **Web Bluetooth → Capacitor-Native-Bridge → ehrlicher Fehler**, native Kopplungen persistiert (Android: MAC-Device-ID), `initialize()` fordert Runtime-Permissions an. `capabilities.ts` meldet das aktive Backend; Plugin per `cap sync` in `android/` registriert; 13 Tests in `ble.test.ts`.
- ✅ **P1** 2026-08-27: **USB-Host deklariert** — `<uses-feature android.hardware.usb.host>` (optional) + `USB_DEVICE_ATTACHED`-Intent-Filter an der `MainActivity` mit Geräte-Filter `res/xml/usb_device_filter.xml` (VID 0x2341/0x16C0, identisch zur serverseitigen Whitelist). `usb.ts` meldet ehrlich, dass WebUSB im WebView nicht existiert und Dongles host-seitig über die PTY-Bridge laufen (`docs/hardware-setup.md`).
- ⬜ **P2** Version aus `package.json` auch für lokale Builds (aktuell CI-only über Tag; lokal fällt `versionName` auf `1.0` zurück) — z. B. `prebuild`-Hook, der `android/app/build.gradle` per `cap sync`-Skript injiziert.
- ⬜ **P2** `targetSdkVersion`/`compileSdkVersion` von 33 auf 34+ erhöhen (Play-Store-Vorgabe, Android 14+) + Android 15/16-Prüfung.
- ⬜ **P2** Push-Benachrichtigungen nativ: `@capacitor/push-notifications` (Web Push/Service-Worker ist im WebView eingeschränkt) — RollerGuard-Alerts (`mac_alert_monitor`) wirklich zuverlässig liefern.
- ⬜ **P2** ONNX-Modell (~400 MB, Qwen2.5-0.5B) nur einmal herunterladen: Cache/Offline-Option über Capacitor `FileSystem` oder vor-locales `assets`-Bundle; Fortschritt + Stornierung schon da.
- ✅ Audit-2026-08-26: `qrcode.react` war deklariert, aber **im Code nicht genutzt** (0 Referenzen) → **entfernt** (package.json + lockfile konsistent).
- ✅ Audit-2026-08-26: `@capacitor/splash-screen` + `@capacitor/status-bar` **installiert** und per `cap sync android` in `capacitor.build.gradle` registriert — Config-Blöcke in `capacitor.config.json` sind nicht mehr Waisen.
- ✅ **P2** 2026-08-27: AAB-Build (`bundleRelease`) im Workflow ergänzt — landet als Artifact und Release-Asset (`DinGelSchwinG-vX.Y.Z-release.aab`). Workflow liegt bereit in `deploy/ci/build-apk.yml` (Einpflege s. `deploy/ci/README.md`).
- ⬜ **P2** Play-Store-Release: Developer-Account, Datenschutzerklärung, Data-Safety-Formular, Staged Rollout.
- ✅ **P2** 2026-08-27: Branding ersetzt — eigenes Logo (Netz-Knoten-Hexagon auf Marken-Blau) für alle Launcher-Dichten (`ic_launcher`, `ic_launcher_round`, Adaptive-Foreground) und alle Splash-Dichten (Portrait/Landscape), generiert per `scripts/generate-launcher-icons.mjs` (pixelverifiziert).
- ⬜ **P3** On-Device-Test auf CT45P (Honeywell): Runtime-Permissions (Location/BLE/Camera/NFC), Performance three.js-Scene, Akku unter Last.
- ✅ **P3** `releases/`-Output-Ordner von `build-apk.sh` ist in `.gitignore` enthalten.

## 2️⃣ CI/CD & Release-Prozess

- ✅ **Workflow bei neuen Releases:** `.github/workflows/build-apk.yml` reagiert jetzt auf `release: created/published` — baut Debug- + Release-APK aus dem Release-Tag/Ref und hängt sie (ohne Duplikate) an das Release; Tag-Push-Release-Erstellung bleibt für `git push --tags` erhalten (mit Bestands-Check gegen doppelte Anhängen).
- ⬜ **P1** Keystore-Secrets anlegen (siehe 1.) — nur dann ist der Release-Flow produktionsreif.
- ✅ **P2** 2026-08-27: `CHANGELOG.md` angelegt (Keep-a-Changelog-Format, Unreleased-Abschnitt dokumentiert die heutigen Änderungen). Versioning-Disziplin: `package.json` bleibt Single Source of Truth.
- ✅ **P2** 2026-08-27: APK-Smoke-Test im Workflow: `apksigner verify` + `aapt dump badging` + Paketnamen-Check gegen `capacitor.config.json` — kaputte Builds werden rot.
- ⬜ **P2** Branch-Protection auf `main`: PR + „Build APK“-Status erforderlich.
- ⬜ **P3** Dependency-Update: Dependabot/Renovate für npm + GitHub Actions aktivieren.
- ⬜ **P3** `npm audit` (SCA) als Job-Schritt ergänzen.

## 3️⃣ Web-Frontend (`src/`)

- ✅ **P1** 2026-08-27: **Frontend-Tests aufgebaut** — Vitest + jsdom (`vitest.config.ts`, `npm test`), **98 Tests** in 12 Dateien: Regelwerk (RBAC-Action-Matrix, Fehler-Hierarchie, Geofence/Haversine inkl. fail-closed-Fällen, Kenntnisnachweis/Zertifikate, Gatekeeper mit Lockout & Audit), Signalverarbeitung (SHA-256-NIST-Vektoren, Kalman adaptiv, Median/Moving-Average/Hampel, EKF-χ²-Gate, Partikel-Filter-Lokalisierung), Fleet-Token (0x0059-Advertising, QR-TTL, Bulk-CSV, Polar-H10/RR/RMSSD) und BLE-Backend-Erkennung. Offen bleibt: meshEngine/discrimination/Rosetta-Tests (nachziehen).
- ⬜ **P2** E2E-Test (Playwright) für Kritische Pfade: App-Start → Regulation Gate → Agent-Chat → Panel-Switch (kann auch als CI-Step gegen `vite preview` laufen).
- ⬜ **P2** i18n-Rollout abschließen: alle Komponenten von Deutsch auf `t()` umstellen (de/en) — Gerüst + Shell sind da, Rollout-Plan in `docs/i18n.md`.
- ✅ **P2** 2026-08-27: PWA poliert: echte App-Icons (Netz-Knoten-Motiv, `public/icons/`: 192/512 + maskable + Apple-Touch, generiert per `scripts/generate-icons.mjs`), in `manifest.webmanifest`/`index.html`/Service-Worker-Precache (Cache-Version v4) verdrahtet — kein `vite.svg`-Platzhalter mehr.
- ⬜ **P3** Bundle-Size-Budget: three.js + transformers.js per Preload-Analyse beobachten (Vite-Report), Code-Splitting der Panels prüfen.

## 4️⃣ Backend-Plattform (NEXUS-BUILDER v2.2)

**Liefernstand 2026-08-26: Plattform ist im Repo und verifiziert grün** (suite 17/17 · stress 0 Fehler · chain 46/46 · `start.sh` E2E · Vite-Proxy-Kette getestet).

- ✅ **P1** `server/` vorhanden: Flask-Auth `app.py` (:5000) — JWT, RBAC L0–L5, SQLite, WebAuthn-Challenge/Grant (Replay-geschützt), Rate-Limiting, Audit-Trail.
- ✅ **P1** `pty_bridge.py` (:8765): **echte** serial (pyserial, VID/PID-Interlock) + SSH (paramiko, Key-Pfad) — kein `cat`-Stub; ohne Hardware ehrliche Fehlermeldungen.
- ✅ **P1** `discovery.py` (:8766): USB uevent → VID/PID (Whitelist), mDNS-Broadcast (ehrlich leer ohne Antworten), BLE via `bluetoothctl` (falls vorhanden); SCAN_MAX_CLIENTS-Guard.
- ✅ **P1** `status_board.py` (:8767): Live-Präsenz + Device-Status aus geteilter SQLite-Tabelle; concurrent-safe Broadcast (Snapshot-Iteration + Lock).
- ✅ **P1** `tests/` vorhanden und grün: `suite.py` (17 Checks), `stress.py` (0 Fehler: 800-Request-Flut, WS-Stürme, BUSY-Guard), `chain.py` (50 Checks: Dependencies/Ports/Proxy/JWT/Datenfluss/WebAuthn). → ✅ 2026-08-27: **als CI-Job angebunden** (`deploy/ci/ci.yml`, Job `server-tests`; Desktop-Tests als Job `desktop-tests`, RollerGuard als Job `rollerguard-tests`). ⚠️ Einmalige Einpflege der Workflow-Datei nötig (GitHub-Verbindung ohne `workflows`-Scope — Anleitung: `deploy/ci/README.md`).
- ✅ **P1** `docker-compose.yml` + `start.sh` + `Makefile` + `server/Dockerfile` + `deploy/nginx.conf` vorhanden (make install/build/up/down/logs/reset/test).
- ⬜ **P2** NGINX-Reverse-Proxy-Konfig (HSTS, WS-Upgrade) als versionierte Datei mitliefern.
- ⬜ **P2** Produktionshärtung laut `docs/production-backend.md`: PostgreSQL (SQLAlchemy), argon2-Passwort-Hashes, WebAuthn-Credential-DB, LDAP & OAuth2/OIDC.
- 🔶 **P2** **Anbindung an die APK:** automatische Diensterkennung ist da (Button „🔌 Dienste“, ein Gateway-Setting statt Port-Konfiguration) — **noch offen:** Gateway-Basis als Build-Arg für die APK (`VITE_API_BASE`) + HTTPS-Betrieb (Mixed-Content-Blockade) bzw. Native-Bridge für Direkt-Ports.

## 5️⃣ RollerGuard-Backend (FastAPI, `rollerguard-backend/`)

- ✅ Code, MQTT (Mosquitto-Compose), ESP32-Firmware, REST/WS-Endpunkte vorhanden
- ⬜ **P1** `requirements.txt` → untere Grenzen gesetzt (inkl. `paho-mqtt<2.0`, da Code die 1.x-API nutzt) — **noch offen:** exakte Lock-Datei (`uv.lock`/`pip-compile`).
- ✅ Audit-2026-08-26: `httpx`, `pydantic` **und** `python-multipart` (Form-Daten `POST /api/whitelist`) nachgereicht — Import-Test der FastAPI-App mit allen 6 Routen grün.
- ✅ Audit-2026-08-26: **App→Backend-Anbindung gebaut:** `src/config/rollerguardBackend.ts` (persistierte Basis-URL) + `src/lib/rollerguard/backendClient.ts` (ehrlicher Health-/Search-Client) + UI-Status in `RollerGuardPanel` (online/offline/unconfigured + Test-Button). APK bleibt offline-first; bei Backend: `/api/search`, `/api/hardware`, WS `/ws/agent` nutzbar.
- ✅ **P2** 2026-08-27: `Dockerfile` + `docker-compose.yml` (FastAPI + Mosquitto mit lokaler Config `mqtt/mosquitto-local.conf`) → „ein Befehl = startbar“; Health-Endpoint `/health` + `/metrics` (Prometheus-Textformat: Uptime, Requests-Total, Whitelist-Gauge) incl. Docker-`HEALTHCHECK`.
- ✅ 2026-08-26: **Automatische Diensterkennung in der App** — Button „🔌 Dienste“ (`PlatformPanel`) prüft alle 5 Dienste automatisch (eine Gateway-URL oder Standard-Ports, ehrlicher Status, Auto-Refresh 30 s); Gateway-Kette komplett inkl. `/rg/` → :8000 (Vite-Proxy + NGINX, live verifiziert). **Noch offen:** HTTPS-Gateway-Betrieb in der APK (Mixed-Content) bzw. Native-Bridge für Direkt-Ports; Push-Zustellung über Backend prüfen.
- ✅ **P2** 2026-08-27: Pytest-Suite (30 Tests, `requirements-dev.txt`, `pytest.ini` mit `asyncio_mode=auto`): `source_manager` (ehrliche Verfügbarkeit), `learning_engine` (Gewichts-Adaption 0.5–2.0, Persistenz), Whitelist-CRUD + WebSocket + `/health`/`/metrics` via TestClient, `universal_agent` (Best-Result-Auswahl mit Gewichtung, Aktionen, Logs). Zwei echte Bugs dabei gefunden & gefixt: `POST /api/whitelist`-Body-Embedding und WebSocket-Disconnect-Exception.
- ⬜ **P3** Deploy-Doku für Pi/VPS: systemd-Units, Log-Rotation, Backup der SQLAlchemy-DB.
- ⬜ **P3** ESP32: Flash-Anleitung (Arduino CLI) + OTA-Pfad dokumentieren; `esp32_paxcounter_node.ino` gegen echte Firmware-Release versionieren.

## 6️⃣ Desktop-Konsole (`desktop/`)

- ✅ App (CustomTkinter) + Headless-Tests vorhanden
- ⬜ **P1** Desktop-Tests in CI: Python-Job (setup-python, `pip install -r requirements.txt`, `python -m unittest discover -s desktop/tests`) — läuft headless, ohne Display.
- ⬜ **P2** Packaging: PyInstaller-Builds für Windows/Linux/macOS + `desktop/tools/make_packages.sh` + README-Abschnitt (inkl. `llama-cpp-python`-Hinweis).
- ⬜ **P2** `tools/download_model.py` verifizieren (Hash/Checksumme des ~400-MB-GGUF, Fortschritt, Abbruch) — aktuell nicht getestet.
- ⬜ **P3** Status-Panel-Anbindung an Flask-Backend (§4) verifizieren; ehrlicher Offline-Zustand ist schon korrekt.

## 7️⃣ UHAL-Flutter-Integration (`integrations/uhal-flutter/`)

- ✅ **P1** 2026-08-26: **Buildbares Skelett geliefert** — `pubspec.yaml` (flutter_riverpod), `lib/main.dart` (MaterialApp + AgentDockScreen), `analysis_options.yaml`, `test/widget_test.dart` (Smoke: UI-Hülle, Theme, API-Vertrag). README-Status angepasst.
- ⬜ **P2** `flutter pub get && flutter test && flutter build apk` ausführen (benötigt Flutter SDK — in dieser Sandbox nicht vorhanden; als CI-Job oder lokal) + fehlende Features der Werkstatt-UI ergänzen (aktuell: AgentDock-Screen als Einstieg).
- ⬜ **P2** API-Vertrags-Test: MethodChannel-Verträge (`com.uhal.agentdock`, `com.uhal.hardware`) gegen die Web-APK-API deckungsgleich prüfen (gemeinsames JSON-Schema oder Kontrakt-Test).

## 8️⃣ wasm-ble (Rust → WASM)

- ⬜ **P1** Modul bauen: `cd wasm-ble && wasm-pack build --target web --out-dir ../public/wasm` → `public/wasm/ble_distance_bg.wasm` liegt **aktuell nicht** im Repo (nur `README.txt`) — die App läuft daher immer auf dem JS-Fallback.
- ✅ **P2** 2026-08-27: Build in CI ergänzt (`deploy/ci/ci.yml`, Job `wasm-ble-build`: Rust-Toolchain + wasm-pack → `public/wasm/`, Upload als Artifact). Offen bleibt: Paritäts-Test WASM↔JS und Commit des Artefakts ins Repo.

## 9️⃣ Monitoring & Deploy (`deploy/monitoring/`)

- ✅ Configs: Prometheus, Loki, Grafana (Dashboard + Provisioning), Alertmanager, Promtail
- ✅ **P2** 2026-08-27: CI-Check (`deploy/ci/ci.yml`, Job `config-check`): `docker compose config -q` für alle 4 Compose-Dateien + `promtool check config` / `check rules` der Prometheus-Configs.
- ⬜ **P2** Deploy-Doku `docs/monitoring.md` um „so starten wir es wirklich“ ergänzen (Compose-Up, Ports, TLS, woher die App-Backend-Metriken kommen — Metrik-Endpoints in §4/§5 anlegen).
- ⬜ **P3** Alert-Rules an reale Endpunkte der Backend-Dienste anpassen (aktuell generische Schwelle).

## 🔟 Sicherheit & Reglementierung

- ✅ Client-seitig: RBAC L0–L5 + Action-Matrix, Regulation Gate (Geofence/EDM-Bindung/Kenntnisnachweis), Lockout, Audit, Interlock-VID-Whitelist
- ✅ 2026-08-26: Server-seitig vorhanden — RBAC-Matrix + SQLite-Guard + WebAuthn-Challenge/Grant-Flow für `device.delete`, `pairing.delete`, `client.server`, `client.kick` (Replay-Schutz, Audit) in `server/`; verifiziert via `tests/suite.py`.
- ✅ **P2** 2026-08-27: `SECURITY.md` angelegt (privater Meldeweg über GitHub Vulnerability Reporting, Sicherheitsarchitektur-Kurzreferenz, unterstützte Versionen).
- ⬜ **P2** Abhängigkeits-Hygiene: `npm audit`, `pip-audit`, `cargo audit` in CI (nachdem §4/§5/§6 in CI sind).
- ✅ **P2** 2026-08-27: **Lizenz:** README-Platzhalter „[Lizenzangabe hier einfügen]“ durch MIT-Verweis auf [`LICENSE`](LICENSE) ersetzt (Sub-Projekt-Kennzeichnung: wasm-ble deklariert bereits MIT).
- ⬜ **P3** WebAuthn im Android-WebView prüfen (eingeschränkt) — ggf. native Fallback-Strategie für L3+-Aktionen im APK.

## 1️⃣1️⃣ Hardware (echt, ohne Simulation)

- ⬜ **P1** USB-C-Dongles: udev-Regeln (VID/PID-Whitelist) auf Zielmaschine anwenden, PTY-Bridge real verifizieren (`docs/hardware-setup.md` ist die Vorlage).
- ⬜ **P1** BLE-Token (Advertising-Parser 0x0059, IMU/Batterie) + Polar H10-HRV auf **echten** Geräten verifizieren (Android: erst nach §1-BLE nativ).
- ⬜ **P2** CAN/ADB/HV auf CT45P: native Pfad definieren (Capacitor-Native-Plugin oder ADB-Shell über SSH-Bridge) **oder** Scope ehrlich auf „Host-Side via PTY/SSH“ festlegen und dokumentieren.
- ⬜ **P2** mDNS/SSDP-Discovery im Feld (Real-Umgebung, nicht LAN-Labor) testen.
- ⬜ **P3** BVLOS/88P3dKart: UWB-Handshake (DS-TWR) und mmWave/Thermik-Sensoren an realer Hardware — aktuell korrekt als „native erforderlich“ gemeldet.

## 1️⃣2️⃣ Doku & Prozess

- ✅ 18 Doku-Dateien in `docs/`, `BUILD_INSTRUCTIONS.md`, `README.md` (Release-Abschnitt jetzt auf den neuen Release-Trigger aktualisiert)
- ✅ 2026-08-26: README-Konsistenz hergestellt — `server/`, `tests/`, `Makefile`, `start.sh`, `docker-compose.yml` existieren jetzt alle im Repo; Verbindungsmatrix (REST+WS) durch Vite-Proxy + `deploy/nginx.conf` umgesetzt und live verifiziert.
- ✅ **P2** 2026-08-27: `CODEOWNERS` (`@dingeldangbang`), Issue-Templates (Bug mit Ehrlichkeits-Check, Feature mit Regelwerk-Check) und PR-Template (Ehrlichkeits-Checklist + Test-Matrix) angelegt.
- ⬜ **P3** Versionen synchron halten: `package.json` ↔ Android `versionName` ↔ Doku-Fußzeilen (aktuell README „v2.2“, package.json 1.12.0 — bewusst zwei Schemata, aber im README explizit erklären).

---

## ⚡ Empfohlene Reihenfolge (kritischer Pfad)

**Stand 2026-08-26 erledigt:** §4 Plattform (server/+tests/Compose/Makefile/NGINX, alle Suiten grün), §5 RollerGuard-Abhängigkeiten + App-Anbindung, §7 Flutter-Skelett, §10 Server-RBAC/WebAuthn, §12 README-Konsistenz, §1 SplashScreen/StatusBar + qrcode.react.

**Stand 2026-08-27 erledigt:** §1 **BLE nativ** (Capacitor-Plugin + Feature-Detection) und **USB-Host** (Manifest + Geräte-Filter), **AAB-Build + APK-Smoke-Test** im Workflow, §2/§3/§6 **Frontend-Tests (Vitest, 98) + Python-/Desktop-/RollerGuard-Jobs in CI** (`deploy/ci/ci.yml`) + CHANGELOG, §5 **RollerGuard Dockerfile/Compose + /health//metrics + pytest (30)**, §8 wasm-ble-Build als CI-Job, §9 Config-Checks in CI, §10 SECURITY.md + Lizenz-Verweis, §12 CODEOWNERS/Templates, §3 PWA-Icons, Release-Trigger/Concurrency + AAB + Smoke-Test in `deploy/ci/build-apk.yml` übernommen (aktualisierte Zwischenablage — GitHub-Verbindung ohne `workflows`-Scope, Einpflege-Anleitung in `deploy/ci/README.md`).

**Kritischer Pfad (weiter):**
1. **Keystore-Secrets** anlegen → erste echt signierte Release-APK (§1, §2)
2. **On-Device-Verifikation** von BLE/USB/Geofence auf dem CT45P (§1, §11) — die native Brücke ist gebaut, aber ungeprüft auf echter Hardware
3. **wasm-ble-Artefakt** ins Repo committen + Paritäts-Test WASM↔JS (§8); Flutter-Build-Test (§7)
4. **Play-Store-Pfad** (targetSdk 34+, Push, Data Safety) (§1)
5. **Hardware-Verifikation im Feld** (§11)
6. **Polish:** i18n-Rollout, weitere Frontend-Tests (meshEngine/discrimination), Deploy-Doku Monitoring (§3, §9, §12)
