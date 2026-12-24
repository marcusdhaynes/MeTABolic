#!/usr/bin/env bash
set -euo pipefail
EXACT="$(realpath exact/MeTABolic-linux-x64-unsigned-portable)"
EXPECTED=f307c156e56c7a675478ac40b3d081cd33fef8360d58b403affd85bd6fb738d1
printf '%s  %s\n' "$EXPECTED" "$EXACT" | sha256sum -c -
# Preserve the reviewed executable; bundle from the prior CI artifact rather
# than compiling again. The official Tauri bundler gathers WebKit/GTK runtime
# dependencies. All app content already lives in the embedded factory tar.
sudo apt-get update
sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf libfuse2t64 squashfs-tools desktop-file-utils
mkdir -p sur/desktop-tauri/src-tauri/target/release sur/desktop-tauri/bundled
cp "$EXACT" sur/desktop-tauri/src-tauri/target/release/metabolic-sur
chmod +x sur/desktop-tauri/src-tauri/target/release/metabolic-sur
python3 -c "import base64,pathlib;p=pathlib.Path('sur/desktop-tauri/src-tauri/icons');(p/'icon.png').write_bytes(base64.b64decode((p/'icon.png.b64').read_text()))"
cd sur/desktop-tauri
npm install --no-audit --no-fund --save-exact @tauri-apps/cli@2.12.0
npx tauri icon src-tauri/icons/icon.png
npx tauri bundle --help
APPIMAGE_EXTRACT_AND_RUN=1 NO_STRIP=1 npx tauri bundle --bundles appimage --no-binary-patching --config '{"bundle":{"resources":[]}}'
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
  echo 'Tauri package did not preserve exact reviewed ELF bytes; held.'
  find "$INSPECT/squashfs-root/usr/bin" -maxdepth 1 -type f -exec sha256sum {} +
  exit 1
fi
echo "Exact reviewed ELF inside AppImage: ${matches[0]}"
file "${matches[0]}"
readelf --version-info "${matches[0]}" | grep -o 'GLIBC_[0-9.]*' | sort -V | tail -1
echo 'Packaged WebKit GTK libraries:'
find "$INSPECT/squashfs-root" -name 'libwebkit2gtk-4.1.so*' -o -name 'libjavascriptcoregtk-4.1.so*' -o -name 'libgtk-3.so*'
rm -rf "$INSPECT"
test "$(find "$OUT" -maxdepth 1 -type f | wc -l)" -eq 1
echo "APPIMAGE_PATH=$IMG" >> "$GITHUB_ENV"
