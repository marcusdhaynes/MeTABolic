#!/usr/bin/env bash
set -euo pipefail
: "${APPIMAGE_PATH:?standalone AppImage path required}" "${QUALIFICATION_EVIDENCE:?exact evidence path required}"
EXE="$(realpath "$APPIMAGE_PATH")"
E="$(realpath "$QUALIFICATION_EVIDENCE")"
EXE_SHA="$(sha256sum "$EXE" | cut -d' ' -f1)"
EXE_BYTES="$(stat -c %s "$EXE")"
test "$(find "$(dirname "$EXE")" -maxdepth 1 -type f | wc -l)" -eq 1
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-linux-genuine-data"
export XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-linux-genuine-cache"
export XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-linux-genuine-config"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$XDG_DATA_HOME" && test ! -e "$XDG_CACHE_HOME" && test ! -e "$XDG_CONFIG_HOME"
PRIOR="$(jq -r .priorId "$E")"; TARGET="$(jq -r .targetId "$E")"; DELTA="$(jq -r .delta "$E")"
test "$PRIOR" = metabolic-565bfc102809e99e-1000376
test "$DELTA" -gt 2097152
LARGE_DIGEST="$(jq -r '.missing[]|select(.path=="catalog.json")|.sha256' "$E")"; test -n "$LARGE_DIGEST"
LARGE_SIZE="$(jq -r '.missing[]|select(.path=="catalog.json")|.sizeBytes' "$E")"; test "$LARGE_SIZE" -gt 8388608
PART="$ROOT/objects/$LARGE_DIGEST.partial"
curl --fail --silent --show-error --max-time 30 --max-filesize 262144 https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json --output "$RUNNER_TEMP/linux-pinned-live-manifest.json"
printf '%s  %s\n' "$(jq -r .targetSha "$E")" "$RUNNER_TEMP/linux-pinned-live-manifest.json" | sha256sum -c -
echo "Actual Linux network classification evidence (read-only):"
if command -v nmcli; then nmcli -t -f GENERAL.STATE,GENERAL.METERED device show || true; else echo 'NetworkManager CLI unavailable; native Unknown network classification'; fi
for p in /sys/class/power_supply/*; do if [ -d "$p" ]; then printf 'power source %s ' "$(basename "$p")"; cat "$p/type" "$p/online" 2>/dev/null || true; fi; done
openbox >/tmp/metabolic-genuine-linux-wm.log 2>&1 & WM=$!
APP=''
OFFLINE_BUS="$RUNNER_TEMP/metabolic-offline-test-bus"
cleanup(){ if [ -n "$APP" ]; then kill "$APP" 2>/dev/null || true; fi; kill "$WM" 2>/dev/null || true; }
trap cleanup EXIT
launch(){ "$@" >/tmp/metabolic-genuine-linux-app.log 2>&1 & APP=$!
  for i in $(seq 1 100); do
    if ! kill -0 "$APP" 2>/dev/null; then cat /tmp/metabolic-genuine-linux-app.log; exit 1; fi
    WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null | head -1 || true)"
    if [ -n "$WID" ]; then xdotool windowactivate --sync "$WID"; xdotool getwindowname "$WID"; xprop -id "$WID" WM_CLASS _NET_WM_PID; return; fi
    sleep 1
  done
  cat /tmp/metabolic-genuine-linux-app.log; xwininfo -root -tree; echo 'No actual native window'; exit 1
}
same_exe(){ test "$(stat -c %s "$EXE")" = "$EXE_BYTES"; printf '%s  %s\n' "$EXE_SHA" "$EXE" | sha256sum -c -; }
close(){ xdotool windowclose "$WID"; for i in $(seq 1 20); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; APP=''; same_exe; return; fi; sleep 1; done; cat /tmp/metabolic-genuine-linux-app.log; echo 'App failed normal close'; exit 1; }
# All prior bytes live only in the embedded signed factory, no pre-seeding
# of a native slot, object cache, or browser user data.
OFFLINE_SCRIPT="$RUNNER_TEMP/metabolic-offline-launch.sh"
cat > "$OFFLINE_SCRIPT" <<'OFFLINE_SCRIPT_BODY'
#!/usr/bin/env bash
set -euo pipefail
ip link set lo up
test -z "$(ip route)"
echo "App-only isolated namespace with no external route"
exec runuser -u "$1" -- dbus-run-session -- bash -c 'printf "%s\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; exec "$2"' _ "$3" "$2"
OFFLINE_SCRIPT_BODY
offline(){
  rm -f "$OFFLINE_BUS"
  sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN unshare --net -- bash "$OFFLINE_SCRIPT" "$USER" "$EXE" "$OFFLINE_BUS"
}
offline_preference(){
  local pid
  pid="$(xprop -id "$WID" _NET_WM_PID | awk '{print $NF}')"
  test "$pid" -gt 1 && test -s "$OFFLINE_BUS"
  # The WebKit accessibility service and its client share the app's actual
  # network namespace and own D-Bus, not a host abstract IPC socket.
  sudo nsenter -t "$pid" --net -- ip route | tee "$RUNNER_TEMP/metabolic-offline-route.txt"
  test ! -s "$RUNNER_TEMP/metabolic-offline-route.txt"
  sudo nsenter -t "$pid" --net -- runuser -u "$USER" -- env DBUS_SESSION_BUS_ADDRESS="$(cat "$OFFLINE_BUS")" XDG_DATA_HOME="$XDG_DATA_HOME" GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0 /usr/bin/python3 "$PWD/sur/desktop/verify-v2-linux-preference.py" "$1"
}
launch offline
NATIVE_PID="$(xprop -id "$WID" _NET_WM_PID | awk '{print $NF}')"
test "$NATIVE_PID" -gt 1
grep -E '(/tmp/\.mount_|/tmp/appimage_extracted_|/tmp/appimage_extracted)[^ ]*/usr/lib/.*libwebkit2gtk-4\.1' "/proc/$NATIVE_PID/maps" >/dev/null
echo 'Actual AppImage-bundled WebKitGTK mapped in native process'
offline_preference seed || { cat /tmp/metabolic-genuine-linux-app.log; xwininfo -root -tree; exit 1; }
INSTALL="$(jq -r .install_id "$ROOT/state.json")"; test -n "$INSTALL" && test "$INSTALL" != null
jq -e --argjson b "$(jq .priorBuild "$E")" '.current==null and .floor==$b' "$ROOT/state.json" >/dev/null
python3 - "$ROOT" "$E" <<'PY'
import sys,pathlib,json,hashlib
root=pathlib.Path(sys.argv[1]);e=json.load(open(sys.argv[2]));sha=lambda b:hashlib.sha256(b).hexdigest()
f=[p for p in root.glob('factory-*') if p.is_dir()];assert len(f)==1
assert sha((f[0]/'bundled-release.json').read_bytes())==e['priorRawSha']
for x in e['priorFiles']:
 b=(f[0]/x['path']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
assert ('name="metabolic-build" content="'+e['priorSource']+'"').encode() in (f[0]/'index.html').read_bytes()
assert not ({x['sha256'] for x in e['missing']} & {x['sha256'] for x in e['priorFiles']})
print('PASS exact genuine factory source, prior raw manifest and all installed prior object bytes, no missing object in factory')
PY
# Observe actual profile files read-only. This is a disposable synthetic
# profile; log storage paths and the single synthetic preference, never journal
# data. WebKitGTK may asynchronously flush the localStorage SQLite database.
profile_diagnostic(){
  python3 - "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" <<'PYPROFILE'
import pathlib,sys,sqlite3,json
for d in sys.argv[1:]:
 root=pathlib.Path(d); print("Actual synthetic profile root",root,root.exists())
 for p in root.rglob("*"):
  if not p.is_file() or p.is_symlink() or not ("localstorage" in str(p).lower() or p.name.lower().endswith(".sqlite3")):continue
  print("Actual storage file",p.relative_to(root),p.stat().st_size)
  if p.name.endswith(("-wal","-shm","-journal")):continue
  try:
   db=sqlite3.connect(p.resolve().as_uri()+"?mode=ro",uri=True,timeout=.3)
   for tbl in [r[0] for r in db.execute("select name from sqlite_master where type='table'")]:
    # WebKit LocalStorage (ItemTable key,value) only.
    if tbl!="ItemTable":continue
    for (value,) in db.execute("select value from ItemTable where key='metabolic-v1'"):
     vals=[value] if isinstance(value,str) else [value.decode(enc,errors="ignore") for enc in ("utf-8","utf-16-le","utf-16-be")]
     for v in vals:
      try:print("Persisted synthetic measurementSystem",json.loads(v).get("measurementSystem"));break
      except Exception:continue
   db.close()
  except sqlite3.Error as e:print("Storage read diagnostic",type(e).__name__)
PYPROFILE
}
profile_diagnostic
# First close immediately as users may, reopen offline from the identical
# profile to prove preference durability independently of transfer and crash.
close
profile_diagnostic
launch offline
offline_preference retain || { profile_diagnostic; cat /tmp/metabolic-genuine-linux-app.log; exit 1; }
close
# Only after a normal real reopen proved durable retention, permit network
# and interrupt the native large object download. No cache/profile seeding.
launch "$EXE"
NATIVE_PID="$(xprop -id "$WID" _NET_WM_PID | awk '{print $NF}')"
test "$NATIVE_PID" -gt 1
SAVED=0
LAST=''
for i in $(seq 1 6000); do
  if [ -f "$ROOT/check-outcome.json" ]; then
    result="$(jq -c '{result,resumedBytes,missingBytes}' "$ROOT/check-outcome.json" 2>/dev/null || true)"
    if [ "$result" != "$LAST" ]; then echo "Actual native result: $result"; LAST="$result"; fi
  fi
  if [ -f "$ROOT/objects/$LARGE_DIGEST" ]; then echo 'Native completed exact large object before interruption'; break; fi
  if [ -f "$PART" ]; then
    SAVED="$(stat -c %s "$PART")"
    if [ "$SAVED" -ge 4194304 ] && [ "$SAVED" -lt "$LARGE_SIZE" ]; then
      kill -KILL "$NATIVE_PID"; wait "$APP" || true; APP=''; break
    fi
  fi
  sleep 0.05
done
if [ -n "$APP" ] || [ "$SAVED" -lt 4194304 ] || [ ! -f "$PART" ]; then
  cat /tmp/metabolic-genuine-linux-app.log
  if [ -f "$ROOT/check-outcome.json" ]; then cat "$ROOT/check-outcome.json"; fi
  jq '{floor,pending,last_check,backoff_until}' "$ROOT/state.json"
  ls -l "$ROOT/objects/" || true
  echo 'Did not interrupt real large object transfer'; exit 1
fi
SAVED="$(stat -c %s "$PART")"; test "$SAVED" -lt "$LARGE_SIZE"
echo "Actual partial signed object retained after forced close: $SAVED bytes"
same_exe
launch "$EXE"
/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py retain || { profile_diagnostic; cat /tmp/metabolic-genuine-linux-app.log; exit 1; }
for i in $(seq 1 300); do
  if [ -f "$ROOT/check-outcome.json" ]; then
    result="$(jq -r .result "$ROOT/check-outcome.json")"; cap="$(jq -r .budget "$ROOT/check-outcome.json")"
    echo "Actual native outcome $result, native selected budget $cap bytes, pinned missing body bytes $DELTA"
    case "$result" in staged) if jq -e --arg r "$TARGET" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json" >/dev/null; then break; fi;; background-cancelled|throttled|backoff|manifest-transport) :;; *) echo 'Native safely stopped; no cap override'; exit 1;; esac
  fi
  sleep 1
