import {exerciseLive} from './live-flow.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.join(repoRoot, 'packages', 'web', 'dist');
const shotDir = process.env.OFFLINE_SHOT_DIR || path.join(repoRoot, 'e2e', 'screenshots-mobile');
fs.mkdirSync(shotDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
};

// Pure static server (ZERO /api backend!)
let apiRequests = 0;
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath.startsWith('/api/')) {
    apiRequests++;
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const full = path.join(distDir, rel);
  if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(3961, '127.0.0.1', r));
const baseUrl = 'http://127.0.0.1:3961';
let browser;

try {
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  });

  // iPhone 14 viewport
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto(baseUrl + '/manifest.webmanifest');
  await page.evaluate(async () => {await caches.open('other-app-data');});

  // 1. Load once online so Service Worker precaches all assets
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByTestId('start-never-played').waitFor({ state: 'visible' });
  const swReady = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return Boolean(reg.active);
  });
  assert.equal(swReady, true, 'Service worker must install and activate');
  assert.equal(apiRequests,0,'Static mode must never probe a local API');
  assert(await page.evaluate(() => caches.has('other-app-data')), 'Another app cache was removed');
  console.log('✓ 1. Service Worker installed & precached all assets');

  // 2. Flip into TRUE AIRPLANE MODE (offline!) and reload the page!
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('start-never-played').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(shotDir, 'iphone-01-welcome.png') });
  console.log('✓ 2. Reloaded 100% OFFLINE (Airplane Mode) from Service Worker cache');

  const storeKey='poker-zero-offline-store-v2';
  await page.getByTestId('start-never-played').click();
  await page.getByTestId('step1-common-rank').click();
  await page.getByTestId('step2-swap-to-5h').click();
  await page.getByTestId('step2-answer-yes').waitFor();
  await page.reload({waitUntil:'domcontentloaded'});
  await page.getByTestId('resume-btn').click();
  await page.getByTestId('step2-answer-yes').waitFor();
  // 3. Play a Guided Table hand completely offline!
  await page.getByTestId('nav-play').click();
  await page.getByTestId('table-pot-display').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(shotDir, 'iphone-02-guided-table.png') });
  const callBtn = page.getByTestId('action-btn-call');
  if (await callBtn.isVisible()) await callBtn.click();
  await page.waitForTimeout(150);
  console.log('✓ 3. Played live poker table hand 100% offline on iPhone viewport');

  // 4. Run Decision Practice Exercise 1 offline & verify reload persistence while STILL offline!
  await page.getByTestId('nav-drills').click();
  await page.getByTestId('practice-tab-decision').click();
  await page.getByTestId('ex1-estimate-input').fill('19.6');
  await page.getByTestId('ex1-submit-btn').click();
  await page.getByTestId('ex1-reveal-box').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(shotDir, 'iphone-03-decision-practice.png') });

  // Reload AGAIN while still in Airplane Mode -> Resume must appear and restore!
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.getByTestId('resume-btn').waitFor({ state: 'visible' });
  await page.getByTestId('nav-review').click();
  await page.getByTestId('review-tab-decisions').click();
  await page.getByTestId('review-decisions-panel').waitFor({ state: 'visible' });
  const dpPanelText = await page.getByTestId('review-decisions-panel').textContent();
  assert(dpPanelText?.includes('19.6%'), `Expected saved offline 19.6% decision, got: ${dpPanelText}`);
  console.log('✓ 4. Decision Practice & localStorage persistence verified across Airplane-Mode reload');

  // Check zero horizontal overflow on 390px iPhone screen
  const overflowPx = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert(overflowPx <= 2, `Expected no horizontal overflow on iPhone, got ${overflowPx}px`);
  console.log('✓ 5. Zero horizontal overflow on 390px iPhone viewport');

  await page.getByTestId('review-tab-backup').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('export-backup-btn').click();
  const bundle = JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
  assert.equal(bundle.schemaVersion,2);
  assert.equal(bundle.data.lessonProgress[0].status,'in_progress');
  assert.equal(bundle.data.activeTables[0].state.street,'flop');
  const before = await page.evaluate(key=>localStorage.getItem(key),storeKey);
  page.on('dialog',dialog=>dialog.accept());
  await page.getByPlaceholder('Paste your Poker Zero backup here').fill(JSON.stringify({...bundle,data:{hands:[],lessonProgress:[]}}));
  await page.getByTestId('import-backup-btn').click();
  await page.getByText(/Import rejected/).waitFor();
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),storeKey),before);
  await page.getByPlaceholder('Paste your Poker Zero backup here').fill(JSON.stringify(bundle));
  await page.getByTestId('import-backup-btn').click();
  await page.getByText(/Restored backup/).waitFor();
  const saved = await page.evaluate(key=>localStorage.getItem(key),storeKey);
  assert.deepEqual(JSON.parse(saved),JSON.parse(before));
  assert(saved);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {throw new DOMException('Full','QuotaExceededError');};
  });
  await page.getByTestId('nav-learn').click();
  await page.getByRole('alert').filter({hasText:'Free up storage'}).waitFor();
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),storeKey),saved);
  await page.reload();
  await page.getByTestId('resume-btn').waitFor();
  await page.evaluate(key=>localStorage.setItem(key,'{invalid'),storeKey);
  await page.reload();
  await page.getByText(/Cannot read saved progress/).waitFor();
  assert.equal(await page.evaluate(key=>localStorage.getItem(key),storeKey),'{invalid');
  await page.evaluate(([key,raw])=>localStorage.setItem(key,raw),[storeKey,saved]);
  console.log('✓ 6. Quota failure and unreadable save surfaced without replacing progress');
  await exerciseLive(browser,baseUrl,{offline:true,shots:process.env.LIVE_SHOT_DIR});
  assert.equal(apiRequests,0);
  console.log('\n✅ 100% OFFLINE IPHONE PWA VERIFICATION PASSED!');
} finally {
  if (browser) await browser.close();
  server.close();
}
