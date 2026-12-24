#!/usr/bin/env bash
set -euo pipefail
test -f "$APPIMAGE_PATH"
test "$(find "$(dirname "$APPIMAGE_PATH")" -maxdepth 1 -type f | wc -l)" -eq 1
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-appimage-offline-data"
export XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-appimage-offline-config"
export XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-appimage-offline-cache"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
# Use direct FUSE mode where host exposes it; official AppImage automatic
# extract-and-run fallback otherwise, still launched from one original file.
echo "AppImage run mode: ${APPIMAGE_EXTRACT_AND_RUN:-FUSE}"
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$ROOT"
openbox >/tmp/metabolic-appimage-wm.log 2>&1 & WM=$!
sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,DBUS_SESSION_BUS_ADDRESS,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN unshare --net -- bash -c 'ip link set lo up; echo "App-only offline network routes:"; ip route; exec runuser -u "$1" -- "$2"' _ "$USER" "$APPIMAGE_PATH" >/tmp/metabolic-appimage-offline.log 2>&1 & APP=$!
cleanup(){ kill "$APP" "$WM" 2>/dev/null || true; cat /tmp/metabolic-appimage-offline.log; }
trap cleanup EXIT
WID=''
for i in $(seq 1 100); do
 WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null|head -1||true)"
 if [ -n "$WID" ]; then xdotool windowactivate --sync "$WID"; break; fi
 sleep 1
done
test -n "$WID"
xdotool getwindowname "$WID"; xprop -id "$WID" WM_CLASS _NET_WM_PID
/usr/bin/python3 - <<'PY'
import time,pyatspi
def names(a,out):
 try:
  if a.name:out.add((a.getRoleName(),a.name))
  for c in a:names(c,out)
 except Exception:pass
for i in range(45):
 results=set();names(pyatspi.Registry.getDesktop(0),results)
 texts={n for k,n in results}
 if any(k=='document web' and 'MeTABolic' in n for k,n in results) and {'Home','Meals','Workouts','Open profile and preferences','Choose tracker shape'} <= texts and any('mL WATER' in n for n in texts):
  print('PASS actual native rendered bundled offline dashboard, profile, meals, workouts and water controls')
  break
 time.sleep(1)
else:
 print('Observed synthetic accessibility labels:',sorted(results)[:90])
 raise RuntimeError('Full offline actual UI not confirmed')
PY
NATIVE_PID="$(xprop -id "$WID" _NET_WM_PID | awk '{print $NF}')"
test "$NATIVE_PID" -gt 1
echo 'Actual native process loaded WebKit/GTK mappings:'
grep -E 'libwebkit2gtk-4\.1|libjavascriptcoregtk-4\.1|libgtk-3\.so' "/proc/$NATIVE_PID/maps" | awk '{print $NF}' | sort -u
grep -E '(/tmp/\.mount_|/tmp/appimage_extracted_|/tmp/appimage_extracted)[^ ]*/usr/lib/.*libwebkit2gtk-4\.1' "/proc/$NATIVE_PID/maps" >/dev/null
jq -e '.current==null and .pending==null' "$ROOT/state.json"
test -n "$(find "$ROOT" -path '*/factory-*/index.html' -type f -print -quit)"
xdotool windowclose "$WID"
for i in $(seq 1 20); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; echo 'PASS standalone AppImage fresh factory offline clean exit'; exit 0; fi; sleep 1; done
echo 'AppImage did not exit cleanly'; exit 1
