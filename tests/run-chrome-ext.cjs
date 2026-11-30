// End-to-end test of the Chrome extension (chrome/) loaded unpacked in Chromium.
// From the repository root:
//   python3 -m http.server 8001 --bind 127.0.0.1 &
//   xvfb-run -a node tests/run-chrome-ext.cjs     (or without xvfb-run on a desktop)
// PLAYWRIGHT_MODULE can point to a Playwright install; CHROME_PATH to a Chromium binary.
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8001';
const EXT = path.resolve(__dirname, '..', 'chrome');
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` (${extra})` : ''}`); if (!ok) failed++; };

(async () => {
  const ctx = await chromium.launchPersistentContext('', {
    headless: false, executablePath: process.env.CHROME_PATH || undefined,
    viewport: { width: 1280, height: 720 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, '--no-proxy-server',
      '--autoplay-policy=no-user-gesture-required']
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const extId = new URL(sw.url()).host;
  check('service worker running', !!extId, extId);
  const errors = [];
  sw.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${BASE}/tests/chrome-ext.html`);
  await wait(1200);
  const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: '*://*/tests/chrome-ext.html' }))[0].id);
  const sendToTab = (msg) => sw.evaluate(([id, m]) => send(id, m), [tabId, msg]);
  const fills = (r) => r && Math.abs(r.width - 1280) < 4 && Math.abs(r.height - 720) < 4;

  // 1. Floating button on hover
  await page.mouse.move(200, 120); await wait(500);
  const hover = await page.evaluate(() => { const h = document.querySelector('fsw-hover'); return h && getComputedStyle(h).display; });
  check('floating button shown over the image', hover && hover !== 'none', hover);

  // 2. Shortcut / popup path (background -> content): image viewer
  await sendToTab({ type: 'fsw-open-auto' }); await wait(600);
  const viewer = await page.evaluate(() => { const v = document.querySelector('fsw-viewer'); return v && v.getBoundingClientRect().toJSON(); });
  check('image viewer fills the window', fills(viewer), JSON.stringify(viewer));
  await page.keyboard.press('Escape'); await wait(400);
  check('Esc closes the viewer', !(await page.evaluate(() => !!document.querySelector('fsw-viewer'))));

  // 3. Video inside a closed shadow root (chrome.dom.openOrClosedShadowRoot)
  const vr = await page.evaluate(() => window.__video.getBoundingClientRect().toJSON());
  await page.mouse.move(vr.x + 200, vr.y + 120); await wait(400);
  await sendToTab({ type: 'fsw-open-auto' }); await wait(800);
  const vv = await page.evaluate(() => window.__video.getBoundingClientRect().toJSON());
  check('video in closed shadow root promoted to fill the window', Math.abs(vv.width - 1280) < 4 || Math.abs(vv.height - 720) < 4, JSON.stringify(vv));
  await page.keyboard.press('Escape'); await wait(400);
  const back = await page.evaluate(() => window.__video.getBoundingClientRect().toJSON());
  check('video restored on close', Math.round(back.width) === 480 && Math.round(back.height) === 270, JSON.stringify(back));

  // 4. Context menu click handler (background contextMenus.onClicked path)
  await sendToTab({ type: 'fsw-open-url', url: `${BASE}/tests/big.png` }); await wait(600);
  check('open-url (context menu) opens viewer', await page.evaluate(() => !!document.querySelector('fsw-viewer')));
  await page.keyboard.press('Escape'); await wait(300);

  // 5. Ignore list: fsw-status answered via sendResponse, menus hidden, hover off
  await sw.evaluate(() => chrome.storage.local.set({ ignoreList: ['127.0.0.1'] })); await wait(600);
  await page.mouse.move(10, 10); await page.mouse.move(200, 120); await wait(500);
  const hover2 = await page.evaluate(() => { const h = document.querySelector('fsw-hover'); return h ? getComputedStyle(h).display : 'none'; });
  check('floating button hidden on ignored page', hover2 === 'none', hover2);
  await page.reload(); await wait(1200);   // fresh content script asks the background (fsw-status)
  await page.mouse.move(10, 10); await page.mouse.move(200, 120); await wait(500);
  const hover3 = await page.evaluate(() => { const h = document.querySelector('fsw-hover'); return h ? getComputedStyle(h).display : 'none'; });
  check('ignored state known after reload (fsw-status)', hover3 === 'none', hover3);
  await sw.evaluate(() => chrome.storage.local.set({ ignoreList: [] })); await wait(400);

  // 6. Options page and an async sendResponse reply from the service worker
  const opts = await ctx.newPage();
  await opts.goto(`chrome-extension://${extId}/options.html`); await wait(800);
  const shortcut = await opts.$eval('#shortcut', (e) => e.value);
  check('options page shows the shortcut', /Shift\+F/i.test(shortcut), shortcut);
  const btn = await opts.$eval('#shortcutReset', (e) => e.textContent);
  check('options page offers the Chrome shortcuts page', btn.length > 0, btn);
  // (The popup's "Maximize" message is only accepted from a page without a tab,
  // so an extension page opened in a tab checks the async reply with fsw-status.)
  const reply = await opts.evaluate(() => chrome.runtime.sendMessage({ type: 'fsw-status' }));
  check('fsw-status gets an async reply', reply && reply.ignored === false, JSON.stringify(reply));

  check('no errors in page or service worker', errors.length === 0, errors.join(' | '));
  await ctx.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
