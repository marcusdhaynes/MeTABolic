#!/usr/bin/env bash
set -euo pipefail
test "$(uname -m)" = "$MAC_ARCH"
test -x "$MAC_BIN"; test -d "$MAC_APP"
ROOT="$HOME/Library/Application Support/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$ROOT"
HELPER="$RUNNER_TEMP/metabolic-mac-ui"
swiftc -framework AppKit -framework ApplicationServices sur/desktop/macos-proof-ui.swift -o "$HELPER"
POLICY="$RUNNER_TEMP/metabolic-offline.sb"
printf '(version 1)\n(allow default)\n(deny network-outbound)\n' > "$POLICY"
# Confirm this app-only policy differs from the host's real connectivity;
# does not modify host firewall or network configuration.
curl -fsS --connect-timeout 5 --max-time 15 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json -o /dev/null
if sandbox-exec -f "$POLICY" /usr/bin/curl -fsS --connect-timeout 3 --max-time 8 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json -o /dev/null; then
 echo 'App-only network policy did not deny outbound; not offline'; exit 1
fi
echo 'Confirmed per-process macOS sandbox denies outbound HTTPS; no global network changes'
APP=''
LOG="$RUNNER_TEMP/metabolic-mac-runtime.log"
cleanup(){ if [ -n "$APP" ]; then "$HELPER" terminate "$APP" || kill "$APP" 2>/dev/null || true; fi; test ! -f "$LOG" || cat "$LOG"; }
trap cleanup EXIT
launch(){ "$@" >"$LOG" 2>&1 & APP=$!
 for i in $(seq 1 60); do
   kill -0 "$APP" 2>/dev/null || { cat "$LOG"; echo 'Native bundle exited early'; exit 1; }
   "$HELPER" activate "$APP" >/dev/null 2>&1 || true
   if "$HELPER" window "$APP"; then return; fi
   sleep 1
 done
 cat "$LOG"; echo 'No process-owned onscreen native window'; exit 1
}
close(){ "$HELPER" terminate "$APP"
 for i in $(seq 1 20); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; APP=''; echo 'PASS clean normal macOS exit'; return; fi; sleep 1; done
 echo 'Native app did not exit normally'; exit 1
}
observe_factory(){
 set +e; "$HELPER" factory "$APP"; rc=$?; set -e
 case "$rc" in 0) ;; 3) echo 'Actual factory accessibility proof unavailable (host TCC); process window only, signed provisional first-render proof separately required';; *) echo 'Factory UI accessible controls not confirmed'; exit "$rc";; esac
}
launch sandbox-exec -f "$POLICY" "$MAC_BIN"
observe_factory
test -f "$ROOT/state.json"
python3 - "$ROOT/state.json" <<'PY'
import sys,json
s=json.load(open(sys.argv[1]));assert s['current'] is None and s['pending'] is None
print('Offline first launch remained bundled factory')
PY
test -n "$(find "$ROOT" -path '*/factory-*/index.html' -type f -print -quit)"
close
# Distinct synthetic test scenario. The previous app-only disposable content
# store is moved aside, never editing its updater state or the WebKit profile.
mv "$ROOT" "$RUNNER_TEMP/metabolic-macos-offline-factory-proof-state"
node sur/desktop/seed-v2-proof-cache.mjs "$ROOT"
MISSING="$(cat "$ROOT/ci-remaining-object.txt")"
test ! -e "$ROOT/objects/$MISSING"
RELEASE="$(cat "$ROOT/ci-expected-release.txt")"
EXPECTED_MANIFEST_SHA="$(cat "$ROOT/ci-expected-manifest-sha.txt")"
echo "Native proof must stage freshly verified public release $RELEASE $EXPECTED_MANIFEST_SHA"
launch "$MAC_BIN"
set +e; SEED="$("$HELPER" seed "$APP")"; rc=$?; set -e
case "$rc" in
 0) WANT="$SEED"; case "$WANT" in Metric|Imperial) echo "Actual UI synthetic preference changed to $WANT";; *) echo "Unexpected preference $WANT"; exit 1;; esac;;
 3) WANT=''; echo 'No AX trust; user preference retention not claimed';;
 *) echo "$SEED"; echo 'AX available but actual preference action failed'; exit "$rc";;
esac
for i in $(seq 1 150); do
 if [ -f "$ROOT/state.json" ] && jq -e --arg r "$RELEASE" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json" >/dev/null; then break; fi
 if [ -f "$ROOT/check-outcome.json" ]; then
   outcome="$(jq -r .result "$ROOT/check-outcome.json")"; if [ "$outcome" != "${last_outcome:-}" ]; then cat "$ROOT/check-outcome.json"; echo; last_outcome="$outcome"; fi
   if [ "$outcome" = deferred-network-policy ]; then echo 'Live signed delta exceeded unchanged cap (possible fresh-feed race); held'; exit 1; fi
 fi
 sleep 1
done
jq -e --arg r "$RELEASE" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json"
printf '%s  %s\n' "$MISSING" "$ROOT/objects/$MISSING" | shasum -a 256 -c -
printf '%s  %s\n' "$EXPECTED_MANIFEST_SHA" "$ROOT/slots/$RELEASE/.sur-manifest.json" | shasum -a 256 -c -
close
launch sandbox-exec -f "$POLICY" "$MAC_BIN"
for i in $(seq 1 60); do
 if jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json" >/dev/null; then break; fi
 sleep 1
done
jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json"
if [ -n "$WANT" ]; then "$HELPER" retain "$APP" "$WANT"; fi
close
launch sandbox-exec -f "$POLICY" "$MAC_BIN"
jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json"
if [ -n "$WANT" ]; then "$HELPER" retain "$APP" "$WANT"; fi
close
echo "PASS actual native macOS $MAC_ARCH signed cached live receipt + missing object and first-render commit, per-process outbound blocked reopens. No cold full-delta proof; no trusted OS signing/notarization."
