#!/usr/bin/env bash
# Entry point the live .github/workflows/sur-matrix.yml calls
# (`bash sur/build-android.sh || echo "not present yet"`). It did not exist,
# so the android job went green in ~1s having built nothing (run 50928362264).
# This delegates to the real, artifact-verifying build and re-emits the
# result as a check-run annotation, because the workflow's `|| echo` masks
# the exit code and job logs are not readable unauthenticated. A green job
# is only honest with a ::notice:: "SUR android verified" annotation here;
# any failure emits ::error:: and exits non-zero.
set -uo pipefail
cd "$(dirname "$0")/.."
LOG=$(mktemp)
bash sur/android/build-apk.sh >"$LOG" 2>&1; rc=$?
cat "$LOG"
PY=python3; "$PY" -c 'import sys' >/dev/null 2>&1 || PY=python
if [ $rc -ne 0 ]; then
  "$PY" sur/tools/ci-annotate.py "$LOG" error 2>/dev/null || true
  echo "::error title=SUR android FAILED::sur/android/build-apk.sh exited $rc; the live workflow's || echo masks this, so this annotation is the failure signal"
  exit $rc
fi
APK=$(ls sur/android/app/build/outputs/apk/release/*.apk 2>/dev/null | head -1)
if [ -z "$APK" ] || [ ! -s "$APK" ]; then
  echo "::error title=SUR android FAILED::build script exited 0 but no non-empty APK at sur/android/app/build/outputs/apk/release/"
  exit 1
fi
INFO=$(ls -l "$APK" | tr '\n' ';' | sed 's/%/%25/g')
"$PY" sur/tools/ci-annotate.py "$LOG" notice 2>/dev/null || true
echo "::notice title=SUR android verified::$INFO"
