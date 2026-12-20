# Fullscreen Windowed — Chrome (v1.0.0)

Shows any image, GIF or video filling **the whole browser window**, not the monitor. Same features as the Firefox version (see [`../firefox/README.md`](../firefox/README.md) for the full feature list, viewer keys, options and technical notes); this file lists what is specific to Chrome.

Works in Chrome 120 or later and other Chromium browsers (Edge, Brave, Opera, Vivaldi).

## Install (for testing)
1. Unzip the archive (or use the `chrome/` folder of the repository) into a folder you will keep.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the folder that contains `manifest.json`.

After changing the files, click the extension's reload icon in `chrome://extensions` and reload the open tabs.
To use it on local `file://` pages, open the extension's **Details** and turn on **Allow access to file URLs**.

## Differences from Firefox
- **Shortcut to open the viewer** (Alt+Shift+F by default): Chrome does not let extensions change it, so the options page shows the current one and its button opens `chrome://extensions/shortcuts`, where it is changed. If Alt+Shift+F is already used by another extension, Chrome leaves it unassigned: set it there.
- **Context menu on ignored pages**: Chrome has no event when the menu opens, so the entries are hidden or shown when the active tab or its URL changes. If one shows anyway, clicking it does nothing on an ignored page.
- **Right-click a video**: only where the site shows Chrome's own menu (on players with a custom menu, such as YouTube, use the floating button or the shortcut).
- **Closed shadow roots** are opened with `chrome.dom.openOrClosedShadowRoot` (Firefox: `element.openOrClosedShadowRoot`).
- Background is a service worker (`background.js` loads `common.js` with `importScripts`); messages are answered with `sendResponse`, since Chrome ignores a Promise returned by an `onMessage` listener.
- Permission `contextMenus` instead of Firefox's `menus`; no `browser_specific_settings`.

The rest of the code (`common.js`, `content.js`, `content.css`, `popup.*`, `options.*`) is the Firefox code with those changes; keep both folders in sync when fixing a bug.

## Tests
`tests/run-chrome-ext.cjs` loads this folder as an unpacked extension in Chromium (Playwright) and checks the floating button, the viewer opened from the background (shortcut / popup / context-menu paths), a video in a closed shadow root, the ignore list and the options page. See [`../tests/README.md`](../tests/README.md).

## Changelog
- **1.1.0** — "Ignore this whole site" button in the toolbar popup: ignores the page's whole domain and all its subdomains (e.g. `instagram.com` from `www.instagram.com/reels/…`); if the page was ignored by its exact-page rule, that rule is replaced by the site rule.
- **1.0.0** — First Chrome version, with the features of Firefox 1.0.0: images, GIFs and videos (including embedded/iframe players), video timeline, skip and volume, custom viewer keys, ignored pages.
