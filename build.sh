#!/usr/bin/env bash
set -euo pipefail
echo '==> [1/4] Frontend installieren & prüfen'
npm ci
npm run lint
npm run type-check
npm test
echo '==> [2/4] Web-Assets bauen'
npm run build
echo '==> [3/4] Capacitor Android synchronisieren'
npx cap sync android
echo '==> [4/4] Debug-APK bauen'
(cd android && ./gradlew assembleDebug --no-daemon)
echo '✅ Fertig: android/app/build/outputs/apk/debug/app-debug.apk'
