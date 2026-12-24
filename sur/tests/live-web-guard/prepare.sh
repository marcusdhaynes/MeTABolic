#!/usr/bin/env bash
set -euo pipefail
test -n "$RUNNER_TEMP" && test -s "$SUR_KEYSTORE"
fixture="$RUNNER_TEMP/web-guard-fixture"
mkdir -p "$fixture/assets/prior/objects" "$fixture/classes" "$fixture/dex"
oldid=metabolic-f331f0b6ffcb6f08-1000352
base=https://marcusdhaynes.github.io/MeTABolic/sur-v2
curl --fail --retry 3 --silent --show-error "$base/releases/$oldid.json" -o "$fixture/assets/prior/manifest.json"
curl --fail --retry 3 --silent --show-error "https://raw.githubusercontent.com/marcusdhaynes/MeTABolic/sur-content-history-v2/feed/releases/$oldid.json" -o "$fixture/history.json"
cmp "$fixture/history.json" "$fixture/assets/prior/manifest.json"
jq -e --arg id "$oldid" '.appId=="metabolic" and .releaseId==$id and .buildNumber==1000352 and .signature.keyId=="metabolic-sur-2026-1" and any(.files[];(.path|startswith("updates-release")) and .sha256=="a684fd6d1577de1cb1befb52bea900719e657249d49f3b5ec7db5bd858e97ca9")' "$fixture/assets/prior/manifest.json"
while read -r digest; do
 [[ "$digest" =~ ^[a-f0-9]{64}$ ]]
 curl --fail --retry 3 --silent --show-error "$base/objects/$digest" -o "$fixture/assets/prior/objects/$digest"
 echo "$digest  $fixture/assets/prior/objects/$digest" | sha256sum -c -
done < <(jq -r '.files[].sha256' "$fixture/assets/prior/manifest.json" | sort -u)
sha256sum "$fixture/assets/prior/manifest.json"
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
jar="$ANDROID_HOME/platforms/android-36/android.jar"
test -s "$jar"
javac -source 8 -target 8 -classpath "$jar" -d "$fixture/classes" sur/tests/live-web-guard/Acceptance.java
(cd "$fixture/classes" && jar cf "$fixture/classes.jar" .)
"$tools/d8" --min-api 26 --lib "$jar" --output "$fixture/dex" "$fixture/classes.jar"
"$tools/aapt2" link -o "$fixture/fixture.apk" --manifest sur/tests/live-web-guard/AndroidManifest.xml -I "$jar" -A "$fixture/assets"
(cd "$fixture/dex" && zip -q "$fixture/fixture.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$fixture/fixture.apk" "$fixture/aligned.apk"
export SUR_KEY_PASSWORD="${SUR_KEY_PASSWORD:-$SUR_STORE_PASSWORD}"
"$tools/apksigner" sign --ks "$SUR_KEYSTORE" --ks-key-alias "$SUR_KEY_ALIAS" --ks-pass env:SUR_STORE_PASSWORD --key-pass "env:SUR_KEY_PASSWORD" --v2-signing-enabled true --v3-signing-enabled true --out "$fixture/signed.apk" "$fixture/aligned.apk"
"$tools/apksigner" verify --print-certs "$fixture/signed.apk" | grep -qi 324a91539cc282d682124b59cdb78e2a58e0be1552946a8d5ec2c073772db28e
