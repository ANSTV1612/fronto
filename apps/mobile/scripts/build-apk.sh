#!/usr/bin/env bash
# Build d'un APK release installable, sans Android Studio.
# Prérequis : JDK 17+, ANDROID_HOME (SDK cmdline-tools), Node 22.
# Variables : EXPO_PUBLIC_SERVER_URL (obligatoire en prod), FRONTO_VERSION_CODE,
#             ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD (sinon keystore de debug)
set -euo pipefail
cd "$(dirname "$0")/.."
export EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 NODE_ENV=production
npx expo prebuild --platform android --clean --no-install
if [[ -n "${ANDROID_KEYSTORE_PATH:-}" ]]; then
  node ./scripts/patch-signing.cjs
fi
cd android
./gradlew assembleRelease --no-daemon -PreactNativeArchitectures=${ABIS:-arm64-v8a,armeabi-v7a,x86_64} "$@"
APK=app/build/outputs/apk/release/app-release.apk
mkdir -p ../dist
OUT="../dist/fronto-v$(node -p "require('../package.json').version")-${FRONTO_VERSION_CODE:-1}.apk"
cp "$APK" "$OUT"
sha256sum "$OUT"
