#!/usr/bin/env bash
# The smoke test in the iPhone simulator (.github/workflows/tauri.yml): installs the debug app
# built for the simulator and starts it. The simulator shares this Mac's loopback, so the app
# reaches the engine at 127.0.0.1 as staged (stage.mjs).   Needs JAMCUT_IOS_SIMULATOR (a booted udid).
#   ios-smoke.sh           R0.2: today's editor
#   ios-smoke.sh preview   R0.3: the native preview page, then the screenshot check
set -euo pipefail
cd "$(dirname "$0")/../../.."
mode=${1:-editor}
if [ "$mode" = editor ]; then
  app=$(find apps/tauri/src-tauri/gen/apple -name "*.app" -type d -not -path "*.xcarchive/*" -not -path "*/Build/Intermediates*" | head -1)
  test -n "$app"
  echo "app: $app"
  xcrun simctl install "$JAMCUT_IOS_SIMULATOR" "$app"
  name=tauri-smoke-ios
  extra=()
else
  # A fresh start: the editor from the first run is still open.
  xcrun simctl terminate "$JAMCUT_IOS_SIMULATOR" app.jamcut.studio.tauri || true
  name=tauri-preview-ios
  extra=(--mode "$mode")
fi
status=0
# The app stays open: keep a picture of it while the engine is still up.
node apps/tauri/smoke.mjs --port 47615 --timeout 300 --out "$name.json" ${extra[@]+"${extra[@]}"} \
  --after "sleep 2; xcrun simctl io '$JAMCUT_IOS_SIMULATOR' screenshot $name.png" -- \
  xcrun simctl launch "$JAMCUT_IOS_SIMULATOR" app.jamcut.studio.tauri || status=$?
if [ "$status" -eq 0 ] && [ "$mode" = preview ]; then
  node apps/tauri/ci/check-preview.mjs "$name.png" "$name.json" --summary "${GITHUB_STEP_SUMMARY:-/dev/null}" || status=$?
fi
if [ "$status" -ne 0 ]; then
  xcrun simctl spawn "$JAMCUT_IOS_SIMULATOR" log show --last 5m --style compact --predicate 'process CONTAINS "JamCut" OR subsystem CONTAINS "WebKit"' | tail -150 || true
fi
exit "$status"
