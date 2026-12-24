#!/usr/bin/env bash
set -euo pipefail
EXACT="$(realpath exact/MeTABolic-linux-x64-unsigned-portable)"
EXPECTED=f307c156e56c7a675478ac40b3d081cd33fef8360d58b403affd85bd6fb738d1
printf '%s  %s\n' "$EXPECTED" "$EXACT" | sha256sum -c -
# Preserve the reviewed executable; bundle from the prior CI artifact rather
# than compiling again. The official Tauri bundler gathers WebKit/GTK runtime
# dependencies. All app content already lives in the embedded factory tar.
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf libfuse2t64 squashfs-tools desktop-file-utils gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-gl
mkdir -p sur/desktop-tauri/src-tauri/target/release sur/desktop-tauri/bundled
cp "$EXACT" sur/desktop-tauri/src-tauri/target/release/metabolic-sur
chmod +x sur/desktop-tauri/src-tauri/target/release/metabolic-sur
python3 -c "import base64,pathlib;p=pathlib.Path('sur/desktop-tauri/src-tauri/icons');(p/'icon.png').write_bytes(base64.b64decode((p/'icon.png.b64').read_text()))"
cd sur/desktop-tauri
npm install --no-audit --no-fund --save-exact @tauri-apps/cli@2.12.0
npx tauri icon src-tauri/icons/icon.png
npx tauri bundle --help
APPIMAGE_EXTRACT_AND_RUN=1 NO_STRIP=1 npx tauri bundle --bundles appimage --no-binary-patching --config '{"bundle":{"resources":[],"linux":{"appimage":{"bundleMediaFramework":true}}}}'
cd ../..
OUT="$RUNNER_TEMP/metabolic-appimage-only"
mkdir -p "$OUT"
mapfile -t images < <(find sur/desktop-tauri/src-tauri/target -type f -name '*.AppImage' -path '*/bundle/appimage/*')
test "${#images[@]}" -eq 1
IMG="$OUT/MeTABolic-linux-x86_64-unsigned.AppImage"
cp "${images[0]}" "$IMG"; chmod +x "$IMG"
file "$IMG"; sha256sum "$IMG"; stat -c 'AppImage bytes: %s' "$IMG"
# Type-2 AppImage extraction is inspection only; remove all extracted files
# before standalone runtime acceptance. Require exact embedded binary bytes.
INSPECT="$RUNNER_TEMP/metabolic-appimage-inspect"
mkdir -p "$INSPECT"
(cd "$INSPECT"; "$IMG" --appimage-extract >/dev/null)
mapfile -t matches < <(find "$INSPECT/squashfs-root/usr/bin" -maxdepth 1 -type f -exec sha256sum {} + | awk -v wanted="$EXPECTED" '$1==wanted {print $2}')
if [ "${#matches[@]}" -ne 1 ]; then
  # linuxdeploy can rewrite RUNPATH even when Tauri's own binary patching and
  # strip are disabled. Restore the exact reviewed ELF in the already
  # dependency-complete AppDir, then use the official standalone output
  # plugin to compress it again without running linuxdeploy another time.
  PAYLOAD="$INSPECT/squashfs-root/usr/bin/metabolic-sur"
  test -f "$PAYLOAD"
  echo "Original and bundler-relocated dynamic search path:"
  readelf -d "$EXACT" | grep -E 'RPATH|RUNPATH' || true
  readelf -d "$PAYLOAD" | grep -E 'RPATH|RUNPATH' || true
  cp "$EXACT" "$PAYLOAD"; chmod +x "$PAYLOAD"
  printf '%s  %s\n' "$EXPECTED" "$PAYLOAD" | sha256sum -c -
  # Keep official AppRun and existing GTK/WebKit hook paths. The packaging
  # loader path supplies the bundled dependencies without touching payload.
  HOOKS="$INSPECT/squashfs-root/apprun-hooks"
  mkdir -p "$HOOKS"
  cat > "$HOOKS/00-metabolic-exact-ld.sh" <<'HOOK'
export LD_LIBRARY_PATH="$APPDIR/usr/lib:$APPDIR/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
HOOK
  chmod 644 "$HOOKS/00-metabolic-exact-ld.sh"
  # AppImage runtime extraction intentionally produces owner-only mode; normalize
  # only this disposable AppDir for packaging by the official plugin.
  chmod -R a+rX "$INSPECT/squashfs-root"
  find "$INSPECT/squashfs-root" -type f -perm /6000 -exec chmod u-s,g-s {} +
  mapfile -t plugins < <(find "$HOME/.cache" -type f -name 'linuxdeploy-plugin-appimage*' 2>/dev/null)
  test "${#plugins[@]}" -ge 1
  PLUGIN="${plugins[0]}"
  chmod +x "$PLUGIN"
  sha256sum "$PLUGIN"
  rm -f "$IMG"
  ARCH=x86_64 LDAI_OUTPUT="$IMG" APPIMAGE_EXTRACT_AND_RUN=1 "$PLUGIN" --appdir "$INSPECT/squashfs-root"
  test -f "$IMG"; chmod +x "$IMG"
  rm -rf "$INSPECT/squashfs-root"
  (cd "$INSPECT"; "$IMG" --appimage-extract >/dev/null)
  mapfile -t matches < <(find "$INSPECT/squashfs-root/usr/bin" -maxdepth 1 -type f -exec sha256sum {} + | awk -v wanted="$EXPECTED" '$1==wanted {print $2}')
  test "${#matches[@]}" -eq 1
fi
sha256sum "$IMG"; stat -c 'Final AppImage bytes: %s' "$IMG"
echo "Exact reviewed ELF inside AppImage: ${matches[0]}"
file "${matches[0]}"
readelf --version-info "${matches[0]}" | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1
echo 'Packaged WebKit GTK libraries:'
find "$INSPECT/squashfs-root" -name 'libwebkit2gtk-4.1.so*' -o -name 'libjavascriptcoregtk-4.1.so*' -o -name 'libgtk-3.so*'
echo "Bundled GStreamer appsink:"
find "$INSPECT/squashfs-root" -name "libgstapp.so" -print | grep .
rm -rf "$INSPECT"
test "$(find "$OUT" -maxdepth 1 -type f | wc -l)" -eq 1
echo "APPIMAGE_PATH=$IMG" >> "$GITHUB_ENV"
