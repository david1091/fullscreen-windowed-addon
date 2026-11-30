Fullscreen Windowed for **Firefox** (desktop, Firefox 140 or later): shows any image, GIF or video filling **the whole browser window**, not the monitor.

## Changes in {{VERSION}}
{{CHANGES}}

## Installation
The attached file is **not signed** by Mozilla:
- **Temporary (any Firefox)**: `about:debugging#/runtime/this-firefox` → "Load Temporary Add-on…" → pick the `.zip`. It is removed when Firefox closes.
- **Permanent, unsigned**: Firefox Developer Edition, Nightly or ESR only, with `xpinstall.signatures.required = false` in `about:config`; rename the file to `.xpi` and install it from `about:addons` → ⚙ → "Install Add-on From File…".
- **Permanent in regular Firefox**: install it from addons.mozilla.org once it is published there.

SHA-256 of the zip: `{{SHA256}}`

Features, keyboard shortcuts and the full changelog: [`firefox/README.md`](https://github.com/{{REPO}}/blob/{{TAG}}/firefox/README.md).
