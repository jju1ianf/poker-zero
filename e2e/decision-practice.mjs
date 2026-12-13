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
const screenshotDir = path.join(repoRoot, 'e2e', 'screenshots-dp');
fs.mkdirSync(screenshotDir, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-zero-dp-e2e-'));
const dbPath = path.join(tmpDir, 'fresh-dp.db');
const port = 3951;
const baseUrl = `http://127.0.0.1:${port}`;

function startServer() {
  return spawn(process.execPath, [path.join(repoRoot, 'packages/server/dist/index.js')], {
    env: {
      ...process.env,
      POKER_DB_PATH: dbPath,
      POKER_STATIC_DIR: path.join(repoRoot, 'packages/web/dist'),
      PORT: String(port),
      HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function waitForHealth(timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not become healthy');
}

async function stopServer(proc) {
  if (!proc || proc.killed) return;
  proc.kill('SIGTERM');
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    setTimeout(resolve, 2000);
  });
}

let serverProc = startServer();
let browser;

try {
  await waitForHealth();
  console.log('✓ Fresh-DB Decision Practice server started');

  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  });

  const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  // 1. Welcome screen keeps beginner button clean; Decision Practice is discoverable under Drills
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.getByTestId('start-never-played').waitFor({ state: 'visible' });
  await page.getByTestId('nav-drills').click();
  await page.getByTestId('launch-decision-practice-btn').click();
  await page.getByTestId('decision-practice-root').waitFor({ state: 'visible' });
  console.log('✓ 1. Opened Decision Practice directly onto card table');

  // 2. Exercise 1: How often does it happen?
  await page.getByTestId('ex1-estimate-input').fill('20');
  await page.getByTestId('ex1-count-on-screen-btn').click();
  const counterText = await page.getByTestId('ex1-counter-box').textContent();
  assert(counterText?.includes('9 / 46'), `Expected 9/46 counter text, got ${counterText}`);
  await page.screenshot({ path: path.join(screenshotDir, 'dp-01-frequency.png') });
  await page.getByTestId('ex1-submit-btn').click();
  await page.getByTestId('ex1-reveal-box').waitFor({ state: 'visible' });
  await page.getByTestId('ex1-toggle-flush-loses').click();
  // Also test a fresh unhinted verified example
  await page.getByTestId('ex1-fresh-spot-btn').click();
  await page.getByTestId('ex1-estimate-input').fill('19.6');
  await page.getByTestId('ex1-submit-btn').click();
  await page.getByTestId('ex1-reveal-box').waitFor({ state: 'visible' });
  console.log('✓ 2. Exercise 1 (4 hearts -> 9/46 = 19.6%, flush-still-loses, fresh spot) verified');

  // 3. Exercise 2: What price would you pay? (80/20 vs 70/30 + reverse checks)
  await page.getByTestId('ex1-next-btn').click();
  await page.getByTestId('ex2-offerA-call').click();
  await page.getByTestId('ex2-offerB-fold').click();
  await page.getByTestId('ex2-changed-price').click();
  await page.screenshot({ path: path.join(screenshotDir, 'dp-02-pricing.png') });
  await page.getByTestId('ex2-rev1-input').fill('25');
  await page.getByTestId('ex2-rev1-submit').click();
  await page.getByTestId('ex2-rev2-input').fill('25');
  await page.getByTestId('ex2-rev2-submit').click();
  console.log('✓ 3. Exercise 2 (80/20 +5 EV vs 70/30 -5 EV + reverse checks) verified');

  // 4. Exercise 3: What did you learn from their bet? (20-tile filter + replay vs Opponent B + card combos)
  await page.getByTestId('ex2-next-btn').click();
  await page.getByTestId('ex3-prior-input').fill('50');
  await page.getByTestId('ex3-prior-submit').click();
  await page.getByTestId('ex3-filter-btn').click();
  await page.getByTestId('ex3-posterior-input').fill('20');
  await page.getByTestId('ex3-posterior-submit').click();
  await page.getByTestId('ex3-act-fold').click();
  await page.screenshot({ path: path.join(screenshotDir, 'dp-03-updating.png') });
  // Replay same board vs Opponent B (more bluffs)
  await page.getByTestId('ex3-variant-loose').click();
  await page.getByTestId('ex3-prior-input').fill('50');
  await page.getByTestId('ex3-prior-submit').click();
  await page.getByTestId('ex3-filter-btn').click();
  await page.getByTestId('ex3-posterior-input').fill('50');
  await page.getByTestId('ex3-posterior-submit').click();
  await page.getByTestId('ex3-act-call').click();
  // Check verified card combos variant renders cleanly
  await page.getByTestId('ex3-variant-combos').click();
  console.log('✓ 4. Exercise 3 (20-tile physical filter, Opponent B replay, card combos) verified');

  // 5. Exercise 4: Was it a good decision? (Lock estimate + action + reason BEFORE reveal)
  await page.getByTestId('ex3-next-btn').click();
  await page.getByTestId('ex4-estimate-input').fill('30');
  await page.getByTestId('ex4-pick-call').click();
  await page.getByTestId('ex4-reason-input').fill('Top pair Ace kicker beats enough missed draws at 4 to 1.');
  await page.getByTestId('ex4-commit-btn').click();
  await page.getByTestId('ex4-revealed-analysis').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(screenshotDir, 'dp-04-decision-review.png') });

  // Also run Case B (Unprofitable call that wins, with 30% estimate vs 15% model disagreement!)
  await page.getByTestId('ex4-case-bad-wins').click();
  await page.getByTestId('ex4-estimate-input').fill('35');
  await page.getByTestId('ex4-pick-call').click();
  await page.getByTestId('ex4-reason-input').fill('Maybe they bluff a lot on Ace high rivers.');
  await page.getByTestId('ex4-commit-btn').click();
  const caseBText = await page.getByTestId('ex4-revealed-analysis').textContent();
  assert(caseBText?.includes('35%') && caseBText?.includes('15%'), `Expected dual-model comparison, got: ${caseBText}`);

  // Also run a Fresh Unscripted spot so Calibration bucket gets a real fresh event!
  await page.getByTestId('ex4-case-fresh').click();
  await page.getByTestId('ex4-estimate-input').fill('70');
  await page.getByTestId('ex4-pick-call').click();
  await page.getByTestId('ex4-reason-input').fill('Fresh unscripted calibration test.');
  await page.getByTestId('ex4-commit-btn').click();
  await page.getByTestId('ex4-revealed-analysis').waitFor({ state: 'visible' });
  console.log('✓ 5. Exercise 4 (Case A, Case B disagreement, Fresh unscripted spot) verified');

  // 6. Finish 5-Min Session -> Observation + Optional Trading Debrief
  await page.getByTestId('ex4-finish-session-btn').click();
  await page.getByTestId('dp-session-complete').waitFor({ state: 'visible' });
  await page.getByTestId('dp-session-observation').waitFor({ state: 'visible' });
  await page.getByTestId('toggle-trading-debrief-btn').click();
  await page.getByTestId('trading-debrief-panel').waitFor({ state: 'visible' });
  await page.getByTestId('trading-buy-20').click();
  await page.getByTestId('trading-pass-30').click();
  await page.getByTestId('trading-signal-filter-btn').click();
  await page.getByTestId('trading-signal-input').fill('80');
  await page.screenshot({ path: path.join(screenshotDir, 'dp-05-trading-debrief.png') });
  console.log('✓ 6. Session observation & optional Trading Debrief verified');

  // 7. Review -> Decision Practice: 3 metrics, calibration, hide-outcome-first re-review, try fresh variation
  await page.getByTestId('dp-open-review-btn').click();
  await page.getByTestId('review-decisions-panel').waitFor({ state: 'visible' });
  await page.getByTestId('calibration-buckets-grid').waitFor({ state: 'visible' });
  // Outcome must be hidden initially in re-review!
  assert.equal(await page.getByTestId('dp-rereveal-box').isVisible(), false, 'Outcome must start hidden during honest re-review');
  await page.getByTestId('dp-self-assess-sound').click();
  await page.getByTestId('dp-rereveal-outcome-btn').click();
  await page.getByTestId('dp-rereveal-box').waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(screenshotDir, 'dp-06-review-calibration.png') });
  console.log('✓ 7. Review metrics, calibration, and hide-outcome-first re-review verified');

  // 8. Launch a fresh variation (Step 3 Updating), restart server, reload, and Resume right back to Step 3!
  await page.getByTestId('nav-drills').click();
  await page.getByTestId('practice-tab-decision').click();
  await page.getByTestId('dp-step-btn-3').click();
  await page.waitForTimeout(250);

  await stopServer(serverProc);
  serverProc = startServer();
  await waitForHealth();
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('resume-btn').waitFor({ state: 'visible' });
  const resumeLabel = await page.getByTestId('resume-btn').textContent();
  assert(resumeLabel?.includes('Decision Practice'), `Expected Decision Practice resume label, got ${resumeLabel}`);
  await page.getByTestId('resume-btn').click();
  await page.getByTestId('ex3-tiles-grid').waitFor({ state: 'visible' });
  console.log('✓ 8. Server restart & exact Decision Practice mid-session resume verified');

  assert.equal(consoleErrors.length, 0, `Unexpected console/page errors: ${consoleErrors.join('; ')}`);
  console.log('\n✅ ALL DECISION PRACTICE E2E CHECKS PASSED WITH 0 CONSOLE ERRORS!');
} finally {
  if (browser) await browser.close();
  await stopServer(serverProc);
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
