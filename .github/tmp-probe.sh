#!/usr/bin/env bash
# Temporary. t*: how long is the link strong? f*: the full check, three times.
app=app.jamcut.studio; v="$1"
if [ "${v:0:1}" = f ]; then
  for i in 1 2 3; do echo "ROUND $i"; adb uninstall $app; apps/android/emulator-test.sh release/dist/JamCut-Studio-*-android.apk release/screenshots || exit 1; done; exit 0
fi
adb root; sleep 3; adb wait-for-device; adb install -r release/dist/JamCut-Studio-*-android.apk
held() { adb shell dumpsys activity providers 2>/dev/null | tr -d '\r' | awk '/ContentProviderRecord\{/{on=($0 ~ /FontsProvider/)} on' | grep jamcut | grep -oE "s[0-9]+/[0-9]+ u[0-9]+/[0-9]+" | head -1; }
for r in 1 2 3 4; do
  adb shell am force-stop $app; sleep 2; adb shell am start -n $app/.MainActivity; last=x; end=$((SECONDS+25))
  while [ $SECONDS -lt $end ]; do h="$(held)"; [ "$h" = "$last" ] || { echo "LINK $r $(date +%T.%1N) ${h:-none}"; last="$h"; }; sleep 0.2; done
  p=$(adb shell pidof $app); adb shell 'kill -9 $(pidof com.google.android.gms.persistent)'; sleep 3
  echo "RESULT $r before $p after $(adb shell pidof $app || echo DEAD)"
done
