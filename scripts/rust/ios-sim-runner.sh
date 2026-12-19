#!/usr/bin/env bash
# Cargo runner for aarch64-apple-ios-sim: runs a test (or any program) inside the booted iOS
# simulator and returns its exit status. Set it with
#   CARGO_TARGET_AARCH64_APPLE_IOS_SIM_RUNNER=$PWD/scripts/rust/ios-sim-runner.sh
# after scripts/rust/ios-sim-boot.sh has started a simulator.
set -euo pipefail
exec xcrun simctl spawn "${JAMCUT_IOS_SIMULATOR:-booted}" "$@"
