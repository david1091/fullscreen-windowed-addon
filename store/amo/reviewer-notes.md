# Notes for the AMO reviewer

Paste into "Notes to Reviewer" when submitting a version.

---

Fullscreen Windowed shows the image or video under the pointer filling the browser window (not the screen).

**Source code**: all files are plain, hand-written JavaScript/HTML/CSS. Nothing is minified, transpiled, bundled or generated, and there are no third-party libraries. No remote code is loaded and no network requests are made by the extension. No data is collected (`data_collection_permissions: none`).

**Permissions**
- `host_permissions: <all_urls>` and the content script on all frames: the add-on has to find images and videos on any page the user views, including players embedded in cross-origin iframes (the viewer opened in an iframe asks its parent frames to expand that iframe to the window).
- `scripting`: injects the same content script into tabs that were already open before the add-on was installed or updated, when the user invokes it there.
- `menus`: "View image / video window-fullscreen" and "Open page media viewer" context-menu entries (hidden on pages the user chose to ignore).
- `storage`: user settings (options page).

**How to test**
1. Open any page with photos (e.g. a Wikipedia article) and hover a large image: a button appears at its top-right corner. Click it.
2. In the viewer: mouse wheel zooms, ← → move between the page's images and videos, Esc closes.
3. Open a page with a video (e.g. a YouTube video), hover it and click the button, or press Alt+Shift+F. The toolbar has a timeline, skip buttons and volume.
4. Toolbar button → popup with Maximize / Ignore this page / Options.

**Frame messaging security**: postMessage requests from a child frame to expand itself are only honoured when the same random nonce is also relayed by the background script (`fsw-auth` in background.js / content.js), so page scripts cannot make an iframe cover the window.
