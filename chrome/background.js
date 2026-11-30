/* Fullscreen Windowed — background (Chrome service worker) */
'use strict';

importScripts('common.js');

const api = globalThis.browser ?? globalThis.chrome;
const menus = api.contextMenus ?? api.menus;
const shared = globalThis.fswShared;   // common.js
const t = (key) => api.i18n.getMessage(key) || key;
const MENU_IDS = ['fsw-image', 'fsw-video', 'fsw-page'];
const CONTENT_FILES = ['common.js', 'content.js'];

async function ignoreList() {
  try {
    const { ignoreList: list } = await api.storage.local.get({ ignoreList: [] });
    return Array.isArray(list) ? list : [];
  } catch (_) { return []; }
}

async function isTabIgnored(tab) {
  return !!tab && typeof tab.url === 'string' && shared.isIgnored(tab.url, await ignoreList());
}

/** Tell every frame of a tab whether its page is ignored. */
async function pushIgnored(tab, list) {
  if (!tab || tab.id == null || !shared.isSupportedUrl(tab.url)) return;
  const ignored = shared.isIgnored(tab.url, list ?? await ignoreList());
  api.tabs.sendMessage(tab.id, { type: 'fsw-ignored', ignored }).catch(() => {});
}

async function setupMenus() {
  try {
    await menus.removeAll();
  } catch (_) { /* nothing to remove */ }
  menus.create({ id: 'fsw-image', title: t('menuImage'), contexts: ['image'] });
  menus.create({ id: 'fsw-video', title: t('menuVideo'), contexts: ['video'] });
  menus.create({ id: 'fsw-page', title: t('menuPage'), contexts: ['page', 'frame'] });
}

api.runtime.onInstalled.addListener(setupMenus);
api.runtime.onStartup?.addListener(setupMenus);

/**
 * Sends a message to one frame of a tab (the top frame by default). If the
 * content script is not loaded there yet (e.g. the tab was open before
 * installing), it is injected first.
 */
async function send(tabId, msg, frameId = 0) {
  try {
    await api.tabs.sendMessage(tabId, msg, { frameId });
    return;
  } catch (_) { /* no receiver: inject */ }
  try {
    const target = { tabId, frameIds: [frameId] };
    await api.scripting.insertCSS({ target, files: ['content.css'] });
    await api.scripting.executeScript({ target, files: CONTENT_FILES });
    await api.tabs.sendMessage(tabId, msg, { frameId });
  } catch (err) {
    console.warn('[Fullscreen Windowed] Cannot run on this page:', err);
  }
}

// Media inside an iframe is handled by the content script of that frame,
// which then asks its ancestors to make the iframe fill the window.
menus.onClicked.addListener(async (info, tab) => {
  if (!tab || tab.id == null) return;
  // Chrome cannot hide the entries while the menu opens: do nothing instead.
  if (await isTabIgnored(tab)) return;
  const frameId = info.frameId || 0;
  if (info.menuItemId === 'fsw-image' && info.srcUrl) {
    send(tab.id, { type: 'fsw-open-url', url: info.srcUrl }, frameId);
  } else if (info.menuItemId === 'fsw-video') {
    // srcUrl may be a blob: URL; the content script locates the element by the click position.
    send(tab.id, { type: 'fsw-open-video', url: info.srcUrl || '' }, frameId);
  } else if (info.menuItemId === 'fsw-page') {
    send(tab.id, { type: 'fsw-open-point' }, frameId);
  }
});

// The toolbar button opens popup.html (Maximize / ignore page / options).

// Keyboard shortcut: does nothing on ignored pages.
api.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'open-viewer') return;
  if (!tab) [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id == null || await isTabIgnored(tab)) return;
  send(tab.id, { type: 'fsw-open-auto' });
});

// Hide the context-menu entries on ignored pages. Chrome has no event fired
// when the menu opens, so their visibility follows the active tab instead.
async function syncMenus(list) {
  let tab;
  try { [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true }); } catch (_) { return; }
  const url = (tab && tab.url) || '';
  const visible = !shared.isIgnored(url, list ?? await ignoreList());
  await Promise.all(MENU_IDS.map((id) => menus.update(id, { visible }).catch(() => {})));
}

api.tabs.onActivated.addListener(() => syncMenus());
api.windows?.onFocusChanged.addListener(() => syncMenus());

// Single-page sites change URL without reloading: re-evaluate the ignore list.
api.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (!changeInfo.url) return;
  pushIgnored(tab);
  if (tab.active) syncMenus();
});

api.storage.onChanged.addListener(async (changes, area) => {
  if (area !== 'local' || !changes.ignoreList) return;
  const list = Array.isArray(changes.ignoreList.newValue) ? changes.ignoreList.newValue : [];
  syncMenus(list);
  for (const tab of await api.tabs.query({})) pushIgnored(tab, list);
});

// Frame bridge authentication: a content script in an iframe that wants its
// <iframe> element to fill the window sends a random nonce here; it is relayed
// to every frame of the tab, so the parent can tell a genuine request (same
// nonce also received via postMessage) from one forged by page scripts.
// Chrome does not accept a Promise returned by the listener: answers go
// through sendResponse, and returning true keeps the channel open.
api.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  // Content script asking whether the tab's page is ignored.
  if (msg.type === 'fsw-status') {
    isTabIgnored(sender.tab).then((ignored) => sendResponse({ ignored }), () => sendResponse({ ignored: false }));
    return true;
  }
  // Popup "Maximize": works even on ignored pages (explicit request).
  if (msg.type === 'fsw-popup-open' && Number.isInteger(msg.tabId) && !sender.tab) {
    send(msg.tabId, { type: 'fsw-open-auto' }).then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type !== 'fsw-auth' || typeof msg.nonce !== 'string') return;
  if (!sender.tab || sender.tab.id == null) return;
  api.tabs.sendMessage(sender.tab.id, { type: 'fsw-auth', nonce: msg.nonce }).catch(() => {});
});
