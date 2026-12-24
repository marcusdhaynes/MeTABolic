#!/usr/bin/env bash
set -euo pipefail
mode="$1"; candidate=$(realpath "$2"); prior=$(realpath "$3"); fixture=$(realpath -m "$4"); scenario="${5:-committed-migration}"
sdk="${ANDROID_HOME:?}"; tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
expected=324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
echo "713f47417c134d05a778b7140615386fede4a357fde28717c9da0229479c726e  $candidate" | sha256sum -c -
test "$(stat -c %s "$candidate")" = 11571318
echo "1f97c2736db1550224934721b44fc99a7f2acfcb316276d4593c697e19029801  $prior" | sha256sum -c -
for apk in "$candidate" "$prior"; do
  "$tools/zipalign" -c -p 4 "$apk"
  info=$("$tools/apksigner" verify --verbose --print-certs "$apk")
  grep -qi "certificate SHA-256 digest: $expected" <<<"$info"
  grep -Fq 'Verified using v2 scheme (APK Signature Scheme v2): true' <<<"$info"
  grep -Fq 'Verified using v3 scheme (APK Signature Scheme v3): true' <<<"$info"
  "$tools/aapt" dump badging "$apk" | sed -n '1p' | grep -F "name='com.somniel.metabolic'"
done
code=$("$tools/aapt" dump badging "$candidate" | sed -n "1s/.*versionCode='\([^']*\)'.*/\1/p")
test "$code" = 200435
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
  test -n "$SUR_EXPECTED_RELEASE_ID" && test -n "$SUR_EXPECTED_MANIFEST_SHA256"
  api=$(adb shell getprop ro.build.version.sdk | tr -d '\r'); ev="$RUNNER_TEMP/oauth-signed-proof/api-$api-$scenario"; mkdir -p "$ev"
  trap 'rc=$?; adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true; if [ "$rc" -ne 0 ]; then adb logcat -d -b crash > "$ev/crash.txt" 2>&1 || true; adb logcat -d -b main -b system -s AndroidRuntime chromium ActivityManager ActivityTaskManager libc DEBUG > "$ev/runtime.txt" 2>&1 || true; adb logcat -d -b events -s am_proc_died am_kill am_crash am_anr am_proc_start > "$ev/process-events.txt" 2>&1 || true; adb shell dumpsys activity exit-info com.somniel.metabolic > "$ev/exit-info.txt" 2>&1 || true; adb shell screencap -p /sdcard/native-failure.png && adb pull /sdcard/native-failure.png "$ev/" || true; fi; adb shell dumpsys battery reset || true' EXIT
  curl --fail --silent --show-error --max-time 20 'https://marcusdhaynes.github.io/MeTABolic/sur-v2/stable.json' -o "$ev/live-manifest.json"
  echo "$SUR_EXPECTED_MANIFEST_SHA256  $ev/live-manifest.json" | sha256sum -c -
  jq -e --arg rid "$SUR_EXPECTED_RELEASE_ID" '.appId=="metabolic" and .channel=="stable" and .signature.keyId=="metabolic-sur-2026-1" and .releaseId==$rid' "$ev/live-manifest.json"
  pkg=com.somniel.metabolic
  old_factory=metabolic-d8e0db8ccf7157a3; new_factory=metabolic-565bfc102809e99e-1000376
  apk_sha=713f47417c134d05a778b7140615386fede4a357fde28717c9da0229479c726e
  offline(){
    adb shell cmd connectivity airplane-mode enable || true
    adb shell settings put global airplane_mode_on 1 || true
    adb shell svc wifi disable || true; adb shell svc data disable || true
    for i in $(seq 1 30); do
      adb shell dumpsys connectivity > "$ev/connectivity.txt"
      if grep -F 'Active default network: none' "$ev/connectivity.txt"; then break; fi
      sleep 1
    done
    grep -F 'Active default network: none' "$ev/connectivity.txt"
  }
  online(){
    local metered=$1 wifi_id=""
    adb shell cmd connectivity airplane-mode disable || true
    adb shell svc data disable || true
    adb shell svc wifi enable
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
    adb shell cmd netpolicy set metered-network "$wifi_id" "$metered" || true
    adb shell cmd netpolicy list wifi-networks | tr -d '\r' | tee "$ev/metered.txt" | grep -Fx "$wifi_id;$metered"
    adb shell dumpsys battery unplug
    adb shell dumpsys battery set status 3
    sleep 2
    if [[ "$metered" == false ]]; then adb shell dumpsys battery set ac 1; adb shell dumpsys battery set status 2; fi
    adb shell dumpsys battery > "$ev/battery.txt"
    if [[ "$metered" == true ]]; then grep -F 'AC powered: false' "$ev/battery.txt"; grep -F 'status: 3' "$ev/battery.txt"; else grep -F 'AC powered: true' "$ev/battery.txt"; fi
    for i in $(seq 1 60); do
      adb shell dumpsys connectivity > "$ev/online-connectivity.txt"
      if grep -Eq 'Active default network: [0-9]+' "$ev/online-connectivity.txt"; then break; fi
      sleep 2
    done
    grep -E 'Active default network: [0-9]+' "$ev/online-connectivity.txt"
    # API36 boot may be CPU-bound; never alter production health or throttle.
    sleep 60
    adb shell dumpsys cpuinfo > "$ev/postboot-cpu.txt"
  }
  stop(){
    adb shell am force-stop "$pkg"
    for i in $(seq 1 15); do if ! adb shell pidof "$pkg" | grep -q '[0-9]'; then break; fi; sleep 1; done
    sleep 2
  }
  normal_launch(){
    local label=$1
    sleep 5
    adb shell am start -W -n "$pkg/com.somniel.sur.metabolic.MainActivity" | tee "$ev/$label-launch.txt"
    grep -F 'Status: ok' "$ev/$label-launch.txt"
    sleep 20
    adb shell pidof "$pkg" | tee "$ev/$label-pid.txt" | grep -E '[0-9]+'
    adb shell dumpsys activity activities > "$ev/$label-activities.txt"
    grep -E '(mResumedActivity|topResumedActivity).*com\.somniel\.metabolic' "$ev/$label-activities.txt"
    adb shell screencap -p "/sdcard/$label.png" && adb pull "/sdcard/$label.png" "$ev/" || true
    stop
  }
  stamp(){ adb shell dumpsys package "$pkg" | sed -n "s/^[[:space:]]*$1=//p" | head -1 | tr -d '\r'; }
  check_candidate(){
    local path
    test "$first" = "$(stamp firstInstallTime)"
    adb shell dumpsys package "$pkg" | grep -F 'versionCode=200435'
    path=$(adb shell pm path "$pkg" | tr -d '\r' | sed -n 's/^package://p' | head -1)
    test "$apk_sha" = "$(adb shell sha256sum "$path" | awk '{print $1}' | tr -d '\r')"
    echo "PASS exact held .435 installed bytes and original firstInstallTime"
  }
  instrument(){
    local phase=$1 factory=$2 small=$3 mesh=$4
    timeout --kill-after 15 330 adb shell am instrument -w -e mode "$phase" -e expectedFactory "$factory" -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" -e meteredDelta "$small" -e checkMesh "$mesh" com.somniel.metabolic.oauthfixture/.MigrationAcceptance | tee "$ev/$phase.txt"
    grep -q "PASS MIGRATION $phase" "$ev/$phase.txt"
    if [[ "$mesh" == true ]]; then grep -q 'PASS MESH actual original' "$ev/$phase.txt"; fi
    stop
  }
  synthetic(){
    local release=$1
    timeout 350 adb shell am instrument -w -e expectedRelease "$release" com.somniel.metabolic.oauthfixture/.Acceptance | tee "$ev/synthetic.txt"
    adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$ev/" || true
    grep -q 'PASS actual native account modal' "$ev/synthetic.txt"
    grep -q 'auth-recovery banner hidden after successful callback' "$ev/synthetic.txt"
    adb shell dumpsys connectivity | grep -F 'Active default network: none'
    stop
  }
  if [[ "$scenario" == offline-factory-migration ]]; then
    offline
    adb install "$prior"; adb install "$fixture"
    first=$(stamp firstInstallTime); test -n "$first"
    instrument seed-offline "$old_factory" false false
    adb install -r "$candidate"
    check_candidate
    normal_launch candidate-offline-factory
    instrument factory-retained "$new_factory" false true
    synthetic "$new_factory"
    check_candidate
    echo "PASS exact old .433 offline factory -> held .435 factory retained diary/prefs/cache/IDB, original 3D and native synthetic OAuth API$api"
    exit 0
  fi
  if [[ "$scenario" == metered-small-delta ]]; then
    online true
    adb install "$candidate"; adb install "$fixture"
    first=$(stamp firstInstallTime); last=$(stamp lastUpdateTime); test -n "$first" && test -n "$last"
    check_candidate
    instrument seed "$new_factory" true true
    normal_launch candidate-small-delta
    instrument reopened "$new_factory" true true
    test "$last" = "$(stamp lastUpdateTime)"
    check_candidate
    echo "PASS real metered unplugged cold content update from exact factory1000376 to signed1000379 without APK reinstall"
  else
    test "$scenario" = committed-migration
    online false
    adb install "$prior"; adb install "$fixture"
    first=$(stamp firstInstallTime); test -n "$first"
    instrument seed "$old_factory" false false
    normal_launch old-committed
    instrument reopened "$old_factory" false false
    adb install -r "$candidate"
    check_candidate
    normal_launch candidate-committed
    instrument upgrade "$new_factory" false false
    offline
    instrument offline-committed "$new_factory" false false
    check_candidate
    echo "PASS narrow exact .433 genuine committed current slot -> .435 retained factory-independent signed state and original installation API$api"
    exit 0
  fi
  timeout 350 adb shell am instrument -w -e expectedManifestSha "$SUR_EXPECTED_MANIFEST_SHA256" -e expectedRelease "$SUR_EXPECTED_RELEASE_ID" com.somniel.metabolic.oauthfixture/.LiveAcceptance | tee "$ev/live.txt"
  grep -q 'PASS LIVE public discovery' "$ev/live.txt"
  stop
  offline
  instrument offline-committed "$new_factory" false true
  synthetic "$SUR_EXPECTED_RELEASE_ID"
  check_candidate
  if [[ "$scenario" == metered-small-delta ]]; then test "$last" = "$(stamp lastUpdateTime)"; fi
  echo "PASS exact held .435 $scenario genuine signed slot, offline original 3D, retained guest data, actual public provider discovery and synthetic callback API$api"
fi
