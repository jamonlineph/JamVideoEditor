#!/usr/bin/env bash
# The smoke test on an Android emulator (.github/workflows/tauri.yml): installs the debug APK,
# lets the app reach the engine on this machine through `adb reverse` (127.0.0.1 inside the
# emulator is the emulator), starts the app, and waits for its report. The APK was staged with
# the engine's address and token (stage.mjs).
set -euo pipefail
cd "$(dirname "$0")/../../.."
apk=$(find apps/tauri/src-tauri/gen/android -name "*.apk" -path "*debug*" | head -1)
test -n "$apk"
adb install -r "$apk"
adb reverse tcp:47615 tcp:47615
adb logcat -c || true
status=0
# The app stays open on the editor: keep a picture of it while the engine is still up.
node apps/tauri/smoke.mjs --port 47615 --timeout 300 --out tauri-smoke-android.json \
  --after "sleep 1; adb exec-out screencap -p > tauri-smoke-android.png" -- \
  adb shell monkey -p app.jamcut.studio.tauri -c android.intent.category.LAUNCHER 1 || status=$?
if [ "$status" -ne 0 ]; then
  adb logcat -d | grep -iE "chromium|tauri|jamcut|webview|AndroidRuntime|RustStdoutStderr" | tail -150 || true
fi
exit "$status"
