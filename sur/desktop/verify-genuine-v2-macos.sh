#!/usr/bin/env bash
set -euo pipefail
test "$(uname -m)" = "$MAC_ARCH"
test -x "$MAC_BIN"; test -d "$MAC_APP"; test -f "$MAC_DMG"
E="sur/dist/genuine-delta-evidence.json"
ROOT="$HOME/Library/Application Support/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$ROOT"
test ! -e "$HOME/Library/WebKit/com.somniel.metabolic"
test ! -e "$HOME/Library/Caches/com.somniel.metabolic"
PRIOR="$(jq -r .priorId "$E")"; TARGET="$(jq -r .targetId "$E")"; DELTA="$(jq -r .delta "$E")"
test "$PRIOR" = metabolic-565bfc102809e99e-1000376
test "$TARGET" = metabolic-2595e1d50cd4b9b9-1000379
test "$DELTA" = 12637; test "$(jq '.missing|length' "$E")" = 1
BIN_SHA="$(shasum -a 256 "$MAC_BIN"|awk '{print $1}')"
DMG_SHA="$(shasum -a 256 "$MAC_DMG"|awk '{print $1}')"
BIN_SIZE="$(stat -f %z "$MAC_BIN")"; DMG_SIZE="$(stat -f %z "$MAC_DMG")"
HELPER="$RUNNER_TEMP/metabolic-mac-genuine-ui"
swiftc -framework AppKit -framework ApplicationServices sur/desktop/macos-proof-ui.swift -o "$HELPER"
POLICY="$RUNNER_TEMP/metabolic-genuine-offline.sb"
printf '(version 1)\n(allow default)\n(deny network-outbound)\n' > "$POLICY"
# Exact live target first; this external check reads only the manifest
# and never writes app-data or prefetches target content bytes.
curl -fsS --connect-timeout 5 --max-time 20 --max-filesize 262144 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json -o "$RUNNER_TEMP/mac-genuine-current.json"
printf '%s  %s\n' "$(jq -r .targetSha "$E")" "$RUNNER_TEMP/mac-genuine-current.json" | shasum -a 256 -c -
if sandbox-exec -f "$POLICY" /usr/bin/curl -fsS --connect-timeout 3 --max-time 8 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json -o /dev/null; then
 echo 'App-only network policy did not deny outbound; no offline claim'; exit 1
fi
echo 'Confirmed per-process macOS sandbox denies outbound HTTPS; no global network changes'
APP=''; LOG="$RUNNER_TEMP/metabolic-genuine-mac-runtime.log"
cleanup(){ local rc=$?; if [ "$rc" -ne 0 ]; then test ! -f "$ROOT/state.json" || jq 'del(.install_id)' "$ROOT/state.json"; test ! -f "$ROOT/check-outcome.json" || cat "$ROOT/check-outcome.json"; fi; if [ -n "$APP" ]; then "$HELPER" terminate "$APP" || kill "$APP" 2>/dev/null || true; fi; test ! -f "$LOG" || cat "$LOG"; }
trap cleanup EXIT
launch(){ "$@" >"$LOG" 2>&1 & APP=$!
 for i in $(seq 1 70); do
   kill -0 "$APP" 2>/dev/null || { cat "$LOG"; echo 'Native bundle exited early'; exit 1; }
   "$HELPER" activate "$APP" >/dev/null 2>&1 || true
   if "$HELPER" window "$APP"; then return; fi
   sleep 1
 done
 cat "$LOG"; echo 'No process-owned onscreen native window'; exit 1
}
same_package(){ test "$(stat -f %z "$MAC_BIN")" = "$BIN_SIZE"; test "$(stat -f %z "$MAC_DMG")" = "$DMG_SIZE"; printf '%s  %s\n' "$BIN_SHA" "$MAC_BIN" "$DMG_SHA" "$MAC_DMG" | shasum -a 256 -c -; }
close(){ "$HELPER" terminate "$APP"
 for i in $(seq 1 20); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; APP=''; same_package; echo 'PASS clean normal macOS exit, same DMG and native Mach-O bytes'; return; fi; sleep 1; done
 echo 'Native app did not exit normally'; exit 1
}
# Genuine factory baseline only: no injected cache, state or user profile.
launch "$MAC_BIN"
set +e; SEED="$("$HELPER" seed "$APP")"; rc=$?; set -e
case "$rc" in
 0) WANT="$SEED"; case "$WANT" in Metric|Imperial) echo "PASS actual macOS UI synthetic preference changed to $WANT";; *) echo "Unexpected preference $WANT"; exit 1;; esac;;
 3) WANT=''; echo 'Hosted accessibility trust unavailable; no settings change or injection. Will independently test real signed staging and render-health/offline, not claim preference retention';;
 *) WANT=''; echo "Actual AX preference action failed; continue native proof, hold full qualification. $SEED";;
