import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

export async function exerciseLive(browser, url, { offline, shots }) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  const errors = [];
  page.setDefaultTimeout(6500);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (offline && new URL(req.url()).pathname.includes('/api/')) errors.push(req.url());
  });
  const id = (x) => page.getByTestId(x);
  const table = id('live-table');
  const click = async (x) => id(x).click();
  const close = () => page.getByRole('button', { name: 'Close panel' }).click();
  async function move(target) {
    const previous = await table.getAttribute('data-revision');
    const hand = await table.getAttribute('data-hand');
    await (typeof target === 'string' ? id(target) : target).click();
    await page.waitForFunction(
      ([r, h]) => {
        const t = document.querySelector('[data-testid=live-table]');
        return t && (t.dataset.revision !== r || t.dataset.hand !== h);
      },
      [previous, hand],
    );
  }
  async function snap(label) {
    await page.evaluate(() => document.fonts.ready);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: path.join(shots, label + '.png'), animations: 'disabled' });
    }
    const issues = await page.evaluate(() => {
      const result = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) result.push('page overflow');
      const items = [
        ...document.querySelectorAll('.live-seat,.live-community>*,.live-hole>*,.live-pot,.live-street'),
      ];
      for (const [i, a] of items.entries()) {
        const r = a.getBoundingClientRect();
        if (a.scrollWidth > a.clientWidth + 2) result.push('overflow ' + a.innerText);
        for (const b of items.slice(i + 1)) {
          const t = b.getBoundingClientRect();
          if (r.left < t.right - 1 && r.right > t.left + 1 && r.top < t.bottom - 1 && r.bottom > t.top + 1)
            result.push(a.innerText + ' overlaps ' + b.innerText);
        }
      }
      if (!document.querySelector('dialog[open]')) {
        const nav = document.querySelector('.nav-tabs')?.getBoundingClientRect();
        for (const button of document.querySelectorAll(
          '.live-options button,[data-testid=live-actions] button',
        )) {
          if (
            button.getBoundingClientRect().bottom >
            (nav && nav.top > innerHeight / 2 ? nav.top : innerHeight) + 1
          )
            result.push('below nav ' + button.innerText);
        }
      }
      return result;
    });
    assert.deepEqual(issues, [], label + ': ' + issues.join(', '));
  }
  const answer = async (text, right = true) => {
    await move(id('live-question').getByRole('button', { name: text, exact: true }));
    assert.equal((await id('live-feedback').innerText()).startsWith('Correct'), right, text);
    await move('live-continue');
  };
  const fast = () => move('live-fast');
  const match = () => move('live-match');
  try {
    await page.goto(url, { timeout: 30000 });
    await id('welcome-live').waitFor();
    const asset = await page.locator('script[type=module][src]').first().getAttribute('src');
    console.log('Simulator loaded', url, asset);
    if (process.env.LIVE_ASSET) assert.ok(asset.endsWith(process.env.LIVE_ASSET));
    if (offline) {
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 45000 });
      await context.setOffline(true);
      await page.reload();
      assert.equal(await page.evaluate(() => navigator.onLine), false);
    }
    await id('welcome-live').waitFor();
    await snap('home');
    await click('welcome-live');
    await snap('intro');
    await click('live-start');
    await id('live-question').waitFor();
    await snap('table');
    await move(id('live-question').getByText('Leo', { exact: true }));
    assert.match(await id('live-feedback').innerText(), /Devon/);
    await snap('feedback');
    await page.reload();
    await click('resume-btn');
    assert.match(await id('live-feedback').innerText(), /Devon/);
    await move('live-continue');
    await click('live-auto');
    await page.locator('.live-ticker').getByText('Devon folded').waitFor();
    await click('live-auto');
    await fast();
    await answer('Reweight possible hands');
    await fast();
    await answer('Cards, seat and action');
    await answer('$8');
    await click('live-seat-7');
    assert.match(await page.locator('dialog').innerText(), /Private cards hidden[\s\S]*Maya raised to \$8/);
    await close();
    await click('live-history');
    await snap('action-history');
    await close();
    await click('live-raise');
    await id('live-amount').fill('9');
    assert.ok(await id('live-commit').isDisabled());
    await click('live-size-2');
    assert.equal(await id('live-amount').inputValue(), '27');
    await snap('raise');
    await close();
    await match();
    await fast();
    await answer('Maya');
    await fast();
    await answer('High Card');
    for (const [width, height] of [
      [375, 667],
      [430, 932],
      [1366, 820],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await snap('draw-' + width);
    }
    await answer('Next card');
    await answer('19.4%');
    await click('live-coach');
    await snap('instructor');
    await close();
    await match();
    await fast();
    await answer('19.6%');
    await answer('19.6%');
    await snap('turn');
    await answer('Hits and wins differ');
    await match();
    await fast();
    await answer('One Pair');
    await answer('20.7%');
    await snap('ranges');
    await answer('A-J or a missed 10♥ 9♥');
    await answer('My share vs their betting range');
    await page.setViewportSize({ width: 375, height: 667 });
    await snap('strategy-small');
    await page.setViewportSize({ width: 390, height: 844 });
    await snap('strategy');
    await answer('20.7% of her bets');
    await snap('river');
    await click('live-plan');
    await id('live-equity').fill('25');
    await id('live-note').fill('Missed hearts');
    assert.match(await id('live-ev').innerText(), /3\.75/);
    await snap('plan');
    await page.getByText('Attach to my next action').click();
    await match();
    await id('live-result').waitFor();
    assert.match(await id('live-result').innerText(), /−\$42/);
    await snap('result');
    await page.getByText('Your original reads').click();
    assert.match(await id('live-result').innerText(), /Missed hearts/);
    await click('live-review');
    await id('replayer-panel').waitFor();
    await click('replay-next-btn');
    await click('nav-play');
    await id('live-result').waitFor();
    await move('live-deal');
    assert.match(await id('live-hero').innerText(), /\$158/);
    await click('live-settings');
    await move('live-mode-off');
    await fast();
    await id('live-actions').waitFor();
    await snap('free-play');
    await click('live-settings');
    await move('live-mode-always');
    await id('live-question').waitFor();
    await click('live-settings');
    await move('live-mode-off');
    await move('live-fold');
    if (await id('live-watch').count()) await fast();
    await id('live-result').waitFor();
    await click('live-settings');
    await move(page.getByText('New session with teaching deal'));
    await click('live-settings');
    await move('live-mode-off');
    await fast();
    await click('live-raise');
    await click('live-size-2');
    await move('live-commit');
    assert.match(await page.locator('.live-ticker').innerText(), /You raised to \$27/);
    assert.deepEqual(errors, []);
    console.log(
      '✓ Nine seats, reload, instructor, deal, free play, sizing and replay passed',
      offline ? 'fully offline' : 'with SQLite',
    );
  } catch (e) {
    console.error(errors, (await page.locator('body').innerText()).slice(-700));
    throw e;
  } finally {
    await context.close();
  }
}
