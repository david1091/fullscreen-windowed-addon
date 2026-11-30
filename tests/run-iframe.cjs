const puppeteer = require(process.env.PUPPETEER_MODULE || 'puppeteer');
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || undefined, headless: 'new',
    args: ['--no-sandbox', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 633 });
  // Second pass: zoomed container (expanded iframe must still fill the window).
  for (const q of ['?zoom', '']) {
    await page.goto('http://127.0.0.1:8001/tests/top.html' + q);
    await page.waitForSelector('#result', { timeout: 20000 });
    console.log((q ? '[zoom 0.5 on the container]\n' : '') + await page.$eval('#result', e => e.textContent));
  }
  // visual check of the expanded state
  await page.evaluate(() => fswListener({ type: 'fsw-open-auto' }, {}, () => {}));
  await new Promise(r => setTimeout(r, 1200));
  await page.screenshot({ path: require('path').join(__dirname, 'iframe-shot.png') });
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
