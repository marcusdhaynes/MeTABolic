#!/usr/bin/env bash
set -euo pipefail
trap 'rc=$?; if ((rc)); then adb logcat -d -t 800 -s AndroidRuntime ActivityManager chromium libc DEBUG || true; fi' EXIT
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" = 1
fixture="$RUNNER_TEMP/web-guard-fixture"
pkg=com.somniel.metabolic
runner=com.somniel.metabolic.surwebguard/.Acceptance
oldid=metabolic-f331f0b6ffcb6f08-1000352
oldhash=$(sha256sum "$fixture/assets/prior/manifest.json"|cut -d' ' -f1)
apk="$RUNNER_TEMP/metabolic-sur-200418.apk"
echo "2aec67e33b03c4cfea7a32698650ffc9457155f8f5c7d612d6bb32997d373b9a  $apk" | sha256sum -c -
offline(){
 adb shell cmd connectivity airplane-mode enable
 adb shell svc wifi disable
 adb shell svc data disable
 for n in $(seq 1 30); do if grep -qi 'Active default network: none' <<<"$(adb shell dumpsys connectivity)"; then return; fi; sleep 2; done
 return 1
}
online(){
 adb shell cmd connectivity airplane-mode disable
 adb shell svc data disable
 adb shell svc wifi enable
 for n in $(seq 1 30); do
   route=$(adb shell dumpsys connectivity | tr -d '\r' | grep -m1 'Active default network:' || true)
   if [[ "$route" =~ Active\ default\ network:\ [0-9]+ ]]; then return; fi
   sleep 2
 done
 return 1
}
newid="";newhash=""
probe(){
 adb shell am force-stop --user 0 "$pkg"
 adb shell am force-stop --user 0 com.somniel.metabolic.surwebguard
 adb shell am instrument --user 0 -w -r -e mode "$1" -e oldId "$oldid" -e oldHash "$oldhash" -e newId "${newid:-none}" -e newHash "${newhash:-none}" "$runner" | tee "$fixture/$1.log"
 grep -Fq "PASS WEB GUARD $1" "$fixture/$1.log"
 grep -Fq 'INSTRUMENTATION_CODE: -1' "$fixture/$1.log"
 ! grep -Fq 'FAIL WEB GUARD' "$fixture/$1.log"
}
offline
adb uninstall "$pkg" >/dev/null 2>&1 || true
adb uninstall com.somniel.metabolic.surwebguard >/dev/null 2>&1 || true
adb install "$apk"
adb install "$fixture/signed.apk"
first=$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')
test -n "$first"
probe seed
probe seed-old-archive
probe old-render
online
adb shell am force-stop --user 0 "$pkg"
# Wait only for authentic public stable descriptor containing exact approved
# PR source object. Never sign, forge or write history or live.
expected=$(git show 67677c1a2d4ffc1918b064f400b116c29141c36e:public/updates.mjs | sha256sum | cut -d' ' -f1)
echo "Expected approved update object $expected; prior $oldid raw $oldhash"
base=https://marcusdhaynes.github.io/MeTABolic/sur-v2
for n in $(seq 1 100); do
 if curl --fail --silent --show-error --max-time 15 "$base/stable.json" -o "$fixture/next.json" && jq -e --arg sha "$expected" '.appId=="metabolic" and .signature.keyId=="metabolic-sur-2026-1" and .buildNumber>1000352 and any(.files[];(.path|startswith("updates-release")) and .sha256==$sha)' "$fixture/next.json" >/dev/null; then
   newid=$(jq -r .releaseId "$fixture/next.json")
   newhash=$(sha256sum "$fixture/next.json"|cut -d' ' -f1)
   break
 fi
 sleep 15
done
test -n "$newid" && test -n "$newhash"
curl --fail --silent --show-error "$base/objects/$expected" -o "$fixture/fixed-updates.mjs"
echo "$expected  $fixture/fixed-updates.mjs" | sha256sum -c -
probe stage-next
adb shell am force-stop --user 0 "$pkg"
offline
probe boot-next
probe relaunch-next
test "$(adb shell dumpsys package "$pkg" | sed -n 's/^[[:space:]]*firstInstallTime=//p'|head -1|tr -d '\r')" = "$first"
adb shell dumpsys package "$pkg" | grep -F 'versionCode=200418'
echo "PASS exact public .418 retained install; genuine old signed baseline and new public signed feed health-commit with corrected web layer, no APK reinstall"
