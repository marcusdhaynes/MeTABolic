#!/usr/bin/env bash
set -euo pipefail
mode="$1"; candidate=$(realpath "$2"); fixture=$(realpath -m "$3"); scenario="${4:-update-live}"
sdk="${ANDROID_HOME:?}"; tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
echo "1f97c2736db1550224934721b44fc99a7f2acfcb316276d4593c697e19029801  $candidate" | sha256sum -c -
test "$(stat -c %s "$candidate")" = 5556988
for apk in "$candidate"; do
  "$tools/zipalign" -c -p 4 "$apk"
  info=$("$tools/apksigner" verify --verbose --print-certs "$apk")
  grep -qi "certificate SHA-256 digest: $expected" <<<"$info"
  grep -Fq 'Verified using v2 scheme (APK Signature Scheme v2): true' <<<"$info"
  grep -Fq 'Verified using v3 scheme (APK Signature Scheme v3): true' <<<"$info"
  "$tools/aapt" dump badging "$apk" | sed -n '1p' | grep -F "name='com.somniel.metabolic'"
done
code=$("$tools/aapt" dump badging "$candidate" | sed -n "1s/.*versionCode='\([^']*\)'.*/\1/p")
test "$code" = 200433
if [[ "$mode" == prepare ]]; then
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  mkdir -p "$tmp/classes" "$tmp/dex"
  cat >"$tmp/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.somniel.metabolic.oauthfixture">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
  <application android:label="Synthetic MeTABolic OAuth Fixture"/>
  <instrumentation android:name=".Acceptance" android:targetPackage="com.somniel.metabolic" android:functionalTest="true"/>
  <instrumentation android:name=".MigrationAcceptance" android:targetPackage="com.somniel.metabolic" android:functionalTest="true"/>
  <instrumentation android:name=".LiveAcceptance" android:targetPackage="com.somniel.metabolic" android:functionalTest="true"/>
</manifest>
XML
  jar="$sdk/platforms/android-36/android.jar"
  javac -source 17 -target 17 -classpath "$jar" -d "$tmp/classes" sur/tests/native-oauth-acceptance/{Acceptance,MigrationAcceptance,LiveAcceptance,NetworkReadiness}.java
  jar cf "$tmp/classes.jar" -C "$tmp/classes" .
  "$tools/d8" --min-api 26 --lib "$jar" --output "$tmp/dex" "$tmp/classes.jar"
  "$tools/aapt2" link -o "$tmp/fixture.apk" --manifest "$tmp/AndroidManifest.xml" -I "$jar"
  (cd "$tmp/dex" && zip -q "$tmp/fixture.apk" classes.dex)
  "$tools/zipalign" -f -p 4 "$tmp/fixture.apk" "$tmp/aligned.apk"
  "$tools/apksigner" sign --ks "$SUR_KEYSTORE" --ks-key-alias "$SUR_KEY_ALIAS" --ks-pass env:SUR_STORE_PASSWORD --key-pass env:SUR_KEY_PASSWORD --v2-signing-enabled true --v3-signing-enabled true --out "$fixture" "$tmp/aligned.apk"
  "$tools/apksigner" verify --print-certs "$fixture" | grep -qi "$expected"
