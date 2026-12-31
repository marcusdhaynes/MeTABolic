#!/usr/bin/env bash
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
: "${RUNNER_TEMP:?}" "${CONFIRMED_CONTENT_SOURCE:?}" "${CONFIRMED_MANIFEST_SHA:?}"
OLD="$PWD/held/previous/MeTABolic.AppImage"; NEW="$PWD/held/new/MeTABolic-linux-x86_64-unsigned.AppImage"; M="$PWD/held/new/bundled-release.json"
old_source=1d7a31f7dc9d2e6dbcffde1f73e4da419c5249b4
echo "273dd7247e6415bf6dfedef4105c8c81fdb87e8db60d3b06788df9307b39cd8e  $OLD"|sha256sum -c -
test "$(stat -c %s "$OLD")" = 90163704
echo "$CONFIRMED_MANIFEST_SHA  $M"|sha256sum -c -
new_sha=$(sha256sum "$NEW"|cut -d' ' -f1); target_id=$(jq -r .releaseId "$M");target_build=$(jq -r .buildNumber "$M")
export XDG_DATA_HOME="$RUNNER_TEMP/metabolic-actual-desktop-data" XDG_CACHE_HOME="$RUNNER_TEMP/metabolic-actual-desktop-cache" XDG_CONFIG_HOME="$RUNNER_TEMP/metabolic-actual-desktop-config"
export METABOLIC_DISPOSABLE_WEBKIT_PROBE="$RUNNER_TEMP/metabolic-actual-probe"
mkdir -m 700 "$METABOLIC_DISPOSABLE_WEBKIT_PROBE"
export PROBE_SHARED_LIBRARY="$PWD/held/new/webkit-eval-probe.so"
export WEBKIT_DISABLE_DMABUF_RENDERER=1 LIBGL_ALWAYS_SOFTWARE=1 GDK_BACKEND=x11 GTK_ACCESSIBILITY=1 NO_AT_BRIDGE=0 APPIMAGE_EXTRACT_AND_RUN=1
ROOT="$XDG_DATA_HOME/com.somniel.metabolic/sur-v2-desktop"
test ! -e "$XDG_DATA_HOME";test ! -e "$XDG_CACHE_HOME";test ! -e "$XDG_CONFIG_HOME"
mkdir "$RUNNER_TEMP/metabolic-oauth-installed"
EXE="$RUNNER_TEMP/metabolic-oauth-installed/MeTABolic.AppImage"
cp "$OLD" "$EXE";chmod +x "$EXE"
openbox >/tmp/metabolic-oauth-window-manager.log 2>&1 & WM=$!;APP=''
cleanup(){ if [ -n "$APP" ];then kill "$APP" 2>/dev/null||true;fi;kill "$WM" 2>/dev/null||true; }
trap cleanup EXIT
OFFLINE_SCRIPT="$RUNNER_TEMP/metabolic-oauth-offline.sh"
cat > "$OFFLINE_SCRIPT" <<'SCRIPT'
#!/usr/bin/env bash
set -euo pipefail
ip link set lo up
test -z "$(ip route)"
exec runuser -u "$1" -- dbus-run-session -- env LD_PRELOAD="$PROBE_SHARED_LIBRARY" "$2"
SCRIPT
launch(){
 local mode=$1
 rm -f "$METABOLIC_DISPOSABLE_WEBKIT_PROBE/command.js" "$METABOLIC_DISPOSABLE_WEBKIT_PROBE/result.json"
 if [ "$mode" = offline ];then
 sudo --preserve-env=DISPLAY,XAUTHORITY,XDG_DATA_HOME,XDG_CACHE_HOME,XDG_CONFIG_HOME,WEBKIT_DISABLE_DMABUF_RENDERER,LIBGL_ALWAYS_SOFTWARE,GDK_BACKEND,GTK_ACCESSIBILITY,NO_AT_BRIDGE,APPIMAGE_EXTRACT_AND_RUN,PROBE_SHARED_LIBRARY,METABOLIC_DISPOSABLE_WEBKIT_PROBE unshare --net -- bash "$OFFLINE_SCRIPT" "$USER" "$EXE" >/tmp/metabolic-oauth-linux-app.log 2>&1 & APP=$!
 else
 env LD_PRELOAD="$PROBE_SHARED_LIBRARY" "$EXE" >/tmp/metabolic-oauth-linux-app.log 2>&1 & APP=$!
 fi
 for i in $(seq 1 90);do
  if ! kill -0 "$APP" 2>/dev/null;then cat /tmp/metabolic-oauth-linux-app.log;exit 1;fi
  WID="$(xdotool search --onlyvisible --name '[Mm][Ee][Tt][Aa][Bb][Oo][Ll][Ii][Cc]' 2>/dev/null|head -1||true)"
  [ -n "$WID" ]&&{ xdotool windowactivate --sync "$WID";PID="$(xprop -id "$WID" _NET_WM_PID|awk '{print $NF}')";break;}
  sleep 1
 done
 test -n "$WID";test "$PID" -gt 1
 grep -E '(/tmp/\.mount_|/tmp/appimage_extracted_|/tmp/appimage_extracted)[^ ]*/usr/lib/.*libwebkit2gtk-4\.1' "/proc/$PID/maps" >/dev/null
 if [ "$mode" = offline ];then test -z "$(sudo nsenter -t "$PID" --net -- ip route)";fi
}
close_app(){ xdotool windowclose "$WID";for i in $(seq 1 25);do if ! kill -0 "$APP" 2>/dev/null;then wait "$APP";APP='';return;fi;sleep 1;done;echo 'Actual normal close failed';exit 1;}
launch offline;node sur/desktop/qualification/verify-desktop-profile.mjs seed "$old_source"
install_id=$(jq -er .install_id "$ROOT/state.json");jq -e '.floor==1000402' "$ROOT/state.json"
close_app;launch offline;node sur/desktop/qualification/verify-desktop-profile.mjs retain "$old_source";close_app
cp "$NEW" "$EXE";chmod +x "$EXE";echo "$new_sha  $EXE"|sha256sum -c -
launch offline;node sur/desktop/qualification/verify-desktop-profile.mjs retain "$CONFIRMED_CONTENT_SOURCE"
jq -e --arg id "$target_id" --arg i "$install_id" --argjson b "$target_build" '.current==$id and .floor==$b and .pending==null and .install_id==$i' "$ROOT/state.json"
close_app;launch offline;node sur/desktop/qualification/verify-desktop-profile.mjs retain "$CONFIRMED_CONTENT_SOURCE";close_app
# Use the registered disposable HTTPS handler; xdg-open remains actual native
# start invocation and the fixture starts real Chromium.
export SYNTHETIC_BROWSER_LAUNCH_CAPTURE="$RUNNER_TEMP/metabolic-oauth-launches.txt"
handler="$RUNNER_TEMP/metabolic-oauth-system-browser"
fixture="$PWD/sur/desktop/qualification/system-browser-fixture.mjs"
printf '#!/usr/bin/env bash\nset -euo pipefail\nexec %q %q "$@"\n' "$(command -v node)" "$fixture" > "$handler";chmod +x "$handler"
mkdir -p "$XDG_DATA_HOME/applications"
cat > "$XDG_DATA_HOME/applications/metabolic-disposable-browser.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=MeTABolic disposable OAuth browser qualification
Exec=$handler %u
NoDisplay=true
MimeType=x-scheme-handler/https;
DESKTOP
update-desktop-database "$XDG_DATA_HOME/applications"
xdg-mime default metabolic-disposable-browser.desktop x-scheme-handler/https
test "$(xdg-mime query default x-scheme-handler/https)" = metabolic-disposable-browser.desktop
export BROWSER="$handler"
launch online;node sur/desktop/qualification/verify-desktop-profile.mjs retain "$CONFIRMED_CONTENT_SOURCE"
node sur/desktop/qualification/verify-desktop-oauth-runtime.mjs
close_app;launch offline;node sur/desktop/qualification/verify-desktop-profile.mjs guest "$CONFIRMED_CONTENT_SOURCE";close_app;echo "$new_sha  $EXE"|sha256sum -c -
echo 'PASS exact actual Linux AppImage same-path predecessor migration, two signed offline reopens, real WebKitGTK IPC/OS OAuth/runtime, profile and installation identity retained.'
