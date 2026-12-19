#!/usr/bin/env bash
# Boots the newest available iPhone simulator and prints JAMCUT_IOS_SIMULATOR=<udid> for
# scripts/rust/ios-sim-runner.sh.   CI: scripts/rust/ios-sim-boot.sh >> "$GITHUB_ENV"
set -euo pipefail
udid=$(xcrun simctl list devices available --json | python3 -c '
import json, re, sys
devices = json.load(sys.stdin)["devices"]
def version(runtime):
    m = re.search(r"iOS-(\d+)-(\d+)", runtime)
    return (int(m.group(1)), int(m.group(2))) if m else (-1, -1)
phones = [(version(rt), d["udid"]) for rt, ds in devices.items() if "iOS" in rt for d in ds if d["name"].startswith("iPhone")]
if not phones:
    sys.exit("no iPhone simulator is available")
print(max(phones)[1])
')
xcrun simctl boot "$udid" 2>/dev/null || true
xcrun simctl bootstatus "$udid" -b >&2
echo "JAMCUT_IOS_SIMULATOR=$udid"
