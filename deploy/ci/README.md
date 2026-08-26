# CI-Workflow (Zwischenablage)

> ⚠️ **Dies ist die finale Version der GitHub-Action**, aber an einem
> **Zwischenstand-Pfad**: Die GitHub-Verbindung, die diese Changes anlegt,
> hat aktuell keine `workflows`-Permission und darf nichts unter
> `.github/workflows/` schreiben. Deshalb liegt der Inhalt hier.

## Einmalige Einpflege (ca. 30 Sekunden, Web-UI)

1. Im Repo auf den Branch **`arena/01a03efe-genesis-orchestrator-v1`** (oder
   nach dem Merge auf `main`) wechseln.
2. Neue Datei anlegen: **`.github/workflows/build-apk.yml`**
   (GitHub-Web-UI: `+` im Dateibaum → *Create new file* → Pfad
   `.github/workflows/build-apk.yml`).
3. Inhalt aus **`deploy/ci/build-apk.yml`** eins zu eins übernehmen
   (Datei hier im Repo öffnen → `</>` (Raw) → alles markieren → kopieren →
   einfügen).
4. Committen. **Done** – der Workflow ist aktiv.

Danach kann diese Ablage (`deploy/ci/`) gelöscht werden — oder einfach die
`workflows`-Permission der GitHub-App setzen, dann übernimmt die CI
die Datei direkt (lokaler Commit dazu ist vorbereitet).

## Was der Workflow macht

- **Bei jedem neuen Release** (`release: created/published`, UI oder
  `gh release create`): baut Debug- + Release-APK aus dem Release-Tag/Ref
  und hängt beide APKs automatisch an das Release an (per Release-ID,
  funktioniert auch ohne Tag, mit Duplikat-Schutz).
- Bei Tag-Push `v*`: erstellt das Release wie bisher (mit Existenz-Check).
- Bei Push/PR/Manual: baut wie bisher, APKs als Artifact.
- App-Version: Release-Tag → Push-Tag → `package.json`; `versionCode`
  aus SemVer (z. B. `1.13.0` → `11300`).
- Concurrency + Early-Exit gegen Doppelläufe/Doppel-Assets.
