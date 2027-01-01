#!/usr/bin/env bash
# Checks the Android app on a running emulator: it starts its own engine, opens the editor, and
# edits, renders and exports a video with nothing else installed (no Linux Terminal, no .deb).
#
#   apps/android/emulator-test.sh path/to/app.apk [screenshot-dir]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
apk="$1"
shots="${2:-.}"
mkdir -p "$shots"
tmp="${RUNNER_TEMP:-/tmp}"
app=app.jamcut.studio

dump() {
  adb logcat -d -s JamCut:V JamCut/engine:V chromium:W AndroidRuntime:E DEBUG:E linker:V libc:E | tail -120 >&2 || true
  # Why Android ended the app, if it did, and how much memory was left.
  echo "--- app process: $(adb shell pidof "$app" || echo gone)" >&2
  adb logcat -d -b system,main,crash,events 2>/dev/null |
    grep -iE "lowmemorykiller|lmkd|am_kill|am_proc_died|am_anr|am_crash|Killing [0-9]+|has died|phantom|ANR in|Fatal signal" | tail -40 >&2 || true
  adb shell dumpsys activity exit-info "$app" 2>/dev/null | head -60 >&2 || true
  adb shell cat /proc/meminfo 2>/dev/null | head -5 >&2 || true
  adb exec-out screencap -p >"$shots/android-failure.png" || true
}
trap 'echo "emulator test failed" >&2; dump' ERR

wait_for_log() { # pattern, seconds
  for _ in $(seq 1 "$2"); do
    if adb logcat -d -s JamCut:I | grep -F -q "$1"; then return 0; fi
    if adb logcat -d -s JamCut:W | grep -F -q "engine failed"; then echo "The engine failed to start" >&2; return 1; fi
    sleep 1
  done
  echo "Timed out waiting for: $1" >&2
  return 1
}

ffmpeg -v error -y -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=330 -t 4 \
  -c:v libx264 -pix_fmt yuv420p -c:a aac "$tmp/clip.mp4"

# Needed to restart Play services below; works on emulator images without the Play Store.
adb root || true
sleep 3
adb wait-for-device

# A real photo of a person for the cutout check, fetched before the network goes off.
person=()
if curl -sfL --retry 3 -o "$tmp/person.jpg" https://huggingface.co/datasets/Xenova/transformers.js-docs/resolve/main/portrait-of-woman_small.jpg; then
  ffmpeg -v error -y -loop 1 -i "$tmp/person.jpg" -t 1 -r 30 -vf "scale=trunc(iw/2)*2:trunc(ih/2)*2" -c:v libx264 -pix_fmt yuv420p "$tmp/person.mp4"
  person=("$tmp/person.mp4")
else
  echo "no test photo: skipping the cutout check" >&2
fi

# The app must work on a device that has never been online.
# A device that just started can take a while to drop its network, or still be bringing it up.
offline=
for _ in $(seq 1 20); do
  adb shell svc wifi disable || true
  adb shell svc data disable || true
  sleep 3
  # "no" comes from the device, so a lost adb connection does not count as offline.
  if [ "$(adb shell 'ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1 && echo yes || echo no' | tr -d '\r')" = no ]; then offline=1; break; fi
done
if [ -z "$offline" ]; then echo "The emulator is still online" >&2; false; fi
echo "network off"

adb install -r "$apk"
adb shell pm grant "$app" android.permission.POST_NOTIFICATIONS 2>/dev/null || true
adb shell pm grant "$app" android.permission.RECORD_AUDIO 2>/dev/null || true
adb logcat -c

# First start: unpacks the editor, starts the engine, opens the editor and its compositor page.
adb shell am start -W -n "$app/.MainActivity"
sleep 2
adb exec-out screencap -p >"$shots/android-1-starting.png"
wait_for_log "engine ready on port" 300
wait_for_log 'connected\":true' 180
sleep 3
adb exec-out screencap -p >"$shots/android-2-home.png"
line="$(adb logcat -d -s JamCut:I | grep -o 'engine ready on port [0-9]* token [0-9a-f]*' | tail -1)"
port="$(echo "$line" | awk '{print $5}')"
token="$(echo "$line" | awk '{print $7}')"
echo "engine on port $port"
[ "$port" = 19517 ] || { echo "The engine is not on its fixed port" >&2; false; }
adb logcat -d -s JamCut/engine:I | tail -20

# Play services restarts whenever it updates itself. That must not take the editor down with it: Android
# closes apps that hold a stable connection ("s1/2") to its font provider, which WebView opens.
font_link() { adb shell dumpsys activity providers | tr -d '\r' | awk '/ContentProviderRecord\{/{on=/FontsProvider/} on' | grep -F "$app" || true; }
pid="$(adb shell pidof "$app")"
link="$(font_link)"
echo "font provider connection: ${link:-none}"
if grep -qE ' s[1-9][0-9]*/' <<<"$link"; then echo "The app still depends on Play services" >&2; false; fi
adb shell 'kill -9 $(pidof com.google.android.gms.persistent)' || echo "(could not restart Play services)"
sleep 3
[ "$(adb shell pidof "$app")" = "$pid" ] || { echo "Restarting Play services closed the app" >&2; false; }

# Edit, render and export through the app's own engine, FFmpeg and WebView compositor.
adb forward "tcp:$port" "tcp:$port"
node "$here/emulator-check.mjs" "$port" "$token" "$tmp/clip.mp4" "$shots" ${person[@]+"${person[@]}"}
sleep 3
adb exec-out screencap -p >"$shots/android-3-editor.png"

# A restart brings the editor back by itself.
adb shell am force-stop "$app"
adb logcat -c
adb shell am start -W -n "$app/.MainActivity"
wait_for_log "engine ready on port" 180
wait_for_log 'connected\":true' 120
# An AI tool that was set up before the restart must still get in, and only with the token.
again="$(adb logcat -d -s JamCut:I | grep -o 'engine ready on port [0-9]* token [0-9a-f]*' | tail -1)"
[ "$again" = "$line" ] || { echo "The address or the token changed after a restart" >&2; false; }
mcp_status() { # authorization header
  curl -s -o /dev/null -w '%{http_code}' -X POST "http://127.0.0.1:$port/mcp" -H "authorization: $1" \
    -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
    -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"restart-check","version":"1"}}}'
}
[ "$(mcp_status "Bearer $token")" = 200 ] || { echo "MCP refused the saved token after a restart" >&2; false; }
[ "$(mcp_status "Bearer wrong")" = 401 ] || { echo "MCP accepted a wrong token" >&2; false; }
echo "same address and token after a restart"
adb logcat -d -s JamCut:I | tail -5
echo "android app OK"
