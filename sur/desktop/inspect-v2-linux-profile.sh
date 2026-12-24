#!/usr/bin/env bash
set -euo pipefail
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-profile-proof-data"
export XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-profile-proof-cache"
export XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-profile-proof-config"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
openbox >/tmp/metabolic-profile-wm.log 2>&1 & WM=$!
EXE="$(realpath exact/MeTABolic-linux-x64-unsigned-portable)"
"$EXE" >/tmp/metabolic-profile-app.log 2>&1 & APP=$!
cleanup(){ kill "$APP" "$WM" 2>/dev/null || true; }
trap cleanup EXIT
for i in $(seq 1 60); do
 WID="$(xdotool search --onlyvisible --pid "$APP" 2>/dev/null|head -1||true)"
 if [ -n "$WID" ]; then xdotool windowactivate --sync "$WID"; break; fi
 sleep 1
done
test -n "$WID"
sleep 6
/usr/bin/python3 - <<'PY'
import pyatspi
d=pyatspi.Registry.getDesktop(0)
max_nodes=400
n=0
def walk(a,depth=0):
 global n
 if n>=max_nodes or depth>15:return
 n+=1
 try:
  name=a.name or ''; role=a.getRoleName()
  if name or role in ('push button','toggle button','combo box','check box','document web'):
   print(' '*depth+role+': '+name[:100])
  for c in a:walk(c,depth+1)
 except Exception as e:print('accessible error',type(e).__name__)
walk(d)
print('accessibility nodes examined',n)
PY
echo 'Synthetic isolated WebKit local data file inventory (names and lengths only):'
find "$XDG_DATA_HOME" "$XDG_CACHE_HOME" "$XDG_CONFIG_HOME" -type f -printf '%p %s\n' 2>/dev/null | grep -E 'localstorage|IndexedDB|Storage|webview|WebKit' | head -30 || true
xdotool windowclose "$WID"
wait "$APP"
