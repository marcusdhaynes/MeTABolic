#!/usr/bin/env bash
set -euo pipefail
base=$(pwd)
out="$base/fixture"
mkdir -p "$out/site/android-latest" "$out/site/android-100002"
src=$(mktemp -d)
trap 'rm -rf "$src"' EXIT
# Ephemeral diagnostic key only: never stored or uploaded, never used with production package.
keytool -genkeypair -keystore "$src/isolated.jks" -alias fixture -keyalg RSA -keysize 2048   -validity 7 -storepass qualification -keypass qualification -dname CN=MeTABolic-Local-Fixture
pin=$(keytool -exportcert -keystore "$src/isolated.jks" -alias fixture -storepass qualification | sha256sum | cut -d' ' -f1)
test "${#pin}" = 64
apksigner=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)
test -x "$apksigner"
cp -r public native/mobile/public
cd native/mobile
npm install --no-audit --no-fund
npx cap add android
python3 permissions.py android
for code in 100001 100002; do
  python3 configure-android-updater.py --fixture-cert "$pin" --fixture-version "$code"
  npx cap sync android
  chmod +x android/gradlew
  for attempt in 1 2 3; do
    log="$src/gradle-$code-$attempt.log"
    if (cd android && ./gradlew :app:assembleDebug --no-daemon) 2>&1 | tee "$log"; then
      break
    fi
    if [[ "$attempt" == 3 ]] || ! grep -Eq "repo\.maven\.apache\.org/.*Received status code 429" "$log"; then
      exit 1
    fi
    delay=$((attempt * 20))
    echo "Maven Central throttled dependency fetches; retrying this unchanged build in ${delay}s."
    sleep "$delay"
  done
  unsigned=android/app/build/outputs/apk/debug/app-debug.apk
  dest="$out/base.apk"
  if [ "$code" = 100002 ]; then dest="$out/site/android-$code/MeTABolic-Android.apk"; fi
  "$apksigner" sign --ks "$src/isolated.jks" --ks-key-alias fixture --ks-pass pass:qualification --out "$dest" "$unsigned"
  report=$("$apksigner" verify --print-certs "$dest")
  printf '%s\n' "$report"
  # Parse both legacy indexed signers and scheme-specific Build Tools 36
  # signers, including its unnumbered "V3.0 Signer:" spelling.
  actual=$(printf '%s\n' "$report" | python3 -c '
import re, sys
signers = set()
for line in sys.stdin:
    if "certificate SHA-256 digest:" not in line:
        continue
    match = re.fullmatch(r"(?:V[0-9]+(?:\.[0-9]+)* )?Signer(?: #[1-9][0-9]*)?:? certificate SHA-256 digest: ([a-fA-F0-9]{64})", line.strip())
    if not match:
        raise SystemExit("Unrecognized verified certificate output")
    signers.add(match[1].lower())
if len(signers) != 1:
    raise SystemExit("Expected exactly one verified certificate identity")
print(signers.pop())
')
  if [[ "$actual" != "$pin" ]]; then
    echo "::error::Fixture APK signer does not exactly match its pinned certificate."
    exit 1
  fi
done
apk="$out/site/android-100002/MeTABolic-Android.apk"
jq -nc --arg sha "$(sha256sum "$apk" | cut -d' ' -f1)" --argjson size "$(stat -c %s "$apk")"   '{packageName:"com.somniel.metabolic.updaterfixture",versionCode:100002,tag:"android-100002",sha256:$sha,size:$size}'   > "$out/site/android-latest/metabolic-update.json"
