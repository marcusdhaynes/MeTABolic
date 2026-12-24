#!/usr/bin/env bash
set -euo pipefail
mode="$1"; candidate=$(realpath "$2"); prior=$(realpath "$3"); fixture=$(realpath -m "$4"); scenario="${5:-migration}"
sdk="${ANDROID_HOME:?}"; tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
echo "1f97c2736db1550224934721b44fc99a7f2acfcb316276d4593c697e19029801  $candidate" | sha256sum -c -
test "$(stat -c %s "$candidate")" = 5556988
echo "2eecb1d3fb187c1ac13ac94564ee63a6f5415829c6c0b1c7a300cf3ba04e0209  $prior" | sha256sum -c -
for apk in "$candidate" "$prior"; do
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
  if [ "$scenario" = fresh-live ]; then
    adb install "$candidate"
    adb install "$fixture"
    adb logcat -c || true
    timeout 260 adb shell am instrument -w -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" com.somniel.metabolic.oauthfixture/.LiveAcceptance | tee "$ev/live.txt"
    grep -q 'PASS LIVE public discovery' "$ev/live.txt"
    adb shell am force-stop "$pkg"
    for i in $(seq 1 15); do if ! adb shell pidof "$pkg" | grep -q '[0-9]'; then break; fi; sleep 1; done
    adb shell cmd connectivity airplane-mode enable || true
    adb shell settings put global airplane_mode_on 1 || true
    adb shell svc wifi disable || true; adb shell svc data disable || true
    for i in $(seq 1 30); do
      adb shell dumpsys connectivity > "$ev/connectivity.txt"
      if grep -F 'Active default network: none' "$ev/connectivity.txt"; then break; fi
      sleep 1
    done
    grep -F 'Active default network: none' "$ev/connectivity.txt"
    timeout 220 adb shell am instrument -w com.somniel.metabolic.oauthfixture/.Acceptance | tee "$ev/synthetic.txt"
    adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true
    grep -q 'PASS actual native account modal' "$ev/synthetic.txt"
    adb shell dumpsys connectivity | grep -F 'Active default network: none'
    echo "PASS fresh-live exact held .433 actual public discovery and synthetic OAuth on API$api (NOT migration proof)"
    exit 0
  fi
  test "$scenario" = migration
  adb install "$prior"; adb install "$fixture"
  first=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r'); test -n "$first"
  instrument() {
    local phase=$1
    timeout 340 adb shell am instrument -w -e mode "$phase" -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" com.somniel.metabolic.oauthfixture/.MigrationAcceptance | tee "$ev/$phase.txt"
    grep -q "PASS MIGRATION $phase" "$ev/$phase.txt"
    adb shell am force-stop "$pkg"
    for i in $(seq 1 12); do if ! adb shell pidof "$pkg" | grep -q "[0-9]"; then break; fi; sleep 1; done
    sleep 1
  }
  instrument seed
  # Cover already-committed content on API34 and genuine pending boot migration on API36.
  # Earlier qualification established the older shell sometimes misses the one-shot health deadline on slow API36.
  if [ "$api" -lt 35 ]; then instrument reopened; fi
  adb install -r "$candidate"
  test "$first" = "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r')"
  adb shell dumpsys package "$pkg" | grep -F 'versionCode=200433'
  adb shell pm path "$pkg"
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
  timeout 260 adb shell am instrument -w -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" com.somniel.metabolic.oauthfixture/.LiveAcceptance | tee "$ev/live.txt"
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
  timeout 220 adb shell am instrument -w com.somniel.metabolic.oauthfixture/.Acceptance | tee "$ev/synthetic.txt"
  adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true
  grep -q 'PASS actual native account modal' "$ev/synthetic.txt"
  adb shell dumpsys connectivity | grep -F 'Active default network: none'
  test "$first" = "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p' | head -1 | tr -d '\r')"
  echo "PASS exact .423 -> $code retained installation, genuine signed content, diary/preferences/cache/IDB, actual public discovery and synthetic OAuth on API$api"
fi
