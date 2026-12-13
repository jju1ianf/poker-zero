import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

const SHOT_DIR = process.env.V3_SHOT_DIR || null;
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-v3-e2e-'));
const dbPath = path.join(tmpDir, 'fresh-v3.db');
const PORT = 3979;
const BASE_URL = `http://127.0.0.1:${PORT}`;

function startServer() {
  return spawn(process.execPath, [path.join(repoRoot, 'packages/server/dist/index.js')], {
    env: {
      ...process.env,
      POKER_DB_PATH: dbPath,
      POKER_STATIC_DIR: path.join(repoRoot, 'packages/web/dist'),
      PORT: String(PORT),
      HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE_URL}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not become healthy');
}

async function snap(page, name) {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false });
}

async function assertNoHorizontalOverflow(page, label) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    scrollWidth <= innerWidth + 1,
    `Horizontal overflow on ${label}: scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`,
  );
}

/**
 * Verifies ZERO overlap between rank/corner suit header and center suit emblem
 * on EVERY visible playing card on the page!
 */
async function assertNoCardOverlap(page, label) {
  const report = await page.evaluate(() => {
    const cards = Array.from(document.querySelectorAll('.playing-card:not(.face-down)'));
    const failures = [];
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const jumboHeader = card.querySelector('.card-jumbo-header');
      const jumboEmblem = card.querySelector('.card-jumbo-emblem svg');
      if (jumboHeader && jumboEmblem) {
        const hr = jumboHeader.getBoundingClientRect();
        const er = jumboEmblem.getBoundingClientRect();
        if (hr.bottom > er.top + 1) {
          failures.push({
            cls: card.className,
            type: 'jumbo-header-vs-emblem',
            headerBottom: Math.round(hr.bottom),
            emblemTop: Math.round(er.top),
          });
        }
      }

      const topCorner = card.querySelector('.card-corner-inline:not(.card-corner-bottom-inline)');
      const midEmblem = card.querySelector('.card-middle-emblem svg');
      const botCorner = card.querySelector('.card-corner-bottom-inline');
      if (topCorner && midEmblem && botCorner) {
        const tr = topCorner.getBoundingClientRect();
        const mr = midEmblem.getBoundingClientRect();
        const br = botCorner.getBoundingClientRect();
        if (tr.bottom > mr.top + 1) {
          failures.push({
            cls: card.className,
            type: 'three-zone-top-vs-mid',
            topBottom: Math.round(tr.bottom),
            midTop: Math.round(mr.top),
          });
        }
        if (mr.bottom > br.top + 1) {
          failures.push({
            cls: card.className,
            type: 'three-zone-mid-vs-bottom',
            midBottom: Math.round(mr.bottom),
            botTop: Math.round(br.top),
          });
        }
      }
    }
    return { totalChecked: cards.length, failures };
  });

  assert(
    report.totalChecked > 0,
    `Expected visible playing cards to inspect on ${label}`,
  );
  assert.deepEqual(
    report.failures,
    [],
    `Card pip overlap detected on ${label}: ${JSON.stringify(report.failures)}`,
  );
  return report.totalChecked;
}

const server = startServer();
let browser;

