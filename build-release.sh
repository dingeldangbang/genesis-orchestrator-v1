#!/usr/bin/env bash
set -euo pipefail
if [ -f deploy/.env ]; then set -a; . deploy/.env; set +a; fi
echo "==> [1/4] Tests & Qualitäts-Gates"
npm ci
npm run lint
npm run type-check
npm test
echo "==> [2/4] Web-Assets bauen (VITE_API_BASE=${VITE_API_BASE:-<gleich>})"
npm run build
echo "==> [3/4] Capacitor Android synchronisieren"
npx cap sync android
VERSION="$(node -p "require('./package.json').version")"
IFS=. read -r MAJOR MINOR PATCH <<< "$VERSION"
export APP_VERSION="$VERSION"
export APP_VERSION_CODE="$(( MAJOR * 10000 + MINOR * 100 + PATCH ))"
echo "==> [4/4] Release-APK & AAB bauen (v${APP_VERSION}, Code ${APP_VERSION_CODE})"
(cd android && ./gradlew assembleRelease bundleRelease --no-daemon)
echo '✅ APK: android/app/build/outputs/apk/release/app-release.apk'
echo '✅ AAB: android/app/build/outputs/bundle/release/app-release.aab'