else
  test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1 || test "$(adb shell getprop ro.boot.qemu | tr -d '\r')" = 1
  test -n "${SUR_EXPECTED_RELEASE_ID:?}" && test -n "${SUR_EXPECTED_MANIFEST_SHA256:?}"
  api=$(adb shell getprop ro.build.version.sdk | tr -d '\r'); ev="$RUNNER_TEMP/oauth-signed-proof/api-$api-$scenario"; mkdir -p "$ev"
  trap 'rc=$?; if [ "$rc" -ne 0 ]; then adb logcat -d -b crash > "$ev/crash.txt" 2>&1 || true; adb logcat -d -b main -b system -s AndroidRuntime chromium ActivityManager ActivityTaskManager libc DEBUG > "$ev/runtime.txt" 2>&1 || true; adb logcat -d -b events -s am_proc_died am_kill am_crash am_anr am_proc_start > "$ev/process-events.txt" 2>&1 || true; adb shell dumpsys activity exit-info com.somniel.metabolic > "$ev/exit-info.txt" 2>&1 || true; adb shell screencap -p /sdcard/native-oauth-failure.png && adb pull /sdcard/native-oauth-failure.png "$ev/" || true; fi; adb shell dumpsys battery reset || true' EXIT
  curl --fail --silent --show-error --max-time 20 'https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json' -o "$ev/live-manifest.json"
  echo "$SUR_EXPECTED_MANIFEST_SHA256  $ev/live-manifest.json" | sha256sum -c -
  jq -e --arg rid "$SUR_EXPECTED_RELEASE_ID" '.appId=="metabolic" and .channel=="stable" and .signature.keyId=="metabolic-sur-2026-1" and .releaseId==$rid' "$ev/live-manifest.json"
  pkg=com.somniel.metabolic
  # Establish the real supported update conditions on the disposable AVD only.
  adb shell cmd connectivity airplane-mode disable || true
  adb shell svc data disable || true
  adb shell svc wifi enable
  wifi_id=""
  for i in $(seq 1 30); do
    status=$(adb shell cmd wifi status | tr -d '\r')
    ssid=$(sed -nE 's/.*Wifi is connected to "?([^",]+)"?.*/\1/p; s/.*SSID: "?([^",]+)"?, BSSID:.*/\1/p' <<<"$status" | sed -E 's/^[[:space:]]+|[[:space:]]+$//g' | sort -u)
    if [ -n "$ssid" ] && [[ "$ssid" != *$'\n'* ]]; then
      saved=$(adb shell cmd netpolicy list wifi-networks | tr -d '\r')
      wifi_id=$(awk -F ';' -v ssid="$ssid" '$1==ssid&&($2=="none"||$2=="true"||$2=="false"){print $1}' <<<"$saved" | sort -u)
      if [ -n "$wifi_id" ]; then break; fi
    fi
    sleep 2
  done
  test -n "$wifi_id" && [[ "$wifi_id" =~ ^[A-Za-z0-9._-]+$ ]]
  adb shell cmd netpolicy set metered-network "$wifi_id" false || true
  adb shell cmd netpolicy list wifi-networks | tr -d '\r' | tee "$ev/unmetered.txt" | grep -Fx "$wifi_id;false"
  # Match prior qualified API36 disposable battery transition, then verify app-context state.
  adb shell dumpsys battery unplug
  adb shell dumpsys battery set status 3
  sleep 2
  adb shell dumpsys battery set ac 1
  adb shell dumpsys battery set status 2
  adb shell dumpsys battery > "$ev/battery.txt"
  grep -F 'AC powered: true' "$ev/battery.txt"
  # A saved connected Wi-Fi profile can exist before ConnectivityService selects it.
  for i in $(seq 1 60); do
    adb shell dumpsys connectivity > "$ev/online-connectivity.txt"
    if grep -Eq 'Active default network: [0-9]+' "$ev/online-connectivity.txt"; then break; fi
    sleep 2
  done
  grep -E 'Active default network: [0-9]+' "$ev/online-connectivity.txt"
  # API36 Google services/launcher boot ANRs and CPU pressure previously delayed callbacks.
  # Let the disposable OS finish startup; no app data or health gate changes.
  sleep 60
  adb shell dumpsys cpuinfo > "$ev/postboot-cpu.txt"
  adb shell dumpsys connectivity > "$ev/online-connectivity-settled.txt"
  grep -E 'Active default network: [0-9]+' "$ev/online-connectivity-settled.txt"
  # The exact official .433 APK is installed ONCE. Only the app content updater changes thereafter.
  adb install "$candidate"; adb install "$fixture"
  first=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r'); test -n "$first"
  last_update=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*lastUpdateTime=//p' | head -1 | tr -d '\r'); test -n "$last_update"
  apk_path=$(adb shell pm path "$pkg" | tr -d '\r' | sed -n 's/^package://p' | head -1)
  test -n "$apk_path"
  expected_apk="1f97c2736db1550224934721b44fc99a7f2acfcb316276d4593c697e19029801"
  check_install(){
    test "$first" = "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r')"
    test "$last_update" = "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*lastUpdateTime=//p' | head -1 | tr -d '\r')"
    test "$apk_path" = "$(adb shell pm path "$pkg" | tr -d '\r' | sed -n 's/^package://p' | head -1)"
    test "$expected_apk" = "$(adb shell sha256sum "$apk_path" | awk '{print $1}' | tr -d '\r')"
    adb shell dumpsys package "$pkg" | grep -F 'versionCode=200433'
    echo "PASS unchanged official APK SHA, firstInstallTime and lastUpdateTime"
  }
  check_install
  if [[ "$scenario" == factory-live ]]; then
    # Separate fresh factory acceptance: prove online flags and actual system-browser
    # launch while the immutable factory WebView is still active.
    timeout 320 adb shell am instrument -w -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" -e expectedRelease metabolic-d8e0db8ccf7157a3 com.somniel.metabolic.oauthfixture/.LiveAcceptance | tee "$ev/factory-live.txt"
    grep -q 'PASS LIVE public discovery' "$ev/factory-live.txt"
    check_install
    adb shell am force-stop "$pkg"
    # The first online launch can legitimately stage the signed update. Test factory
    # synthetic sign-in on a new disposable empty profile, never on any user device.
    adb shell cmd connectivity airplane-mode enable || true
    adb shell settings put global airplane_mode_on 1 || true
    adb shell svc wifi disable || true; adb shell svc data disable || true
    for i in $(seq 1 30); do
      adb shell dumpsys connectivity > "$ev/connectivity.txt"
      if grep -F 'Active default network: none' "$ev/connectivity.txt"; then break; fi
      sleep 1
    done
    grep -F 'Active default network: none' "$ev/connectivity.txt"
    adb uninstall "$pkg"
    adb install "$candidate"
    adb shell dumpsys package "$pkg" | grep -F 'versionCode=200433'
    timeout 320 adb shell am instrument -w -e expectedRelease metabolic-d8e0db8ccf7157a3 -e factoryOnly true com.somniel.metabolic.oauthfixture/.Acceptance | tee "$ev/factory-synthetic.txt"
    adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true
    grep -q 'PASS actual native account modal' "$ev/factory-synthetic.txt"
    adb shell dumpsys connectivity | grep -F 'Active default network: none'
    echo "PASS exact official .433 independent fresh factory actual public provider launch and offline synthetic callback API$api"
    exit 0
  fi
  test "$scenario" = update-live
  instrument() {
    local phase=$1
    timeout 420 adb shell am instrument -w -e mode "$phase" -e expectedFactory metabolic-d8e0db8ccf7157a3 -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" com.somniel.metabolic.oauthfixture/.MigrationAcceptance | tee "$ev/$phase.txt"
    grep -q "PASS MIGRATION $phase" "$ev/$phase.txt"
    adb shell am force-stop "$pkg"
    for i in $(seq 1 12); do if ! adb shell pidof "$pkg" | grep -q "[0-9]"; then break; fi; sleep 1; done
    sleep 1
  }
  instrument seed
  # Actual official .433 factory launches the staged signed bundle via unchanged strict health gate.
  sleep 5
  adb shell am start -W -n "$pkg/com.somniel.sur.metabolic.MainActivity" | tee "$ev/old-normal-launch.txt"
  grep -F 'Status: ok' "$ev/old-normal-launch.txt"
  sleep 20
  adb shell pidof "$pkg" | tee "$ev/old-normal-pid.txt" | grep -E '[0-9]+'
  adb shell dumpsys activity activities > "$ev/old-normal-activities.txt"
  grep -E '(mResumedActivity|topResumedActivity).*com\.somniel\.metabolic' "$ev/old-normal-activities.txt"
  adb shell screencap -p /sdcard/native-oauth-old-normal.png && adb pull /sdcard/native-oauth-old-normal.png "$ev/" || true
  adb shell am force-stop "$pkg"
  for i in $(seq 1 15); do if ! adb shell pidof "$pkg" | grep -q '[0-9]'; then break; fi; sleep 1; done
  sleep 4
  # Require actual committed genuine signed slot; no direct prefs/slot writes or reinstall.
  instrument reopened
  check_install
  adb shell am force-stop "$pkg"
  for i in $(seq 1 15); do if ! adb shell pidof "$pkg" | grep -q '[0-9]'; then break; fi; sleep 1; done
  # Actual ordinary user cold launch before instrumentation starts another process.
  # Never clear WebView cache or app data to make a test pass.
  sleep 6
  adb shell am start -W -n "$pkg/com.somniel.sur.metabolic.MainActivity" | tee "$ev/normal-launch.txt"
  grep -F 'Status: ok' "$ev/normal-launch.txt"
  sleep 14
  adb shell pidof "$pkg" | tee "$ev/normal-pid.txt" | grep -E '[0-9]+'
  adb shell dumpsys activity activities > "$ev/normal-activities.txt"
  grep -E '(mResumedActivity|topResumedActivity).*com\.somniel\.metabolic' "$ev/normal-activities.txt"
  adb shell screencap -p /sdcard/native-oauth-normal.png && adb pull /sdcard/native-oauth-normal.png "$ev/" || true
  adb shell am force-stop "$pkg"
  for i in $(seq 1 15); do if ! adb shell pidof "$pkg" | grep -q '[0-9]'; then break; fi; sleep 1; done
  sleep 5
  instrument upgrade
  adb logcat -c || true
  timeout 300 adb shell am instrument -w -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" com.somniel.metabolic.oauthfixture/.LiveAcceptance | tee "$ev/live.txt"
  grep -q 'PASS LIVE public discovery' "$ev/live.txt"
  adb shell am force-stop "$pkg"
  # Now disconnect every route before exchanging only synthetic authorization codes.
  adb shell cmd connectivity airplane-mode enable || true
  adb shell settings put global airplane_mode_on 1 || true
  adb shell svc wifi disable || true; adb shell svc data disable || true
  for i in $(seq 1 30); do
    adb shell dumpsys connectivity > "$ev/connectivity.txt"
    if grep -F 'Active default network: none' "$ev/connectivity.txt"; then break; fi
    sleep 1
  done
  grep -F 'Active default network: none' "$ev/connectivity.txt"
  timeout 300 adb shell am instrument -w -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" com.somniel.metabolic.oauthfixture/.Acceptance | tee "$ev/synthetic.txt"
  adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true
  grep -q 'PASS actual native account modal' "$ev/synthetic.txt"
  adb shell dumpsys connectivity | grep -F 'Active default network: none'
  test "$first" = "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r')"
  check_install
  echo "PASS exact official .433 factory -> genuine signed content with NO APK reinstall, diary/preferences/cache/IDB, actual public discovery and synthetic OAuth banner fix on API$api"
fi
