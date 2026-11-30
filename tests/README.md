# Tests

Test pages load `firefox/common.js`, `firefox/content.js` and `firefox/content.css` directly, with `stub.js` (or an inline stub) standing in for the WebExtension APIs (`browser.i18n`, `browser.storage`, `browser.runtime`). Shadow roots are forced to `open` so the tests can inspect the viewer. They run in Chromium; they check the content-script logic, not Firefox itself.

## Assets

- `big.png` — 1600×900 image
- `small.gif` — 80×60 animated GIF
- `clip.webm` — 640×360, 6 s test video

## Single-frame pages (no server needed)

Open with Chrome headless and dump the DOM; each page appends a `<pre id="result">` report:

```sh
google-chrome --headless=new --allow-file-access-from-files --autoplay-policy=no-user-gesture-required \
  --window-size=1280,720 --virtual-time-budget=8000 --dump-dom file://$PWD/tests/video.html
```

| Page | Covers |
|---|---|
| `test.html` | Image viewer: window-sized overlay, GIF upscaling, navigation, actual size, close, auto-open |
| `hover.html` | Floating button position/hiding (DuckDuckGo-like grid, Instagram-like overlays, `stopPropagation` pages) |
| `settings.html` | Settings applied live: custom skip seconds (button icon/tooltip, seeking), custom viewer keys and the Esc fallback, ignored page hides the floating button |
| `shadow.html` | Floating button on the visible, uncovered part of a clipped video under a sticky header and cookie bar; videos in a shadow root, with `pointer-events:none` under 20 overlays; shadow-root video promoted with the injected CSS (checked against `content.css`); background click does not close |
| `assets.html` | Page assets ignored (header logo, avatar, alt "logo", `/icons/` path, image in a button, strip, large image shown at 32 px, SVG) while content stays (photo, thumbnail under a play icon, large image with class `logo`); gallery count; option off |
| `hostile.html` | Site CSS that overrides the extension's (`#v {… !important}`) in a scaled container: open, actual size, the site rewriting the inline style, and restore on close. Open also with `?nopopover` (no top layer: the measured correction must still place the video) |
| `live.html` | Timeline for live streams (faked state on a real `<video>`): absurd Twitch-like duration, MediaSource default seekable range, buffer-only window → hidden; DVR window → shown with −m:ss tips; stalled live seek → returns and hides; normal video on the same element afterwards → shown |
| `video.html` | Video viewer: top-layer promotion inside a transformed/clipped container, play/pause (Space, click), time label, timeline click/drag seek, ±5 s buttons and J / L / Shift+← keys, volume (M, Shift+↑/↓, slider, wheel, mute button), player restyling, gallery, restore on close |

## Multi-origin pages (iframes)

These need three origins. From the repository root:

```sh
python3 -m http.server 8001 --bind 127.0.0.1 &
python3 -m http.server 8002 --bind 127.0.0.1 &
python3 -m http.server 8003 --bind 127.0.0.1 &
npm install puppeteer     # or set PUPPETEER_MODULE to an existing install
node tests/run-iframe.cjs # top.html → mid.html (8002) → player.html (8003)
node tests/run-hover.cjs  # top2.html + preview.html
```

`CHROME_PATH` can point to a Chrome binary; otherwise Puppeteer's bundled browser is used.

| Script | Covers |
|---|---|
| `run-iframe.cjs` | Runs twice, the first time with CSS `zoom: 0.5` on the iframe's container (`top.html?zoom`): the expanded iframe must still match the window. Image behind a player iframe is not picked; forged `expand` requests are ignored; shortcut expands nested cross-origin iframes to the full window; key forwarding; Esc restores |
| `run-hover.cjs` | Floating button inside a nested iframe (real mouse); YouTube-like hover preview ignored in favour of the thumbnail; viewer closes with a message when the site hides the video |

Headless Chrome with `--virtual-time-budget` stalls `postMessage` between out-of-process iframes, so the multi-origin tests use Puppeteer in real time.

## Chrome extension (end to end)

`run-chrome-ext.cjs` loads `chrome/` as an unpacked extension in Chromium with Playwright (extensions need a headed browser, hence `xvfb-run` on a server). From the repository root:

```sh
python3 -m http.server 8001 --bind 127.0.0.1 &
xvfb-run -a node tests/run-chrome-ext.cjs   # page: tests/chrome-ext.html
```

It checks: service worker starts; floating button; viewer opened through the background (`send` → content script, the path of the shortcut, popup and context menu) and closed with Esc; a video inside a **closed** shadow root promoted and restored (`chrome.dom.openOrClosedShadowRoot`); ignore list (button hidden, `fsw-status` answered after reload); options page (shortcut shown, Chrome shortcuts button); no errors in the page or the service worker.
