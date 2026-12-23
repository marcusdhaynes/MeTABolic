#!/usr/bin/env bash
# Match the exact served-path filter of actions/upload-pages-artifact@v4.
# Reject links instead of dereferencing any unapproved path outside the web root.
set -euo pipefail
src="$1" dst="$2"
test -d "$src" && test -f "$src/index.html"
if [ -n "$(find "$src" -type l -print -quit)" ]; then
  echo "Qualified web contains symlink; refusing content publication" >&2; exit 1
fi
if [ -n "$(find "$src" -type f -links +1 -print -quit)" ]; then
  echo "Qualified web contains hardlink; refusing content publication" >&2; exit 1
fi
test ! -e "$dst"
tar --dereference --hard-dereference --directory "$src" -cf "$dst" \
  --exclude=.git --exclude=.github --exclude='.[^/]*' .
