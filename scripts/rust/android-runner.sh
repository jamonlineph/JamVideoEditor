#!/usr/bin/env bash
# Cargo runner for Android targets: copies a test (or any program) to the connected device or
# emulator with adb and runs it there, returning its exit status. Set it with
#   CARGO_TARGET_X86_64_LINUX_ANDROID_RUNNER=$PWD/scripts/rust/android-runner.sh
# (scripts/rust/android-env.sh prints this and the linker settings).
set -euo pipefail
program=$1
shift
dir=/data/local/tmp/jamcut-rust
name=$(basename "$program")
adb shell mkdir -p "$dir" >/dev/null
adb push "$program" "$dir/$name" >/dev/null
quoted=""
for arg in "$@"; do quoted+=" '${arg//\'/\'\\\'\'}'"; done
# adb (shell protocol v2, Android 7+) returns the program's exit status.
adb shell "cd $dir && chmod 755 ./$name && ./$name$quoted"
