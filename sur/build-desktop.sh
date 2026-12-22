#!/usr/bin/env bash
# Entry point the live .github/workflows/sur-matrix.yml calls
# (`bash sur/build-desktop.sh || echo "not present yet"`). It did not exist,
# so the desktop jobs went green in ~2s having built nothing (run
# 50928362264). This delegates to the real, artifact-verifying Tauri build
# and re-emits the result as a check-run annotation, because the workflow's
# `|| echo` masks the exit code and job logs are not readable
# unauthenticated. A green job is only honest with a ::notice::
# "SUR desktop verified" annotation here; any failure emits ::error:: and
# exits non-zero.
set -uo pipefail
cd "$(dirname "$0")/.."
LOG=$(mktemp)
bash sur/desktop/build-desktop.sh >"$LOG" 2>&1; rc=$?
cat "$LOG"
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) PY=python;; *) PY=python3;; esac
if command -v timeout >/dev/null 2>&1; then timeout 15 "$PY" -c 'import sys' >/dev/null 2>&1 || PY=python3; fi
if [ $rc -ne 0 ]; then
  "$PY" sur/tools/ci-annotate.py "$LOG" error 2>/dev/null || true
  echo "::error title=SUR desktop FAILED::sur/desktop/build-desktop.sh exited $rc on $(uname -s); the live workflow's || echo masks this, so this annotation is the failure signal"
  exit $rc
fi
ZIP=$(ls sur/desktop/dist/*.zip 2>/dev/null | head -1)
if [ -z "$ZIP" ] || [ ! -s "$ZIP" ]; then
  echo "::error title=SUR desktop FAILED::build script exited 0 but no non-empty zip at sur/desktop/dist/"
  exit 1
fi
INFO=$(ls -l "$ZIP" | tr '\n' ';' | sed 's/%/%25/g')
"$PY" sur/tools/ci-annotate.py "$LOG" notice 2>/dev/null || true
echo "::notice title=SUR desktop verified::$(uname -s) $INFO"
