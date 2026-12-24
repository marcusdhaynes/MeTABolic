#!/usr/bin/env bash
set -euo pipefail
d="$RUNNER_TEMP/native-legacy-archive/assets/prior"
mkdir -p "$d/objects"
id=metabolic-f331f0b6ffcb6f08-1000352
base=https://marcusdhaynes.github.io/MeTABolic/sur-v2
curl --fail --retry 3 --silent --show-error "$base/releases/$id.json" -o "$d/manifest.json"
curl --fail --retry 3 --silent --show-error "https://raw.githubusercontent.com/marcusdhaynes/MeTABolic/sur-content-history-v2/feed/releases/$id.json" -o "$RUNNER_TEMP/native-legacy-archive/history.json"
cmp "$d/manifest.json" "$RUNNER_TEMP/native-legacy-archive/history.json"
jq -e --arg id "$id" '.releaseId==$id and .appId=="metabolic" and .buildNumber==1000352 and .signature.keyId=="metabolic-sur-2026-1" and any(.files[];(.path|startswith("updates-release")) and .sha256=="a684fd6d1577de1cb1befb52bea900719e657249d49f3b5ec7db5bd858e97ca9")' "$d/manifest.json"
while read -r digest; do
 [[ "$digest" =~ ^[a-f0-9]{64}$ ]]
 curl --fail --retry 3 --silent --show-error "$base/objects/$digest" -o "$d/objects/$digest"
 echo "$digest  $d/objects/$digest" | sha256sum -c -
done < <(jq -r '.files[].sha256' "$d/manifest.json" | sort -u)
sha256sum "$d/manifest.json"
