/* Fullscreen Windowed — code shared by the background, the content script,
 * the options page and the toolbar popup.
 */
(() => {
  'use strict';
  if (globalThis.fswShared) return;

  /* ------------------------------------------------------------------ */
  /* Viewer keyboard shortcuts                                           */
  /* ------------------------------------------------------------------ */
  // Action -> list of key combos (see comboFromEvent for the format).
  // The order of this object is the order shown on the options page.
  const DEFAULT_KEYMAP = {
    close: ['Escape'],
    playPause: ['Space', 'K'],
    skipBack: ['J', 'Shift+ArrowLeft'],
    skipFwd: ['L', 'Shift+ArrowRight'],
    mute: ['M'],
    volumeUp: ['Shift+ArrowUp'],
    volumeDown: ['Shift+ArrowDown'],
    prev: ['ArrowLeft', 'PageUp', 'Backspace'],
    next: ['ArrowRight', 'PageDown'],
    first: ['Home'],
    last: ['End'],
    zoomIn: ['+', '='],
    zoomOut: ['-', '_'],
    fit: ['0', 'F'],
    actual: ['1'],
    panUp: ['ArrowUp'],
    panDown: ['ArrowDown'],
    openTab: ['O']
  };

  const DEFAULTS = {
    hoverButton: true,   // floating button over images and videos
    minSize: 100,        // minimum size (px) for media to be considered
    upscale: true,       // enlarge small media to fill the window
    pixelated: false,    // crisp (pixel-art) scaling when enlarging images
    bgOpacity: 92,       // viewer background opacity (%)
    ignoreAssets: true,  // skip icons, logos, avatars and other page assets
    skipSeconds: 5,      // seek step of the skip buttons / keys
    keymap: DEFAULT_KEYMAP,
    ignoreList: []       // URL rules where the add-on stays inactive
  };

  const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'OS', 'Fn']);

  /**
   * Key combo string for a keyboard event, e.g. "K", "Space",
   * "Shift+ArrowLeft", "Ctrl+Alt+P". Returns '' for bare modifier keys.
   *
   * Single printable characters are matched by the character itself, so
   * Shift is not recorded for them ("+" is "+" whatever keyboard layout
   * produces it) and letters are case-insensitive ("K" matches k and K).
   */
  function comboFromEvent(e) {
    let key = e.key;
    if (!key || MODIFIER_KEYS.has(key) || key === 'Dead' || key === 'Unidentified') return '';
    const printable = key.length === 1;
    if (key === ' ') key = 'Space';
    else if (printable) key = key.toUpperCase();
    const mods = [];
    if (e.ctrlKey) mods.push('Ctrl');
    if (e.altKey) mods.push('Alt');
    if (e.metaKey) mods.push('Meta');
    if (e.shiftKey && (!printable || key === 'Space')) mods.push('Shift');
    return [...mods, key].join('+');
  }

  /** Split a combo into its modifiers and key ("Ctrl++" -> [["Ctrl"], "+"]). */
  function splitCombo(combo) {
    combo = String(combo);
    if (combo === '+') return [[], '+'];
    if (combo.endsWith('++')) return [combo.slice(0, -2).split('+'), '+'];
    const parts = combo.split('+');
    return [parts.slice(0, -1), parts[parts.length - 1]];
  }

  /** Human-readable form of a combo for the UI. */
  function comboLabel(combo, names = {}) {
    const NICE = {
      ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
      Escape: 'Esc', Backspace: '⌫', PageUp: 'PgUp', PageDown: 'PgDn'
    };
    const [mods, key] = splitCombo(combo);
    return [...mods, key].map((p) => names[p] || NICE[p] || p).join(' + ');
  }

  /** Keymap with every action present and only valid string combos. */
  function normalizeKeymap(km) {
    const out = {};
    for (const [action, def] of Object.entries(DEFAULT_KEYMAP)) {
      const list = km && Array.isArray(km[action]) ? km[action] : def;
      out[action] = [...new Set(list.filter((c) => typeof c === 'string' && c))];
    }
    return out;
  }

  /** Map combo -> action. */
  function reverseKeymap(km) {
    const map = new Map();
    for (const [action, combos] of Object.entries(normalizeKeymap(km))) {
      for (const c of combos) if (!map.has(c)) map.set(c, action);
    }
    return map;
  }

  /* ------------------------------------------------------------------ */
  /* Ignored URLs                                                        */
  /* ------------------------------------------------------------------ */
  // Rule formats:
  //   example.com              the site and all its subdomains
  //   *.example.com            same
  //   example.com/videos/*     URL pattern (scheme optional, * = anything)
  //   https://example.com/a    exact page (query included, #hash ignored)
  const escapeRe = (s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

  function cleanRule(rule) {
    return String(rule || '').trim();
  }

  function parseUrl(url) {
    try { return new URL(url); } catch (_) { return null; }
  }

  function ruleMatches(url, rule) {
    rule = cleanRule(rule).toLowerCase();
    const u = typeof url === 'string' ? parseUrl(url) : url;
    if (!rule || !u) return false;
    const host = u.hostname.toLowerCase();

    // Domain rule.
    if (!rule.includes('/')) {
      const dom = rule.replace(/^\*\./, '');
      if (!dom || dom.includes('*')) {
        return new RegExp(`^${rule.split('*').map(escapeRe).join('.*')}$`).test(u.host.toLowerCase());
      }
      if (dom.includes(':')) return u.host.toLowerCase() === dom;
      return host === dom || host.endsWith(`.${dom}`);
    }

    // URL pattern. Without a scheme it is matched against host + path + query.
    const hasScheme = /^[a-z*][a-z0-9+.*-]*:\/\//.test(rule);
    const target = (hasScheme
      ? `${u.protocol}//${u.host}${u.pathname}${u.search}`
      : `${u.host}${u.pathname}${u.search}`).toLowerCase();
    return new RegExp(`^${rule.split('*').map(escapeRe).join('.*')}$`).test(target);
  }

  /** Rules of the list that match the URL. */
  function matchingRules(url, list) {
    const u = parseUrl(url);
    if (!u || !Array.isArray(list)) return [];
    return list.filter((r) => ruleMatches(u, r));
  }

  const isIgnored = (url, list) => matchingRules(url, list).length > 0;

  /** Rule that ignores exactly this page (no scheme, no #hash). */
  function pageRule(url) {
    const u = parseUrl(url);
    if (!u) return '';
    return `${u.host}${u.pathname}${u.search}`.replace(/\*/g, '%2A');
  }

  // Second-level labels under a two-letter country code that work as public
  // suffixes (example.co.uk, example.com.au, example.gob.es...). Not the full
  // Public Suffix List, but enough to suggest the right site on most pages.
  const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'gob', 'edu', 'ac', 'ne', 'or', 'go', 'mil', 'nom']);

  /**
   * Domain rule that ignores the whole site of the URL: its registrable
   * domain and every subdomain (https://www.instagram.com/reels/ →
   * instagram.com). Empty for URLs without a host (file:).
   */
  function siteRule(url) {
    const u = parseUrl(url);
    if (!u || !u.hostname) return '';
    // A rule with a port only matches that exact host:port.
    if (u.port) return u.host.toLowerCase();
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    // IP addresses and single-label hosts (localhost) stay as they are.
    if (/^[\d.]+$/.test(host) || host.startsWith('[') || !host.includes('.')) return host;
    const labels = host.split('.');
    const n = labels.length > 2 && labels[labels.length - 1].length === 2
      && SECOND_LEVEL.has(labels[labels.length - 2]) ? 3 : 2;
    return labels.slice(-n).join('.');
  }

  /** Whether the add-on can run on this URL at all. */
  function isSupportedUrl(url) {
    const u = parseUrl(url);
    return !!u && ['http:', 'https:', 'file:'].includes(u.protocol);
  }

  globalThis.fswShared = Object.freeze({
    DEFAULTS, DEFAULT_KEYMAP,
    comboFromEvent, comboLabel, splitCombo, normalizeKeymap, reverseKeymap,
    cleanRule, ruleMatches, matchingRules, isIgnored, pageRule, siteRule, isSupportedUrl
  });
})();
