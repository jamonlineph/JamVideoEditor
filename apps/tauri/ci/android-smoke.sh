#!/usr/bin/env bash
# The smoke test on an Android emulator (.github/workflows/tauri.yml): installs the debug APK,
# lets the app reach the engine on this machine through `adb reverse` (127.0.0.1 inside the
# emulator is the emulator), starts the app, and waits for its report. The APK was staged with
# the engine's address and token (stage.mjs).
#   android-smoke.sh           R0.2: today's editor
#   android-smoke.sh preview   R0.3: the native preview page, then the screenshot check
set -euo pipefail
cd "$(dirname "$0")/../../.."
mode=${1:-editor}
apk=$(find apps/tauri/src-tauri/gen/android -name "*.apk" -path "*debug*" | head -1)
test -n "$apk"
if [ "$mode" = editor ]; then
  adb install -r "$apk"
  adb reverse tcp:47615 tcp:47615
  name=tauri-smoke-android
  extra=()
else
  # A fresh start: the editor from the first run is still open.
  timeout 30 adb shell am force-stop app.jamcut.studio.tauri
  name=tauri-preview-android
  # OpenGL ES: the emulator's Vulkan (SwiftShader behind gfxstream) took the whole emulator down
  # in R0.3. Phones use Vulkan.
  extra=(--mode "$mode" --backend gl)
fi
timeout 30 adb logcat -c || true
# A busy emulator shows "Pixel Launcher isn't responding" over the app, which spoils the picture.
timeout 30 adb shell settings put global hide_error_dialogs 1 || true
status=0
# The app stays open: keep a picture of it while the engine is still up.
node apps/tauri/smoke.mjs --port 47615 --timeout 300 --out "$name.json" ${extra[@]+"${extra[@]}"} \
  --after "sleep 2; timeout 30 adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null || true; sleep 1; timeout 60 adb exec-out screencap -p > $name.png" -- \
  adb shell monkey -p app.jamcut.studio.tauri -c android.intent.category.LAUNCHER 1 || status=$?
if [ "$status" -eq 0 ] && [ "$mode" = preview ]; then
  node apps/tauri/ci/check-preview.mjs "$name.png" "$name.json" --summary "${GITHUB_STEP_SUMMARY:-/dev/null}" || status=$?
fi
if [ "$status" -ne 0 ]; then
  timeout 60 adb logcat -d | grep -iE "chromium|tauri|jamcut|webview|wgpu|vulkan|egl|AndroidRuntime|RustStdoutStderr" | tail -150 || true
fi
exit "$status"