done
jq -e --arg r "$TARGET" --arg i "$INSTALL" '.pending.id==$r and .pending.booted==false and .install_id==$i' "$ROOT/state.json"
jq -e --argjson saved "$SAVED" --arg digest "$LARGE_DIGEST" --arg id "$TARGET" '.result=="staged" and .resumeRelease==$id and .acceptedRanges[$digest] >= $saved' "$ROOT/check-outcome.json"
test ! -e "$PART"
python3 - "$ROOT" "$E" <<'PY'
import sys,pathlib,json,hashlib
root=pathlib.Path(sys.argv[1]);e=json.load(open(sys.argv[2]));sha=lambda b:hashlib.sha256(b).hexdigest()
slot=root/'slots'/e['targetId'];assert sha((slot/'.sur-manifest.json').read_bytes())==e['targetSha']
for x in e['files']:
 b=(slot/x['path']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
for x in e['missing']:
 b=(root/'objects'/x['sha256']).read_bytes();assert len(b)==x['sizeBytes'] and sha(b)==x['sha256']
assert ('name="metabolic-build" content="'+e['targetSource']+'"').encode() in (slot/'index.html').read_bytes()
print('PASS actual genuine missing object downloaded by native updater and exact full signed target slot/source verified')
PY
close
# App-only isolated network namespace, identical runner UID and profile,
# no host network changes and only after online native staging.

# Start the real verified pending release offline and abruptly close its
# first boot before the native health nonce is acknowledged.
offline >/tmp/metabolic-genuine-linux-app.log 2>&1 & APP=$!
CUT=0
for i in $(seq 1 2400); do
  if jq -e --arg r "$TARGET" '.pending.id==$r and .pending.attempts==1' "$ROOT/state.json" >/dev/null; then
    native="$(pgrep -u "$USER" -x metabolic-sur || true)"
    if [[ "$native" =~ ^[0-9]+$ ]] && [[ "$(readlink "/proc/$native/exe")" == */usr/bin/metabolic-sur ]]; then
      kill -KILL "$native"; wait "$APP" || true; APP=''; CUT=1; break
    fi
  fi
  sleep 0.025
done
test "$CUT" = 1
jq -e --arg r "$TARGET" '.pending.id==$r and .pending.attempts==1' "$ROOT/state.json"
echo 'Actual first pending verified launch interrupted; exact signed slot retained for bounded retry'
launch offline
offline_preference retain
for i in $(seq 1 60); do
 if jq -e --arg r "$TARGET" --arg i "$INSTALL" --argjson b "$(jq .targetBuild "$E")" '.current==$r and .pending==null and .floor==$b and .install_id==$i' "$ROOT/state.json" >/dev/null; then break; fi
 sleep 1
done
jq -e --arg r "$TARGET" --arg i "$INSTALL" --argjson b "$(jq .targetBuild "$E")" '.current==$r and .pending==null and .floor==$b and .install_id==$i' "$ROOT/state.json"
close
launch offline
offline_preference retain
jq -e --arg r "$TARGET" --arg i "$INSTALL" '.current==$r and .pending==null and .install_id==$i' "$ROOT/state.json"
close
echo "PASS actual standalone Linux AppImage genuine cold missing-object delta $DELTA B, signed target $TARGET health-committed and twice reopened offline; native UI measurement preference retained, install identity unchanged; same AppImage SHA $EXE_SHA ($EXE_BYTES B); no cache injection, reinstall or policy override"
