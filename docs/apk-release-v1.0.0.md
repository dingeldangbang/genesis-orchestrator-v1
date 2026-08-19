# APK-Bereitstellung v1.0.0

**Status: ✅ bereitgestellt** (2026-08-18)

Die Web-App (HackGPT-CPS — NEXUS-BUILDER v2.2) ist als Android-APK
integriert (Capacitor 5, `com.dingelschwinng.moeagent`) und über die
CI-Pipeline `.github/workflows/build-apk.yml` gebaut und veröffentlicht.

## Download

👉 **GitHub Release v1.0.0:** <https://github.com/dingeldangbang/genesis-orchestrator-v1/releases/tag/v1.0.0>

| Datei | Zweck |
|---|---|
| `DinGelSchwinG-v1.0.0-debug.apk` (~7,5 MB) | Debug-Build zum Testen |
| `DinGelSchwinG-v1.0.0-release.apk` (~6,0 MB) | Release-Build, mit Debug-Schlüssel signiert (installierbar; für den Play Store Keystore-Secrets setzen, siehe `BUILD_INSTRUCTIONS.md`) |

Zusätzlich liegen beide APKs als CI-Artefakt `DinGelSchwinG-APK` an den
Workflow-Runs (Tag `v1.0.0` und PR #1).

## Verifizierte Pipeline

Vor dem Release lokal verifiziert und von CI erneut bestätigt:

- ✅ `npm run lint` (0 Warnungen)
- ✅ `npm run type-check`
- ✅ `npm run build` (Vite Production Build)
- ✅ `npx cap sync android` (Plugins: `@capacitor/app`, `@capacitor/device`, `@capacitor/network`)
- ✅ `gradlew assembleDebug` + `assembleRelease` (GitHub Actions, JDK 17, Android SDK)

## Installation

```bash
# per ADB (USB-Debugging aktiviert)
adb install -r DinGelSchwinG-v1.0.0-release.apk

# App starten
adb shell am start -n com.dingelschwinng.moeagent/.MainActivity
```

Oder direkt auf dem Gerät: APK herunterladen und installieren
(„Unbekannte Apps installieren“ erlauben).

## Neuer Release-Prozess

```bash
git tag v1.x.y
git push origin v1.x.y
```

→ CI baut Debug- und Release-APK und erstellt automatisch ein
GitHub Release mit beiden Dateien. Optional signiert, wenn die
Secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` gesetzt sind.
