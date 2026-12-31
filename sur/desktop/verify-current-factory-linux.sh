#!/usr/bin/env bash
set -euo pipefail
: "${SCENARIO:?factory or committed}" "${NEW_APPIMAGE:?new exact held AppImage}" "${PRIOR_APPIMAGE:?published old AppImage}" "${CURRENT_MANIFEST:?exact current manifest}" "${HISTORY_FIXTURE:?verified history fixture directory}"
[[ "$SCENARIO" == factory || "$SCENARIO" == committed ]]
NEW="$(realpath "$NEW_APPIMAGE")"; OLD="$(realpath "$PRIOR_APPIMAGE")"; MANIFEST="$(realpath "$CURRENT_MANIFEST")"; HIST="$(realpath "$HISTORY_FIXTURE")"
OLD_SHA=f7ac43753f21b422ff42ea19e8d928bfc6eaec8835179f3110f409ac1e2bf49b
TARGET_ID=metabolic-8958004233172233-1000402
TARGET_SHA=c92a6f9f12b691af362cfa606c9a234837c83364a3ab54138500bb096c8c395f
NEW_SHA="$(sha256sum "$NEW" | cut -d' ' -f1)"; NEW_BYTES="$(stat -c %s "$NEW")"
printf '%s  %s\n' "$OLD_SHA" "$OLD"|sha256sum -c -; test "$(stat -c %s "$OLD")" = 90155512
printf '%s  %s\n' "$TARGET_SHA" "$MANIFEST"|sha256sum -c -
test "$(jq -r .releaseId "$MANIFEST")" = "$TARGET_ID"
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-linux-current-data" XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-linux-current-cache" XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-linux-current-config"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$XDG_DATA_HOME" && test ! -e "$XDG_CACHE_HOME" && test ! -e "$XDG_CONFIG_HOME"
INSTALL_PATH="$RUNNER_TEMP/metabolic-current-installed"
mkdir "$INSTALL_PATH"; EXE="$INSTALL_PATH/MeTABolic.AppImage"
cp "$OLD" "$EXE";chmod +x "$EXE"
openbox >/tmp/metabolic-current-linux-wm.log 2>&1 & WM=$!
APP=''
OFFLINE_BUS="$RUNNER_TEMP/metabolic-current-offline-bus"
OFFLINE_SCRIPT="$RUNNER_TEMP/metabolic-current-offline-launch.sh"
cleanup(){ if [ -n "$APP" ]; then kill "$APP" 2>/dev/null || true; fi; kill "$WM" 2>/dev/null || true; }
trap cleanup EXIT
cat > "$OFFLINE_SCRIPT" <<'OFFLINE_SCRIPT_BODY'
#!/usr/bin/env bash
set -euo pipefail
ip link set lo up
test -z "$(ip route)"
exec runuser -u "$1" -- dbus-run-session -- bash -c 'printf "%s\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; exec "$2"' _ "$3" "$2"
OFFLINE_SCRIPT_BODY
offline(){
 rm -f "$OFFLINE_BUS"
 sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN unshare --net -- bash "$OFFLINE_SCRIPT" "$USER" "$EXE" "$OFFLINE_BUS"
}
launch(){
 offline >/tmp/metabolic-current-linux-app.log 2>&1 & APP=$!
 for i in $(seq 1 100); do
  if ! kill -0 "$APP" 2>/dev/null; then cat /tmp/metabolic-current-linux-app.log; exit 1; fi
  WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null | head -1 || true)"
  if [ -n "$WID" ]; then xdotool windowactivate --sync "$WID";xprop -id "$WID" WM_CLASS _NET_WM_PID;return;fi
  sleep 1
 done
 cat /tmp/metabolic-current-linux-app.log; xwininfo -root -tree;echo 'No real AppImage window';exit 1
}
close_app(){ xdotool windowclose "$WID"; for i in $(seq 1 20); do if ! kill -0 "$APP" 2>/dev/null; then wait "$APP"; APP='';return;fi;sleep 1;done;cat /tmp/metabolic-current-linux-app.log;echo 'Normal close failed';exit 1; }
preference(){
 local pid
 pid="$(xprop -id "$WID" _NET_WM_PID | awk '{print $NF}')";test "$pid" -gt 1 && test -s "$OFFLINE_BUS"
 grep -E '(/tmp/\.mount_|/tmp/appimage_extracted_|/tmp/appimage_extracted)[^ ]*/usr/lib/.*libwebkit2gtk-4\.1' "/proc/$pid/maps" >/dev/null
 sudo nsenter -t "$pid" --net -- ip route | tee "$RUNNER_TEMP/metabolic-current-offline-route.txt"
 test ! -s "$RUNNER_TEMP/metabolic-current-offline-route.txt"
 sudo nsenter -t "$pid" --net -- runuser -u "$USER" -- env DBUS_SESSION_BUS_ADDRESS="$(cat "$OFFLINE_BUS")" XDG_DATA_HOME="$XDG_DATA_HOME" GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0 /usr/bin/python3 "$PWD/sur/desktop/verify-v2-linux-preference.py" "$1"
}
launch; preference seed
INSTALL="$(jq -r .install_id "$ROOT/state.json")";test -n "$INSTALL" && test "$INSTALL" != null
jq -e '.current==null and .floor==1000376' "$ROOT/state.json"
python3 - "$ROOT" <<'PY'
import sys,pathlib,hashlib,json
r=pathlib.Path(sys.argv[1]);f=[p for p in r.glob('factory-*') if p.is_dir()];assert len(f)==1
raw=(f[0]/'bundled-release.json').read_bytes();assert hashlib.sha256(raw).hexdigest()=='26ed9bd9551b7edda0e83e23be23021a0f04bea1d7677f9e2cbb75fd777cb610'
m=json.loads(raw);assert m['releaseId']=='metabolic-565bfc102809e99e-1000376'
for s in m['files']:
 b=(f[0]/s['path']).read_bytes();assert len(b)==s['sizeBytes'] and hashlib.sha256(b).hexdigest()==s['sha256']
