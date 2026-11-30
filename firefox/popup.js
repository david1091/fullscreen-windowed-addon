'use strict';

const api = globalThis.browser ?? globalThis.chrome;
const shared = globalThis.fswShared;
const t = (key, subs) => api.i18n.getMessage(key, subs) || key;
const $ = (id) => document.getElementById(id);

for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);

async function getList() {
  const { ignoreList } = await api.storage.local.get({ ignoreList: [] });
  return Array.isArray(ignoreList) ? ignoreList : [];
}

async function init() {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  const url = (tab && tab.url) || '';
  const supported = !!tab && shared.isSupportedUrl(url);

  // Maximize
  $('maximize').disabled = !supported;
  $('maximize').addEventListener('click', async () => {
    await api.runtime.sendMessage({ type: 'fsw-popup-open', tabId: tab.id }).catch(() => {});
    window.close();
  });
  try {
    const cmd = (await api.commands.getAll()).find((c) => c.name === 'open-viewer');
    if (cmd && cmd.shortcut) $('shortcut').textContent = cmd.shortcut;
  } catch (_) { /* ignore */ }

  // Ignore / stop ignoring
  const btn = $('ignore');
  const render = (list) => {
    const rules = shared.matchingRules(url, list);
    const ignored = rules.length > 0;
    btn.classList.toggle('ignored', ignored);
    $('icoIgnore').toggleAttribute('hidden', ignored);      // SVG elements have no .hidden property
    $('icoUnignore').toggleAttribute('hidden', !ignored);
    $('ignoreLabel').textContent = t(ignored ? 'popUnignore' : 'popIgnore');
    $('ignoreSub').textContent = !supported ? t('popUnsupported')
      : ignored ? t('popIgnoredBy', [rules.join(', ')]) : shared.pageRule(url);
    $('ignoreSub').title = $('ignoreSub').textContent;
  };
  btn.disabled = !supported;
  render(await getList());
  btn.addEventListener('click', async () => {
    const list = await getList();
    const rules = shared.matchingRules(url, list);
    const next = rules.length
      ? list.filter((r) => !rules.includes(r))       // remove every rule that matches this page
      : [...list, shared.pageRule(url)];
    await api.storage.local.set({ ignoreList: next });
    render(next);
  });

  // Options
  $('options').addEventListener('click', async () => {
    await api.runtime.openOptionsPage();
    window.close();
  });
}

init();
