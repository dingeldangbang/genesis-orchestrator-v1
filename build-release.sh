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
if [[ "$VERSION" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  MAJOR=$((10#${BASH_REMATCH[1]}))
  MINOR=$((10#${BASH_REMATCH[2]}))
  PATCH=$((10#${BASH_REMATCH[3]}))
else
  echo "Ungültige package.json-Version (erwartet MAJOR.MINOR.PATCH): $VERSION" >&2
  exit 1
fi
if (( MINOR > 999 || PATCH > 999 )); then
  echo 'MINOR und PATCH müssen für Android versionCode unter 1000 liegen.' >&2
  exit 1
fi
export APP_VERSION="$VERSION"
export APP_VERSION_CODE="$(( MAJOR * 1000000 + MINOR * 1000 + PATCH ))"
if (( APP_VERSION_CODE < 1 || APP_VERSION_CODE > 2100000000 )); then
  echo "Android versionCode außerhalb des Play-kompatiblen Bereichs: $APP_VERSION_CODE" >&2
  exit 1
fi
echo "==> [4/4] Release-APK & AAB bauen (v${APP_VERSION}, Code ${APP_VERSION_CODE})"
(cd android && ./gradlew assembleRelease bundleRelease --no-daemon)
echo '✅ APK: android/app/build/outputs/apk/release/app-release.apk'
echo '✅ AAB: android/app/build/outputs/bundle/release/app-release.aab'
