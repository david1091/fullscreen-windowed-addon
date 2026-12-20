# Fullscreen Windowed — Firefox (v1.0.0)

Shows any image, GIF or video filling **the whole browser window**, not the monitor.

## Install (for testing)
1. Unzip the archive.
2. Open `about:debugging#/runtime/this-firefox`.
3. Click **"Load Temporary Add-on…"** and pick `manifest.json` (or **Reload** if already loaded).

A temporary add-on is removed when Firefox closes. For a permanent install, sign it on addons.mozilla.org (it can be uploaded as "unlisted").

## Opening the viewer
- **Floating button** in the top-right corner of an image or video on hover.
- **Right-click an image → "View image window-fullscreen"**.
- **Right-click a video → "View video window-fullscreen"** (only where the site shows Firefox's own menu; on players with a custom menu, such as YouTube, use the floating button or the shortcut).
- **Right-click the page → "Open page media viewer"** (also detects CSS background images).
- **Alt+Shift+F** (customizable): opens the media under the cursor (or the largest visible one); toggles the viewer closed if already open.
- **Toolbar button** → popup with three entries:
  - **Maximize**: same as the shortcut (works even on ignored pages).
  - **Ignore this page / Stop ignoring this page**: adds an exact-page rule to the ignore list, or removes every rule that matches the current page (the popup shows which rule is responsible).
  - **Options**.

## Inside the viewer
| Action | Control |
|---|---|
| Previous / next media on the page | ← → (or the buttons) |
| Play / pause video | Space, K, click on the video, or the ▶/❚❚ button |
| Skip back / forward (5 s by default) | J / L, Shift+← / Shift+→, or the ⟲ / ⟳ buttons |
| Volume / mute | Shift+↑ / Shift+↓ (5 % steps), M, the speaker button, or click / drag / mouse wheel on the volume slider |
| Seek to any point | Click or drag the timeline above the toolbar (hover shows the time) |
| Zoom | Mouse wheel, + / − |
| Fit to window / actual size | 0 / 1, or double-click |
| Pan enlarged media | Drag, ↑ ↓ |
| Open the original in a new tab | O (not available for streamed `blob:` videos) |
| Close | Esc (or the key set in Options) or the ✕ button. Clicking outside the media does not close the viewer |

For videos, the toolbar shows elapsed / total time (or LIVE for live streams) and a timeline with played and buffered progress. Live streams with a rewind window (YouTube) can be seeked within it (the hover time is shown as an offset from the live edge). The timeline is hidden, and the skip controls disabled, when the video can't be seeked: live streams without a rewind window (Twitch), detected by an infinite or absurd duration and a seekable range that is only the downloaded buffer or under 30 s. As a safety net, if a seek in a live stream hasn't completed after 5 s, playback returns to where it was and the timeline is hidden for that stream. The toolbar and cursor auto-hide after 2.5 s without mouse movement.

## Options
Opened from the popup or `about:addons` → Fullscreen Windowed → Options (in a tab):
- **General**: floating button, ignore page assets (on by default, see below), minimum media size, upscale small media, crisp (pixel-art) scaling for images, background opacity.
- **Video**: seconds skipped by the skip buttons / keys (1–600; the number is drawn in the button icons).
- **Shortcut to open the viewer**: click the box and press a new combination (must include Ctrl or Alt). Saved with `commands.update`, so it is the same setting as about:addons → ⚙ → Manage Extension Shortcuts. Combinations Firefox rejects are reported.
- **Keys inside the viewer**: every action (close, play/pause, skip, mute, volume up/down, previous/next, first/last, zoom, fit, actual size, pan, open original) can have any number of keys. A key belongs to one action only: assigning it elsewhere moves it, and the page says so. Esc always closes the viewer unless it is assigned to another action. Toolbar tooltips show the current key.
- **Ignored pages**: on matching pages the floating button, the keyboard shortcut and the context-menu entries are disabled; the popup's *Maximize* still works. Rule formats:
  - `example.com` — the site and all its subdomains (`*.example.com` is the same)
  - `example.com/videos/*` — URL pattern; `*` matches anything, scheme optional
  - `www.example.com/page?id=1` — that exact page (`#hash` ignored); pasting a full URL stores it in this form

  The check uses the tab's top-level URL, so it also covers embedded players in iframes, and follows single-page navigation (YouTube etc.).

UI languages: English (default) and Spanish.

## Technical notes
- **Page assets** (option *Ignore icons, logos, avatars…*): an image is skipped by the floating button, the shortcut and the gallery when it is a thin strip (aspect ratio above 6:1), or, if its longest side is under 400 px, when it is an SVG, when its URL path, class/id (its own or of its two parents) or alt/title contain words such as icon, logo, avatar, emoji, sprite, badge, flag, button, share, banner, ad…, or when it sits in interface elements (buttons, menus, navigation, toolbars, tabs, the page header/footer). Under the pointer, a skipped image lets the media below it be used (a thumbnail under a play icon). Independently of the option, an image shown smaller than 48 px no longer counts as big because of its natural size. The context menu's *View image* opens any image.
- Geometry of the promoted `<video>` / `<iframe>` is also written as inline `!important` declarations (`StyleLock`), which beat any site stylesheet rule regardless of its selector; content.css alone lost against rules like `#player video {transform: none !important}`. The lock re-applies its values if the site changes them and, on close, restores the site's own inline values (as last set by the site).
- After positioning, the video's real rectangle is measured. If something still distorts it (an ancestor transform when the top layer is unavailable, an unreadable zoom), the affine distortion (`screen = a·css + b`) is computed and compensated.
- CSS `zoom` on an ancestor still applies to an element in the top layer, so a promoted `<video>` or `<iframe>` gets a compensating `zoom` (`--fsw-z`, computed from `currentCSSZoom`) that gives it the same effective zoom as `<html>`. Without it, an iframe inside a zoomed container was expanded to a multiple of the window size.
- Volume and mute are set on the page's own `<video>`, so they remain after closing the viewer.
- Media detection looks inside shadow roots (`openOrClosedShadowRoot`, available to Firefox content scripts, so closed roots too). If the hit test finds nothing, the `<video>` elements inside the layers under the pointer are checked by geometry, which catches videos with `pointer-events: none` or buried under many overlays. A video promoted from a shadow root gets a copy of the `content.css` video rule injected into that root, because document stylesheets don't reach it.
- The floating button goes in the top-right corner of the media's *visible* rectangle (clipped by the viewport and by ancestors with `overflow` other than `visible`), and is moved down until the spot is not covered by something outside the player (sticky header, cookie banner).
- `common.js` holds what background, content script, options and popup share: default settings, default keymap, key-combo format and ignore-rule matching. Key combos are `[Ctrl+][Alt+][Meta+][Shift+]Key`; single printable characters are matched by the character itself (no Shift, letters case-insensitive), so `+` works on any layout.
- Ignore state: content scripts ask the background (`fsw-status`) because an iframe cannot read its top page's URL; the background pushes `fsw-ignored` when the tab URL or the ignore list changes.
- Manifest V3 (Firefox 140+). Code uses `browser ?? chrome` so the Chrome port is nearly direct.
- **Images** are rendered in a new `<img>` inside the viewer (top layer via the Popover API, closed Shadow DOM).
- **Videos** are not cloned: the page's own `<video>` element is promoted to the top layer with the Popover API. This keeps streaming players (MediaSource / `blob:` URLs: YouTube, Instagram, X…) working and preserves playback position, audio and state. On close it returns to its place with the page's styles untouched.
  - Top-layer stacking: backdrop host → page `<video>` → viewer host (transparent input stage + toolbar).
  - Geometry is applied through custom properties (`--fsw-w`, `--fsw-h`, `--fsw-t`) read by `content.css` with `!important`, so players that rewrite the video's inline `width`/`height` can't override it. A `MutationObserver` restores the properties if a player replaces the whole `style` attribute.
  - Adaptive streams change resolution mid-play; the `resize` event keeps the on-screen size stable.
  - A paused video moved into the top layer may show an empty frame until the next repaint, so its opacity is nudged for one frame.
- The floating-button host is styled with explicit `!important` declarations instead of `all: initial !important`, because the latter would pin `left`/`top`/`display` and keep the button from moving or hiding.
- Animated GIF, WebP and APNG keep animating.
- **Iframes** (embedded players such as Vimeo, YouTube embeds or third-party video hosts, possibly nested): the content script runs in every frame (`all_frames`, `match_about_blank`).
  - Media detection treats an `<iframe>` as opaque, so the image *behind* a player iframe is never picked by mistake.
  - The frame that holds the media opens the viewer in its own viewport and asks its parent to expand it. Each ancestor promotes the `<iframe>` element to the top layer at full viewport size and asks its own parent to do the same, up to the top frame.
  - Child → parent messages use `postMessage`; the parent identifies the `<iframe>` by `event.source`. An expand request is honoured only if the same random nonce also arrives relayed by the background script (`fsw-auth`), so page scripts or ad iframes cannot make themselves cover the window.
  - The shortcut / toolbar button is delivered to the top frame, which delegates to the iframe under the pointer (or the largest visible iframe) with translated coordinates. Viewer keys pressed while focus is in an ancestor frame are forwarded down.
  - Context-menu actions are sent to the frame that was right-clicked.

## Known limitations
- Thumbnails are images: on YouTube/Instagram grids the video does not exist in the page until it is opened, so only the thumbnail can be shown.
- YouTube home-page hover previews are ignored (YouTube tears the preview down as soon as the pointer leaves the thumbnail); the thumbnail image is used instead.
- If a site hides or removes a video while it is in the viewer, the viewer closes with a message instead of showing an empty screen.

## Changelog
- **1.1.0** — "Ignore this whole site" button in the toolbar popup: ignores the page's whole domain and all its subdomains (e.g. `instagram.com` from `www.instagram.com/reels/…`); if the page was ignored by its exact-page rule, that rule is replaced by the site rule.
- **1.0.0** — First stable release, published together with the Chrome version (same features and version number in both browsers). No functional changes from 0.7.2.
- **0.7.2** — Declare Firefox for Android 142 as minimum (`gecko_android`): Android only supports `data_collection_permissions` from 142, which made addons.mozilla.org warn about the shared minimum of 140.
- **0.7.1** — Final add-on ID `fullscreen-windowed@david1091` for addons.mozilla.org (settings from earlier test installs, which used another ID, are not carried over); fix images embedded as `data:` URLs being taken for page assets (short words like "ad" or "icon" appear by chance in their base64 content).
- **0.7.0** — Ignore icons, logos, avatars, buttons, SVG graphics, strips and other page assets (option, on by default); an icon over a thumbnail lets the thumbnail be used.
- **0.6.1** — Maximized videos keep the right size and position even when the site's CSS overrides the extension's (strong selectors with `!important`) or something distorts the element; the expanded iframe is protected the same way.
- **0.6.0** — Volume control for videos (speaker button, slider with wheel support, M / Shift+↑ / Shift+↓, customizable); fix maximized iframe players and videos inside a CSS-zoomed container being sized and positioned wrongly.
- **0.5.2** — Timeline hidden on live streams that can't be rewound (Twitch-style), instead of freezing the stream when clicked; live hover time shown as −m:ss from the live edge.
- **0.5.1** — Floating button always placed on the visible, uncovered part of the media (sticky headers, cookie bars and clipping players such as ok.ru no longer push it off the video); videos inside shadow DOM (including closed roots), with `pointer-events: none` or under many overlay layers are detected (vkvideo.ru-style players); clicking outside the media no longer closes the viewer.
- **0.5.0** — Toolbar popup (Maximize / Ignore this page / Options); configurable skip seconds; customizable viewer keys and global shortcut; ignored pages list (domain, wildcard and exact-page rules) that disables the floating button, shortcut and context menu; options page opens in a tab.
- **0.4.0** — Video timeline (click or drag to seek, hover time preview, buffered progress, live DVR window); ±5 s skip buttons and J / L / Shift+arrow shortcuts (also forwarded into iframes).
- **0.3.0** — Iframe support (nested and cross-origin embedded players: Vimeo, YouTube embeds, video hosts); image behind a player iframe no longer picked; YouTube hover previews ignored; viewer closes with a message if the site removes the video.
- **0.2.0** — Video support (hover button, context menu, shortcut, gallery navigation mixing images and videos); play/pause button, Space/K and click-to-toggle; elapsed/total time display.
- **0.1.1** — Fix floating button appearing at a fixed spot outside the image and not hiding; detect images under deeper overlay stacks (Instagram); listen for mouse moves on `window` (capture) so pages that stop propagation don't block it.
- **0.1.0** — First version: images and GIFs.
