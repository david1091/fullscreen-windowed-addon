'use strict';

const api = globalThis.browser ?? globalThis.chrome;
const shared = globalThis.fswShared;
const { DEFAULTS, DEFAULT_KEYMAP } = shared;
const t = (key, subs) => api.i18n.getMessage(key, subs) || key;
const $ = (id) => document.getElementById(id);
const h = (tag, props = {}, children = []) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children);
  return el;
};

for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);

let savedTimer = 0;
function flashSaved() {
  $('saved').classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $('saved').classList.remove('on'), 1200);
}
const save = async (obj) => { await api.storage.local.set(obj); flashSaved(); };

function note(id, text, kind = '') {
  const el = $(id);
  el.textContent = text;
  el.className = `note ${kind}`;
}

const keyLabel = (combo) => shared.comboLabel(combo, { Space: t('keySpace') });

/* ------------------------------------------------------------------ */
/* Simple settings (checkboxes, numbers, range)                        */
/* ------------------------------------------------------------------ */
function initSimple(s) {
  for (const key of ['hoverButton', 'ignoreAssets', 'minSize', 'upscale', 'pixelated', 'bgOpacity', 'skipSeconds']) {
    const el = $(key), def = DEFAULTS[key];
    if (typeof def === 'boolean') el.checked = !!s[key];
    else el.value = s[key];
    el.addEventListener(el.type === 'range' ? 'input' : 'change', () => {
      let value;
      if (typeof def === 'boolean') value = el.checked;
      else {
        value = Math.round(Number(el.value));
        if (!Number.isFinite(value) || el.value === '') value = def;
        value = Math.min(Number(el.max), Math.max(Number(el.min), value));
        el.value = value;
      }
      if (key === 'bgOpacity') $('bgOut').textContent = `${value}%`;
      save({ [key]: value });
    });
  }
  $('bgOut').textContent = `${s.bgOpacity}%`;
}

/* ------------------------------------------------------------------ */
/* Global shortcut (WebExtension command)                              */
/* ------------------------------------------------------------------ */
// WebExtension command keys: letters, digits, F1–F12 and a few named keys.
const COMMAND_KEYS = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
  ' ': 'Space', ',': 'Comma', '.': 'Period', Home: 'Home', End: 'End',
  PageUp: 'PageUp', PageDown: 'PageDown', Insert: 'Insert', Delete: 'Delete'
};

function commandFromEvent(e) {
  let key = null;
  if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (/^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(e.key)) key = e.key;
  else key = COMMAND_KEYS[e.key] || null;
  if (!key) return null;
  const mods = [];
  if (e.ctrlKey) mods.push(navigator.platform.startsWith('Mac') ? 'MacCtrl' : 'Ctrl');
  if (e.metaKey) mods.push('Command');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  return { mods, key, text: [...mods, key].join('+') };
}

async function initShortcut() {
  const input = $('shortcut');
  const show = async () => {
    try {
      const cmd = (await api.commands.getAll()).find((c) => c.name === 'open-viewer');
      input.value = (cmd && cmd.shortcut) || t('optNone');
    } catch (_) { input.value = '—'; }
  };
  await show();
  if (!api.commands.update) {
    // Chrome: shortcuts can only be changed on chrome://extensions/shortcuts.
    const openShortcuts = () => api.tabs.create({ url: 'chrome://extensions/shortcuts' });
    const btn = $('shortcutReset');
    btn.textContent = t('optShortcutChange');
    btn.addEventListener('click', openShortcuts);
    input.addEventListener('click', openShortcuts);
    note('shortcutNote', t('optShortcutUnsupported'));
    // Pick up a change made there when coming back to this tab.
    document.addEventListener('visibilitychange', () => { if (!document.hidden) show(); });
    return;
  }
  let recording = false;
  const stop = async () => { recording = false; input.classList.remove('recording'); await show(); };
  input.addEventListener('focus', () => {
    recording = true;
    input.classList.add('recording');
    input.value = t('optPressKeys');
    note('shortcutNote', '');
  });
  input.addEventListener('blur', () => { if (recording) stop(); });
  input.addEventListener('keydown', async (e) => {
    if (!recording || e.key === 'Tab') return;
    e.preventDefault();
    if (e.key === 'Escape') { input.blur(); return; }
    const c = commandFromEvent(e);
    if (!c) return;    // bare modifier or unsupported key: keep waiting
    if (!c.mods.some((m) => m === 'Ctrl' || m === 'Alt' || m === 'MacCtrl' || m === 'Command')) {
      note('shortcutNote', t('optShortcutNeedsMod'), 'warn');
      return;
    }
    try {
      await api.commands.update({ name: 'open-viewer', shortcut: c.text });
      note('shortcutNote', t('optSaved'), 'ok');
      flashSaved();
    } catch (err) {
      note('shortcutNote', t('optShortcutInvalid', [c.text]), 'warn');
    }
    await stop();
    input.blur();
  });
  $('shortcutReset').addEventListener('click', async () => {
    try { await api.commands.reset('open-viewer'); } catch (_) { /* ignore */ }
    await show();
    note('shortcutNote', t('optSaved'), 'ok');
    flashSaved();
  });
}

