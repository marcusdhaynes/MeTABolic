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
for attempt in {1..30}; do
  if curl --fail --silent http://127.0.0.1:8877/android-latest/metabolic-update.json >/dev/null; then break; fi
  if [ "$attempt" = 30 ]; then echo "Fixture server unavailable"; exit 1; fi
  sleep 1
done
node .android-durable/qualify-android-update.mjs
