/* Fullscreen Windowed — content script
 * Shows images, GIFs and videos filling the whole browser window (not the monitor).
 */
(() => {
  'use strict';
  if (window.__fswInjected) return;           // guard against double injection
  window.__fswInjected = true;

  // The script runs in every frame. Media inside an iframe is shown by the
  // iframe's own instance, which then asks its ancestors to make the <iframe>
  // element fill the window (see "Frame bridge").
  const IS_TOP = window.top === window;

  const api = globalThis.browser ?? globalThis.chrome;
  const shared = globalThis.fswShared;   // common.js, loaded before this script
  const t = (key, subs) => {
    try { return api.i18n.getMessage(key, subs) || key; } catch (_) { return key; }
  };

  /* ------------------------------------------------------------------ */
  /* Settings                                                            */
  /* ------------------------------------------------------------------ */
  const DEFAULTS = shared.DEFAULTS;   // see common.js
  const settings = { ...DEFAULTS };
  let keyActions = shared.reverseKeymap(DEFAULTS.keymap);   // combo -> viewer action
  // True when the tab's page matches the user's ignore list: no floating
  // button and the shortcut does nothing. The background decides, since an
  // iframe cannot read its top page's URL.
  let pageIgnored = false;

  function settingsChanged() {
    keyActions = shared.reverseKeymap(settings.keymap);
    if (!settings.hoverButton || pageIgnored) hideHover();
    if (viewer) viewer.applySettings();
  }

  function refreshIgnored() {
    try {
      Promise.resolve(api.runtime.sendMessage({ type: 'fsw-status' }))
        .then((r) => { if (r && typeof r.ignored === 'boolean') setIgnored(r.ignored); })
        .catch(() => {});
    } catch (_) { /* no background (tests) */ }
  }

  function setIgnored(v) {
    pageIgnored = v;
    if (v) hideHover();
  }

  try {
    Promise.resolve(api.storage.local.get(DEFAULTS))
      .then((s) => { Object.assign(settings, s); settingsChanged(); })
      .catch(() => {});
    api.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      for (const [k, { newValue }] of Object.entries(changes)) {
        if (k in DEFAULTS) settings[k] = newValue ?? DEFAULTS[k];
      }
      settingsChanged();
    });
  } catch (_) { /* storage unavailable: keep defaults */ }
  refreshIgnored();

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const isOurs = (el) => !!el && typeof el.localName === 'string' && el.localName.startsWith('fsw-');
  const canPopover = typeof HTMLElement.prototype.showPopover === 'function';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function h(tag, props = {}, children = []) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v);
    }
    for (const c of children) if (c) el.append(c);
    return el;
  }

  function icon(paths, { fill = false } = {}) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('fill', fill ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.append(p);
    }
    return svg;
  }

  // Circular arrow with the number of seconds inside (skip back / forward).
  function skipIcon(dir, secs) {
    const svg = icon(dir < 0
      ? ['M4.5 12a7.5 7.5 0 1 0 2.2-5.3', 'M6.5 2.8v4h4']
      : ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M17.5 2.8v4h-4']);
    const txt = document.createElementNS(SVG_NS, 'text');
    txt.setAttribute('x', '12');
    txt.setAttribute('y', '15.6');
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('fill', 'currentColor');
    txt.setAttribute('stroke', 'none');
    const digits = String(secs).length;
    txt.setAttribute('font-size', digits < 2 ? '9.5' : digits < 3 ? '8' : '6');
    txt.setAttribute('font-weight', '700');
    txt.setAttribute('font-family', 'system-ui, sans-serif');
    txt.textContent = String(secs);
    svg.append(txt);
    return svg;
  }
  const ICONS = {
    expand: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
    prev: ['M15 5l-7 7 7 7'],
    next: ['M9 5l7 7-7 7'],
    minus: ['M5 12h14'],
    plus: ['M12 5v14', 'M5 12h14'],
    fit: ['M8 3H5a2 2 0 0 0-2 2v3', 'M16 3h3a2 2 0 0 1 2 2v3', 'M8 21H5a2 2 0 0 1-2-2v-3', 'M16 21h3a2 2 0 0 0 2-2v-3'],
    open: ['M14 4h6v6', 'M20 4l-9 9', 'M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'],
    close: ['M6 6l12 12', 'M18 6L6 18'],
    play: ['M7 4.5v15l12-7.5z'],
    volHigh: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4 4 0 0 1 0 6', 'M18 6.5a7.5 7.5 0 0 1 0 11'],
    volLow: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4 4 0 0 1 0 6'],
    volMute: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M16 9.5l5 5', 'M21 9.5l-5 5'],
    pause: ['M8 5v14', 'M16 5v14']
  };

  function fmtTime(sec) {
    if (!Number.isFinite(sec)) return '--:--';
    sec = Math.max(0, Math.floor(sec));
    const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
    const p = (n) => String(n).padStart(2, '0');
    return hh ? `${hh}:${p(mm)}:${p(ss)}` : `${mm}:${p(ss)}`;
  }

  // Seek step of the skip buttons / keys (seconds).
  const skipSecs = () => clamp(Math.round(Number(settings.skipSeconds)) || DEFAULTS.skipSeconds, 1, 3600);

  // Label of the first key bound to a viewer action, for button tooltips.
  function keyHint(action) {
    const combo = (shared.normalizeKeymap(settings.keymap)[action] || [])[0];
    return combo ? shared.comboLabel(combo, { Space: t('keySpace') }) : '';
  }
  const withHint = (label, action) => {
    const k = keyHint(action);
    return k ? `${label} (${k})` : label;
  };

  // Put an element in the browser's top layer when supported, so it sits above
  // any z-index, transform or modal the page may use. Calling it again on an
  // element that is already shown moves it to the top of the top layer.
  function raiseTopLayer(el) {
    if (!el.isConnected) document.documentElement.appendChild(el);
    if (!canPopover) return;
    try {
      if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual');
      if (el.matches(':popover-open')) el.hidePopover();
      el.showPopover();
    } catch (_) { /* fall back to z-index */ }
  }

  // Base style for hosts whose geometry never changes after creation.
  // NOTE: `all:initial!important` overrides any later non-important inline
  // property (left/top/display...), so it is only used where every property is
  // set once, right here, with !important.
  const HOST_BASE = 'all:initial!important;position:fixed!important;z-index:2147483647!important;' +
    'margin:0!important;padding:0!important;border:0!important;background:transparent!important;' +
    'overflow:visible!important;color-scheme:dark!important;';
  const HOST_FULL = HOST_BASE + 'inset:0!important;width:100%!important;height:100%!important;' +
    'max-width:none!important;max-height:none!important;display:block!important;';

  /* ------------------------------------------------------------------ */
  /* Media detection                                                     */
  /* A media item is { kind: 'image' | 'video', url, el }.               */
  /* ------------------------------------------------------------------ */
  const URL_RE = /url\(\s*(['"]?)(.*?)\1\s*\)/;

  function bgUrl(el) {
    if (!(el instanceof Element) || el === document.documentElement || el === document.body) return null;
    const bg = getComputedStyle(el).backgroundImage;
    if (!bg || bg === 'none') return null;
    const m = bg.match(URL_RE);
    return m && m[2] ? m[2] : null;
  }

  function imgUrl(img) {
    return img.currentSrc || img.src || null;
  }

  // Hover-preview players that the site hides as soon as the pointer leaves the
  // thumbnail (e.g. YouTube's home page). They are ignored, so the thumbnail
  // image underneath is used instead.
  const PREVIEW_PLAYERS = 'ytd-video-preview, #video-preview, #inline-preview-player, ytd-moving-thumbnail-renderer';

  const isFrame = (el) => el instanceof HTMLIFrameElement || (el instanceof HTMLElement && el.localName === 'frame');

  /* Shadow DOM: many players put their <video> inside a shadow root, often a
   * closed one. Chrome lets content scripts open closed roots through
   * chrome.dom.openOrClosedShadowRoot (Firefox: element.openOrClosedShadowRoot). */
  const openShadow = api && api.dom && typeof api.dom.openOrClosedShadowRoot === 'function'
    ? (el) => api.dom.openOrClosedShadowRoot(el)
    : (el) => el.openOrClosedShadowRoot;
  function shadowOf(el) {
    if (isOurs(el)) return null;
    try { return openShadow(el) || el.shadowRoot || null; } catch (_) { return null; }
  }
  const composedParent = (el) => el.parentElement || (el.parentNode && el.parentNode.host) || null;
  function composedContains(a, b) {
    for (let n = b; n; n = composedParent(n)) if (n === a) return true;
    return false;
  }

  /* CSS zoom on an ancestor still applies to an element in the top layer.
   * Value of `zoom` that gives `el` the same effective zoom as <html> (where
   * the viewer's own elements live). */
  function effectiveZoom(el) {
    if (!el) return 1;
    if (typeof el.currentCSSZoom === 'number') return el.currentCSSZoom || 1;
    let z = 1;
    for (let a = el; a; a = composedParent(a)) z *= parseFloat(getComputedStyle(a).zoom) || 1;
    return z;
  }
  function counterZoom(el) {
    const z = effectiveZoom(document.documentElement) / effectiveZoom(composedParent(el));
    return Number.isFinite(z) && z > 0 ? String(Math.round(z * 1e4) / 1e4) : '1';
  }

  /* Inline `!important` declarations beat any site stylesheet rule, whatever
   * its selector (content.css alone loses against e.g. `#player video {...
   * !important}`). StyleLock writes them, puts them back if the site changes
   * them, and on release restores the element's own inline values (as the
   * site last set them). */
  class StyleLock {
    constructor(el) {
      this.el = el;
      this.props = {};
      this.saved = new Map();   // prop -> [value, priority] of the site
      this.ours = new Map();    // prop -> value as read back after writing
      this.obs = new MutationObserver(() => this.check());
      this.obs.observe(el, { attributes: true, attributeFilter: ['style'] });
    }
    set(props) {
      this.props = props;
      this.write();
    }
    write() {
      const st = this.el.style;
      for (const [p, val] of Object.entries(this.props)) {
        if (!this.saved.has(p)) this.saved.set(p, [st.getPropertyValue(p), st.getPropertyPriority(p)]);
        st.setProperty(p, val, 'important');
        this.ours.set(p, st.getPropertyValue(p));
      }
    }
    check() {
      const st = this.el.style;
      let changed = false;
      for (const p of Object.keys(this.props)) {
        const cur = st.getPropertyValue(p), pri = st.getPropertyPriority(p);
        if (cur !== this.ours.get(p) || pri !== 'important') {
          this.saved.set(p, [cur, pri]);    // the site's new value, restored on release
          changed = true;
        }
      }
      if (changed) this.write();
    }
    release() {
      this.obs.disconnect();
      const st = this.el.style;
      for (const [p, [val, pri]] of this.saved) {
        if (val) st.setProperty(p, val, pri); else st.removeProperty(p);
      }
      if (this.el.getAttribute('style') === '') this.el.removeAttribute('style');
    }
  }

  // Geometry of an element promoted to the top layer, as inline styles.
  const LOCKED_BASE = {
    position: 'fixed', right: 'auto', bottom: 'auto',
    'min-width': '0px', 'min-height': '0px', 'max-width': 'none', 'max-height': 'none',
    'margin-top': '0px', 'margin-right': '0px', 'margin-bottom': '0px', 'margin-left': '0px',
    'padding-top': '0px', 'padding-right': '0px', 'padding-bottom': '0px', 'padding-left': '0px',
    translate: 'none', rotate: 'none', scale: 'none', display: 'block', visibility: 'visible', float: 'none'
  };

  /** elementsFromPoint that also looks inside shadow roots (topmost first). */
  function deepElementsFromPoint(x, y, root = document, out = [], seen = new Set()) {
    let els;
    try { els = root.elementsFromPoint(x, y); } catch (_) { return out; }
    for (const el of els) {
      if (seen.has(el)) continue;
      // A shadow root also returns the outer elements (retargeted): those are
      // handled at the outer level.
      if (root !== document && el.getRootNode() !== root) continue;
      seen.add(el);
      const sr = shadowOf(el);
      if (sr) deepElementsFromPoint(x, y, sr, out, seen);   // the host's contents are drawn above it
      out.push(el);
    }
    return out;
  }

  /** querySelectorAll that also looks inside shadow roots. */
  function deepQueryAll(selector, root = document, out = []) {
    out.push(...root.querySelectorAll(selector));
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const sr = shadowOf(n);
      if (sr) deepQueryAll(selector, sr, out);
    }
    return out;
  }

  function mediaFromElement(el) {
    if (!el || isOurs(el)) return null;
    if (el instanceof HTMLVideoElement) {
      if (el.closest(PREVIEW_PLAYERS)) return null;
      return { kind: 'video', url: el.currentSrc || el.src || '', el };
    }
    if (el instanceof HTMLImageElement) {
      const url = imgUrl(el);
      return url ? { kind: 'image', url, el } : null;
    }
    if (el instanceof HTMLPictureElement) {
      const img = el.querySelector('img');
      return img ? mediaFromElement(img) : null;
    }
    if (typeof SVGImageElement !== 'undefined' && el instanceof SVGImageElement) {
      const raw = el.href && el.href.baseVal;
      return raw ? { kind: 'image', url: new URL(raw, document.baseURI).href, el } : null;
    }
    if (el instanceof HTMLInputElement && el.type === 'image' && el.src) {
      return { kind: 'image', url: el.src, el };
    }
    return null;
  }

  /**
   * Media under a screen point (looks through transparent overlays).
   * An iframe is opaque to this search: it returns { kind: 'frame', el } so the
   * caller can delegate to the script running inside it, instead of matching
   * whatever image happens to sit behind the iframe.
   */
  function mediaAt(x, y, { backgrounds = true, depth = 15 } = {}) {
    if (x < 0 || y < 0) return null;
    const els = deepElementsFromPoint(x, y);
    let n = 0;
    for (const el of els) {
      if (isOurs(el)) continue;
      if (++n > depth) break;
      if (isFrame(el)) return { kind: 'frame', url: '', el };
      if (el instanceof HTMLEmbedElement || el instanceof HTMLObjectElement) return null;
      // Images that are icons or other page assets are skipped, so the
      // content underneath (e.g. a thumbnail below a play icon) is used.
      const m = mediaFromElement(el);
      if (m && (m.kind !== 'image' || isContent(m))) return m;
      if (backgrounds) {
        const url = bgUrl(el);
        const bm = url && { kind: 'image', url, el };
        if (bm && isContent(bm)) return bm;
      }
    }
    return videoUnder(x, y, els);
  }

  /* Fallback for players whose <video> is not hit-testable: it has
   * pointer-events:none, or is buried under more control layers than the
   * depth limit. Look for a video inside the elements under the pointer,
   * starting from the topmost (smallest) ones, i.e. the player's own layers. */
  function videoUnder(x, y, els) {
    for (const el of els) {
      if (isOurs(el)) continue;
      if (isFrame(el)) return null;           // never pick what is behind an iframe
      if (el === document.body || el === document.documentElement) break;
      for (const v of el.getElementsByTagName('video')) {
        const r = v.getBoundingClientRect();
        if (!r.width || !r.height || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
        const cs = getComputedStyle(v);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const m = mediaFromElement(v);
        if (m) return m;
      }
    }
    return null;
  }

  function isBigEnough(el, min = settings.minSize) {
    const r = el.getBoundingClientRect();
    if (r.width >= min && r.height >= min) return true;
    // Hidden images (carousel slides...) count by their natural size, but not
    // a large file shown as a small icon.
    if (!(el instanceof HTMLImageElement) || el.naturalWidth < min || el.naturalHeight < min) return false;
    return (r.width === 0 && r.height === 0) || (r.width >= SMALL_ICON && r.height >= SMALL_ICON);
  }

  /* ------------------------------------------------------------------ */
  /* Page assets: icons, logos, avatars, buttons... (option ignoreAssets) */
  /* ------------------------------------------------------------------ */
  const SMALL_ICON = 48;       // px: anything shown smaller is an icon
  const ASSET_MAX = 400;       // px: from this size (longest side) an image is content
  const ASSET_WORDS = /(?:^|[^a-z])(?:icons?|ico|logos?|logotipo|avatars?|emojis?|emoticons?|smileys?|sprites?|favicons?|badges?|spinners?|loaders?|spacer|blank|btn|buttons?|arrows?|flags?|social|share|sharing|stars?|rating|banners?|ads?|advert\w*|sponsor\w*|watermark|thumbs-up|like)(?:[^a-z]|$)/i;
  const ALT_WORDS = /(?:^|[^a-z])(?:icons?|logos?|logotipo|avatar|emoji|favicon|badge|foto de perfil|profile (?:picture|photo|image))(?:[^a-z]|$)/i;
  const UI_CONTAINERS = 'button, [role="button"], nav, [role="navigation"], [role="menu"], [role="menubar"], ' +
    '[role="menuitem"], [role="toolbar"], [role="tab"], [role="tablist"], label, select, ' +
    'body > header, [role="banner"], body > footer, [role="contentinfo"]';

  // Path of a real URL. data:/blob: URLs have none: their "path" is the
  // encoded content (often base64), where short words appear by chance.
  function pathOf(url) {
    try {
      const u = new URL(url, document.baseURI);
      if (!['http:', 'https:', 'file:'].includes(u.protocol)) return '';
      return decodeURIComponent(u.pathname);
    } catch (_) { return ''; }
  }

  /** Why an image looks like a page asset rather than content ('' if it does not). */
  function assetReason(el, url) {
    const r = el.getBoundingClientRect();
    const long = Math.max(r.width, r.height), short = Math.min(r.width, r.height);
    if (short > 0 && long / short > 6) return 'strip';        // separators, banner strips
    if (long >= ASSET_MAX) return '';
    const path = pathOf(url || '');
    if (/\.svgz?$/i.test(path) || /^data:image\/svg/i.test(url || '') ||
        (typeof SVGImageElement !== 'undefined' && el instanceof SVGImageElement)) return 'svg';
    if (ASSET_WORDS.test(path)) return 'url';
    for (let n = el, i = 0; n && i < 3; n = composedParent(n), i++) {
      const cls = typeof n.className === 'string' ? n.className : (n.getAttribute && n.getAttribute('class')) || '';
      if (ASSET_WORDS.test(`${cls} ${n.id || ''}`)) return 'class';
    }
    if (el.getAttribute && ALT_WORDS.test(`${el.getAttribute('alt') || ''} ${el.getAttribute('title') || ''}`)) return 'alt';
    if (el.closest && el.closest(UI_CONTAINERS)) return 'ui';
    return '';
  }

  /** Whether media is worth showing: big enough and, for images, not a page asset. */
  function isContent(m) {
    if (!m || !m.el) return false;
    if (!isBigEnough(m.el)) return false;
    if (m.kind !== 'image' || !settings.ignoreAssets) return true;
    return !assetReason(m.el, m.url);
  }

  /** Page images and videos, in document order, for gallery navigation. */
  function collectPageMedia() {
    const seen = new Set();
    const out = [];
    for (const el of deepQueryAll('img, video')) {
      if (el instanceof HTMLVideoElement) {
        const r = el.getBoundingClientRect();
        const m = mediaFromElement(el);   // null for ignored preview players
        if (m && r.width >= settings.minSize && r.height >= settings.minSize) out.push(m);
        continue;
      }
      const url = imgUrl(el);
      if (!url || seen.has(url)) continue;
      if (url.startsWith('data:') && url.length < 256) continue; // tiny placeholders
      const m = { kind: 'image', url, el };
      if (!isContent(m)) continue;
      seen.add(url);
      out.push(m);
    }
    return out;
  }

  function largestVisibleMedia() {
    const vw = window.innerWidth, vh = window.innerHeight;
    let best = null, bestArea = 0;
    for (const item of collectPageMedia()) {
      const r = item.el.getBoundingClientRect();
      const w = Math.min(r.right, vw) - Math.max(r.left, 0);
      const hgt = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      const area = w > 0 && hgt > 0 ? w * hgt : 0;
      if (area > bestArea) { bestArea = area; best = item; }
    }
    return best;
  }

  const sameItem = (a, b) => (a.kind === 'video' || b.kind === 'video') ? a.el === b.el : a.url === b.url;

  /* ------------------------------------------------------------------ */
  /* Viewer                                                              */
  /*                                                                     */
  /* Top-layer stacking (bottom → top):                                  */
  /*   1. backdrop host  – dark background                               */
  /*   2. page <video>   – only while a video item is shown              */
  /*   3. viewer host    – transparent stage (pointer input), <img>, bar */
  /* ------------------------------------------------------------------ */
  const VIEWER_CSS = `
    .root{position:fixed;inset:0;overflow:hidden;font:13px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;
      color:#eee;user-select:none;-webkit-user-select:none;touch-action:none;outline:none}
    .stage{position:absolute;inset:0;cursor:default}
    .stage.can-pan{cursor:grab}
    .stage.panning{cursor:grabbing}
    .root.idle .stage{cursor:none}
    img.media{position:absolute;left:0;top:0;transform-origin:0 0;max-width:none!important;max-height:none!important;
      min-width:0!important;min-height:0!important;margin:0;padding:0;border:0;opacity:0;transition:opacity .15s ease;
      -webkit-user-drag:none}
    img.media.ready{opacity:1}
    img.media.pixelated{image-rendering:pixelated}
    .msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;
      font-size:15px;opacity:.85}
    .msg[hidden]{display:none}
    .spinner{width:36px;height:36px;border-radius:50%;border:3px solid rgba(255,255,255,.2);border-top-color:#fff;
      animation:spin .8s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}
    .bar{position:absolute;left:50%;bottom:16px;transform:translateX(-50%);display:flex;gap:2px;align-items:center;
      padding:5px;background:rgba(24,24,27,.82);border:1px solid rgba(255,255,255,.08);border-radius:12px;
      box-shadow:0 6px 24px rgba(0,0,0,.4);backdrop-filter:blur(10px);transition:opacity .25s ease;white-space:nowrap}
    .root.idle .bar{opacity:0;pointer-events:none}
    button{all:unset;box-sizing:border-box;min-width:34px;height:34px;padding:0 8px;border-radius:8px;display:inline-flex;
      align-items:center;justify-content:center;cursor:pointer;color:#eee;font:600 13px/1 system-ui,sans-serif}
    button:hover{background:rgba(255,255,255,.14)}
    button:focus-visible{outline:2px solid #7aa7ff;outline-offset:1px}
    button:disabled{opacity:.3;cursor:default;background:none}
    .sep{width:1px;height:20px;background:rgba(255,255,255,.18);margin:0 5px}
    .label{padding:0 6px;font-variant-numeric:tabular-nums;opacity:.85;min-width:44px;text-align:center}
    .dims{opacity:.55;font-weight:400}
    .time{min-width:96px}
    .timeline{position:absolute;left:50%;bottom:70px;transform:translateX(-50%);box-sizing:border-box;
      width:min(960px,calc(100% - 32px));padding:9px 14px;background:rgba(24,24,27,.82);
      border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.4);
      backdrop-filter:blur(10px);transition:opacity .25s ease;cursor:pointer;touch-action:none;outline:none}
    .timeline:focus-visible{outline:2px solid #7aa7ff;outline-offset:1px}
    .root.idle .timeline{opacity:0;pointer-events:none}
    .track{position:relative;height:4px;border-radius:2px;background:rgba(255,255,255,.18);transition:height .1s ease}
    .timeline:hover .track,.timeline.scrubbing .track{height:6px}
    .buffered,.progress{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;pointer-events:none}
    .buffered{background:rgba(255,255,255,.32)}
    .progress{background:#7aa7ff}
    .thumb{position:absolute;top:50%;width:13px;height:13px;margin:-6.5px 0 0 -6.5px;border-radius:50%;background:#fff;
      box-shadow:0 1px 4px rgba(0,0,0,.5);transform:scale(0);transition:transform .1s ease;pointer-events:none}
    .timeline:hover .thumb,.timeline.scrubbing .thumb,.timeline:focus-visible .thumb{transform:scale(1)}
    .vol{position:relative;width:78px;height:34px;margin:0 6px 0 2px;display:inline-flex;align-items:center;cursor:pointer;
      touch-action:none;outline:none}
    .vol:focus-visible{outline:2px solid #7aa7ff;outline-offset:1px;border-radius:4px}
    .vol-track{position:relative;flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.22)}
    .vol-fill{position:absolute;left:0;top:0;bottom:0;border-radius:inherit;background:#eee;pointer-events:none}
    .vol-thumb{position:absolute;top:50%;width:11px;height:11px;margin:-5.5px 0 0 -5.5px;border-radius:50%;background:#fff;
      box-shadow:0 1px 3px rgba(0,0,0,.5);pointer-events:none}
    .vol-tip{position:absolute;bottom:38px;left:50%;transform:translateX(-50%);padding:4px 7px;border-radius:6px;
      background:rgba(0,0,0,.88);font:600 12px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;
      pointer-events:none;opacity:0;transition:opacity .1s ease}
    .vol:hover .vol-tip,.vol.dragging .vol-tip,.vol.flash .vol-tip{opacity:1}
    @media (max-width:820px){.dims{display:none}}
    .tip{position:absolute;bottom:26px;left:0;transform:translateX(-50%);padding:4px 7px;border-radius:6px;
      background:rgba(0,0,0,.88);font:600 12px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;
      pointer-events:none;opacity:0;transition:opacity .1s ease}
    .timeline:hover .tip,.timeline.scrubbing .tip{opacity:1}
    [hidden]{display:none!important}
  `;

  // Document stylesheets (content.css) do not reach inside shadow roots, so a
  // <video> living in one gets this copy of the rule. Keep it in sync with
  // the video rules of content.css (tests/shadow.html checks they match).
  const SHADOW_VIDEO_CSS = `
    video[data-fsw-video][data-fsw-video] {
      position: fixed !important;
      inset: auto !important;
      left: 0 !important;
      top: 0 !important;
      width: var(--fsw-w, 100vw) !important;
      height: var(--fsw-h, 100vh) !important;
      min-width: 0 !important;
      min-height: 0 !important;
      max-width: none !important;
      max-height: none !important;
      margin: 0 !important;
      padding: 0 !important;
      border: 0 !important;
      box-sizing: content-box !important;
      transform-origin: 0 0 !important;
      transform: var(--fsw-t, none) !important;
      zoom: var(--fsw-z, 1) !important;
      translate: none !important;
      rotate: none !important;
      scale: none !important;
      object-fit: contain !important;
      object-position: center !important;
      z-index: 2147483647 !important;
      display: block !important;
      visibility: visible !important;
      opacity: var(--fsw-o, 1) !important;
      filter: none !important;
      clip-path: none !important;
      mask: none !important;
      overflow: visible !important;
      background: transparent !important;
      box-shadow: none !important;
      outline: none !important;
      pointer-events: none !important;
      transition: none !important;
      animation: none !important;
    }
    
    video[data-fsw-video][data-fsw-video]::backdrop {
      background: transparent !important;
    }
  `;

  let viewer = null;

  const VOLUME_STEP = 0.05;         // volume keys / wheel
  const LIVE_MIN_WINDOW = 30;       // s: shorter rewind windows are not worth a timeline
  const LIVE_SEEK_TIMEOUT = 5000;   // ms: a live seek that has not completed by then failed
  const NO_SEEK = new WeakSet();    // videos whose live seeks failed (only applies while live)

  class Viewer {
    constructor(items, index) {
      this.items = items;
      this.index = index;
      this.s = 1; this.x = 0; this.y = 0;
      this.nw = 0; this.nh = 0;
      this.fitMode = true;
      this.token = 0;
      this.drag = null;
      this.idleTimer = 0;
      this.scrub = null;        // timeline drag in progress
      this.img = null;
      this.video = null;
      this.prevFocus = document.activeElement;
      this.build();
      this.bind();
      this.show(index);
    }

    /* ---------- DOM ---------- */
    build() {
      // Backdrop (separate host so a page <video> can sit between it and the controls).
      const bdHost = this.bdHost = document.createElement('fsw-backdrop');
      bdHost.setAttribute('style', HOST_FULL + 'pointer-events:none!important;');
      this.bg = h('div');
      this.bg.setAttribute('style', 'position:fixed;inset:0;background:#000;');
      bdHost.attachShadow({ mode: 'closed' }).append(this.bg);

      const host = this.host = document.createElement('fsw-viewer');
      host.setAttribute('style', HOST_FULL);
      const shadow = host.attachShadow({ mode: 'closed' });
      const style = document.createElement('style');
      style.textContent = VIEWER_CSS;

      // Tooltips (with the bound key) are filled in by updateTitles().
      this.titled = [];
      const btn = (ico, title, fn, cls = '') => {
        const [label, action] = Array.isArray(title) ? title : [title, ''];
        const b = h('button', { class: cls, type: 'button', onclick: (e) => { e.stopPropagation(); fn(); } },
          [typeof ico === 'string' ? document.createTextNode(ico) : ico]);
        this.titled.push([b, label, action]);
        return b;
      };

      this.stage = h('div', { class: 'stage' });
      this.spinner = h('div', { class: 'msg', hidden: '' }, [h('div', { class: 'spinner' })]);
      this.error = h('div', { class: 'msg', hidden: '', text: t('loadError') });

      // Gallery navigation
      this.btnPrev = btn(icon(ICONS.prev), [t('prev'), 'prev'], () => this.step(-1));
      this.counter = h('span', { class: 'label' });
      this.btnNext = btn(icon(ICONS.next), [t('next'), 'next'], () => this.step(1));
      this.sepNav = h('span', { class: 'sep' });
      this.navEls = [this.btnPrev, this.counter, this.btnNext, this.sepNav];

      // Video time controls
      this.btnBack = btn(skipIcon(-1, skipSecs()), '', () => this.skip(-skipSecs()), 'skip-back');
      this.btnPlay = btn(icon(ICONS.play, { fill: true }), '', () => this.togglePlay(), 'play');
      this.btnFwd = btn(skipIcon(1, skipSecs()), '', () => this.skip(skipSecs()), 'skip-fwd');
      this.timeLabel = h('span', { class: 'label time' });
      this.sepVideo = h('span', { class: 'sep' });
      // Audio
      this.btnMute = btn(icon(ICONS.volHigh), '', () => this.toggleMute(), 'mute');
      this.volFill = h('div', { class: 'vol-fill' });
      this.volThumb = h('div', { class: 'vol-thumb' });
      this.volTrack = h('div', { class: 'vol-track' }, [this.volFill, this.volThumb]);
      this.volTip = h('div', { class: 'vol-tip' });
      this.volSlider = h('div', { class: 'vol', role: 'slider', tabindex: '0', 'aria-label': t('volume'),
        'aria-valuemin': '0', 'aria-valuemax': '100' }, [this.volTrack, this.volTip]);
      this.videoEls = [this.btnBack, this.btnPlay, this.btnFwd, this.timeLabel, this.btnMute, this.volSlider, this.sepVideo];

      // Timeline (click or drag to seek)
      this.buffered = h('div', { class: 'buffered' });
      this.progress = h('div', { class: 'progress' });
      this.thumb = h('div', { class: 'thumb' });
      this.track = h('div', { class: 'track' }, [this.buffered, this.progress, this.thumb]);
      this.tip = h('div', { class: 'tip' });
      this.timeline = h('div', { class: 'timeline', role: 'slider', tabindex: '0', hidden: '',
        'aria-label': t('seek'), 'aria-valuemin': '0' }, [this.track, this.tip]);

      this.zoomLabel = h('span', { class: 'label' });
      this.dims = h('span', { class: 'label dims' });

      this.bar = h('div', { class: 'bar', role: 'toolbar' }, [
        ...this.navEls,
        ...this.videoEls,
        btn(icon(ICONS.minus), [t('zoomOut'), 'zoomOut'], () => this.zoomCenter(1 / 1.25)),
        this.zoomLabel,
        btn(icon(ICONS.plus), [t('zoomIn'), 'zoomIn'], () => this.zoomCenter(1.25)),
        btn(icon(ICONS.fit), [t('fit'), 'fit'], () => this.fit()),
        btn('1:1', [t('actual'), 'actual'], () => this.zoomTo(1)),
        h('span', { class: 'sep' }),
        this.dims,
        this.btnOpen = btn(icon(ICONS.open), [t('openTab'), 'openTab'], () => this.openInTab()),
        btn(icon(ICONS.close), [t('close'), 'close'], () => this.close())
      ]);

      this.root = h('div', { class: 'root', tabindex: '-1', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('extName') },
        [this.stage, this.spinner, this.error, this.timeline, this.bar]);
      shadow.append(style, this.root);

      raiseTopLayer(bdHost);
      raiseTopLayer(host);
      if (!IS_TOP) requestExpandSelf();   // make our <iframe> fill the window
      this.applySettings();
      try { this.root.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }

    applySettings() {
      this.bg.style.opacity = String(clamp(Number(settings.bgOpacity) || 0, 0, 100) / 100);
      const secs = skipSecs();
      if (this.skipShown !== secs) {
        this.skipShown = secs;
        this.btnBack.replaceChildren(skipIcon(-1, secs));
        this.btnFwd.replaceChildren(skipIcon(1, secs));
      }
      this.updateTitles();
      if (this.nw) { this.fitMode ? this.fit() : this.apply(); }
    }

    updateTitles() {
      const secs = String(skipSecs());
      const set = (b, title) => { b.title = title; b.setAttribute('aria-label', title); };
      for (const [b, label, action] of this.titled) if (label) set(b, withHint(label, action));
      set(this.btnBack, withHint(t('skipBack', [secs]), 'skipBack'));
      set(this.btnFwd, withHint(t('skipFwd', [secs]), 'skipFwd'));
      this.updatePlay();
      this.updateVolume();
    }

    /* ---------- events ---------- */
    bind() {
      this.onKey = (e) => this.key(e);
      this.onResize = () => this.layout();
      window.addEventListener('keydown', this.onKey, true);
      window.addEventListener('resize', this.onResize);

      // Keep viewer events from reaching the page.
      for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'pointermove',
        'mousemove', 'mouseover', 'mouseout', 'wheel', 'touchstart', 'touchmove', 'touchend', 'contextmenu', 'keyup', 'keypress']) {
        this.host.addEventListener(type, (e) => e.stopPropagation());
      }

      this.root.addEventListener('mousemove', () => this.wake());
      this.bar.addEventListener('mouseenter', () => { this.overBar = true; this.wake(); });
      this.bar.addEventListener('mouseleave', () => { this.overBar = false; this.wake(); });
      this.timeline.addEventListener('mouseenter', () => { this.overBar = true; this.wake(); });
      this.timeline.addEventListener('mouseleave', () => { this.overBar = false; this.wake(); });
      this.bindTimeline();
      this.bindVolume();

      this.stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        const k = e.deltaMode === 1 ? 0.05 : e.deltaMode === 2 ? 1 : 0.0015;
        this.zoomAt(Math.exp(-e.deltaY * k), e.clientX, e.clientY);
      }, { passive: false });

      this.stage.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        this.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: this.x, y: this.y, moved: false };
        try { this.stage.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
      });
      this.stage.addEventListener('pointermove', (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.id) return;
        const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
        if (!d.moved && Math.hypot(dx, dy) > 4) {
          d.moved = true;
          if (this.canPan()) this.stage.classList.add('panning');
        }
        if (d.moved && this.canPan()) {
          this.x = d.x + dx; this.y = d.y + dy;
          this.constrain(); this.apply();
        }
      });
      const endDrag = (e) => {
        const d = this.drag;
        if (!d || e.pointerId !== d.id) return;
        this.drag = null;
        this.stage.classList.remove('panning');
        if (e.type !== 'pointerup' || d.moved) return;
        // Click on a video: pause / resume. Clicks on the background do not
        // close the viewer (only the close key or button do).
        if (this.video && this.isOnMedia(e.clientX, e.clientY)) this.togglePlay();
      };
      this.stage.addEventListener('pointerup', endDrag);
      this.stage.addEventListener('pointercancel', endDrag);

      this.stage.addEventListener('dblclick', (e) => {
        if (!this.nw || !this.isOnMedia(e.clientX, e.clientY)) return;
        const fit = this.fitScale();
        if (this.fitMode || Math.abs(this.s - fit) < 0.01) {
          this.zoomTo(fit < 1 ? 1 : fit * 2, e.clientX, e.clientY);
        } else {
          this.fit();
        }
      });
    }

    key(e) {
      if (e.isComposing) return;
      if (this.handleCombo(shared.comboFromEvent(e))) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }

    /** Run the viewer action bound to a key combo; true if handled. */
    handleCombo(combo) {
      let action = keyActions.get(combo);
      if (!action && combo === 'Escape') action = 'close';   // always a way out
      if (!action) return false;
      const PAN = 0.15;
      const v = !!this.video;
      switch (action) {
        case 'close': this.close(); return true;
        case 'playPause':
          if (v) this.togglePlay();
          else if (combo === 'Space') this.step(1);   // images: Space shows the next one
          else return false;
          break;
        // On images the skip keys move through the gallery instead.
        case 'skipBack': if (v) this.skip(-skipSecs()); else this.step(-1); break;
        case 'skipFwd': if (v) this.skip(skipSecs()); else this.step(1); break;
        case 'mute': if (v) this.toggleMute(); else return false; break;
        case 'volumeUp': if (v) this.changeVolume(VOLUME_STEP); else return false; break;
        case 'volumeDown': if (v) this.changeVolume(-VOLUME_STEP); else return false; break;
        case 'prev': this.step(-1); break;
        case 'next': this.step(1); break;
        case 'first': this.go(0); break;
        case 'last': this.go(this.items.length - 1); break;
        case 'panUp': this.pan(0, this.stageH() * PAN); break;
        case 'panDown': this.pan(0, -this.stageH() * PAN); break;
        case 'zoomIn': this.zoomCenter(1.25); break;
        case 'zoomOut': this.zoomCenter(1 / 1.25); break;
        case 'fit': this.fit(); break;
        case 'actual': this.zoomTo(1); break;
        case 'openTab': this.openInTab(); break;
        default: return false;
      }
      this.wake();
      return true;
    }

    wake() {
      this.root.classList.remove('idle');
      clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        if (!this.overBar && !this.drag && !this.scrub && this.volDrag == null) this.root.classList.add('idle');
      }, 2500);
    }

    /* ---------- navigation ---------- */
    go(i) {
      i = clamp(i, 0, this.items.length - 1);
      if (i !== this.index) this.show(i);
    }
    step(d) { this.go(this.index + d); }

    show(i) {
      this.index = i;
      const item = this.items[i];
      const token = ++this.token;
      this.nw = this.nh = 0;
      this.error.hidden = true;
      this.releaseVideo();
      if (this.img) { this.img.remove(); this.img = null; }
      clearTimeout(this.spinTimer);
      this.spinTimer = setTimeout(() => { if (token === this.token && !this.nw) this.spinner.hidden = false; }, 150);

      if (item.kind === 'video') this.showVideo(item.el, token);
      else this.showImage(item.url, token);

      this.updateBar();
      this.wake();
    }

    mediaReady(w, h) {
      clearTimeout(this.spinTimer);
      this.spinner.hidden = true;
      this.error.hidden = true;
      this.nw = w || this.stageW();
      this.nh = h || this.stageH();
    }

    mediaFailed() {
      clearTimeout(this.spinTimer);
      this.spinner.hidden = true;
      this.error.hidden = false;
    }

    showImage(url, token) {
      const img = document.createElement('img');
      img.className = 'media';
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      img.addEventListener('load', () => {
        if (token !== this.token) return;
        // SVG without intrinsic size: fall back to the window size.
        this.mediaReady(img.naturalWidth, img.naturalHeight);
        img.style.width = `${this.nw}px`;
        img.style.height = `${this.nh}px`;
        this.fit();
        img.classList.add('ready');
        this.preloadNeighbours();
      });
      img.addEventListener('error', () => { if (token === this.token) this.mediaFailed(); });
      img.src = url;
      this.img = img;
      this.stage.append(img);
    }

    /* ---------- video ---------- */
    // The page's own <video> is promoted to the top layer instead of being
    // cloned: streaming players (MediaSource / blob: URLs) cannot be cloned,
    // and keeping the element preserves playback position, audio and state.
    showVideo(v, token) {
      if (!v.isConnected) { this.mediaFailed(); return; }
      this.video = v;
      this.videoPrevPopover = v.getAttribute('popover');
      const root = v.getRootNode();
      if (root instanceof ShadowRoot) {
        this.shadowStyle = document.createElement('style');
        this.shadowStyle.textContent = SHADOW_VIDEO_CSS;
        root.append(this.shadowStyle);
      }
      v.setAttribute('data-fsw-video', '');
      this.videoLock = new StyleLock(v);
      this.corr = { a: 1, bx: 0, by: 0 };   // measured correction, see verifyVideo()
      this.writeVideoVars();

      if (canPopover) {
        try {
          if (v.matches(':popover-open')) v.hidePopover();
          v.setAttribute('popover', 'manual');
          v.showPopover();
        } catch (_) { /* stays in normal flow with z-index fallback */ }
        raiseTopLayer(this.host); // controls back above the video
      }

      // Players may remove our marker attribute: put it back.
      this.videoObserver = new MutationObserver(() => {
        if (this.video === v && !v.hasAttribute('data-fsw-video')) v.setAttribute('data-fsw-video', '');
      });
      this.videoObserver.observe(v, { attributes: true, attributeFilter: ['data-fsw-video'] });

      const onSize = () => {
        if (token !== this.token || !v.videoWidth) return;
        const changed = v.videoWidth !== this.nw || v.videoHeight !== this.nh;
        if (!changed) return;
        // Adaptive streams change resolution mid-play: keep the same on-screen size.
        const wasFit = this.fitMode || !this.nw;
        const prevW = this.nw * this.s;
        this.mediaReady(v.videoWidth, v.videoHeight);
        if (wasFit) this.fit();
        else { this.s = prevW / this.nw; this.constrain(); this.apply(); }
      };
      const onPlayState = () => this.updatePlay();
      const onTime = () => this.updateTime();
      const onError = () => { if (token === this.token && !this.nw) this.mediaFailed(); };
      this.videoListeners = [
        ['loadedmetadata', onSize], ['resize', onSize],
        ['play', onPlayState], ['pause', onPlayState], ['playing', onPlayState], ['ended', onPlayState],
        ['timeupdate', onTime], ['durationchange', onTime], ['seeked', onTime], ['progress', onTime],
        ['volumechange', () => this.updateVolume()],
        ['error', onError]
      ];
      for (const [type, fn] of this.videoListeners) v.addEventListener(type, fn);

      if (v.videoWidth) onSize();
      this.nudgeRepaint(v);

      // If the site hides or removes the video while it is shown (e.g. a
      // preview player that is torn down), close instead of showing nothing.
      this.goneTimer = setInterval(() => {
        if (this.video !== v) return;
        if (!v.isConnected || v.getClientRects().length === 0) {
          this.close();
          notify('videoGone');
        }
      }, 700);
      this.updatePlay();
      this.updateTime();
      this.updateVolume();
    }

    // A paused video moved into the top layer may keep showing an empty frame
    // until something forces a repaint: change its opacity imperceptibly for
    // one frame.
    nudgeRepaint(v) {
      v.style.setProperty('--fsw-o', '0.999');
      setTimeout(() => {
        requestAnimationFrame(() => { if (this.video === v) v.style.removeProperty('--fsw-o'); });
      }, 50);
    }

    writeVideoVars() {
      const v = this.video;
      if (!v || !this.videoLock) return;
      const w = this.nw || this.stageW(), hh = this.nh || this.stageH();
      // Apply the measured correction (identity unless something distorts the video).
      const { a, bx, by } = this.corr;
      const s = this.s / a, x = (this.x - bx) / a, y = (this.y - by) / a;
      this.cssGeom = { s, x, y };
      const tf = this.nw ? `translate(${x}px, ${y}px) scale(${s})` : 'none';
      const z = counterZoom(v);
      this.videoLock.set({
        ...LOCKED_BASE,
        // Also as variables, for content.css / the shadow-root copy.
        '--fsw-w': `${w}px`, '--fsw-h': `${hh}px`, '--fsw-t': tf, '--fsw-z': z,
        left: '0px', top: '0px', width: `${w}px`, height: `${hh}px`,
        'box-sizing': 'content-box', 'transform-origin': '0px 0px', transform: tf, zoom: z,
        'object-fit': 'contain', 'object-position': 'center',
        'border-top-width': '0px', 'border-right-width': '0px', 'border-bottom-width': '0px', 'border-left-width': '0px'
      });
      this.scheduleVerify();
    }

    // Check where the video really is. Anything still distorting it (an
    // ancestor transform when the top layer is unavailable, a zoom we could
    // not read...) maps our CSS coordinates affinely: screen = a * css + b.
    // Measure a and b once and compensate.
    scheduleVerify() {
      if (this.verifyQueued) return;
      this.verifyQueued = true;
      requestAnimationFrame(() => { this.verifyQueued = false; this.verifyVideo(); });
    }

    verifyVideo() {
      const v = this.video, g = this.cssGeom;
      if (!v || !this.nw || !g) return;
      const r = v.getBoundingClientRect();
      const ew = this.nw * this.s;
      if (Math.abs(r.width - ew) < 1.5 && Math.abs(r.left - this.x) < 1.5 && Math.abs(r.top - this.y) < 1.5) {
        this.verifyTries = 0;
        return;
      }
      if ((this.verifyTries = (this.verifyTries || 0) + 1) > 3) return;   // cannot be fixed (e.g. clipped)
      const a = r.width / (this.nw * g.s);
      if (!Number.isFinite(a) || a <= 0) return;
      this.corr = { a, bx: r.left - a * g.x, by: r.top - a * g.y };
      this.writeVideoVars();
    }

    releaseVideo() {
      const v = this.video;
      if (!v) return;
      this.video = null;
      this.scrub = null;
      this.timeline.classList.remove('scrubbing');
      this.timeline.hidden = true;
      clearInterval(this.goneTimer);
      if (this.videoObserver) { this.videoObserver.disconnect(); this.videoObserver = null; }
      for (const [type, fn] of this.videoListeners || []) v.removeEventListener(type, fn);
      this.videoListeners = null;
      try { if (v.matches(':popover-open')) v.hidePopover(); } catch (_) { /* ignore */ }
      if (this.videoPrevPopover === null) v.removeAttribute('popover');
      else v.setAttribute('popover', this.videoPrevPopover);
      v.removeAttribute('data-fsw-video');
      if (this.shadowStyle) { this.shadowStyle.remove(); this.shadowStyle = null; }
      v.style.removeProperty('--fsw-o');
      if (this.videoLock) { this.videoLock.release(); this.videoLock = null; }
      this.cssGeom = null;
      this.verifyTries = 0;
      if (v.getAttribute('style') === '') v.removeAttribute('style');
    }

    togglePlay() {
      const v = this.video;
      if (!v) return;
      if (v.paused || v.ended) {
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => this.updatePlay());
      } else {
        v.pause();
      }
      this.updatePlay();
    }

    updatePlay() {
      const v = this.video;
      if (!v || !this.btnPlay) return;
      const playing = !v.paused && !v.ended;
      const label = withHint(playing ? t('pause') : t('play'), 'playPause');
      this.btnPlay.replaceChildren(playing ? icon(ICONS.pause) : icon(ICONS.play, { fill: true }));
      this.btnPlay.title = label;
      this.btnPlay.setAttribute('aria-label', label);
    }

    updateTime() {
      const v = this.video;
      if (!v) return;
      const d = v.duration;
      const cur = this.scrub ? this.scrub.time : v.currentTime;
      this.timeLabel.textContent = this.isLive()
        ? `${fmtTime(cur)} · ${t('live')}`
        : `${fmtTime(cur)} / ${fmtTime(d)}`;
      this.updateTimeline(cur);
    }

    /* ---------- audio ---------- */
    // The page's own <video> is used, so volume and mute changes are the
    // player's and stay after closing the viewer.
    setVolume(vol) {
      const v = this.video;
      if (!v) return;
      vol = clamp(Math.round(vol * 100) / 100, 0, 1);
      try {
        v.volume = vol;
        if (vol > 0 && v.muted) v.muted = false;
      } catch (_) { /* ignore */ }
      this.updateVolume();
    }

    changeVolume(delta) {
      const v = this.video;
      if (!v) return;
      // While muted: raising unmutes from the previous level; lowering keeps it muted.
      if (!v.muted) this.setVolume(v.volume + delta);
      else if (delta > 0) this.setVolume(v.volume + delta);   // setVolume unmutes
      this.flashVolume();
      this.wake();
    }

    toggleMute() {
      const v = this.video;
      if (!v) return;
      if (v.muted || v.volume === 0) {
        v.muted = false;
        if (v.volume === 0) v.volume = 0.5;
      } else {
        v.muted = true;
      }
      this.updateVolume();
      this.flashVolume();
    }

    // Show the volume percentage briefly (changes made with the keyboard).
    flashVolume() {
      this.volSlider.classList.add('flash');
      clearTimeout(this.volFlashTimer);
      this.volFlashTimer = setTimeout(() => this.volSlider.classList.remove('flash'), 900);
    }

    updateVolume() {
      const v = this.video;
      if (!v || !this.btnMute) return;
      const silent = v.muted || v.volume === 0;
      const level = silent ? 0 : v.volume;
      this.btnMute.replaceChildren(icon(silent ? ICONS.volMute : level < 0.5 ? ICONS.volLow : ICONS.volHigh));
      const label = withHint(silent ? t('unmute') : t('mute'), 'mute');
      this.btnMute.title = label;
      this.btnMute.setAttribute('aria-label', label);
      const pct = `${Math.round(level * 100)}%`;
      this.volFill.style.width = pct;
      this.volThumb.style.left = pct;
      this.volTip.textContent = pct;
      this.volSlider.setAttribute('aria-valuenow', String(Math.round(level * 100)));
      this.volSlider.setAttribute('aria-valuetext', silent ? t('muted') : pct);
      this.volSlider.title = withHint(t('volume'), 'volumeUp');
    }

    bindVolume() {
      const sl = this.volSlider;
      const volAt = (x) => {
        const r = this.volTrack.getBoundingClientRect();
        return r.width ? clamp((x - r.left) / r.width, 0, 1) : null;
      };
      sl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !this.video) return;
        e.preventDefault();
        this.volDrag = e.pointerId;
        try { sl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        sl.classList.add('dragging');
        const vol = volAt(e.clientX);
        if (vol !== null) this.setVolume(vol);
      });
      sl.addEventListener('pointermove', (e) => {
        if (this.volDrag !== e.pointerId) return;
        const vol = volAt(e.clientX);
        if (vol !== null) this.setVolume(vol);
      });
      const end = (e) => {
        if (this.volDrag !== e.pointerId) return;
        this.volDrag = null;
        sl.classList.remove('dragging');
      };
      sl.addEventListener('pointerup', end);
      sl.addEventListener('pointercancel', end);
      sl.addEventListener('lostpointercapture', end);
      // Mouse wheel over the slider or the speaker button changes the volume.
      for (const el of [sl, this.btnMute]) {
        el.addEventListener('wheel', (e) => {
          e.preventDefault();
          if (e.deltaY) this.changeVolume(e.deltaY < 0 ? VOLUME_STEP : -VOLUME_STEP);
        }, { passive: false });
      }
    }

    /* ---------- seeking ---------- */
    // Live stream: duration is Infinity, or an absurd finite value that some
    // players (e.g. Twitch) use instead, far beyond the playback position.
    isLive() {
      const v = this.video;
      if (!v) return false;
      const d = v.duration;
      if (d === Infinity) return true;
      return Number.isFinite(d) && d > 1e6 && d > 100 * Math.max(v.currentTime, 3600);
    }

    // Seekable span of the video: [0, duration] for normal files, the rewind
    // window (DVR) for live streams that have one; null when the video
    // cannot be seeked, so the timeline is hidden and the skip controls are
    // disabled.
    seekRange() {
      const v = this.video;
      if (!v) return null;
      const d = v.duration;
      if (!this.isLive()) return Number.isFinite(d) && d > 0 ? { start: 0, end: d } : null;
      if (NO_SEEK.has(v)) return null;
      // An absurd duration makes the browser report [0, duration] as seekable: meaningless.
      if (d !== Infinity) return null;
      let start, end;
      try {
        const sr = v.seekable;
        if (!sr || !sr.length) return null;
        start = sr.start(0); end = sr.end(sr.length - 1);
      } catch (_) { return null; }
      if (!Number.isFinite(end) || end - start < LIVE_MIN_WINDOW) return null;
      // Without a rewind window declared by the player, MediaSource reports
      // [0, end of buffer] (or just the buffer): only what is already
      // downloaded can be played, and seeking earlier stalls the stream.
      try {
        const b = v.buffered;
        if (b && b.length) {
          const bStart = b.start(0), bEnd = b.end(b.length - 1);
          const endIsBuffer = Math.abs(end - bEnd) < 1;
          if (endIsBuffer && (start === 0 || start >= bStart - 1) && bStart > 1) {
            if (end - Math.max(start, bStart) < LIVE_MIN_WINDOW) return null;
            start = Math.max(start, bStart);      // only the buffered part is reachable
          }
        }
      } catch (_) { /* ignore */ }
      return end - start >= LIVE_MIN_WINDOW ? { start, end } : null;
    }

    seekTo(time) {
      const v = this.video, r = this.seekRange();
      if (!v || !r) return;
      time = clamp(time, r.start, r.end);
      const before = v.currentTime;
      try { v.currentTime = time; } catch (_) { return; }
      if (this.isLive()) this.watchLiveSeek(v, before);
      this.updateTime();
    }

    // Safety net for live streams that report a rewind window they cannot
    // actually serve: if the seek does not complete, go back to where we
    // were (or the live edge) and stop offering the timeline for this video.
    watchLiveSeek(v, before) {
      clearTimeout(this.liveSeekTimer);
      this.liveSeekTimer = setTimeout(() => {
        if (this.video !== v || this.scrub) return;
        if (!v.seeking && v.readyState >= 2) return;      // seek completed
        NO_SEEK.add(v);
        let target = before;
        try { if (v.buffered.length) target = clamp(before, v.buffered.start(0), v.buffered.end(v.buffered.length - 1)); } catch (_) { /* ignore */ }
        try { v.currentTime = target; } catch (_) { /* ignore */ }
        this.updateTime();
      }, LIVE_SEEK_TIMEOUT);
    }

    skip(delta) {
      const v = this.video;
      if (!v) return;
      this.seekTo((this.scrub ? this.scrub.time : v.currentTime) + delta);
      this.wake();
    }

    updateTimeline(cur) {
      const r = this.seekRange();
      this.timeline.hidden = !r;
      this.btnBack.disabled = this.btnFwd.disabled = !r;
      if (!r) return;
      const span = r.end - r.start;
      const frac = clamp((cur - r.start) / span, 0, 1);
      const pct = `${frac * 100}%`;
      this.progress.style.width = pct;
      this.thumb.style.left = pct;
      // Buffered: the range that contains the current position.
      let bEnd = 0;
      try {
        const b = this.video.buffered;
        for (let i = 0; i < b.length; i++) {
          if (b.start(i) <= cur + 0.5 && b.end(i) >= cur) { bEnd = b.end(i); break; }
        }
      } catch (_) { /* ignore */ }
      this.buffered.style.width = `${clamp((bEnd - r.start) / span, 0, 1) * 100}%`;
      this.timeline.setAttribute('aria-valuemin', String(Math.floor(r.start)));
      this.timeline.setAttribute('aria-valuemax', String(Math.floor(r.end)));
      this.timeline.setAttribute('aria-valuenow', String(Math.floor(cur)));
      this.timeline.setAttribute('aria-valuetext', `${fmtTime(cur)} / ${fmtTime(r.end)}`);
    }

    // Time under a pointer x coordinate, or null when not seekable.
    timeAtX(clientX) {
      const r = this.seekRange();
      if (!r) return null;
      const tr = this.track.getBoundingClientRect();
      if (!tr.width) return null;
      return r.start + clamp((clientX - tr.left) / tr.width, 0, 1) * (r.end - r.start);
    }

    showTip(clientX) {
      const time = this.timeAtX(clientX);
      if (time === null) return;
      const r = this.seekRange();
      this.tip.textContent = this.isLive() ? `−${fmtTime(r.end - time)}` : fmtTime(time);   // live: offset from the live edge
      const tl = this.timeline.getBoundingClientRect(), tr = this.track.getBoundingClientRect();
      const half = (this.tip.offsetWidth || 40) / 2;
      const x = clamp(clientX, tr.left, tr.right) - tl.left;
      this.tip.style.left = `${clamp(x, half, tl.width - half)}px`;
    }

    bindTimeline() {
      const tl = this.timeline;
      tl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !this.video) return;
        const time = this.timeAtX(e.clientX);
        if (time === null) return;
        e.preventDefault();
        this.scrub = { id: e.pointerId, time };
        try { tl.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        tl.classList.add('scrubbing');
        this.showTip(e.clientX);
        this.seekTo(time);
      });
      tl.addEventListener('pointermove', (e) => {
        this.showTip(e.clientX);
        const sc = this.scrub;
        if (!sc || e.pointerId !== sc.id) return;
        const time = this.timeAtX(e.clientX);
        if (time === null) return;
        sc.time = time;
        this.seekTo(time);
      });
      const end = (e) => {
        const sc = this.scrub;
        if (!sc || e.pointerId !== sc.id) return;
        this.scrub = null;
        tl.classList.remove('scrubbing');
        this.updateTime();
        this.wake();
      };
      tl.addEventListener('pointerup', end);
      tl.addEventListener('pointercancel', end);
      tl.addEventListener('lostpointercapture', end);
      // Clicks on the timeline must not reach the stage (close / play toggle).
      tl.addEventListener('click', (e) => e.stopPropagation());
    }

    preloadNeighbours() {
      for (const j of [this.index + 1, this.index - 1]) {
        const it = this.items[j];
        if (it && it.kind === 'image' && !it.preloaded) { it.preloaded = true; new Image().src = it.url; }
      }
    }

    /* ---------- geometry ---------- */
    stageW() { return this.stage.clientWidth || window.innerWidth; }
    stageH() { return this.stage.clientHeight || window.innerHeight; }

    fitScale() {
      if (!this.nw || !this.nh) return 1;
      let s = Math.min(this.stageW() / this.nw, this.stageH() / this.nh);
      if (!settings.upscale) s = Math.min(s, 1);
      return s;
    }

    canPan() {
      return this.nw * this.s > this.stageW() + 0.5 || this.nh * this.s > this.stageH() + 0.5;
    }

    isOnMedia(cx, cy) {
      if (!this.nw) return false;
      return cx >= this.x && cx <= this.x + this.nw * this.s && cy >= this.y && cy <= this.y + this.nh * this.s;
    }

    constrain() {
      const W = this.stageW(), H = this.stageH();
      const w = this.nw * this.s, hh = this.nh * this.s;
      this.x = w <= W ? (W - w) / 2 : clamp(this.x, W - w, 0);
      this.y = hh <= H ? (H - hh) / 2 : clamp(this.y, H - hh, 0);
    }

    fit() {
      if (!this.nw) return;
      this.fitMode = true;
      this.s = this.fitScale();
      this.constrain();
      this.apply();
    }

    zoomAt(factor, cx, cy) {
      if (!this.nw) return;
      const fit = this.fitScale();
      const min = Math.min(fit, 1) / 4, max = Math.max(fit, 1) * 32;
      const ns = clamp(this.s * factor, min, max);
      if (ns === this.s) return;
      this.x = cx - (cx - this.x) * (ns / this.s);
      this.y = cy - (cy - this.y) * (ns / this.s);
      this.s = ns;
      this.fitMode = Math.abs(ns - fit) < 0.005;
      this.constrain();
      this.apply();
    }

    zoomTo(scale, cx = this.stageW() / 2, cy = this.stageH() / 2) {
      if (this.s) this.zoomAt(scale / this.s, cx, cy);
    }

    zoomCenter(f) { this.zoomAt(f, this.stageW() / 2, this.stageH() / 2); }

    pan(dx, dy) {
      if (!this.canPan()) return;
      this.x += dx; this.y += dy;
      this.constrain(); this.apply();
    }

    layout() {
      if (!this.nw) return;
      if (this.fitMode) this.fit();
      else { this.constrain(); this.apply(); }
    }

    apply() {
      const tf = `translate(${this.x}px, ${this.y}px) scale(${this.s})`;
      if (this.img) {
        this.img.style.transform = tf;
        this.img.classList.toggle('pixelated', !!settings.pixelated && this.s > 1);
      }
      if (this.video) this.writeVideoVars();
      this.stage.classList.toggle('can-pan', this.canPan());
      this.updateBar();
    }

    updateBar() {
      const n = this.items.length;
      const item = this.items[this.index];
      for (const el of this.navEls) el.hidden = n < 2;
      for (const el of this.videoEls) el.hidden = item.kind !== 'video';
      if (item.kind !== 'video') this.timeline.hidden = true;
      this.btnPrev.disabled = this.index <= 0;
      this.btnNext.disabled = this.index >= n - 1;
      this.counter.textContent = `${this.index + 1} / ${n}`;
      this.zoomLabel.textContent = this.nw ? `${Math.round(this.s * 100)}%` : '—';
      this.dims.textContent = this.nw ? `${this.nw} × ${this.nh}` : '';
      // blob:/MediaSource URLs cannot be opened in another tab.
      this.btnOpen.hidden = !item.url || item.url.startsWith('blob:');
    }

    openInTab() {
      const url = this.items[this.index].url;
      if (!url || url.startsWith('blob:')) return;
      try { window.open(url, '_blank', 'noopener'); } catch (_) { /* ignore */ }
    }

    close() {
      this.token++;
      clearTimeout(this.idleTimer);
      clearTimeout(this.spinTimer);
      clearTimeout(this.liveSeekTimer);
      clearTimeout(this.volFlashTimer);
      this.releaseVideo();
      window.removeEventListener('keydown', this.onKey, true);
      window.removeEventListener('resize', this.onResize);
      for (const el of [this.host, this.bdHost]) {
        try { if (el.matches(':popover-open')) el.hidePopover(); } catch (_) { /* ignore */ }
        el.remove();
      }
      if (viewer === this) viewer = null;
      if (!IS_TOP) collapseSelf();
      try { this.prevFocus && this.prevFocus.focus && this.prevFocus.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    }
  }

  function openViewer(target) {
    if (!target || (target.kind === 'image' && !target.url) || (target.kind !== 'image' && !target.el)) return;
    if (target.kind === 'frame') { forwardOpen(target.el, null); return; }
    hideHover();
    const items = collectPageMedia();
    let index = items.findIndex((it) => sameItem(it, target));
    if (index < 0) { items.unshift(target); index = 0; }
    if (viewer) viewer.close();
    viewer = new Viewer(items, index);
  }

  /**
   * Open the media under `point`, or the most prominent one on the page.
   * Returns false when nothing was found. When the target is inside an iframe
   * the request is delegated to it and true is returned; the iframe reports
   * back through notify() if it finds nothing.
   */
  function openAuto(point = lastMouse) {
    const m = mediaAt(point.x, point.y);
    if (m && m.kind === 'frame') { forwardOpen(m.el, point); return true; }
    const best = m || largestVisibleMedia();
    if (best) { openViewer(best); return true; }
    const frame = largestVisibleFrame();
    if (frame) { forwardOpen(frame, null); return true; }
    const all = collectPageMedia();
    if (all.length) { openViewer(all[0]); return true; }
    return false;
  }

  function largestVisibleFrame() {
    const vw = window.innerWidth, vh = window.innerHeight, min = settings.minSize;
    let best = null, bestArea = 0;
    for (const f of document.querySelectorAll('iframe, frame')) {
      const r = f.getBoundingClientRect();
      if (r.width < min || r.height < min) continue;
      const w = Math.min(r.right, vw) - Math.max(r.left, 0);
      const hgt = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      const area = w > 0 && hgt > 0 ? w * hgt : 0;
      if (area > bestArea) { bestArea = area; best = f; }
    }
    return best;
  }

  /** Show a message to the user from the top frame (a small iframe is no place for it). */
  function notify(key) {
    if (IS_TOP) toast(t(key));
    else postToParent({ op: 'notify', key });
  }

  function findVideo(url) {
    const m = mediaAt(lastContext.x, lastContext.y, { backgrounds: false });
    if (m && m.kind === 'video') return m;
    for (const v of deepQueryAll('video')) {
      if (url && (v.currentSrc === url || v.src === url)) return mediaFromElement(v);
    }
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Toast                                                               */
  /* ------------------------------------------------------------------ */
  function toast(text) {
    const host = document.createElement('fsw-toast');
    host.setAttribute('style', HOST_BASE + 'inset:auto!important;left:50%!important;top:24px!important;' +
      'transform:translateX(-50%)!important;display:block!important;pointer-events:none!important;');
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = h('div', { text });
    box.setAttribute('style', 'font:14px/1.3 system-ui,sans-serif;color:#fff;background:rgba(24,24,27,.92);' +
      'padding:10px 16px;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.35);');
    shadow.append(box);
    raiseTopLayer(host);
    setTimeout(() => host.remove(), 2200);
  }

  /* ------------------------------------------------------------------ */
  /* Floating button over images and videos                              */
  /* ------------------------------------------------------------------ */
  const BTN = 32;      // button size (px)
  const INSET = 8;     // distance from the media's corner (px)
  const hover = { host: null, media: null, raf: 0, shown: false };
  let lastMouse = { x: -1, y: -1 };
  let lastContext = { x: -1, y: -1 };

  // The hover host moves, so it must not use `all:initial!important` (that
  // would pin left/top/display to their initial values). Every property is
  // set explicitly with !important instead, and position/visibility are
  // updated with setProperty(..., 'important').
  const HOVER_STYLE = [
    'position:fixed', 'z-index:2147483647', 'inset:auto', 'left:0', 'top:0',
    `width:${BTN}px`, `height:${BTN}px`, 'min-width:0', 'min-height:0', 'max-width:none', 'max-height:none',
    'margin:0', 'padding:0', 'border:0', 'background:transparent', 'box-shadow:none', 'outline:none',
    'overflow:visible', 'transform:none', 'filter:none', 'clip-path:none', 'opacity:1', 'visibility:visible',
    'pointer-events:auto', 'float:none', 'display:none', 'color-scheme:dark'
  ].map((d) => `${d}!important`).join(';');

  function ensureHover() {
    if (hover.host) return;
    const host = hover.host = document.createElement('fsw-hover');
    host.setAttribute('style', HOVER_STYLE);
    const shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      button{all:unset;box-sizing:border-box;width:${BTN}px;height:${BTN}px;border-radius:8px;display:flex;align-items:center;
        justify-content:center;cursor:pointer;color:#fff;background:rgba(20,20,24,.62);
        box-shadow:0 2px 8px rgba(0,0,0,.35);backdrop-filter:blur(6px);opacity:.85;transition:opacity .12s,background .12s}
      button:hover{opacity:1;background:rgba(59,111,240,.92)}
    `;
    const title = t('hoverTitle');
    const button = h('button', { type: 'button', title, 'aria-label': title }, [icon(ICONS.expand)]);
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openViewer(hover.media);
    });
    for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu']) {
      host.addEventListener(type, (e) => e.stopPropagation());
    }
    shadow.append(style, button);
    document.documentElement.appendChild(host);
  }

  function hideHover() {
    hover.media = null;
    if (hover.host && hover.shown) {
      hover.host.style.setProperty('display', 'none', 'important');
      hover.shown = false;
    }
  }

  function showHoverAt(left, top, media) {
    ensureHover();
    // Re-attach if the page replaced or cleaned <html>'s children.
    if (!hover.host.isConnected) document.documentElement.appendChild(hover.host);
    hover.media = media;
    const s = hover.host.style;
    s.setProperty('left', `${Math.round(left)}px`, 'important');
    s.setProperty('top', `${Math.round(top)}px`, 'important');
    if (!hover.shown) {
      s.setProperty('display', 'block', 'important');
      hover.shown = true;
    }
  }

  function scheduleHover() {
    if (hover.raf) return;
    hover.raf = requestAnimationFrame(updateHover);
  }

  function updateHover() {
    hover.raf = 0;
    if (!settings.hoverButton || pageIgnored || viewer || lastMouse.x < 0) return hideHover();
    const top = document.elementFromPoint(lastMouse.x, lastMouse.y);
    if (top && top === hover.host) return; // pointer is on the button itself
    // Video players stack many control layers over the <video>: look deep.
    const m = mediaAt(lastMouse.x, lastMouse.y, { backgrounds: false, depth: 15 });
    if (!m || m.kind === 'frame' || !isContent(m)) return hideHover();

    const vis = visibleRect(m.el);
    if (vis.right - vis.left < BTN + INSET * 2 || vis.bottom - vis.top < BTN + INSET * 2) return hideHover();
    const spot = buttonSpot(m.el, vis);
    showHoverAt(spot.x, spot.y, m);
  }

  /* Part of an element that is actually on screen: clipped to the viewport
   * and to ancestors that clip their content (overflow other than visible),
   * e.g. a player box smaller than its <video>. */
  function visibleRect(el) {
    const r = el.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    const view = { left: Math.max(r.left, 0), top: Math.max(r.top, 0), right: Math.min(r.right, vw), bottom: Math.min(r.bottom, vh) };
    const c = { ...view };
    for (let a = composedParent(el), i = 0; a && a !== document.documentElement && i < 40; a = composedParent(a), i++) {
      if (a === document.body) continue;    // its overflow applies to the viewport
      const cs = getComputedStyle(a);
      const clipX = cs.overflowX !== 'visible', clipY = cs.overflowY !== 'visible';
      if (clipX || clipY) {
        const ar = a.getBoundingClientRect();
        if (clipX) { c.left = Math.max(c.left, ar.left); c.right = Math.min(c.right, ar.right); }
        if (clipY) { c.top = Math.max(c.top, ar.top); c.bottom = Math.min(c.bottom, ar.bottom); }
      }
      if (cs.position === 'fixed') break;   // fixed boxes escape their ancestors' clipping
    }
    // Absolutely positioned media can escape an ancestor we treated as
    // clipping; if that leaves nothing, trust the viewport rectangle.
    const tooSmall = c.right - c.left < BTN + INSET * 2 || c.bottom - c.top < BTN + INSET * 2;
    return tooSmall ? view : c;
  }

  /* The player: the highest ancestor that is about the size of the media
   * (its controls and overlays live inside it). */
  function playerRoot(el) {
    const r = el.getBoundingClientRect();
    const TOL = 80;
    let root = composedParent(el) || el;
    for (let a = composedParent(el), i = 0; a && a !== document.body && i < 12; a = composedParent(a), i++) {
      const ar = a.getBoundingClientRect();
      if (ar.left < r.left - TOL || ar.top < r.top - TOL || ar.right > r.right + TOL || ar.bottom > r.bottom + TOL) break;
      root = a;
    }
    return root;
  }

  /* Top-right corner of the visible media, moved down past anything that is
   * not part of the player (sticky headers, cookie banners...) so the button
   * is always reachable. */
  function buttonSpot(el, vis) {
    const x = vis.right - BTN - INSET;
    const first = vis.top + INSET;
    const root = playerRoot(el);
    const free = (px, py) => {
      const top = deepElementsFromPoint(px, py).find((e) => !isOurs(e));
      return !!top && (top === el || composedContains(root, top));
    };
    const last = vis.bottom - BTN - INSET;
    for (let y = first, i = 0; y <= last && i < 40; y += 8, i++) {
      if (free(x + BTN / 2, y + 2) && free(x + BTN / 2, y + BTN - 2)) return { x, y };
    }
    return { x, y: first };
  }

  // Listen on window in the capture phase: it runs before any page handler,
  // so sites that stop event propagation (e.g. Instagram) cannot hide it.
  window.addEventListener('mousemove', (e) => {
    lastMouse = { x: e.clientX, y: e.clientY };
    if (settings.hoverButton && !pageIgnored && !viewer) scheduleHover();
  }, { capture: true, passive: true });
  window.addEventListener('mouseout', (e) => { if (!e.relatedTarget) hideHover(); }, true);
  window.addEventListener('scroll', () => { if (hover.shown) scheduleHover(); }, { capture: true, passive: true });
  window.addEventListener('blur', hideHover);
  window.addEventListener('contextmenu', (e) => { lastContext = { x: e.clientX, y: e.clientY }; }, true);

  /* ------------------------------------------------------------------ */
  /* Frame bridge                                                        */
  /*                                                                     */
  /* A viewer opened inside an iframe only covers that iframe. To fill   */
  /* the window, each ancestor promotes the <iframe> element to the top  */
  /* layer, sized to its own viewport, and asks its parent to do the     */
  /* same, up to the top frame.                                          */
  /*                                                                     */
  /* Child → parent: window.postMessage({ __fsw: { op, ... } }).          */
  /* The parent finds the <iframe> by matching event.source.             */
  /* An "expand" request is honoured only if the same random nonce also  */
  /* arrives through the extension's background (runtime messaging),    */
  /* so a page or ad iframe cannot make itself cover the window.         */
  /* ------------------------------------------------------------------ */
  const FSW = '__fsw';
  const NONCE_TTL = 5000;
  const authNonces = new Map();     // nonce -> expiry time (from background)
  const pendingExpand = new Map();  // nonce -> { frame, expiry } (from postMessage)
  const framePrevPopover = new WeakMap();
  let expandedFrame = null;         // child <iframe> currently filling this frame
  let expandedSelf = false;         // this frame asked its parent to fill the window

  const newNonce = () => (crypto.randomUUID ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16)).join('-'));

  function postToParent(data) {
    try { window.parent.postMessage({ [FSW]: data }, '*'); } catch (_) { /* ignore */ }
  }
  function postToFrame(frame, data) {
    try { frame.contentWindow.postMessage({ [FSW]: data }, '*'); } catch (_) { /* ignore */ }
  }
  function frameForSource(source) {
    if (!source) return null;
    for (const f of document.querySelectorAll('iframe, frame')) {
      if (f.contentWindow === source) return f;
    }
    return null;
  }

  function requestExpandSelf() {
    if (IS_TOP || expandedSelf) return;
    expandedSelf = true;
    const nonce = newNonce();
    try {
      Promise.resolve(api.runtime.sendMessage({ type: 'fsw-auth', nonce })).catch(() => {});
    } catch (_) { /* ignore */ }
    postToParent({ op: 'expand', nonce });
  }

  function collapseSelf() {
    if (IS_TOP || !expandedSelf) return;
    expandedSelf = false;
    postToParent({ op: 'collapse' });
  }

  function tryExpand(nonce) {
    const pending = pendingExpand.get(nonce);
    const authExpiry = authNonces.get(nonce);
    if (!pending || !authExpiry) return;
    pendingExpand.delete(nonce);
    authNonces.delete(nonce);
    const now = Date.now();
    if (authExpiry < now || pending.expiry < now || !pending.frame.isConnected) return;
    expandFrame(pending.frame);
  }

  function pruneNonces() {
    const now = Date.now();
    for (const [k, exp] of authNonces) if (exp < now) authNonces.delete(k);
    for (const [k, p] of pendingExpand) if (p.expiry < now) pendingExpand.delete(k);
  }

  let frameLock = null;

  function expandFrame(frame) {
    if (expandedFrame === frame) return;
    if (expandedFrame) collapseFrame();
    if (viewer) viewer.close();
    hideHover();
    expandedFrame = frame;
    framePrevPopover.set(frame, frame.getAttribute('popover'));
    frame.setAttribute('data-fsw-frame', '');
    frameLock = new StyleLock(frame);
    frameLock.set({
      ...LOCKED_BASE,
      '--fsw-z': counterZoom(frame), zoom: counterZoom(frame),
      left: '0px', top: '0px', right: '0px', bottom: '0px', width: '100%', height: '100%',
      'box-sizing': 'border-box', transform: 'none', opacity: '1', 'pointer-events': 'auto'
    });
    raiseTopLayer(frame);
    try { frame.focus({ preventScroll: true }); } catch (_) { /* ignore */ }
    requestExpandSelf();   // propagate up to the top frame
  }

  function collapseFrame() {
    const frame = expandedFrame;
    if (!frame) return;
    expandedFrame = null;
    try { if (frame.matches(':popover-open')) frame.hidePopover(); } catch (_) { /* ignore */ }
    const prev = framePrevPopover.get(frame);
    if (prev == null) frame.removeAttribute('popover');
    else frame.setAttribute('popover', prev);
    frame.removeAttribute('data-fsw-frame');
    if (frameLock) { frameLock.release(); frameLock = null; }
    collapseSelf();
  }

  /** Ask the script inside `frame` to open media (at `point`, in this frame's coordinates). */
  function forwardOpen(frame, point) {
    let x = -1, y = -1;
    if (point && point.x >= 0) {
      const r = frame.getBoundingClientRect();
      const cs = getComputedStyle(frame);
      x = point.x - r.left - frame.clientLeft - (parseFloat(cs.paddingLeft) || 0);
      y = point.y - r.top - frame.clientTop - (parseFloat(cs.paddingTop) || 0);
    }
    postToFrame(frame, { op: 'open-at', x, y });
  }

  /** Close whatever viewer is open in this frame or below it. */
  function closeAll() {
    if (viewer) viewer.close();
    else if (expandedFrame) postToFrame(expandedFrame, { op: 'close' });
  }

  window.addEventListener('message', (e) => {
    const d = e.data && typeof e.data === 'object' ? e.data[FSW] : null;
    if (!d || typeof d.op !== 'string') return;

    // Commands from our parent frame.
    if (!IS_TOP && e.source === window.parent) {
      switch (d.op) {
        case 'open-at':
          if (!openAuto({ x: Number(d.x), y: Number(d.y) })) notify('noMedia');
          break;
        case 'key':
          if (viewer) viewer.handleCombo(String(d.combo));
          else if (expandedFrame) postToFrame(expandedFrame, d);
          break;
        case 'close':
          closeAll();
          break;
      }
      return;
    }

    // Requests from one of our child frames.
    const frame = frameForSource(e.source);
    if (!frame) return;
    switch (d.op) {
      case 'expand':
        if (typeof d.nonce === 'string') {
          pruneNonces();
          pendingExpand.set(d.nonce, { frame, expiry: Date.now() + NONCE_TTL });
          tryExpand(d.nonce);
        }
        break;
      case 'collapse':
        if (expandedFrame === frame) collapseFrame();
        break;
      case 'notify':
        if (d.key === 'noMedia' || d.key === 'videoGone') notify(d.key);
        break;
    }
  });

  // While a child iframe fills this frame, keyboard focus may still be here
  // (e.g. the viewer was opened with the shortcut): forward viewer keys.
  window.addEventListener('keydown', (e) => {
    if (!expandedFrame || e.isComposing) return;
    const combo = shared.comboFromEvent(e);
    if (!keyActions.has(combo) && combo !== 'Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    postToFrame(expandedFrame, { op: 'key', combo });
  }, true);

  /* ------------------------------------------------------------------ */
  /* Messages from the background (context menu, toolbar button, shortcut) */
  /* ------------------------------------------------------------------ */
  api.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return;
    switch (msg.type) {
      case 'fsw-auth':
        // Broadcast to every frame; only the parent holding the matching
        // postMessage request acts on it.
        if (typeof msg.nonce === 'string') {
          pruneNonces();
          authNonces.set(msg.nonce, Date.now() + NONCE_TTL);
          tryExpand(msg.nonce);
        }
        return;
      case 'fsw-open-url': openViewer({ kind: 'image', url: msg.url }); break;
      case 'fsw-open-video': {
        const m = findVideo(msg.url);
        if (m) openViewer(m); else notify('noMedia');
        break;
      }
      case 'fsw-open-point': if (!openAuto(lastContext)) notify('noMedia'); break;
      case 'fsw-open-auto':
        if (viewer || expandedFrame) closeAll();
        else if (!openAuto()) notify('noMedia');
        break;
      case 'fsw-ignored':
        setIgnored(msg.ignored === true);
        break;
      default: return;
    }
    sendResponse({ ok: true });
  });
})();
