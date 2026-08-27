# CI-Workflows (Zwischenablage)

> ⚠️ **Die finale Versionen der GitHub-Actions liegen hier**, weil die
> GitHub-Verbindung, die diese Changes anlegt, aktuell **keine
> `workflows`-Permission** hat und nichts unter `.github/workflows/`
> schreiben darf. Deshalb liegen die Inhalte hier.

## Dateien

| Datei | Zweck |
|---|---|
| [`build-apk.yml`](build-apk.yml) | APK/AAB-Build & Release: **Release-Trigger** (`created/published`) mit Early-Exit & Duplikat-Schutz, Concurrency-Gruppe, Version/`versionCode` aus Tag/Release/package.json, **AAB-Build** (`bundleRelease`), **APK-Smoke-Test** (`apksigner verify` + `aapt badging` + Paketnamen-Check), Anhängen an Tag- **und** Release-Events. Ersetzt die bisherige `.github/workflows/build-apk.yml` komplett. |
| [`ci.yml`](ci.yml) | **Neu:** komplette Test-Matrix als eigener Workflow — Frontend (Lint/Types/Vitest), Plattform-Backend (suite/stress/chain), Desktop-Konsole (unittest), RollerGuard-Backend (pytest), wasm-ble-Build (Rust→WASM mit Artifact), Deploy-/Monitoring-Config-Checks (docker compose + promtool). |

## Einmalige Einpflege (ca. 60 Sekunden, Web-UI)

1. Im Repo auf den Branch **`arena/01a042f7-genesis-orchestrator-v1`** (oder
   nach dem Merge auf `main`) wechseln.
2. **`.github/workflows/build-apk.yml`** öffnen → Inhalt eins zu eins durch
   [`deploy/ci/build-apk.yml`](build-apk.yml) ersetzen (Raw-Ansicht → alles
   kopieren).
3. Neue Datei **`.github/workflows/ci.yml`** anlegen (GitHub-Web-UI: `+` im
   Dateibaum → Pfad `.github/workflows/ci.yml`) → Inhalt aus
   [`deploy/ci/ci.yml`](ci.yml) übernehmen.
4. Committen. **Done** — beide Workflows sind aktiv.

Danach kann diese Ablage (`deploy/ci/`) gelöscht werden — oder einfach
liegenbleiben, bis die GitHub-Verbindung wieder `workflows`-Rechte hat und
ein Agent die Dateien direkt synchronisiert.

## Alternativ

In Arena.ai die **GitHub-Verbindung neu verbinden** (mit `workflows`-Scope) —
dann kann der Agent Workflow-Dateien direkt pushen und dieser Ordner wird
überflüssig.
