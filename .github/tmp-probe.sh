#!/usr/bin/env bash
# Temporary: who holds the Play services font provider, and since when?
app=app.jamcut.studio; variant="$1"
adb root; sleep 3; adb wait-for-device
adb install -r release/dist/JamCut-Studio-*-android.apk
adb shell pm grant $app android.permission.POST_NOTIFICATIONS
held() { adb shell dumpsys activity providers 2>/dev/null | tr -d '\r' | awk '/ContentProviderRecord\{/{on=($0 ~ /FontsProvider/)} on' | grep -iE "jamcut|u0a[0-9]+" | head -5; }
case "$variant" in
  noprefetch) adb shell "echo 'webview --disable-features=PrefetchAndroidFonts' > /data/local/tmp/webview-command-line" ;;
  nofonts) adb shell "echo 'webview --disable-features=PrefetchAndroidFonts,FontSrcLocalMatching,AndroidDownloadableFontsMatching' > /data/local/tmp/webview-command-line" ;;
esac
adb shell dumpsys package com.google.android.webview | grep versionName | head -1
adb logcat -c; adb shell am start -W -n $app/.MainActivity
for i in $(seq 1 40); do
  h="$(held | grep jamcut)"; s="$(adb logcat -d -s JamCut:I | grep -oE 'engine ready on port|editor state' | tail -1)"
  echo "t=$i [$s] held: ${h:-no}"; case "$s" in editor*) n=$((n+1)); [ "$n" -ge 12 ] && break;; esac; sleep 1
done
echo "=== full record"; adb shell dumpsys activity providers | tr -d '\r' | awk '/ContentProviderRecord\{/{on=($0 ~ /FontsProvider/)} on' | head -40
P=$(adb shell pidof $app); echo "app pid $P"
echo "=== fds"; adb shell "ls -l /proc/$P/fd" | grep -iE "font|gms" | head
echo "=== maps"; adb shell "cat /proc/$P/maps" | grep -iE "gms.*font|fonts/open" | awk '{print $6}' | sort | uniq -c | head
echo "=== log"; adb logcat -d | grep -iE "fontsprovider|FontsContract|cr_.*font|FontLookup|fonts.*$app|EmojiCompat|FontsPackageProvider" | head -30
line="$(adb logcat -d -s JamCut:I | grep -o 'engine ready on port [0-9]* token [0-9a-f]*' | tail -1)"; set -- $line; 
echo "=== kill Play services"; adb shell 'kill -9 $(pidof com.google.android.gms.persistent)'; sleep 4
echo "RESULT[$variant] app after kill: $(adb shell pidof $app || echo DEAD)"
adb logcat -d | grep -E "Killing $P|depends on provider" | head -5
