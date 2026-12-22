#!/usr/bin/env bash
set -euo pipefail; cd "$(dirname "$0")/.."
# Pick a real Python. On windows-latest `python3` can resolve to a stub that
# hangs (runs 50928362264 + 50929740513: desktop-windows sat in this script
# >10min while ubuntu/macos finished in ~1s), so prefer `python` under
# MINGW/MSYS and timeout-guard every probe where timeout exists.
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
echo "::notice title=SUR bundle stage::picking python on $(uname -s)"
PY=$(pick_py); echo "PY=$PY"
"$PY" -c 'import sys; print(sys.executable, sys.version)'
echo "::notice title=SUR bundle stage::node tests"
node --version
if command -v timeout >/dev/null 2>&1; then timeout 180 node --test sur/tests/sur.test.mjs sur/tests/health-shim.test.mjs; else node --test sur/tests/sur.test.mjs sur/tests/health-shim.test.mjs; fi
echo "::notice title=SUR bundle stage::prepare interface"
bash sur/prepare.sh
echo "::notice title=SUR bundle stage::secret scan"
if command -v timeout >/dev/null 2>&1; then timeout 180 "$PY" sur/tools/secret-scan.py sur/dist/interface .; else "$PY" sur/tools/secret-scan.py sur/dist/interface .; fi
echo "::notice title=SUR bundle stage::build bundle"
rm -rf sur/dist/bundle && mkdir -p sur/dist/bundle
node sur/tools/build-bundle.mjs --src sur/dist/interface --out sur/dist/bundle --version 1.0.0 --build "${GITHUB_RUN_NUMBER:-1}" --created "$(date -u +%FT%TZ)" --blob-base https://marcusdhaynes.github.io/MeTABolic/sur/objects/
# containers need interface too (bundled fallback) - same tarball
cp -R sur/dist/interface sur/dist/bundle/interface
"$PY" sur/tools/verify-artifact.py bundle sur/dist/bundle
echo "::notice title=SUR bundle stage::tar"
if command -v timeout >/dev/null 2>&1; then timeout 300 tar -czf sur/dist/sur-bundle.tar.gz -C sur/dist/bundle .; else tar -czf sur/dist/sur-bundle.tar.gz -C sur/dist/bundle .; fi
ls -l sur/dist/sur-bundle.tar.gz && cat sur/dist/bundle/bundled-release.json
echo "::notice title=SUR bundle verified::$(ls -l sur/dist/sur-bundle.tar.gz | tr '\n' ';' | sed 's/%/%25/g')"
