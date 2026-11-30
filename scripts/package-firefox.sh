#!/usr/bin/env bash
# Build the Firefox add-on package from a committed revision (default: HEAD).
# The zip contains only the firefox/ folder, with manifest.json at its root,
# ready for addons.mozilla.org or about:debugging.
set -euo pipefail
cd "$(dirname "$0")/.."
rev="${1:-HEAD}"
version=$(git show "$rev:firefox/manifest.json" | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p')
mkdir -p dist
out="dist/fullscreen-windowed-firefox-$version.zip"
rm -f "$out"
git archive --format=zip -o "$out" "$rev:firefox"
echo "$out"
sha256sum "$out"