try {
  await waitForHealth();
  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  });

  // =========================================================================
  // 1. iPHONE PORTRAIT (390x844) FULL V3 COMMUTE VERIFICATION
  // =========================================================================
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(e.message));

  // A. Welcome Screen (check 8h/8c pair non-overlap + clean dark cardroom + 5-tab bottom bar)
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByTestId('start-never-played').waitFor();
  await assertNoHorizontalOverflow(page, 'V3 Welcome iPhone');
  const navPlacement = await page.evaluate(() => {
    const nav = document.querySelector('.nav-tabs')?.getBoundingClientRect();
    const brand = document.querySelector('.brand')?.getBoundingClientRect();
    return { navTop: nav?.top ?? 0, navBottom: nav?.bottom ?? 0, brandTop: brand?.top ?? 0 };
  });
  assert(
    navPlacement.navTop > 750 && navPlacement.navBottom >= 840,
    `Expected 5-tab bar docked at bottom of iPhone viewport, got ${JSON.stringify(navPlacement)}`,
  );
  const welcomeChecked = await assertNoCardOverlap(page, 'V3 Welcome 8h/8c pair');
  await snap(page, 'v3-01-iphone-welcome');
  console.log(`✓ Welcome screen verified (${welcomeChecked} cards, 0 overlaps, 0 overflow)`);

  // B. Subway Playbook (Position & Fold/Call/Raise Study Guide)
  await page.getByTestId('welcome-study-guide-btn').click();
  await page.getByTestId('poker-study-guide').waitFor();
  await page.getByTestId('position-wheel-diagram').waitFor();
  await assertNoHorizontalOverflow(page, 'Study Guide Position iPhone');

  // Tap UTG seat, verify detail updates, then tap BTN seat
  await page.getByTestId('pos-seat-UTG').click();
  const utgDetail = await page.getByTestId('pos-seat-detail').innerText();
  assert(utgDetail.includes('Under the Gun'), 'UTG detail should appear');
  await page.getByTestId('pos-seat-BTN').click();
  const btnDetail = await page.getByTestId('pos-seat-detail').innerText();
  assert(btnDetail.includes('Dealer Button'), 'BTN detail should appear');
  await snap(page, 'v3-02-iphone-study-position');

  // Answer Quick Check
  await page.getByTestId('study-check-opt-btn_edge').click();
  await page.getByTestId('study-check-submit').click();
  const checkFb = await page.getByTestId('study-check-feedback').innerText();
  assert(checkFb.includes('Spot on!'), 'Quick Check should confirm correct answer');
  console.log('✓ Subway Playbook (Interactive 6-Seat Position Wheel + Quick Check) passed');

  // C. Odds & EV Practice Lab (All 4 Tabs + Heart Flush Card Non-Overlap Check!)
  await page.getByTestId('nav-odds').click();
  await page.getByTestId('odds-ev-lab').waitFor();
  await page.getByTestId('lab-panel-draws').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await assertNoHorizontalOverflow(page, 'Odds Lab Draws iPhone');
  const drawCardsChecked = await assertNoCardOverlap(page, 'Odds Lab 4-Heart Flush Draw');
  await snap(page, 'v3-03-iphone-odds-draws');

  // Tab 1: Submit Call on Turn Flush Draw (9 outs -> 19.6% vs 16.7% BE)
  await page.getByTestId('draw-submit-call').click();
  const drawReveal = await page.getByTestId('draw-reveal-box').innerText();
  assert(drawReveal.includes('19.6%'), 'Should show exact 19.6% turn flush hit rate');
  assert(drawReveal.includes('16.7%'), 'Should show exact 16.7% break-even pot odds');

  // Tab 2: Call EV
  await page.getByTestId('lab-tab-call-ev').click();
  await page.getByTestId('call-quiz-call').click();
  const callFb = await page.getByTestId('call-quiz-feedback').innerText();
  assert(callFb.includes('20%') && callFb.includes('+5'), 'Should verify 20% BE and +5 EV');

  // Tab 3: Bet-Sizing & Bluff Fold Equity EV
  await page.getByTestId('lab-tab-bet-ev').click();
  await page.getByTestId('bet-opt-val_med').click();
  const betPanelTxt = await page.getByTestId('lab-panel-bet-ev').innerText();
  assert(betPanelTxt.includes('137.5'), 'Value bet sizing should show +137.5 optimal EV');
  await page.getByTestId('bet-scenario-btn-1').click();
  await page.getByTestId('bet-opt-bluff_half').click();
  const bluffTxt = await page.getByTestId('lab-panel-bet-ev').innerText();
  assert(bluffTxt.includes('33.3%') && bluffTxt.includes('+10'), 'Bluff fold equity should show 33.3% BE and +10 EV');
  await snap(page, 'v3-04-iphone-bet-bluff-ev');

  // Tab 4: Position & Fold/Call/Raise (UTG Fold vs BTN Raise on K♠ J♦)
  await page.getByTestId('lab-tab-position').click();
  await assertNoCardOverlap(page, 'Position Lab K♠ J♦');
  await page.getByTestId('pos-act-fold').click();
  const posFb1 = await page.getByTestId('pos-feedback').innerText();
  assert(posFb1.includes('Exactly right — FOLD!'), 'UTG K-J offsuit should be Fold');
  await page.getByTestId('pos-next-spot').click();
  await page.getByTestId('pos-act-raise').click();
  const posFb2 = await page.getByTestId('pos-feedback').innerText();
  assert(posFb2.includes('Exactly right — RAISE!'), 'BTN K-J offsuit should be Raise');
  console.log(`✓ Odds & EV Lab (4 tabs, ${drawCardsChecked} heart-draw cards verified non-overlapping) passed`);

  // D. Live Table (Hero Position Cue + Non-Overlapping Table Cards + 4-Step Mobile Coach)
  await page.getByTestId('nav-play').click();
  await page.getByTestId('hero-seat-tray').waitFor();
  await assertNoHorizontalOverflow(page, 'Live Table iPhone');
  const posCue = await page.getByTestId('hero-position-cue').innerText();
  assert(posCue.length >= 4, `Expected descriptive Hero position cue, got "${posCue}"`);
  const tableCardsChecked = await assertNoCardOverlap(page, 'Live Table Cards iPhone');
  await snap(page, 'v3-05-iphone-live-table');

  // Open Mobile Coach Sheet & verify 4-step decision structure
  await page.getByTestId('open-coach-sheet-btn').click();
  const coachTxt = (await page.getByTestId('mobile-four-step-coach').innerText()).toLowerCase();
  assert(coachTxt.includes('1. hand'), 'Mobile coach should show step 1');
  assert(coachTxt.includes('2. your seat'), 'Mobile coach should show step 2');
  assert(coachTxt.includes('3. price'), 'Mobile coach should show step 3');
  await snap(page, 'v3-06-iphone-4step-coach');
  console.log(`✓ Live Table (${tableCardsChecked} cards non-overlapping, cue="${posCue}", 4-Step Coach) passed`);

  // =========================================================================
  // 2. DESKTOP (1366x820) CHECK
  // =========================================================================
  const dCtx = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const dPage = await dCtx.newPage();
  await dPage.goto(BASE_URL, { waitUntil: 'networkidle' });
  await dPage.getByTestId('nav-play').click();
  await dPage.getByTestId('table-four-step-coach').waitFor();
  await assertNoHorizontalOverflow(dPage, 'Live Table Desktop');
  await assertNoCardOverlap(dPage, 'Live Table Desktop');
  await snap(dPage, 'v3-07-desktop-table-4step');
  console.log('✓ Desktop (1366x820) Table + 4-Step Coach verified');

  assert.deepEqual(errs, [], `Unexpected console/page errors: ${errs.join('; ')}`);
  console.log('\nALL V3 COMMUTE, ODDS/EV, POSITION & CARD NON-OVERLAP CHECKS PASSED!');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
