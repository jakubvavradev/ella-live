#!/bin/bash
# Builds everything; the version comes from web/package.json. Results: ella-live.apk and ella-live-mac.zip
set -euo pipefail; cd "$(dirname "$0")/.."
export JAVA_HOME=$(/usr/libexec/java_home -v 21) ELLA_VERSION=$(node -p "require('./web/package.json').version")
(cd web && npx vite build | tail -1); node tools/test.mjs > /tmp/ella-test.txt || { grep CHYBA /tmp/ella-test.txt; exit 1; }
(cd android && ./gradlew assembleRelease -q) & A=$!
(cd mac && xcodegen -q && xcodebuild -project EllaLive.xcodeproj -scheme EllaLive -configuration Release -derivedDataPath build -quiet build) & M=$!
wait $A; wait $M
cp android/app/build/outputs/apk/release/app-release.apk ella-live.apk; rm -f ella-live-mac.zip; ditto -c -k --keepParent "mac/build/Build/Products/Release/Ella Live.app" ella-live-mac.zip
echo "hotovo $ELLA_VERSION"