assert b'name="metabolic-build" content="1dac8f72956843956ea64b76178ab972b80d4f36"' in (f[0]/'index.html').read_bytes()
print('PASS exact public former native factory actual bootstrap')
PY
close_app; launch; preference retain; close_app
printf '%s  %s\n' "$OLD_SHA" "$EXE"|sha256sum -c -
if [ "$SCENARIO" = committed ];then
 python3 - "$ROOT" "$HIST" <<'PY'
import sys,pathlib,json,hashlib,shutil
r,h=map(pathlib.Path,sys.argv[1:]);raw=(h/'manifest.json').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='988317af74ee59931f4b559c3aabb306847847397583caa050b32e1437bd3ac0'
m=json.loads(raw);assert m['releaseId']=='metabolic-2595e1d50cd4b9b9-1000379'
slot=r/'slots'/m['releaseId'];assert not slot.exists()
for f in m['files']:
 src=h/'objects'/f['sha256'];b=src.read_bytes();assert len(b)==f['sizeBytes'] and hashlib.sha256(b).hexdigest()==f['sha256']
 dest=slot/f['path'];dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dest)
(slot/'.sur-manifest.json').write_bytes(raw);(slot/'.complete').write_text('verified immutable historical fixture')
p=r/'state.json';s=json.loads(p.read_text());s.update(current=m['releaseId'],floor=m['buildNumber'],pending=None,etag=None)
tmp=p.with_suffix('.synthetic.tmp');tmp.write_text(json.dumps(s,separators=(',',':')));tmp.replace(p)
print('Only authentic historical slot seeded in disposable old-app proof, never target/cached objects or WebKit profile')
PY
 launch; preference retain
 jq -e --arg i "$INSTALL" '.current=="metabolic-2595e1d50cd4b9b9-1000379" and .floor==1000379 and .install_id==$i' "$ROOT/state.json"
 close_app
fi
cp "$NEW" "$EXE";chmod +x "$EXE"
printf '%s  %s\n' "$NEW_SHA" "$EXE"|sha256sum -c -;test "$(stat -c %s "$EXE")" = "$NEW_BYTES"
launch; preference retain
jq -e --arg id "$TARGET_ID" --arg i "$INSTALL" '.current==$id and .floor==1000402 and .pending==null and .install_id==$i' "$ROOT/state.json"
if [ "$SCENARIO" = committed ];then jq -e '.previous=="metabolic-2595e1d50cd4b9b9-1000379"' "$ROOT/state.json";fi
python3 - "$ROOT" "$MANIFEST" <<'PY'
import sys,pathlib,json,hashlib
r,p=map(pathlib.Path,sys.argv[1:]);raw=p.read_bytes();m=json.loads(raw);f=[x for x in r.glob('factory-*') if x.is_dir() and (x/'bundled-release.json').read_bytes()==raw];assert len(f)==1
for s in m['files']:
 b=(f[0]/s['path']).read_bytes();assert len(b)==s['sizeBytes'] and hashlib.sha256(b).hexdigest()==s['sha256']
assert b'name="metabolic-build" content="1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4"' in (f[0]/'index.html').read_bytes()
print('PASS exact newer authenticated native factory selected at first offline boot, all extracted file hashes and current login-fixed source')
PY
close_app; launch; preference retain
jq -e --arg id "$TARGET_ID" --arg i "$INSTALL" '.current==$id and .floor==1000402 and .pending==null and .install_id==$i' "$ROOT/state.json"
close_app;printf '%s  %s\n' "$NEW_SHA" "$EXE"|sha256sum -c -
echo "PASS actual published Linux predecessor same-path replacement ($SCENARIO), native WebKit measurement + installation identity retained; current signed factory first and second offline boot; previous healthy slot retained; exact AppImage SHA $NEW_SHA ($NEW_BYTES B)"
