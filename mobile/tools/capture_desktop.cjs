// Optional visual review tool: NODE_PATH=<isolated playwright install>/node_modules.
// Captures actual local web renderer; blocks every non-loopback request.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
(async () => {
  const output = path.resolve(__dirname, '../launch/mission014/screenshots/desktop');
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const blocked = new Set();
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1' && url.port === '8814') return route.continue();
    blocked.add(url.origin); return route.abort();
  });
  try {
    await page.goto('http://127.0.0.1:8814/?obtest=1&view=home');
    await page.waitForFunction(() => document.getElementById('obtest-bar'));
    // Remove only preview controls, not product UI, through browser debugging.
    await page.evaluate(() => { document.getElementById('obtest-bar').remove(); go({ kind: 'library' }); });
    const captures = [];
    const components = {};
    async function probe(selectors) {
      for (const selector of selectors) {
        if (!(await page.locator(selector).count())) continue;
        components[selector] = await page.locator(selector).first().evaluate(el => {
          const style = getComputedStyle(el);
          return Object.fromEntries(['color','backgroundColor','borderColor','borderRadius','boxShadow','fontFamily','fontSize','fontWeight','letterSpacing','padding','gap','width','height','margin'].map(key => [key, style[key]]));
        });
      }
    }
    async function shot(name) {
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600);
      const tokens = await page.evaluate(() => ({ bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), text: getComputedStyle(document.body).getPropertyValue('--text').trim() }));
      await page.screenshot({ path: path.join(output, name + '.png') }); captures.push({ name, ...tokens });
    }
    async function series(prefix) {
      await page.evaluate(() => go({ kind: 'library' }));
      await page.locator('#lib-mode-brand').click(); await shot(prefix + '-library'); await probe(['.pane-bar','.lib-modes','.lib-mode.on','.lib-modes-ind','.lib-group','.lib-item','.lib-group-name','.lib-newbrand','.pane-body']);
      await page.locator('#side-open').click(); await shot(prefix + '-drawer'); await probe(['.side']);
      await page.evaluate(() => document.body.classList.remove('side-open'));
      await page.locator('#lib-mode-all').click(); await shot(prefix + '-all-videos');
      await page.locator('[data-lid="ob-l0"] > summary').click(); await shot(prefix + '-source-error');
      await page.evaluate(() => go({ kind: 'new' })); await shot(prefix + '-composer'); await probe(['.composer-row','.composer-send','.for-chip','.btn','.ghost']);
      await page.evaluate(() => go({ kind: 'you' })); await shot(prefix + '-settings');
    }
    await series('current-default');
    const tokenNames = ['bg','surface','surface-flat','surface-2','glass','glass-solid','glass-edge','line','line-2','field-edge','text','text-2','text-3','accent','fill','on-fill','act','on-act','off-bg','off-t','scrim','r-card','r-inner','r-pill','font-ui','mono'];
    const tokens = await page.evaluate(names => {
      const style = getComputedStyle(document.body);
      return Object.fromEntries(names.map(name => [name, style.getPropertyValue('--' + name).trim()]));
    }, tokenNames);
    const cssSHA256 = crypto.createHash('sha256').update(fs.readFileSync(path.resolve(__dirname, '../../app.css'))).digest('hex');
    fs.writeFileSync(path.resolve(output, '../../rendered-desktop-tokens.json'), JSON.stringify({
      context: 'Active November signed-in creator preview, 390x844, no theme overrides', cssSHA256, tokens,
      components
    }, null, 2) + '\n');
    fs.writeFileSync(path.join(output, 'network-audit.json'), JSON.stringify({
      viewport: { width: 390, height: 844 }, source: 'Repository localhost obtest fixtures; no creator data',
      previewControlsRemoved: ['obtest-bar'], blockedExternalOrigins: [...blocked], captures,
      appearance: 'Active November defaults. No data-look or theme override; final target confirmed by owner.'
    }, null, 2) + '\n');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
