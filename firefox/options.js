'use strict';

const api = globalThis.browser ?? globalThis.chrome;
const DEFAULTS = { hoverButton: true, minSize: 100, upscale: true, pixelated: false, bgOpacity: 92 };

for (const el of document.querySelectorAll('[data-i18n]')) {
  el.textContent = api.i18n.getMessage(el.dataset.i18n) || el.dataset.i18n;
}

const $ = (id) => document.getElementById(id);
const saved = $('saved');
let savedTimer = 0;

function flashSaved() {
  saved.classList.add('on');
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => saved.classList.remove('on'), 1200);
}

async function init() {
  const s = await api.storage.local.get(DEFAULTS);
  for (const [key, def] of Object.entries(DEFAULTS)) {
    const el = $(key);
    if (typeof def === 'boolean') el.checked = !!s[key];
    else el.value = s[key];
    el.addEventListener(el.type === 'range' ? 'input' : 'change', async () => {
      let value;
      if (typeof def === 'boolean') value = el.checked;
      else {
        value = Math.round(Number(el.value));
        if (!Number.isFinite(value)) value = def;
        value = Math.min(Number(el.max), Math.max(Number(el.min), value));
      }
      if (key === 'bgOpacity') $('bgOut').textContent = `${value}%`;
      await api.storage.local.set({ [key]: value });
      flashSaved();
    });
  }
  $('bgOut').textContent = `${s.bgOpacity}%`;
}

init();
