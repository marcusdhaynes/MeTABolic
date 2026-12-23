#!/usr/bin/env bash
set -uo pipefail
exec > >(tee /tmp/sur-android.log) 2>&1
set -ex
on_exit(){ c=$?; sleep 1; if [ $c -ne 0 ]; then python3 -c "import pathlib; t=pathlib.Path('/tmp/sur-android.log').read_text(errors='ignore'); i=t.find('* What went wrong:'); seg=t[i:i+1800] if i>=0 else t[-1800:]; print('::error::'+seg.replace('%','%25').replace(chr(13),'').replace(chr(10),'%0A'))"; fi; }
trap on_exit EXIT
cd "$(dirname "$0")/../.."
[ -n "${JAVA_HOME_17_X64:-}" ] && export JAVA_HOME="$JAVA_HOME_17_X64" && export PATH="$JAVA_HOME/bin:$PATH"
java -version
mkdir -p sur/dist/bundle && tar -xzf sur/dist/sur-bundle.tar.gz -C sur/dist/bundle
mkdir -p sur/android/app/src/main/assets/www && cp -R sur/dist/bundle/interface/. sur/android/app/src/main/assets/www/
cp sur/shared/health-shim.js sur/android/app/src/main/assets/sur-health-shim.js
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}" ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
if [ ! -d "$ANDROID_HOME/platforms/android-36" ]; then
  yes | "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" --licenses >/dev/null || true
  "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" "platform-tools" "platforms;android-36" "build-tools;35.0.0"
fi
if [ ! -x /tmp/gradle-8.11.1/bin/gradle ]; then
  curl -fsSL -o /tmp/gradle.zip https://services.gradle.org/distributions/gradle-8.11.1-bin.zip
  unzip -q /tmp/gradle.zip -d /tmp
fi
export PATH="/tmp/gradle-8.11.1/bin:$PATH"  # SUR-REPUBLISH-FIX: AGP 8.9.3 needs Gradle 8.11.1+
gradle --version | head -8
ls "$ANDROID_HOME/platforms" || true
printf "sdk.dir=%s\n" "$ANDROID_HOME" > sur/android/local.properties
RID=$(python3 -c "import json;print(json.load(open('sur/dist/bundle/bundled-release.json'))['releaseId'])")
BLD=$(python3 -c "import json;print(json.load(open('sur/dist/bundle/bundled-release.json'))['buildNumber'])")
: "${SUR_CONTENT_PUBLIC_KEY_B64:?MeTABolic v2 app-specific content public pin required (not an APK key)}"
# The ordinary native build already uses this vetted CI-only routing hook.
# Retry only the public dependency mirror rate-limit failure, not compiler errors.
# The dependencies, plugin versions, checksums and app sources remain unchanged.
build_gradle() {
  METABOLIC_MAVEN_CENTRAL="$1" gradle --init-script "$PWD/native/mobile/maven-central.init.gradle" -p sur/android assembleRelease --no-daemon -PsurVersionCode="$((200000 + $(git rev-list --count HEAD)))" -PbundledReleaseId="$RID" -PbundledBuild="$BLD" -PsurContentPublicKey="$SUR_CONTENT_PUBLIC_KEY_B64" > /tmp/gradle.log 2>&1
}
build_gradle https://maven-central.storage-download.googleapis.com/maven2/ || {
  if grep -Eq '429|503|Read timed out|Connection timed out|Could not GET|Could not HEAD' /tmp/gradle.log; then
    echo "First Maven mirror unavailable; retrying vetted EU endpoint."
    build_gradle https://maven-central-eu.storage-download.googleapis.com/maven2/
  else
    false
  fi
} || { cat /tmp/gradle.log; python3 -c "import pathlib; t=pathlib.Path('/tmp/gradle.log').read_text(errors='ignore'); i=t.find('* What went wrong:'); seg=t[i:i+1800] if i>=0 else t[-1800:]; print('::error::'+seg.replace('%','%25').replace(chr(13),'').replace(chr(10),'%0A'))"; exit 1; }
cat /tmp/gradle.log
ls -l sur/android/app/build/outputs/apk/release/
# --- Artifact verification: green CI must mean the app is IN the APK. ---
APK=$(ls sur/android/app/build/outputs/apk/release/*.apk | head -1)
test -n "$APK"
python3 sur/tools/verify-artifact.py zip "$APK" --require '^AndroidManifest\.xml$' --require '^classes[0-9]*\.dex$' --require '^assets/www/index\.html$' --require '^assets/sur-health-shim\.js$' --forbid '^assets/www/sw\.js$'
# Identity: the APK must upgrade the existing install, so read it out of the
# built APK with aapt when the SDK provides one; only fall back to asserting
# the gradle config that produced it.
AAPT=$(ls "$ANDROID_HOME"/build-tools/*/aapt 2>/dev/null | sort | tail -1 || true)
if [ -n "$AAPT" ] && [ -x "$AAPT" ]; then
  BADGING=$("$AAPT" dump badging "$APK")
  sed -n '1,6p' <<<"$BADGING"
  grep -q "^package: name='com.somniel.metabolic'" <<<"$BADGING" \
    || { echo "VERIFY FAILED: APK package is not com.somniel.metabolic"; exit 1; }
