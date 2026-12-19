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
const screenshotDir = process.env.WALK_SHOT_DIR || path.join(repoRoot, 'e2e', 'screenshots');
fs.mkdirSync(screenshotDir, { recursive: true });

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poker-zero-e2e-'));
const dbPath = path.join(tmpDir, 'fresh.db');
const port = 3947;
const baseUrl = `http://127.0.0.1:${port}`;

function startServer() {
  const proc = spawn(process.execPath, [path.join(repoRoot, 'packages/server/dist/index.js')], {
    env: {
      ...process.env,
      POKER_DB_PATH: dbPath,
      POKER_STATIC_DIR: path.join(repoRoot, 'packages/web/dist'),
      PORT: String(port),
      HOST: '127.0.0.1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return proc;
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
  throw new Error('Server did not become healthy in time');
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
  console.log('✓ Fresh-DB server started:', dbPath);

  const chromePath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  browser = await chromium.launch({
    headless: true,
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  });

  const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await context.newPage();

  page.setDefaultTimeout(6500);
  const consoleErrors = [];
  page.on('pageerror', (err) => consoleErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  // 1. Welcome screen — ONE clear starting point: "I've never played"
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  const startBtn = page.getByTestId('start-never-played');
  await startBtn.waitFor({ state: 'visible' });
  await page.screenshot({ path: path.join(screenshotDir, '01-welcome.png') });
  console.log('✓ 1. Welcome screen shows "I’ve never played"');

  // 2. Opening lesson Step 1: tap Eight of Hearts -> plain-text readout
  await startBtn.click();
  await page.getByRole('button', { name: 'eight of hearts' }).click();
  const readout = await page.getByTestId('card-plain-readout').textContent();
  assert(readout?.toLowerCase().includes('eight of hearts'), `Expected eight of hearts readout, got ${readout}`);
  await page.screenshot({ path: path.join(screenshotDir, '02-step1-card-reading.png') });
  console.log('✓ 2. Step 1 card reading works ("eight of hearts")');

  // 3. Step 2: Pair -> swap to 5♥ -> intentionally answer YES (make a mistake!) -> see correction -> pick 8♠ to make pair again
  await page.getByTestId('step1-common-rank').click();
  await page.getByTestId('step2-swap-to-5h').click();
  await page.getByTestId('step2-answer-yes').click();
  const feedback = await page.getByTestId('step2-feedback').textContent();
  assert(feedback?.includes('8 and 5'), `Expected rank mismatch feedback, got: ${feedback}`);
  await page.screenshot({ path: path.join(screenshotDir, '03-step2-mistake-correction.png') });
  await page.getByRole('button', { name: 'eight of spades' }).click();
  await page.getByTestId('step2-solved').waitFor({ state: 'visible' });
  console.log('✓ 3. Step 2 pair mistake correction & card replacement verified');

  // 4. Step 3: Pair of 4s vs Ace-High -> pick Group A -> reopen explanation -> fresh example
  await page.getByTestId('step1-to-guided-hand').click();
  await page.getByTestId('first-hand-fold-btn').click();
  assert.match(await page.getByTestId('first-hand-showdown').innerText(), /without showing/);
  assert.equal(await page.getByRole('button',{name:'ace of spades'}).count(),0);
  await page.getByRole('button',{name:/Next · Suits/}).click();
  await page.getByRole('button',{name:/Jump to 4/}).click();
  await page.getByTestId('step3-pick-left').click();
  await page.getByTestId('step3-toggle-explanation').click();
  await page.getByTestId('step3-toggle-explanation').click();
  await page.getByTestId('step3-fresh-example').click();
  await page.getByTestId('step3-pick-left').click();
  console.log('✓ 4. Step 3 pair vs high card + explanation toggle + fresh example verified');

  // Select the best five and verify a completed checkpoint.
  await page.getByRole('button',{name:/Jump to 5/}).click();
  for (const label of [
    'eight of hearts',
    'eight of diamonds',
    'king of clubs',
    'jack of spades',
    'nine of spades',
  ]) {
    await page.getByRole('button', { name: label }).click();
  }
  await page.getByTestId('step5-confirm-hand').click();
  const demoResult = await page.getByTestId('step5-result').textContent();
  assert(demoResult?.includes('Your best five'), `Expected win on face-up demo, got ${demoResult}`);
  await page.waitForFunction(async () => {
    const b = await (await fetch('/api/bootstrap')).json();
    return b.lessonProgress.some(l=>l.lessonId==='first_session' && l.status==='completed');
  });
  await page.screenshot({ path: path.join(screenshotDir, '04-step5-faceup-demo.png') });
  console.log('✓ 6. Step 5 face-up table demonstration verified');

  // 7. Launch slow guided round with Hand Reference open -> verify drawer -> close drawer without losing place -> ask progressive hint -> finish guided hand!
  await page.getByRole('button',{name:'Play Guided Table'}).click();
  await page.getByRole('dialog', { name: 'Poker Hand Rankings Reference' }).waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Close Hand Reference' }).click();
  await page.getByTestId('beginner-hud-panel').waitFor({ state: 'visible' });
  await page.getByTestId('give-me-hint-btn').click();
  await page.getByTestId('coach-sheet').getByTestId('progressive-hint-box').waitFor();
  await page.getByRole('button',{name:'Close coach'}).click();
  await page.screenshot({ path: path.join(screenshotDir, '05-guided-table.png') });

  // Finish the guided hand by calling/checking to showdown
  for (let turn = 0; turn < 12; turn++) {
    if (await page.getByTestId('hand-complete-panel').isVisible()) break;
    const checkBtn = page.getByTestId('action-btn-check');
    const callBtn = page.getByTestId('action-btn-call');
    if (await page.getByTestId('guided-next-btn').isVisible()) {
      await page.getByTestId('guided-next-btn').click();
    } else if (await checkBtn.isVisible()) {
      await checkBtn.click();
    } else if (await callBtn.isVisible()) {
      await callBtn.click();
    } else {
      break;
    }
    await page.waitForTimeout(300);
  }
  await page.getByTestId('hand-complete-panel').waitFor({ state: 'visible' });
  console.log('✓ 7. Guided hand played to completion with progressive hints & Hand Reference');

  // 8. Switch to Independent Table, mark a decision with a note, play action, verify coaching hidden by default
  await page.getByTestId('mode-independent-btn').click();
  await page.getByTestId('table-action-panel').waitFor({ state: 'visible' });
  assert.equal(await page.getByTestId('beginner-hud-panel').isVisible(), false, 'Coaching should be hidden in independent mode');
  await page.getByTestId('mark-decision-btn').click();
  await page.getByTestId('mark-decision-note').fill('Was this preflop spot worth playing?');
  // Open Hand Reference mid-decision and close it -> verify mark + note preserved!
  await page.getByTestId('open-hand-ref-btn').click();
  await page.getByRole('button', { name: 'Close Hand Reference' }).click();
  assert.equal(
    await page.getByTestId('mark-decision-note').inputValue(),
    'Was this preflop spot worth playing?',
    'Unfinished marked note must survive opening Hand Reference',
  );
  const indCall = page.getByTestId('action-btn-call');
  const indCheck = page.getByTestId('action-btn-check');
  if (await indCall.isVisible()) await indCall.click();
  else if (await indCheck.isVisible()) await indCheck.click();
  await page.waitForTimeout(150);

  // Capture current table pot & stack before restart to verify zero redeal / double-charge!
  const potBeforeRestart = await page.getByTestId('table-pot-display').textContent();
  const stackBeforeRestart = await page.getByTestId('hero-stack-display').textContent();
  await page.screenshot({ path: path.join(screenshotDir, '06-independent-table.png') });
  console.log('✓ 8. Independent table played & decision marked (mid-hand snapshot recorded)');

  // 9. Restart the backend server completely and reload browser -> verify exact progress & mid-hand resume!
  await stopServer(serverProc);
  serverProc = startServer();
  await waitForHealth();
  await page.reload({ waitUntil: 'networkidle' });
  const resumeBtn = page.getByTestId('resume-btn');
  await resumeBtn.waitFor({ state: 'visible' });
  await resumeBtn.click();
  await page.getByTestId('table-pot-display').waitFor({ state: 'visible' });
  const potAfterRestart = await page.getByTestId('table-pot-display').textContent();
  const stackAfterRestart = await page.getByTestId('hero-stack-display').textContent();
  assert.equal(potAfterRestart, potBeforeRestart, 'Pot must match exactly after restart (no redeal/double-charge)');
  assert.equal(stackAfterRestart, stackBeforeRestart, 'Hero stack must match exactly after restart');
  console.log('✓ 9. Server restarted & exact mid-hand progress recovered cleanly');

  // 10. Open Review -> filter marked decisions -> step through Replayer -> inspect Skills & Backup
  await page.getByTestId('nav-review').click();
  await page.getByTestId('filter-marked-only').check();
  await page.waitForTimeout(250);
  await page.getByTestId('replayer-panel').waitFor({ state: 'visible' });
  await page.getByTestId('replay-next-btn').click();
  await page.screenshot({ path: path.join(screenshotDir, '07-review-replayer.png') });
  await page.getByTestId('review-tab-skills').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(screenshotDir, '08-review-skills.png') });
  console.log('✓ 10. Review marked hand replayer & skill progress verified');

  // 11. Quick check on Hand Workshop, Beyond Rules Pot Odds Slider, and Drills
  await page.getByTestId('nav-learn').click();
  await page.getByTestId('learn-sub-workshop').click();
  await page.getByTestId('workshop-tab-sequences_suits').click();
  await page.getByTestId('learn-sub-beyond').click();
  await page.getByTestId('beyond-tab-poker_math').click();
  const oddsText = await page.getByTestId('pot-odds-live-output').textContent();
  assert(oddsText?.includes('20%'), `Expected 20% break-even on 60/20 example, got: ${oddsText}`);

  await page.getByTestId('nav-drills').click();
  await page.getByTestId('quick-5min-drill-btn').click();
  await page.getByTestId('drill-question-card').waitFor({ state: 'visible' });
  console.log('✓ 11. Hand Workshop, Poker Math lab, and Drills verified');

  assert.equal(consoleErrors.length, 0, `Unexpected browser console/page errors: ${consoleErrors.join('; ')}`);
  console.log('\n✅ ALL E2E FRESH-DB WALKTHROUGH CHECKS PASSED WITH 0 CONSOLE ERRORS!');
} finally {
  if (browser) await browser.close();
  await stopServer(serverProc);
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
