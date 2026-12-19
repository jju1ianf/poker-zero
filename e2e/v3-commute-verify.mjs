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
  await page.reload({waitUntil:'networkidle'});
  await page.getByTestId('resume-btn').click();
  assert.equal(await page.getByTestId('lab-tab-bet-ev').getAttribute('aria-selected'),'true');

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

  // D. Live Table (Hero Position Cue + Non-Overlapping Table Cards + Street Mindset Strip + Flop Pause Brief + 4-Step Coach)
  await page.getByTestId('nav-play').click();
  await page.getByTestId('hero-seat-tray').waitFor();
  await assertNoHorizontalOverflow(page, 'Live Table iPhone');
  const posCue = await page.getByTestId('hero-position-cue').innerText();
  assert(posCue.length >= 4, `Expected descriptive Hero position cue, got "${posCue}"`);
  const mindsetCue = await page.getByTestId('street-mindset-strip').innerText();
  assert(mindsetCue.includes('Preflop') && mindsetCue.includes('How to think'), `Expected Preflop mindset cue, got "${mindsetCue}"`);
  const tableCardsChecked = await assertNoCardOverlap(page, 'Live Table Cards iPhone');
  await snap(page, 'v3-05-iphone-live-table');

  // Call Preflop to verify Guided Street-Transition Pause Brief (Preflop coaching note + Flop What changed / How to think / Probabilities!)
  await page.getByTestId('action-btn-call').click();
  await page.getByTestId('guided-street-brief').waitFor();
  const pauseNote = await page.getByTestId('guided-last-decision-note').innerText();
  assert(pauseNote.toLowerCase().includes('raising'), `Expected preflop coaching note on A-K limp, got "${pauseNote}"`);
  const briefTxt = await page.getByTestId('guided-street-brief').innerText();
  assert(briefTxt.includes('What changed:') && briefTxt.includes('How to think'), 'Guided pause should explain what changed & how to think');
  await assertNoHorizontalOverflow(page, 'Flop Guided Pause iPhone');
  // Verify the Guided Pause Brief NEVER covers Hero's hole cards or the Flop board!
  const pauseOverlap = await page.evaluate(() => {
    const hero = document.querySelector('[data-testid="hero-seat-tray"]')?.getBoundingClientRect();
    const pause = document.querySelector('[data-testid="guided-next-pause"]')?.getBoundingClientRect();
    return { heroBottom: hero?.bottom ?? 0, pauseTop: pause?.top ?? 0 };
  });
  assert(
    pauseOverlap.pauseTop >= pauseOverlap.heroBottom - 2,
    `Guided pause dock covered hero cards: ${JSON.stringify(pauseOverlap)}`,
  );
  for(const [width,height] of [[375,667],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await assertNoHorizontalOverflow(page, 'Guided flop '+width);
    await assertNoCardOverlap(page, 'Guided flop '+width);
    const nav = await page.locator('.nav-tabs').boundingBox();
    const brief = await page.getByTestId('guided-next-pause').boundingBox();
    await snap(page, 'flop-'+width);
    assert(brief.y + brief.height <= nav.y, `Street explanation at ${width} ends at ${brief.y+brief.height}, navigation at ${nav.y}`);
  }
  await snap(page, 'v4-01-iphone-flop-pause-brief');
  await page.getByTestId('guided-next-btn').click();
  await page.waitForTimeout(250);

  // Tap Street Mindset Strip to open Mobile Street Game Theory + 4-Step Coach Sheet!
  await page.getByTestId('street-mindset-strip').click();
  const gtCoachTxt = await page.getByTestId('mobile-street-gt-card').innerText();
  assert(/flop/i.test(gtCoachTxt) && /action lens/i.test(gtCoachTxt), 'Mobile coach should show Flop Game Theory & Action Lens');
  const coachTxt = (await page.getByTestId('mobile-four-step-coach').innerText()).toLowerCase();
  assert(coachTxt.includes('1. hand'), 'Mobile coach should show step 1');
  assert(coachTxt.includes('2. your seat'), 'Mobile coach should show step 2');
  assert(coachTxt.includes('3. price'), 'Mobile coach should show step 3');
  await snap(page, 'v3-06-iphone-4step-coach');

  // Jump 1-tap from Coach Sheet straight into Module 5 (Street-by-Street Playbook & Interactive 4-Street Roadmap!)
  await page.getByTestId('coach-open-street-playbook').click();
  await page.getByTestId('street-roadmap-visual').waitFor();
  await page.reload({waitUntil:'networkidle'});
  await page.getByTestId('resume-btn').click();
  await page.getByTestId('street-roadmap-visual').waitFor();
  await page.getByTestId('roadmap-street-turn').click();
  const turnDetail = await page.getByTestId('roadmap-street-detail').innerText();
  assert(turnDetail.includes('Polarization') && turnDetail.includes('Outs ÷ 46'), 'Turn roadmap should explain Polarization & Outs/46');
  await page.getByTestId('roadmap-street-river').click();
  const riverDetail = await page.getByTestId('roadmap-street-detail').innerText();
  assert(riverDetail.includes('0 outs left'), 'River roadmap should explain 0 outs left');
  await assertNoHorizontalOverflow(page, 'Street Roadmap iPhone');
  const roadmapBounds = await page.evaluate(() => {
    const art = document.querySelector('.study-reader-article')?.getBoundingClientRect();
    const vis = document.querySelector('[data-testid="street-roadmap-visual"]')?.getBoundingClientRect();
    return { artRight: art?.right ?? 0, visRight: vis?.right ?? 0, vw: window.innerWidth };
  });
  assert(
    roadmapBounds.artRight <= roadmapBounds.vw + 1 && roadmapBounds.visRight <= roadmapBounds.vw + 1,
    `Study reader clipped past right edge of iPhone viewport: ${JSON.stringify(roadmapBounds)}`,
  );
  await snap(page, 'v4-02-iphone-street-roadmap');
  await page.getByTestId('study-check-opt-river_range').click();
  await page.getByTestId('study-check-submit').click();
  const riverCheckFb = await page.getByTestId('study-check-feedback').innerText();
  assert(riverCheckFb.includes('Spot on!'), 'River probability-shift Quick Check should confirm correct answer');
  console.log(`✓ Live Table (${tableCardsChecked} cards non-overlapping, Preflop->Flop pause brief, Street Game Theory Coach, 4-Street Roadmap) passed`);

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