/* ------------------------------------------------------------------ */
/* Viewer keys                                                         */
/* ------------------------------------------------------------------ */
let keymap = shared.normalizeKeymap(DEFAULT_KEYMAP);
let recorder = null;   // { action, button }

function stopRecording() {
  if (!recorder) return;
  recorder.button.classList.remove('recording');
  recorder.button.textContent = t('optAddKey');
  recorder = null;
}

function renderKeys() {
  const body = $('keys');
  body.replaceChildren();
  for (const action of Object.keys(DEFAULT_KEYMAP)) {
    const chips = h('div', { className: 'chips' });
    for (const combo of keymap[action]) {
      chips.append(h('span', { className: 'chip' }, [
        keyLabel(combo),
        h('button', {
          type: 'button', textContent: '×', title: t('optRemove'),
          onclick: () => {
            keymap[action] = keymap[action].filter((c) => c !== combo);
            saveKeys();
          }
        })
      ]));
    }
    if (!keymap[action].length) chips.append(h('span', { className: 'empty', textContent: t('optNoKey') }));
    const add = h('button', { type: 'button', className: 'add', textContent: t('optAddKey') });
    add.addEventListener('click', () => {
      const same = recorder && recorder.action === action;
      stopRecording();
      if (same) return;
      recorder = { action, button: add };
      add.classList.add('recording');
      add.textContent = t('optPressKey');
      note('keysNote', '');
    });
    chips.append(add);
    body.append(h('tr', {}, [
      h('td', { className: 'act', textContent: t(`act_${action}`) }),
      h('td', {}, [chips])
    ]));
  }
}

async function saveKeys() {
  stopRecording();
  renderKeys();
  await save({ keymap });
}

window.addEventListener('keydown', (e) => {
  if (!recorder) return;
  if (e.key === 'Tab') { stopRecording(); return; }
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey) { stopRecording(); return; }
  const combo = shared.comboFromEvent(e);
  if (!combo) return;          // bare modifier: wait for the key
  const { action } = recorder;
  let moved = '';
  for (const [other, list] of Object.entries(keymap)) {
    if (list.includes(combo) && other !== action) {
      keymap[other] = list.filter((c) => c !== combo);
      moved = other;
    }
  }
  if (!keymap[action].includes(combo)) keymap[action] = [...keymap[action], combo];
  saveKeys();
  note('keysNote', moved ? t('optKeyMoved', [keyLabel(combo), t(`act_${moved}`), t(`act_${action}`)]) : '',
    moved ? 'warn' : '');
}, true);

document.addEventListener('click', (e) => {
  if (recorder && e.target !== recorder.button) stopRecording();
});

$('keysReset').addEventListener('click', () => {
  keymap = shared.normalizeKeymap(DEFAULT_KEYMAP);
  note('keysNote', '');
  saveKeys();
});

/* ------------------------------------------------------------------ */
/* Ignored URLs                                                        */
/* ------------------------------------------------------------------ */
let rules = [];

function renderRules() {
  const ul = $('rules');
  ul.replaceChildren(...rules.map((r) => h('li', {}, [
    h('span', { textContent: r }),
    h('button', {
      type: 'button', className: 'link', textContent: t('optRemove'),
      onclick: () => { rules = rules.filter((x) => x !== r); saveRules(); }
    })
  ])));
  $('rulesEmpty').hidden = rules.length > 0;
}

async function saveRules() {
  renderRules();
  await save({ ignoreList: rules });
}

function initRules(list) {
  rules = Array.isArray(list) ? list : [];
  // Help text with formatted examples.
  const help = $('ignoreHelp');
  const parts = t('optIgnoreHelp').split(/(\{[^}]+\})/);
  help.replaceChildren(...parts.map((p) => /^\{.+\}$/.test(p) ? h('code', { textContent: p.slice(1, -1) }) : p));
  $('ignoreInput').placeholder = 'example.com';
  $('ignoreForm').addEventListener('submit', (e) => {
    e.preventDefault();
    let rule = shared.cleanRule($('ignoreInput').value);
    // A pasted full URL without wildcards: keep it as an exact page rule.
    if (/^[a-z]+:\/\//i.test(rule) && !rule.includes('*')) rule = shared.pageRule(rule) || rule;
    if (!rule) return;
    if (!rules.includes(rule)) rules = [...rules, rule];
    $('ignoreInput').value = '';
    saveRules();
  });
  renderRules();
}

/* ------------------------------------------------------------------ */
async function init() {
  const s = await api.storage.local.get(DEFAULTS);
  initSimple(s);
  keymap = shared.normalizeKeymap(s.keymap);
  renderKeys();
  initRules(s.ignoreList);
  initShortcut();
}

init();
