#!/usr/bin/env bash
set -euo pipefail
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-unix-proof-data"
export XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-unix-proof-cache"
export XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-unix-proof-config"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$ROOT"
node sur/desktop/seed-v2-proof-cache.mjs "$ROOT"
MISSING="$(cat "$ROOT/ci-remaining-object.txt")"
test ! -e "$ROOT/objects/$MISSING"
EXE="$(realpath "${APPIMAGE_PATH:-sur/desktop/dist/MeTABolic-linux-x64-unsigned-portable}")"
if [ -n "${APPIMAGE_PATH:-}" ]; then test "$(find "$(dirname "$EXE")" -maxdepth 1 -type f | wc -l)" -eq 1; fi
RELEASE=metabolic-f331f0b6ffcb6f08-1000352
openbox >/tmp/metabolic-v2-wm.log 2>&1 & WM=$!
APP=''
cleanup(){ if [ -n "$APP" ]; then kill "$APP" 2>/dev/null || true; fi; kill "$WM" 2>/dev/null || true; }
trap cleanup EXIT
launch(){ "$@" >/tmp/metabolic-v2-app.log 2>&1 & APP=$!
  for i in $(seq 1 60); do
    WID="$(xdotool search --onlyvisible --pid "$APP" 2>/dev/null | head -1 || true)"
    if [ -z "$WID" ]; then WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null | head -1 || true)"; fi
    if [ -z "$WID" ]; then WID="$(xdotool search --onlyvisible --class '[Mm]etabolic' 2>/dev/null | head -1 || true)"; fi
    if [ -n "$WID" ]; then xdotool windowactivate --sync "$WID"; xdotool getwindowname "$WID"; xprop -id "$WID" WM_CLASS _NET_WM_PID; return; fi
    sleep 1
  done
  cat /tmp/metabolic-v2-app.log; xwininfo -root -tree; echo "Process state:"; ps -p "$APP" -o pid,stat,comm; test ! -f "$ROOT/state.json" || cat "$ROOT/state.json"; test ! -f "$ROOT/check-outcome.json" || cat "$ROOT/check-outcome.json"; echo "No actual native window"; exit 1
}
close(){ xdotool windowclose "$WID"; for i in $(seq 1 15); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; APP=''; return; fi; sleep 1; done; echo "App failed normal close"; exit 1; }
launch "$EXE"
/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py seed
for i in $(seq 1 150); do
  if [ -f "$ROOT/state.json" ] && jq -e --arg r "$RELEASE" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json" >/dev/null; then break; fi
  if [ -f "$ROOT/check-outcome.json" ]; then cat "$ROOT/check-outcome.json"; echo; fi
  sleep 1
done
jq -e --arg r "$RELEASE" '.pending.id==$r and .pending.booted==false' "$ROOT/state.json"
test -f "$ROOT/objects/$MISSING"
printf '%s  %s\n' "$MISSING" "$ROOT/objects/$MISSING" | sha256sum -c -
printf '%s  %s\n' '22ea233e21bfa4e9a3925d20cf4a87b60d60dcbd81ffec58386dcb652563b37c' "$ROOT/slots/$RELEASE/.sur-manifest.json" | sha256sum -c -
close
# Native app only, no external access: separate network namespace; same
# runner UID and X11 socket. Never modifies the host runner network policy.
offline(){ sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,DBUS_SESSION_BUS_ADDRESS,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN unshare --net -- bash -c 'ip link set lo up; ip route; exec runuser -u "$1" -- "$2"' _ "$USER" "$EXE"; }
launch offline
/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py retain
for i in $(seq 1 60); do
 if jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json" >/dev/null; then break; fi
 sleep 1
done
jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json"
close
launch offline
/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py retain
jq -e --arg r "$RELEASE" '.current==$r and .pending==null' "$ROOT/state.json"
close
echo "PASS actual native Linux window, real signed live receipt plus missing object, offline first-render commit and repeat reopen. Cache seeded; not full cold-download proof. Actual native measurement preference restored twice offline."
