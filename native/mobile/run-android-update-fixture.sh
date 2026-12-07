#!/usr/bin/env bash
set -euo pipefail
python3 -m http.server 8877 --bind 127.0.0.1 --directory fixture/site > /tmp/metabolic-updates.log 2>&1 &
server=$!
cleanup() {
  kill "$server" 2>/dev/null || true
  adb logcat -d -s MeTABolicUpdater:I '*:S' || true
  cat /tmp/metabolic-updates.log
}
trap cleanup EXIT
adb wait-for-device
node native/mobile/qualify-android-update.mjs
