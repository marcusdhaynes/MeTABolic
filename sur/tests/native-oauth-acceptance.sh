#!/usr/bin/env bash
set -euo pipefail
mode=$1
sdk="${ANDROID_HOME:?}"
tools=$(ls -d "$sdk"/build-tools/* | sort -V | tail -1)
apk=sur/android/app/build/outputs/apk/debug/app-debug.apk
fixture="$RUNNER_TEMP/oauth-fixture.apk"
if [[ $mode == prepare ]]; then
  bash sur/prepare.sh
  mkdir -p sur/android/app/src/main/assets/www
  cp -R sur/dist/interface/. sur/android/app/src/main/assets/www/
  cp sur/shared/health-shim.js sur/android/app/src/main/assets/sur-health-shim.js
  printf 'sdk.dir=%s\n' "$sdk" >sur/android/local.properties
  : "${SUR_CONTENT_PUBLIC_KEY_B64:?public production pin required}"
  printf %s "$SUR_CONTENT_PUBLIC_KEY_B64" | base64 -d | sha256sum | grep -q '^c89c840d0abe2292058531e725476758aae704fef5d182365213091e362483aa '
  curl -fsSL -o "$RUNNER_TEMP/gradle.zip" https://services.gradle.org/distributions/gradle-8.11.1-bin.zip
  unzip -q "$RUNNER_TEMP/gradle.zip" -d "$RUNNER_TEMP"
  build() { METABOLIC_MAVEN_CENTRAL="$1" "$RUNNER_TEMP/gradle-8.11.1/bin/gradle" --init-script "$PWD/native/mobile/maven-central.init.gradle" -p sur/android assembleDebug signingReport --no-daemon -PsurVersionCode=200424 -PbundledReleaseId=native-oauth-fixture -PbundledBuild=200424 -PsurContentPublicKey="$SUR_CONTENT_PUBLIC_KEY_B64" >"$RUNNER_TEMP/oauth-gradle.log" 2>&1; }
  build https://maven-central.storage-download.googleapis.com/maven2/ || { if grep -Eq '429|503|Read timed out|Connection timed out|Could not GET|Could not HEAD' "$RUNNER_TEMP/oauth-gradle.log"; then build https://maven-central-eu.storage-download.googleapis.com/maven2/; else cat "$RUNNER_TEMP/oauth-gradle.log"; exit 1; fi; }
  cat "$RUNNER_TEMP/oauth-gradle.log"
  test -s "$apk"; "$tools/apksigner" verify --print-certs "$apk"
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  mkdir -p "$tmp/classes" "$tmp/dex"
  cat >"$tmp/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.somniel.metabolic.oauthfixture">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35"/>
  <application android:label="Synthetic MeTABolic OAuth Fixture"/>
  <instrumentation android:name=".Acceptance" android:targetPackage="com.somniel.metabolic" android:functionalTest="true"/>
</manifest>
XML
  jar="$sdk/platforms/android-36/android.jar"
  javac -source 17 -target 17 -classpath "$jar" -d "$tmp/classes" sur/tests/native-oauth-acceptance/Acceptance.java
  jar cf "$tmp/classes.jar" -C "$tmp/classes" .
  "$tools/d8" --min-api 26 --lib "$jar" --output "$tmp/dex" "$tmp/classes.jar"
  "$tools/aapt2" link -o "$tmp/fixture.apk" --manifest "$tmp/AndroidManifest.xml" -I "$jar"
  (cd "$tmp/dex" && zip -q "$tmp/fixture.apk" classes.dex)
  "$tools/zipalign" -f -p 4 "$tmp/fixture.apk" "$tmp/aligned.apk"
  debugstore=$(sed -n 's/^Store: //p' "$RUNNER_TEMP/oauth-gradle.log" | grep -v "^null$" | head -1)
  test -f "$debugstore"
  "$tools/apksigner" sign --ks "$debugstore" --ks-key-alias androiddebugkey --ks-pass pass:android --key-pass pass:android --out "$fixture" "$tmp/aligned.apk"
  "$tools/apksigner" verify "$fixture"
  test "$("$tools/apksigner" verify --print-certs "$apk" | grep 'certificate SHA-256 digest:' | head -1 | awk '{print $NF}')" = "$("$tools/apksigner" verify --print-certs "$fixture" | grep 'certificate SHA-256 digest:' | head -1 | awk '{print $NF}')"
else
  set -x # run-only, no signing credentials or real account data
  mkdir -p "$RUNNER_TEMP/oauth-proof"
  api=$(adb shell getprop ro.build.version.sdk | tr -d '\r')
  test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1 || test "$(adb shell getprop ro.boot.qemu | tr -d '\r')" = 1
  adb shell cmd connectivity airplane-mode enable || true
  adb shell settings put global airplane_mode_on 1 || true
  adb shell svc wifi disable || true
  adb shell svc data disable || true
  for i in $(seq 1 30); do
    adb shell dumpsys connectivity > "$RUNNER_TEMP/oauth-proof/connectivity-$api.txt"
    if grep -F 'Active default network: none' "$RUNNER_TEMP/oauth-proof/connectivity-$api.txt"; then break; fi
    sleep 1
  done
  grep -F 'Active default network: none' "$RUNNER_TEMP/oauth-proof/connectivity-$api.txt"
  adb install "$apk"
  adb install "$fixture"
  timeout 200 adb shell am instrument -w com.somniel.metabolic.oauthfixture/.Acceptance | tee "$RUNNER_TEMP/oauth-proof/api-$api.txt"
  adb pull /sdcard/Android/data/com.somniel.metabolic/files/. "$RUNNER_TEMP/oauth-proof/" || true
  grep -q 'PASS actual native account modal' "$RUNNER_TEMP/oauth-proof/api-$api.txt"
  adb shell dumpsys connectivity | grep -F 'Active default network: none'
fi
