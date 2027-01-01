#!/usr/bin/env bash
# Temporary: follow the strength of the link to the Play services font provider through a whole edit and export.
app=app.jamcut.studio; variant="$1"; here=apps/android; tmp=$RUNNER_TEMP
adb root; sleep 3; adb wait-for-device
ffmpeg -v error -y -f lavfi -i testsrc2=size=1280x720:rate=30 -f lavfi -i sine=frequency=330 -t 4 -c:v libx264 -pix_fmt yuv420p -c:a aac "$tmp/clip.mp4"
adb install -r release/dist/JamCut-Studio-*-android.apk
adb shell pm grant $app android.permission.POST_NOTIFICATIONS; adb shell pm grant $app android.permission.RECORD_AUDIO
held() { adb shell dumpsys activity providers 2>/dev/null | tr -d '\r' | awk '/ContentProviderRecord\{/{on=($0 ~ /FontsProvider/)} on' | grep jamcut | grep -oE "s[0-9]+/[0-9]+ u[0-9]+/[0-9]+" | head -1; }
adb logcat -c; adb shell am start -W -n $app/.MainActivity
( last=x; while :; do h="$(held)"; [ "$h" = "$last" ] || { echo "LINK $(date +%T) ${h:-none}"; last="$h"; }; sleep 0.7; done ) & W=$!
if [ "$variant" = kill ]; then
  for i in $(seq 1 60); do case "$(held)" in s[1-9]*) break;; esac; sleep 0.3; done
  echo "killing Play services while the link is strong: $(held)"; adb shell 'kill -9 $(pidof com.google.android.gms.persistent)'; sleep 4
  echo "RESULT app: $(adb shell pidof $app || echo DEAD)"; adb logcat -d | grep "depends on provider" | head -3; kill $W; exit 0
fi
if [ "${variant:0:2}" = gc ]; then
  for i in $(seq 1 60); do case "$(held)" in s[1-9]*) break;; esac; sleep 0.3; done
  sleep 1; echo "before: $(held)"; adb shell "kill -10 \$(pidof $app)"; sleep 2; echo "RESULT after forced GC: $(held)"
fi
for i in $(seq 1 200); do adb logcat -d -s JamCut:I | grep -qF 'connected\":true' && break; sleep 1; done; sleep 3
line="$(adb logcat -d -s JamCut:I | grep -o 'engine ready on port [0-9]* token [0-9a-f]*' | tail -1)"; port=$(echo $line | awk '{print $5}'); token=$(echo $line | awk '{print $7}')
adb forward tcp:$port tcp:$port
node $here/emulator-check.mjs $port $token $tmp/clip.mp4 $tmp/shots 2>&1 | while read -r l; do echo "$(date +%T) $l"; done
sleep 2; kill $W
echo "=== deaths"; adb logcat -d -b system,events | grep -E "gms.*died|depends on provider|am_crash|Killing.*gms" | head; adb logcat -d -b crash | head -30
echo "=== app gc"; P=$(adb shell pidof $app); adb logcat -d | grep -E " ${P:-none} .*(GC freed|freed [0-9])" | head -20
echo "=== gms restarts"; adb logcat -d -b events | grep -E "am_proc_start.*gms" | head
