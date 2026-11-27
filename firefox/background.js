/* Fullscreen Windowed — background (event page) */
'use strict';

const api = globalThis.browser ?? globalThis.chrome;
const menus = api.menus ?? api.contextMenus;
const t = (key) => api.i18n.getMessage(key) || key;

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
    await api.scripting.executeScript({ target, files: ['content.js'] });
    await api.tabs.sendMessage(tabId, msg, { frameId });
  } catch (err) {
    console.warn('[Fullscreen Windowed] Cannot run on this page:', err);
  }
}

// Media inside an iframe is handled by the content script of that frame,
// which then asks its ancestors to make the iframe fill the window.
menus.onClicked.addListener((info, tab) => {
  if (!tab || tab.id == null) return;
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

api.action.onClicked.addListener((tab) => {
  if (tab && tab.id != null) send(tab.id, { type: 'fsw-open-auto' });
});

api.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'open-viewer') return;
  if (!tab) [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.id != null) send(tab.id, { type: 'fsw-open-auto' });
});

// Frame bridge authentication: a content script in an iframe that wants its
// <iframe> element to fill the window sends a random nonce here; it is relayed
// to every frame of the tab, so the parent can tell a genuine request (same
// nonce also received via postMessage) from one forged by page scripts.
api.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'fsw-auth' || typeof msg.nonce !== 'string') return;
  if (!sender.tab || sender.tab.id == null) return;
  api.tabs.sendMessage(sender.tab.id, { type: 'fsw-auth', nonce: msg.nonce }).catch(() => {});
});
