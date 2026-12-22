#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
OS=$(uname -s)
# Pick a real Python: windows-latest `python3` can be a hanging stub, so
# prefer `python` under MINGW/MSYS and timeout-guard probes where possible.
pick_py() {
  local cand
  case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) set -- python python3;; *) set -- python3 python;; esac
  for cand in "$@"; do
    if command -v timeout >/dev/null 2>&1; then
      timeout 15 "$cand" -c 'import sys' >/dev/null 2>&1 && { echo "$cand"; return; }
    else
      "$cand" -c 'import sys' >/dev/null 2>&1 && { echo "$cand"; return; }
    fi
  done
  echo python3
}
PY=$(pick_py); echo "PY=$PY"
echo "::notice title=SUR desktop stage::extract bundle on $OS"
mkdir -p sur/dist/bundle && tar -xzf sur/dist/sur-bundle.tar.gz -C sur/dist/bundle
mkdir -p sur/desktop-tauri/bundled && cp -R sur/dist/bundle/interface/. sur/desktop-tauri/bundled/
cp sur/dist/bundle/bundled-release.json sur/desktop-tauri/bundled/
"$PY" -c "import base64,pathlib;p=pathlib.Path('sur/desktop-tauri/src-tauri/icons');(p/'icon.png').write_bytes(base64.b64decode((p/'icon.png.b64').read_text()))"
if [ "$OS" = Linux ]; then
  sudo apt-get update
  sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential file libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
fi
command -v cargo >/dev/null || { curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal; . "$HOME/.cargo/env"; }
rustc --version; node --version
echo "::notice title=SUR desktop stage::npm install on $OS"
cd sur/desktop-tauri
npm install --no-audit --no-fund
npx tauri icon src-tauri/icons/icon.png || true
echo "::notice title=SUR desktop stage::tauri build on $OS"
npx tauri build --no-bundle
cd ../..
mkdir -p sur/desktop/dist
EXE=sur/desktop-tauri/src-tauri/target/release/metabolic-sur
[ -f "$EXE.exe" ] && EXE="$EXE.exe"
ls -l "$EXE"
case "$OS" in Linux) L=linux-x64;; Darwin) L=macos-$(uname -m);; *) L=windows-x64;; esac
D="sur/desktop/dist/MeTABolic-$L-unsigned-portable"; mkdir -p "$D"
cp "$EXE" "$D/"; cp -R sur/desktop-tauri/bundled "$D/bundled"
printf 'MeTABolic SUR container, unsigned CI build. Universal bundle bundled/; signed updates inside container.\n' > "$D/README.txt"
"$PY" -c "import shutil,sys;shutil.make_archive(sys.argv[1],'zip','sur/desktop/dist',sys.argv[2])" "$D" "$(basename "$D")"
rm -rf "$D"; ls -l sur/desktop/dist/
# --- Artifact verification: green CI must mean the app is IN the zip. ---
# Zip entry names use '/' on every OS (zipfile), Windows included.
# MSYS_NO_PATHCONV: Git Bash otherwise rewrites '/bundled/...' regex args
# to 'C:/Program Files/Git/bundled/...' (run 50936574730 windows verify).
MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' "$PY" sur/tools/verify-artifact.py zip "$D.zip" --require 'metabolic-sur(\.exe)?$' --require 'bundled/index\.html$' --require 'bundled/bundled-release\.json$' --forbid 'bundled/sw\.js$'