esac
INSTALL="$(jq -r .install_id "$ROOT/state.json")"; test -n "$INSTALL" && test "$INSTALL" != null
jq -e --argjson b "$(jq .priorBuild "$E")" '.current==null and .floor==$b' "$ROOT/state.json" >/dev/null
python3 - "$ROOT" "$E" <<'PY'
import sys,pathlib,json,hashlib
root=pathlib.Path(sys.argv[1]);e=json.load(open(sys.argv[2]));sha=lambda b:hashlib.sha256(b).hexdigest()
f=[x for x in root.glob('factory-*') if x.is_dir()];assert len(f)==1
assert sha((f[0]/'bundled-release.json').read_bytes())==e['priorRawSha']
for x in e['priorFiles']:
 b=(f[0]/x['path']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
assert ('name="metabolic-build" content="'+e['priorSource']+'"').encode() in (f[0]/'index.html').read_bytes()
assert not ({x['sha256'] for x in e['missing']} & {x['sha256'] for x in e['priorFiles']})
print('PASS genuine prior factory source, exact raw manifest/all objects, missing index not in factory')
PY
for i in $(seq 1 180); do
 if [ -f "$ROOT/check-outcome.json" ]; then
   result="$(jq -r .result "$ROOT/check-outcome.json")"; cap="$(jq -r .budget "$ROOT/check-outcome.json")"
   echo "Actual macOS native outcome $result, native selected budget $cap bytes, pinned missing body bytes $DELTA"
   case "$result" in staged|pending-boot) if jq -e --arg r "$TARGET" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json" >/dev/null; then break; fi;; background-cancelled|throttled) "$HELPER" activate "$APP" >/dev/null 2>&1 || true;; *) echo 'Native safely stopped, no policy change'; exit 1;; esac
 fi
 sleep 1
done
jq -e --arg r "$TARGET" --arg i "$INSTALL" '.pending.id==$r and .pending.booted==false and .install_id==$i' "$ROOT/state.json"
jq -e --argjson d "$DELTA" '(.result=="staged" or .result=="pending-boot") and .budget >= $d' "$ROOT/check-outcome.json"
python3 - "$ROOT" "$E" <<'PY'
import sys,pathlib,json,hashlib
root=pathlib.Path(sys.argv[1]);e=json.load(open(sys.argv[2]));sha=lambda b:hashlib.sha256(b).hexdigest()
slot=root/'slots'/e['targetId'];assert sha((slot/'.sur-manifest.json').read_bytes())==e['targetSha']
for x in e['files']:
 b=(slot/x['path']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
for x in e['missing']:
 b=(root/'objects'/x['sha256']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
assert ('name="metabolic-build" content="'+e['targetSource']+'"').encode() in (slot/'index.html').read_bytes()
print('PASS actual genuine missing index downloaded by native updater and exact full signed target slot/source verified')
PY
close
launch sandbox-exec -f "$POLICY" "$MAC_BIN"
for i in $(seq 1 60); do
 if jq -e --arg r "$TARGET" --arg i "$INSTALL" --argjson b "$(jq .targetBuild "$E")" '.current==$r and .pending==null and .floor==$b and .install_id==$i' "$ROOT/state.json" >/dev/null; then break; fi
 sleep 1
done
jq -e --arg r "$TARGET" --arg i "$INSTALL" --argjson b "$(jq .targetBuild "$E")" '.current==$r and .pending==null and .floor==$b and .install_id==$i' "$ROOT/state.json"
echo 'PASS actual WKWebView boot-bound first-render health committed exact signed target under app-only network denial'
if [ -n "$WANT" ]; then "$HELPER" retain "$APP" "$WANT"; fi
close
launch sandbox-exec -f "$POLICY" "$MAC_BIN"
jq -e --arg r "$TARGET" --arg i "$INSTALL" '.current==$r and .pending==null and .install_id==$i' "$ROOT/state.json"
if [ -n "$WANT" ]; then "$HELPER" retain "$APP" "$WANT"; fi
close
echo "PASS actual native macOS $MAC_ARCH genuine cold delta $DELTA B, target $TARGET signed first-render commit and two local-content reopens with app-only outbound denied, same install ID and DMG SHA $DMG_SHA ($DMG_SIZE B), Mach-O SHA $BIN_SHA ($BIN_SIZE B), no cache injection or cost override"
if [ -z "$WANT" ]; then echo 'PARTIAL: actual UI preference retention not verified; hold artifact, no claim of full qualification'; exit 1; fi
echo "PASS full genuine macOS $MAC_ARCH actual UI preference preserved twice offline and exact native package bytes; no Developer ID/notarization claim"
