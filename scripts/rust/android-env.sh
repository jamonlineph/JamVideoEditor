#!/usr/bin/env bash
# Prints the settings Cargo needs to build for Android with the NDK (linker, archiver, C compiler
# for crates with C code) and to run tests on a device, one KEY=VALUE per line.
#   CI:     scripts/rust/android-env.sh >> "$GITHUB_ENV"
#   Local:  eval "$(scripts/rust/android-env.sh | sed 's/^/export /')"
# Uses $ANDROID_NDK_LATEST_HOME, $ANDROID_NDK_HOME or $ANDROID_NDK_ROOT. API 29 is Android 10,
# the app's minimum.
set -euo pipefail
api=29
ndk=${ANDROID_NDK_LATEST_HOME:-${ANDROID_NDK_HOME:-${ANDROID_NDK_ROOT:-}}}
[ -n "$ndk" ] && [ -d "$ndk" ] || { echo "android-env.sh: set ANDROID_NDK_HOME to the Android NDK" >&2; exit 1; }
host=$(uname -s | tr '[:upper:]' '[:lower:]')-x86_64
bin="$ndk/toolchains/llvm/prebuilt/$host/bin"
[ -d "$bin" ] || { echo "android-env.sh: no NDK toolchain at $bin" >&2; exit 1; }
root=$(cd "$(dirname "$0")/../.." && pwd)
for triple in aarch64-linux-android x86_64-linux-android; do
  upper=$(echo "$triple" | tr '[:lower:]-' '[:upper:]_')
  lower=$(echo "$triple" | tr '-' '_')
  echo "CARGO_TARGET_${upper}_LINKER=$bin/${triple}${api}-clang"
  echo "CARGO_TARGET_${upper}_RUNNER=$root/scripts/rust/android-runner.sh"
  echo "CC_${lower}=$bin/${triple}${api}-clang"
  echo "AR_${lower}=$bin/llvm-ar"
done
