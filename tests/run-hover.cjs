const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: 'new',
    args: ['--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 633 });
  const rect = sel => page.$eval(sel, e => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`; });

  // 1. Floating button inside a nested cross-origin iframe, real mouse
  await page.goto('http://127.0.0.1:8001/tests/top2.html'); await wait(1500);
  await page.mouse.move(250, 150); await wait(300);
  const playerFrame = page.frames().find(f => f.url().includes(':8003'));
  const btn = await playerFrame.evaluate(() => { const h = document.querySelector('fsw-hover'); if (!h) return null;
    const r = h.getBoundingClientRect(); return { d: getComputedStyle(h).display, x: r.left + 16, y: r.top + 16 }; });
  console.log('button inside player iframe:', JSON.stringify(btn));
  await page.mouse.move(40 + btn.x, 40 + btn.y); await wait(200);
  await page.mouse.click(40 + btn.x, 40 + btn.y); await wait(1200);
  console.log('after click: top iframe', await rect('#f'));
  await page.keyboard.press('Escape'); await wait(800);   // focus is inside the iframe now
  console.log('after Esc: top iframe', await rect('#f'));

  // 2. YouTube-like preview player over a thumbnail
  await page.goto('http://127.0.0.1:8001/tests/preview.html'); await wait(1000);
  await page.mouse.move(250, 150); await wait(300);
  
  const hb = await page.evaluate(() => { const h = document.querySelector('fsw-hover'); return h && getComputedStyle(h).display; });
  console.log('hover over preview player shows button:', hb);
  await page.mouse.move(40 + 480 - 24, 40 + 24); await wait(200);
  await page.mouse.click(40 + 480 - 24, 40 + 24); await wait(600);
  const kind = await page.evaluate(() => { const v = document.querySelector('fsw-viewer'); return v && v.shadowRoot.querySelector('img.media') ? 'image (thumbnail)' : (v ? 'video' : 'none'); });
  console.log('preview button opens:', kind);
  await page.keyboard.press('Escape'); await wait(300);

  // 3. Site hides the video while shown -> viewer closes with a message
  await page.evaluate(() => document.getElementById('v2').scrollIntoView());
  const r2 = await page.$eval('#v2', e => { const r = e.getBoundingClientRect(); return { x: r.left + 100, y: r.top + 100 }; });
  await page.mouse.move(r2.x, r2.y); await wait(200);
  await page.evaluate(() => fswListener({ type: 'fsw-open-auto' }, {}, () => {})); await wait(500);
  console.log('video viewer open:', await page.evaluate(() => !!document.querySelector('fsw-viewer')));
  await page.evaluate(() => document.getElementById('hide').classList.add('off')); await wait(1200);
  console.log('after site hides it: viewer open =', await page.evaluate(() => !!document.querySelector('fsw-viewer')),
    '| toast =', await page.evaluate(() => { const t = document.querySelector('fsw-toast'); return t ? t.shadowRoot.textContent : null; }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
