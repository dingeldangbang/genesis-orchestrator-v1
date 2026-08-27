# Changelog

Alle nennenswerten Änderungen an diesem Projekt werden hier dokumentiert.
Format orientiert an [Keep a Changelog](https://keepachangelog.com/de/1.1.0/);
Versionierung folgt `package.json` (SemVer).

## [Unreleased]

### Added
- **Native BLE-Anbindung (P1):** `@capacitor-community/bluetooth-le` — Web Bluetooth
  fehlt im Android-WebView; `src/lib/agentdock/platform/ble.ts` nutzt jetzt eine
  dreistufige Feature-Detection (Web Bluetooth → Capacitor-Native-Bridge →
  ehrlicher Fehler) mit identischer API-Fläche. Kopplungen werden auf Android
  (MAC-basiert) persistiert. `capabilities.ts` meldet das aktive Backend.
- **USB-Host-Berechtigungen (P1):** `AndroidManifest.xml` deklariert
  `android.hardware.usb.host` (optional) + `USB_DEVICE_ATTACHED`-Intent-Filter mit
  Geräte-Filter (`res/xml/usb_device_filter.xml`, VID 0x2341/0x16C0 passend zur
  serverseitigen Whitelist); `usb.ts` erklärt den host-seitigen PTY-Bridge-Pfad.
- **Frontend-Test-Suite (P1):** Vitest + jsdom, 98 Tests — Regelwerk
  (RBAC/Fehler/Geofence/Kenntnisnachweis/Gatekeeper inkl. Lockout), räumliche
  Signalverarbeitung (SHA-256-Vektoren, Kalman/Median/Hampel, EKF/Partikel-Filter),
  Fleet-Token-Parser (0x0059, QR/CSV, Polar-H10/RMSSD), BLE-Backend-Erkennung.
- **CI-Workflow `ci.yml` (bereit in `deploy/ci/`, einmalige Einpflege s. dortiges README):**
  Frontend-Tests, Plattform-Backend (suite/stress/chain),
  Desktop-Konsole (unittest), RollerGuard-Backend (pytest), wasm-ble-Build
  (Rust → WebAssembly, Artifact), Compose-/Prometheus-Config-Checks (promtool).
- **`build-apk.yml` erweitert (bereit in `deploy/ci/`):** Release-Trigger mit
  Duplikat-Schutz + Concurrency, AAB-Build (`bundleRelease`), APK-Smoke-Test
  (apksigner verify + aapt badging + Paketnamen-Check), AAB als Artifact/Release.
- **RollerGuard-Backend komplettiert:** `/health` + `/metrics` (Prometheus-Textformat
  mit echten Zählern), `Dockerfile` + `docker-compose.yml` (Backend + Mosquitto,
  ein Befehl), lokale Mosquitto-Config, pytest-Suite (30 Tests) + `requirements-dev.txt`.
- **Repo-Hygiene:** `SECURITY.md`, dieses `CHANGELOG.md`, `CODEOWNERS`,
  Issue-/PR-Templates.
- **`VITE_API_BASE` echt verdrahtet:** Build-Zeit-Gateway-Basis für die
  Plattform-Dienste (`src/lib/platform/services.ts`) und das RollerGuard-Backend
  (`${VITE_API_BASE}/rg`) — zuvor dokumentiert, aber nie gelesen. Nutzer-Override
  bleibt erhalten (localStorage > Build-Wert > gleicher Ursprung).
- **PWA-Icons:** echte App-Icons (192/512 + maskable + Apple-Touch) statt
  `vite.svg`-Platzhalter.
- **Android-Branding:** Launcher-Icons (Legacy/Round/Adaptive) und Splash in
  allen Dichten ersetzt (Netz-Knoten-Motiv auf Marken-Blau),
  `ic_launcher_background` auf `#1e40af`.

### Fixed
- RollerGuard `POST /api/whitelist` akzeptiert jetzt die nackte Geräteliste
  (Body-Embedding war mehrdeutig), `/ws/agent` beendet sich sauber bei
  Client-Disconnect (keine Exception mehr im Server-Loop).

### Changed
- `README.md`: Abschnitt „Regelwerk & Zugangskontrolle“ entfernt (Regelwerk
  bleibt vollständig in `docs/regulation-access.md` dokumentiert und implementiert).

## [1.12.0] — 2026-08-26

- 18 Doku-Dateien, Plattform-Backend (`server/` + Tests + Compose + Makefile +
  NGINX), RollerGuard-App-Anbindung, Flutter-UHAL-Skelett, Server-RBAC/WebAuthn,
  Monitoring-Stack — siehe `TODO.md` (Abschnitt „Ist-Zustand“) und `git log`.

## Ältere Versionen

Siehe Commit-Historie und Release-Anhänge
(https://github.com/dingeldangbang/genesis-orchestrator-v1/releases).
