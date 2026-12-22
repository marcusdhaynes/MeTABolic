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
# --test-force-exit when supported: on windows-latest the test process
# otherwise never exits (hangs in this stage, exit 124 via timeout).
# Capture + annotate the TAP tail either way so the hang point is visible
# in check-run annotations (logs are not readable unauthenticated).
FORCE_EXIT=""; node --help 2>/dev/null | grep -q -- '--test-force-exit' && FORCE_EXIT=--test-force-exit
echo "::notice title=SUR bundle stage::node tests force_exit=${FORCE_EXIT:-unsupported}"
TESTLOG=$(mktemp); set +e
if command -v timeout >/dev/null 2>&1; then timeout 120 node --test $FORCE_EXIT --test-reporter=tap sur/tests/sur.test.mjs sur/tests/health-shim.test.mjs >"$TESTLOG" 2>&1; else node --test $FORCE_EXIT --test-reporter=tap sur/tests/sur.test.mjs sur/tests/health-shim.test.mjs >"$TESTLOG" 2>&1; fi
rc=$?; set -e; cat "$TESTLOG"
# TAP tail annotation only on failure: on success it crowds the verified
# notices out of the check-run annotation cap.
if [ $rc -ne 0 ]; then "$PY" sur/tools/ci-annotate.py "$TESTLOG" test 2>/dev/null || true; fi
if [ $rc -ne 0 ]; then echo "::error title=SUR bundle tests FAILED::node --test exited $rc"; exit $rc; fi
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