else
  echo "aapt not found under $ANDROID_HOME/build-tools; asserting gradle config instead"
  grep -q "applicationId 'com.somniel.metabolic'" sur/android/app/build.gradle \
    || { echo "VERIFY FAILED: applicationId is not com.somniel.metabolic"; exit 1; }
fi

# --- Mandatory permanent-keystore signing: an unsigned APK does not install
# at all on Android (fresh install included), so CI FAILS if signing secrets
# are absent instead of publishing an uninstallable artifact. The workflow
# decodes the app's existing permanent keystore (same secrets/encrypted
# keystore as the app's existing Android release workflow) into
# $SUR_KEYSTORE and passes SUR_STORE_PASSWORD/SUR_KEY_PASSWORD/SUR_KEY_ALIAS
# (+ SUR_CERT_SHA256 from the repo variable). Never rotate this key.
: "${SUR_KEYSTORE:?FAIL: SUR_KEYSTORE unset - workflow must decode the permanent keystore}"
: "${SUR_STORE_PASSWORD:?FAIL: SUR_STORE_PASSWORD unset}"
: "${SUR_KEY_ALIAS:?FAIL: SUR_KEY_ALIAS unset}"
test -s "$SUR_KEYSTORE" || { echo "FAIL: keystore file missing/empty: $SUR_KEYSTORE"; exit 1; }
TOOLS=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
test -x "$TOOLS/apksigner" && test -x "$TOOLS/zipalign" && test -x "$TOOLS/aapt" \
  || { echo "FAIL: apksigner/zipalign/aapt not in $TOOLS"; exit 1; }
"$TOOLS/zipalign" -f -p 4 "$APK" /tmp/sur-aligned.apk
# v1+v2+v3 explicitly: v2/v3 are what modern Android verifies; v1 keeps
# minSdk 26-era tooling honest. No v4 (no .idsig sidecar for direct install).
# Never trace the signing credentials.
set +x
"$TOOLS/apksigner" sign --ks "$SUR_KEYSTORE" --ks-key-alias "$SUR_KEY_ALIAS" \
  --ks-pass "pass:$SUR_STORE_PASSWORD" --key-pass "pass:${SUR_KEY_PASSWORD:-$SUR_STORE_PASSWORD}" \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --v4-signing-enabled false \
  --out /tmp/sur-signed.apk /tmp/sur-aligned.apk
set -x
"$TOOLS/zipalign" -c -p 4 /tmp/sur-signed.apk
VERIFY_OUT=$("$TOOLS/apksigner" verify --verbose --print-certs /tmp/sur-signed.apk)
echo "$VERIFY_OUT"
grep -q "Verified using v2 scheme (APK Signature Scheme v2): true" <<<"$VERIFY_OUT" \
  || { echo "FAIL: APK Signature Scheme v2 not verified"; exit 1; }
grep -q "Verified using v3 scheme (APK Signature Scheme v3): true" <<<"$VERIFY_OUT" \
  || { echo "FAIL: APK Signature Scheme v3 not verified"; exit 1; }
# Existing official v0.1.358/v0.1.360 APK certificate checked from CI logs.
SUR_CERT_SHA256="${SUR_CERT_SHA256:-324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e}"
if [ -n "${SUR_CERT_SHA256:-}" ]; then
  grep -qi "certificate SHA-256 digest: $SUR_CERT_SHA256" <<<"$VERIFY_OUT" \
    || { echo "FAIL: signer cert SHA-256 != expected permanent cert"; exit 1; }
  echo "Signer cert matches permanent keystore cert"
fi
SIGNED_APK="$(dirname "$APK")/app-release.apk"
cp /tmp/sur-signed.apk "$SIGNED_APK"
[ "$APK" != "$SIGNED_APK" ] && rm -f "$APK"
APK="$SIGNED_APK"
BADGING=$("$TOOLS/aapt" dump badging "$APK")
echo "$BADGING" | sed -n '1,8p'
grep -q "^package: name='com.somniel.metabolic'" <<<"$BADGING" || { echo "FAIL: wrong package"; exit 1; }
grep -q "^uses-permission: name='android.permission.ACCESS_NETWORK_STATE'" <<<"$BADGING" || { echo "FAIL: normal network-state permission missing from signed APK"; exit 1; }
grep -q "^sdkVersion:'26'" <<<"$BADGING" || { echo "FAIL: minSdk is not 26"; exit 1; }
grep -q "^targetSdkVersion:'35'" <<<"$BADGING" || { echo "FAIL: targetSdk is not 35"; exit 1; }
# No ABI splits: this APK must be universal. Native libs, if any ever appear,
# must cover arm64-v8a; today there are none (pure Java/Kotlin + web assets).
if grep -q "^native-code:" <<<"$BADGING"; then
  grep -q "arm64-v8a" <<<"$BADGING" || { echo "FAIL: native-code without arm64-v8a"; exit 1; }
fi
ls -l "$APK"
echo "SIGNED installable APK (v1+v2+v3 verified): $APK identity com.somniel.metabolic"
