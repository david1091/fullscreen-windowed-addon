#!/usr/bin/env bash
# Build the Chrome extension package from a committed revision (default: HEAD).
# The zip contains only the chrome/ folder, with manifest.json at its root,
# ready for the Chrome Web Store or to unzip and "Load unpacked".
set -euo pipefail
cd "$(dirname "$0")/.."
rev="${1:-HEAD}"
version=$(git show "$rev:chrome/manifest.json" | sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p')
mkdir -p dist
out="dist/fullscreen-windowed-chrome-$version.zip"
rm -f "$out"
git archive --format=zip -o "$out" "$rev:chrome"
echo "$out"
sha256sum "$out"
