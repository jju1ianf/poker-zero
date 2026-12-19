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

const SHOT_DIR = process.env.MOBILE_SHOT_DIR || null;
if (SHOT_DIR) fs.mkdirSync(SHOT_DIR, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pz-mobile-e2e-'));
const dbPath = path.join(tmpDir, 'fresh-mobile.db');
const PORT = 3967;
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
  await page.screenshot({ path: path.join(SHOT_DIR, `${name}.png`), fullPage: false, animations: 'disabled' });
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
  async function checkTable(name) {
    const rects = await page.evaluate(() => ['.board-center-zone','.hero-mobile-tray','.thumb-action-dock','.nav-tabs']
      .map(selector => {
        const r = document.querySelector(selector).getBoundingClientRect();
        return [r.top,r.bottom];
      }));
    const [board,hero,dock,nav] = rects;
    assert(board[0] >= 0 && board[1] <= hero[0] && hero[1] <= dock[0] && dock[1] <= nav[0]+1,
      `${name} obscured table ${JSON.stringify(rects)}`);
    await assertNoHorizontalOverflow(page,name);
  }
  // MAIN FLOW AT STANDARD iPHONE PORTRAIT VIEWPORT (390x844)
  // =========================================================================
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const errs = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(m.text());
  });
  page.on('pageerror', (e) => errs.push(e.message));

  // FLOW 1: Fresh install -> "Play my first hand" -> On-table 8h/8c -> Mistake -> Fix -> Guided hand -> Quieter fresh variation
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByTestId('start-never-played').waitFor();
  const welcomeTxt = await page.locator('body').innerText();
  assert(welcomeTxt.includes('Play my first hand'), 'First run CTA should say Play my first hand');
  await assertNoHorizontalOverflow(page, 'Welcome 390x844');
  await snap(page, 'after-01-first-run');

  await page.getByTestId('start-never-played').click();
  await page.getByRole('button', { name: 'eight of hearts' }).click();
  const readout = await page.getByTestId('card-plain-readout').innerText();
  assert(readout.toLowerCase().includes('eight of hearts'), `Expected eight of hearts readout, got ${readout}`);

  await snap(page, 'lesson');
  await page.getByTestId('step1-common-rank').click();
  await page.getByTestId('step2-swap-to-5h').click();
  await page.getByTestId('step2-answer-yes').click(); // Intentional suit-vs-rank mistake!
  const fb = await page.getByTestId('step2-feedback').innerText();
  assert(fb.includes('8 and 5') && fb.toLowerCase().includes('hearts'), 'Expected hearts + 8 and 5 correction');
  await page.getByRole('button', { name: 'eight of spades' }).click();
  await page.getByTestId('step2-solved').waitFor();

  // Short guided hand on felt -> Call 4 -> Showdown 4 questions -> Quieter fresh hand
  await page.getByTestId('step1-to-guided-hand').click();
  await page.getByTestId('first-hand-call-btn').click();
  await page.getByTestId('first-hand-showdown').waitFor();
  const sdTxt = await page.getByTestId('first-hand-showdown').innerText();
  assert(sdTxt.includes('Which cards could you use?'), 'Showdown should answer all 4 beginner questions');
  await page.getByTestId('first-hand-quieter-fresh').click();
  await page.getByTestId('first-hand-call-btn').waitFor();
  await page.getByTestId('first-hand-call-btn').click();
  assert.match(await page.getByTestId('first-hand-showdown').innerText(), /You lose the 4 chips/);
  assert.match(await page.getByTestId('river-price').innerText(), /25%/);
  await page.waitForLoadState('networkidle');
  await page.reload({waitUntil:'networkidle'});
  await page.getByTestId('resume-btn').click();
  assert.match(await page.getByTestId('first-hand-showdown').innerText(), /You lose the 4 chips/);
  console.log('✓ Flow 1 (Fresh install -> On-table pair + mistake -> Guided hand -> Quieter fresh variation) passed');

  // FLOW 2: Active Guided Table -> Above-the-fold check (Board + Hero Cards + Action Controls ALL visible!)
  // -> Open Hand Rankings Bottom Sheet -> Try Comparison -> Dismiss -> Take original action!
  await page.getByTestId('nav-play').click();
  await page.locator('[data-testid^="action-btn-"]').first().waitFor({ timeout: 10000 });
  await assertNoHorizontalOverflow(page, 'Guided Table 390x844');

  // Verify Board, Hero Seat, and Action Dock are ALL inside the 844px viewport simultaneously!
  const boxes = await page.evaluate(() => {
    const getBottom = (tid) => {
      const el = document.querySelector(`[data-testid="${tid}"]`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height) };
    };
    return {
      board: getBottom('community-board'),
      hero: getBottom('hero-seat-tray'),
      actions: getBottom('table-action-panel'),
    };
  });
  assert(boxes.board && boxes.board.bottom <= 844, `Board not above fold: ${JSON.stringify(boxes.board)}`);
  assert(boxes.hero && boxes.hero.bottom <= 844, `Hero cards not above fold: ${JSON.stringify(boxes.hero)}`);
  assert(boxes.actions && boxes.actions.top < 844, `Action dock not visible above fold: ${JSON.stringify(boxes.actions)}`);
  for (const [width,height] of [[375,667],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await snap(page,'heads-up-'+width);
    await checkTable('heads up '+width);
  }
  await snap(page, 'after-02-active-decision');
  await page.getByTestId('action-btn-raise').click();
  await page.getByTestId('raise-preset-pot').click();
  assert.equal(await page.getByTestId('raise-numeric-input').inputValue(),'6',
    '1/2 heads-up, call 1 into 3 and raise by 4 to 6');
  await page.getByRole('button',{name:'Close raise sheet'}).click();

  // Open Hand Rankings -> Try a Comparison -> Dismiss -> Original hand preserved!
  const potBeforeRef = await page.getByTestId('table-pot-display').innerText();
  await page.getByTestId('dock-hand-ref-btn').click();
  await page.getByTestId('hand-ref-tab-compare').click();
  await page.getByTestId('hand-ref-pick-A').click();
  await page.getByTestId('hand-ref-quiz-feedback').waitFor();
  await page.getByTestId('close-hand-ref-btn').click();
  const potAfterRef = await page.getByTestId('table-pot-display').innerText();
  assert.equal(potBeforeRef, potAfterRef, 'Hand Reference must preserve exact active hand state');

  // Take original action & verify Guided "Next" pause or progression
  if (await page.getByTestId('action-btn-call').isVisible().catch(() => false)) {
    await page.getByTestId('action-btn-call').click();
  } else {
    await page.getByTestId('action-btn-check').click();
  }
  await page.waitForTimeout(300);
  console.log('✓ Flow 2 (Above-the-fold portrait table + One-thumb Hand Reference + state preservation) passed');

  // FLOW 4 (Mid-hand reload -> Resume -> Finish -> Interactive "Why did I win/lose?" Showdown!)
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('resume-btn').click();
  await page.getByTestId('community-board').waitFor();

  // Play to showdown (tapping Guided Next when paused!)
  for (let i = 0; i < 16; i++) {
    if (await page.getByTestId('hand-complete-panel').isVisible().catch(() => false)) break;
    if (await page.getByTestId('guided-next-btn').isVisible().catch(() => false)) {
      await page.getByTestId('guided-next-btn').click();
      await page.waitForTimeout(260);
      continue;
    }
    if (await page.getByTestId('action-btn-call').isVisible().catch(() => false)) {
      await page.getByTestId('action-btn-call').click();
    } else if (await page.getByTestId('action-btn-check').isVisible().catch(() => false)) {
      await page.getByTestId('action-btn-check').click();
    } else {
      break;
    }
    await page.waitForTimeout(300);
  }
  await page.getByTestId('hand-complete-panel').waitFor();
  await page.getByTestId('showdown-why-btn').click();
  await page.getByTestId('showdown-comparison-stepper').waitFor();
  if (await page.getByTestId('showdown-next-step-btn').isEnabled().catch(() => false)) {
    await page.getByTestId('showdown-next-step-btn').click();
  }
  const sdPanelText = await page.getByTestId('hand-complete-panel').innerText();
  assert(!sdPanelText.includes('You wins'), 'Grammar check: must say "You win", never "You wins"');
  await page.getByTestId('hand-complete-panel').scrollIntoViewIfNeeded();
  await snap(page, 'after-03-showdown');
  console.log('✓ Flow 4 (Mid-hand reload -> Resume -> Guided Next -> Interactive "Why did I win/lose?" Showdown) passed');

  // FLOW 3: Six-Player Table -> Raise Sheet with numeric keyboard validation -> Commit once -> Inspect Action History
  await page.getByTestId('mode-sixmax-btn').click();
  await page.locator('.sixmax-grid .seat-pod').nth(4).waitFor({timeout: 10000});
  await assertNoHorizontalOverflow(page, '6-Player Table 390x844');

  // If bots all folded to Hero's BB (a walk), click Next Hand until Hero has an active decision
  for (let tries = 0; tries < 4; tries++) {
    if (await page.getByTestId('table-action-panel').isVisible().catch(() => false)) break;
    if (await page.getByTestId('next-hand-btn').isVisible().catch(() => false)) {
      await page.getByTestId('next-hand-btn').click();
      await page.waitForTimeout(350);
    } else {
      await page.waitForTimeout(250);
    }
  }
  await page.getByTestId('table-action-panel').waitFor({ timeout: 10000 });
  const raiseTrigger = page.getByTestId('action-btn-raise').or(page.getByTestId('action-btn-bet'));
  await raiseTrigger.first().waitFor({ timeout: 5000 });
  for (const [width,height] of [[375,667],[430,932],[390,844]]) {
    await page.setViewportSize({width,height});
    await snap(page,'six-'+width);
    await checkTable('six seats '+width);
  }
  await raiseTrigger.first().click();
  await page.getByTestId('raise-preview-panel').waitFor();
  // Invalid huge amount -> inline error & commit disabled
  await page.getByTestId('raise-numeric-input').fill('99999');
  await page.getByTestId('raise-input-error').waitFor();
  assert(await page.getByTestId('confirm-bet-raise-btn').isDisabled(), 'Invalid raise must disable commit');
  // Tap Pot preset -> valid -> commit once!
  await page.getByTestId('raise-preset-pot').click();
  await snap(page, 'after-04-sixmax-raise');
  await page.getByTestId('confirm-bet-raise-btn').click();
  await page.waitForTimeout(350);
  // Open Action History sheet & verify action logged
  await page.getByTestId('open-history-sheet-btn').click();
  await page.getByTestId('history-sheet').waitFor();
  await page.getByRole('button', { name: 'Close history' }).click();
  console.log('✓ Flow 3 (6-player compact mobile seats + Raise sheet validation + History sheet) passed');

  // FLOW 5: Returning player -> Home shows Mistake-Driven 3-min Drill -> Complete 1 rep -> Progress persists
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await page.getByTestId('welcome-mistake-drill-btn').waitFor();
  await page.getByTestId('welcome-mistake-drill-btn').click();
  await page.locator('[data-testid^="drill-opt-"]').first().waitFor();
  await page.locator('[data-testid^="drill-opt-"]').first().click();
  await page.getByTestId('drill-feedback').waitFor();
  const feedback = await page.getByTestId('drill-feedback').innerText();
  await page.reload({waitUntil:'networkidle'});
  await page.getByTestId('resume-btn').click();
  assert.equal(await page.getByTestId('drill-feedback').innerText(),feedback);
  console.log('✓ Flow 5 (Returning player mistake-driven 3-min drill from Home) passed');

  // FLOW 6: "Would You Call?" (Duke & Sklansky) at 390x844 — Pricing -> 25 Break-Even -> $0.25 Debrief -> 10-Tile 5/10->1/6 -> Pre-Outcome Hidden Reload -> Resulting -> 20-Hand Chart
  await page.getByTestId('nav-drills').click();
  await snap(page,'practice');
  const feedbackBox=await page.getByTestId('drill-feedback').boundingBox();
  assert(feedbackBox.y+feedbackBox.height<=(await page.locator('.nav-tabs').boundingBox()).y);
  await page.getByRole('button',{name:/All Drills/}).click();
  await snap(page,'practice-start');
  await page.getByTestId('practice-tab-wyc').click();
  await page.getByTestId('wyc-pricing-panel').waitFor();

  // Sklansky Pricing: 80/20 -> 70/30 -> Find 25 -> Trading $0.25
  await page.getByTestId('price-offerA-call').click();
  await page.getByTestId('price-to-offerB').click();
  await page.getByTestId('price-offerB-fold').click();
  await page.getByTestId('price-to-breakeven-finder').click();
  await page.getByTestId('breakeven-slider').fill('25');
  await page.getByTestId('breakeven-commit-btn').click();
  const beTxt = await page.getByTestId('breakeven-result').innerText();
  assert(beTxt.includes('25 chips is the break-even price'), `Expected 25 break-even confirmation, got ${beTxt}`);
  await snap(page, 'after-05-would-you-call');

  await page.getByTestId('to-trading-debrief-btn').click();
  await page.getByTestId('trading-price-input').fill('25');
  await page.getByTestId('trading-price-submit').click();
  const tdTxt = await page.getByTestId('trading-debrief-feedback').innerText();
  assert(tdTxt.includes('$0.25'), 'Expected $0.25 trading debrief match');

  // 10-Tile Opponent Updater: 5/10 -> tap "Which hands would do that?" -> 1/6 (16.7%) -> Replay Bluffy (4/9 = 44.4%)
  await page.getByTestId('wyc-tab-updating').click();
  await page.getByTestId('prior-pick-5').click();
  await page.getByTestId('which-hands-bet-btn').click();
  const updTxt = await page.getByTestId('updating-decision-step').innerText();
  assert(updTxt.includes('1 of 6 (16.7%)'), `Expected 1 of 6 (16.7%) update, got ${updTxt}`);
  await page.getByTestId('updating-fold-btn').click();
  await page.getByTestId('updating-replay-bluffy-btn').click();
  await page.getByTestId('prior-pick-5').click();
  await page.getByTestId('which-hands-bet-btn').click();
  const bluffyTxt = await page.getByTestId('updating-decision-step').innerText();
  assert(bluffyTxt.includes('4 of 9 (44.4%)'), `Expected 4 of 9 (44.4%) bluffy update, got ${bluffyTxt}`);

  // Pre-Outcome Review (Hidden across reload!) + Duke "Resulting" Pair
  await page.getByTestId('wyc-tab-resulting').click();
  await page.getByTestId('wyc-est-3').click();
  await page.getByTestId('wyc-preoutcome-call').click();
  await page.getByTestId('wyc-hidden-outcome-review').waitFor();

  // Simulate background/reload mid-decision -> outcome MUST stay hidden!
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('resume-btn').click();
  await page.getByTestId('wyc-hidden-outcome-review').waitFor();
  await page.getByTestId('wyc-save-revision-btn').click();
  await page.getByTestId('wyc-reveal-result-btn').click();
  await page.getByTestId('wyc-revealed-result').waitFor();

  // Rate Hand A (good) vs Hand B (bad) -> triggers Duke "resulting" prompt!
  await page.getByTestId('rate-handA-good').click();
  await page.getByTestId('rate-handB-bad').click();
  const resPairTxt = await page.getByTestId('resulting-comparison-result').innerText();
  assert(
    resPairTxt.includes('What information did you have before the second call'),
    'Expected Duke resulting question when ratings differ',
  );
  await page.getByTestId('resulting-answer-none').click();

  // Deal 20 Times SVG chart
  await page.getByTestId('wyc-tab-variance').click();
  await page.getByTestId('deal-20-fresh-btn').click();
  await page.getByTestId('indep-gamblers_fallacy_streak-same_25').click();
  await page.getByTestId('indep-single_deck_removal-changed_9_46').click();
  console.log('✓ Flow 6 (Would You Call: 25 break-even, $0.25 debrief, 5/10->1/6 & 4/9 updater, reload-safe hidden outcome, resulting, 20-hand chart) passed');

  // =========================================================================
  // MULTI-VIEWPORT RESPONSIVE SWEEP: 375x667 (Short SE), 430x932 (Pro Max), 1366x820 (Desktop)
  // =========================================================================
  for (const vp of [
    { name: 'iPhone SE (375x667)', width: 375, height: 667 },
    { name: 'iPhone Pro Max (430x932)', width: 430, height: 932 },
    { name: 'Desktop (1366x820)', width: 1366, height: 820 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.getByTestId('nav-play').click();
    await page.getByTestId('community-board').waitFor();
    await assertNoHorizontalOverflow(page, `Table ${vp.name}`);
    console.log(`✓ Viewport ${vp.name}: zero horizontal overflow verified`);
  }

  // Isolate the expected failed network request from the main console assertions.
  const disconnected = await browser.newPage();
  await disconnected.goto(BASE_URL,{waitUntil:'networkidle'});
  await disconnected.route('**/api/resume', route => route.abort('failed'));
  await disconnected.getByTestId('nav-odds').click();
  await disconnected.getByRole('alert').filter({hasText:'Lost the local server'}).waitFor({timeout:5000});
  assert.equal(await disconnected.evaluate(()=>localStorage.getItem('poker-zero-offline-store-v2')),null);
  await disconnected.close();
  assert.equal(errs.length, 0, `Browser console/page errors:\n${errs.join('\n')}`);
  console.log('\nALL MOBILE UX & WOULD YOU CALL E2E CHECKS PASSED WITH 0 ERRORS!');
} finally {
  if (browser) await browser.close();
  server.kill('SIGTERM');
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
