#!/usr/bin/env bash
# Interface = exactly what web build produces, minus sw.js. Web source untouched.
set -euo pipefail; cd "$(dirname "$0")/.."
DST="$PWD/sur/dist/interface"; rm -rf "$DST"; mkdir -p "$DST"
cp -R public/. "$DST/"; rm -f "$DST/sw.js"
test -f "$DST/index.html"; test ! -e "$DST/sw.js"
# No `du -sb`: GNU-only flag, suspect in the windows-latest bundle hang.
echo "interface files: $(find "$DST" -type f | wc -l)"
