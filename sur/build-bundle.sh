#!/usr/bin/env bash
set -euo pipefail; cd "$(dirname "$0")/.."
# Real interpreter test, not just `command -v`: on windows-latest `python3`
# can resolve to a stub that hangs/fails (run 50928362264 desktop-windows
# sat in this script >7min while ubuntu/macos finished it in ~1s).
PY=python3; "$PY" -c 'import sys' >/dev/null 2>&1 || PY=python
"$PY" -c 'import sys; print(sys.executable, sys.version)'
node --version; node --test sur/tests/sur.test.mjs sur/tests/health-shim.test.mjs
bash sur/prepare.sh
"$PY" sur/tools/secret-scan.py sur/dist/interface .
rm -rf sur/dist/bundle && mkdir -p sur/dist/bundle
node sur/tools/build-bundle.mjs --src sur/dist/interface --out sur/dist/bundle --version 1.0.0 --build "${GITHUB_RUN_NUMBER:-1}" --created "$(date -u +%FT%TZ)" --blob-base https://marcusdhaynes.github.io/MeTABolic/sur/objects/
# containers need interface too (bundled fallback) - same tarball
cp -R sur/dist/interface sur/dist/bundle/interface
"$PY" sur/tools/verify-artifact.py bundle sur/dist/bundle
tar -czf sur/dist/sur-bundle.tar.gz -C sur/dist/bundle .
ls -l sur/dist/sur-bundle.tar.gz && cat sur/dist/bundle/bundled-release.json
echo "::notice title=SUR bundle verified::$(ls -l sur/dist/sur-bundle.tar.gz | tr '\n' ';' | sed 's/%/%25/g')"
