#!/usr/bin/env bash
# The smoke test in the iPhone simulator (.github/workflows/tauri.yml): installs the debug app
# built for the simulator and starts it. The simulator shares this Mac's loopback, so the app
# reaches the engine at 127.0.0.1 as staged (stage.mjs).   Needs JAMCUT_IOS_SIMULATOR (a booted udid).
set -euo pipefail
cd "$(dirname "$0")/../../.."
app=$(find apps/tauri/src-tauri/gen/apple -name "*.app" -type d -not -path "*.xcarchive/*" -not -path "*/Build/Intermediates*" | head -1)
test -n "$app"
echo "app: $app"
xcrun simctl install "$JAMCUT_IOS_SIMULATOR" "$app"
status=0
# The app stays open on the editor: keep a picture of it while the engine is still up.
node apps/tauri/smoke.mjs --port 47615 --timeout 300 --out tauri-smoke-ios.json \
  --after "sleep 1; xcrun simctl io '$JAMCUT_IOS_SIMULATOR' screenshot tauri-smoke-ios.png" -- \
  xcrun simctl launch "$JAMCUT_IOS_SIMULATOR" app.jamcut.studio.tauri || status=$?
if [ "$status" -ne 0 ]; then
  xcrun simctl spawn "$JAMCUT_IOS_SIMULATOR" log show --last 5m --style compact --predicate 'process CONTAINS "JamCut" OR subsystem CONTAINS "WebKit"' | tail -150 || true
fi
exit "$status"
