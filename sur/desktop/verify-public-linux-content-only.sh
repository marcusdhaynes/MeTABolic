#!/usr/bin/env bash
set -euo pipefail
EXE="$(realpath public-native/MeTABolic-linux-x86_64-unsigned.AppImage)"
SHA=273dd7247e6415bf6dfedef4105c8c81fdb87e8db60d3b06788df9307b39cd8e; SIZE=90163704
echo "$SHA  $EXE"|sha256sum -c -;test "$(stat -c %s "$EXE")" = "$SIZE"
E=sur/PUBLIC-CONTENT-ONLY-PIN.json;TARGET="$(jq -r .releaseId "$E")";INDEX="$(jq -r .indexSha256 "$E")"
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-public-linux-data" XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-public-linux-cache" XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-public-linux-config"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop";test ! -e "$XDG_DATA_HOME" && test ! -e "$XDG_CACHE_HOME" && test ! -e "$XDG_CONFIG_HOME"
openbox >/tmp/metabolic-public-linux-wm.log 2>&1 & WM=$!
APP='';OFFLINE_BUS="$RUNNER_TEMP/metabolic-public-offline-bus";OFFLINE_SCRIPT="$RUNNER_TEMP/metabolic-public-offline-launch.sh"
cleanup(){ if [ -n "$APP" ];then kill "$APP" 2>/dev/null||true;fi;kill "$WM" 2>/dev/null||true; }
trap cleanup EXIT
for _ in $(seq 1 30);do if xprop -root _NET_SUPPORTED|grep -q _NET_ACTIVE_WINDOW;then break;fi;sleep 1;done
xprop -root _NET_SUPPORTED|grep -q _NET_ACTIVE_WINDOW
cat > "$OFFLINE_SCRIPT" <<'OUT'
#!/usr/bin/env bash
set -euo pipefail
ip link set lo up;test -z "$(ip route)"
exec runuser -u "$1" -- dbus-run-session -- bash -c 'printf "%s\n" "$DBUS_SESSION_BUS_ADDRESS" > "$1"; exec "$2"' _ "$3" "$2"
OUT
offline(){ rm -f "$OFFLINE_BUS";sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN unshare --net -- bash "$OFFLINE_SCRIPT" "$USER" "$EXE" "$OFFLINE_BUS"; }
launch(){ "$@" >/tmp/metabolic-public-linux-app.log 2>&1 & APP=$!
 for _ in $(seq 1 100);do
  if ! kill -0 "$APP" 2>/dev/null;then cat /tmp/metabolic-public-linux-app.log;exit 1;fi
  WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null|head -1||true)"
  if [ -n "$WID" ];then xdotool windowactivate --sync "$WID";xprop -id "$WID" WM_CLASS _NET_WM_PID;return;fi
  sleep 1
 done
 cat /tmp/metabolic-public-linux-app.log;xwininfo -root -tree;exit 1
}
close_app(){ xdotool windowclose "$WID";for _ in $(seq 1 20);do if ! kill -0 "$APP" 2>/dev/null;then wait "$APP";APP='';echo "$SHA  $EXE"|sha256sum -c -;return;fi;sleep 1;done;cat /tmp/metabolic-public-linux-app.log;echo 'Normal close failed';exit 1; }
offline_preference(){
 local pid;pid="$(xprop -id "$WID" _NET_WM_PID|awk '{print $NF}')";test "$pid" -gt 1 && test -s "$OFFLINE_BUS"
 grep -E '(/tmp/\.mount_|/tmp/appimage_extracted_|/tmp/appimage_extracted)[^ ]*/usr/lib/.*libwebkit2gtk-4\.1' "/proc/$pid/maps" >/dev/null
 sudo nsenter -t "$pid" --net -- ip route|tee "$RUNNER_TEMP/metabolic-public-offline-route.txt";test ! -s "$RUNNER_TEMP/metabolic-public-offline-route.txt"
 sudo nsenter -t "$pid" --net -- runuser -u "$USER" -- env DBUS_SESSION_BUS_ADDRESS="$(cat "$OFFLINE_BUS")" XDG_DATA_HOME="$XDG_DATA_HOME" GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0 /usr/bin/python3 "$PWD/sur/desktop/verify-v2-linux-preference.py" "$1"
}
launch offline;offline_preference seed
INSTALL="$(jq -r .install_id "$ROOT/state.json")";test -n "$INSTALL" && test "$INSTALL" != null
jq -e '.current==null and .pending==null and .floor==1000402' "$ROOT/state.json"
python3 - "$ROOT" <<'PY'
import pathlib,sys,hashlib
r=pathlib.Path(sys.argv[1]);x=[p for p in r.glob('factory-*') if p.is_dir()];assert len(x)==1
assert hashlib.sha256((x[0]/'bundled-release.json').read_bytes()).hexdigest()=='c92a6f9f12b691af362cfa606c9a234837c83364a3ab54138500bb096c8c395f'
assert b'name="metabolic-build" content="1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4"' in (x[0]/'index.html').read_bytes()
PY
test ! -e "$ROOT/objects/$INDEX";close_app;launch offline;offline_preference retain;close_app
# Native app only starts normally; no manual updater invocation or state override.
launch "$EXE";/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py retain
for _ in $(seq 1 300);do
 if jq -e --arg id "$TARGET" '.pending.id==$id and .pending.booted==false' "$ROOT/state.json" >/dev/null;then break;fi
 sleep 1
done
jq -e --arg id "$TARGET" --arg i "$INSTALL" '.pending.id==$id and .pending.booted==false and .current==null and .install_id==$i' "$ROOT/state.json"
python3 - "$ROOT" "$E" <<'PY'
import pathlib,json,hashlib,sys
root=pathlib.Path(sys.argv[1]);p=json.load(open(sys.argv[2]));slot=root/'slots'/p['releaseId'];raw=(slot/'.sur-manifest.json').read_bytes();assert hashlib.sha256(raw).hexdigest()==p['manifestSha256'] and (slot/'.complete').is_file()
m=json.loads(raw);assert m['releaseId']==p['releaseId']
for x in m['files']:
 b=(slot/x['path']).read_bytes();assert len(b)==x['sizeBytes'] and hashlib.sha256(b).hexdigest()==x['sha256']
assert b'name="metabolic-build" content="'+p['sourceSha'].encode()+b'"' in (slot/'index.html').read_bytes()
assert hashlib.sha256((root/'objects'/p['indexSha256']).read_bytes()).hexdigest()==p['indexSha256']
print('PASS actual unchanged public Linux automatic native staged genuine missing signed content, exact target and all staged object hashes')
PY
close_app;launch offline;offline_preference retain
for _ in $(seq 1 60);do if jq -e --arg id "$TARGET" --arg i "$INSTALL" '.current==$id and .pending==null and .install_id==$i' "$ROOT/state.json" >/dev/null;then break;fi;sleep 1;done
jq -e --arg id "$TARGET" --arg i "$INSTALL" '.current==$id and .pending==null and .install_id==$i' "$ROOT/state.json"
offline_preference panel
close_app;launch offline;offline_preference retain
jq -e --arg id "$TARGET" --arg i "$INSTALL" '.current==$id and .pending==null and .install_id==$i' "$ROOT/state.json"
close_app;launch "$EXE";/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py retain
/usr/bin/python3 sur/desktop/verify-v2-linux-preference.py panel-online
close_app
echo "PASS exact unchanged public Linux AppImage $SHA automatic signed content-only $TARGET, health committed and twice offline reopened, native UI preference and installation identity unchanged; no new native package"
