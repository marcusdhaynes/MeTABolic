#!/usr/bin/env bash
set -euo pipefail
ARCH="$(uname -m)"
case "$ARCH" in arm64|x86_64) ;; *) echo "Unexpected native architecture $ARCH"; exit 1;; esac
echo "Native hosted macOS architecture=$ARCH"
sw_vers; xcodebuild -version; rustc --version
bash sur/desktop/build-desktop.sh
EXE="$(find sur/desktop/dist -maxdepth 1 -type f -name "MeTABolic-macos-$ARCH-unsigned-portable" -print -quit)"
test -f "$EXE"
RAW="$(shasum -a 256 "$EXE"|awk '{print $1}')"
echo "Raw native Mach-O $ARCH checksum=$RAW"
file "$EXE"; lipo -archs "$EXE" | grep -Fx "$ARCH"
cd sur/desktop-tauri
npm install --no-audit --no-fund --save-exact @tauri-apps/cli@2.12.0
npx tauri bundle --bundles app --no-sign --no-binary-patching --config '{"bundle":{"resources":[]}}'
cd ../..
APP="$(find sur/desktop-tauri/src-tauri/target -type d -name 'MeTABolic.app' -path '*/bundle/macos/*' -print -quit)"
test -d "$APP"
BUNDLE_BIN=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$APP/Contents/Info.plist")
test -x "$APP/Contents/MacOS/$BUNDLE_BIN"
printf '%s  %s\n' "$RAW" "$APP/Contents/MacOS/$BUNDLE_BIN" | shasum -a 256 -c -
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Contents/Info.plist" | grep -Fx 'com.somniel.metabolic'
lipo -archs "$APP/Contents/MacOS/$BUNDLE_BIN" | grep -Fx "$ARCH"
# Record actual code-signature state. No Developer ID or notarization used.
codesign -dvvv "$APP" 2>&1 || true
codesign -dvvv "$APP/Contents/MacOS/$BUNDLE_BIN" 2>&1 || true
STAGE="$RUNNER_TEMP/metabolic-macos-dmg-stage-$ARCH"
OUT="$RUNNER_TEMP/metabolic-macos-output-$ARCH"
mkdir -p "$STAGE" "$OUT"
ditto "$APP" "$STAGE/MeTABolic.app"
DMG="$OUT/MeTABolic-macos-$ARCH-unsigned.dmg"
hdiutil create -volname MeTABolic -srcfolder "$STAGE" -format UDZO "$DMG"
hdiutil verify "$DMG"
shasum -a 256 "$DMG"; stat -f 'DMG bytes: %z' "$DMG"
test "$(find "$OUT" -maxdepth 1 -type f | wc -l | tr -d ' ')" -eq 1
MOUNT="$RUNNER_TEMP/metabolic-macos-dmg-mounted-$ARCH"
mkdir -p "$MOUNT"
hdiutil attach -nobrowse -readonly -mountpoint "$MOUNT" "$DMG"
trap 'hdiutil detach "$MOUNT" >/dev/null 2>&1 || true' EXIT
test -d "$MOUNT/MeTABolic.app"
printf '%s  %s\n' "$RAW" "$MOUNT/MeTABolic.app/Contents/MacOS/$BUNDLE_BIN" | shasum -a 256 -c -
LAUNCH="$RUNNER_TEMP/metabolic-macos-runtime-$ARCH"
mkdir -p "$LAUNCH"
ditto "$MOUNT/MeTABolic.app" "$LAUNCH/MeTABolic.app"
hdiutil detach "$MOUNT"
trap - EXIT
test "$(find "$LAUNCH" -maxdepth 1 -type d -name '*.app' | wc -l | tr -d ' ')" -eq 1
printf '%s  %s\n' "$RAW" "$LAUNCH/MeTABolic.app/Contents/MacOS/$BUNDLE_BIN" | shasum -a 256 -c -
echo "MAC_APP=$LAUNCH/MeTABolic.app" >> "$GITHUB_ENV"
echo "MAC_BIN=$LAUNCH/MeTABolic.app/Contents/MacOS/$BUNDLE_BIN" >> "$GITHUB_ENV"
echo "MAC_DMG=$DMG" >> "$GITHUB_ENV"
echo "MAC_ARCH=$ARCH" >> "$GITHUB_ENV"
