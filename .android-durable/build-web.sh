#!/usr/bin/env bash
set -euo pipefail
python3 scripts/catalog.py
npm install --no-save --package-lock=false @zxing/browser@0.1.5
node scripts/vendor.mjs
node scripts/check-data.mjs
node scripts/version-shell.mjs public
test -s public/index.html
mkdir -p .android-durable/public
cp -a public/. .android-durable/public/
