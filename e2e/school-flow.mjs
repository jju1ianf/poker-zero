import assert from 'node:assert/strict';

export async function exerciseSchool({ page, id, click, move, answer, match, fast, close, snap }) {
  const visible = async (name) => id(name).isVisible();
  async function finish() {
    for (let i = 0; i < 80; i++) {
      if (await visible('live-result')) return;
      if (await visible('live-feedback')) await move('live-continue');
      else if (await visible('live-question')) await move('live-answer-0');
      else if (await visible('assess')) await move('rate-Unsure');
      else if (await visible('live-watch')) await fast();
      else if (await visible('routine-skip')) await click('routine-skip');
      else if (await visible('say-1')) await move('say-1');
      else if (await visible('live-actions')) {
        const rev = await id('live-table').getAttribute('data-revision');
        await click('live-match');
        await page.waitForFunction(
          (r) =>
            document.querySelector('[data-testid=live-table]').dataset.revision !== r ||
            document.querySelector('[data-testid=say-1]'),
          rev,
        );
      } else throw Error('Unknown simulator state');
    }
    throw Error('Hand did not finish');
  }
  await finish();

  await click('live-settings');
  await move(page.getByText('New session with teaching deal'));
  await answer('Devon');
  await fast();
  await answer('Call');
  await id('routine').waitFor();
  for (const [width, height] of [
    [375, 667],
    [430, 932],
    [1366, 820],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await snap('routine-' + width);
  }
  for (const label of ['My hand', 'Their hands', 'Math', 'Decision']) {
    await click('routine-next');
    assert.match(await id('routine').innerText(), new RegExp(label));
    if (label === 'Math') await snap('price');
  }
  await page.locator('.routine .reason').nth(1).click();
  assert.match(await id('thinking').innerText(), /beat enough/);
  await match();
  await fast();
  await answer('Maya');
  await finish();
  assert.match(await id('live-result').innerText(), /Level 1 complete/);
  await click('result-drills');
  await move('train-multi');
  assert.match(await id('live-settings').innerText(), /Level 2/);
  await snap('multi');
  await answer('Calls and raises behind');
  await answer('One Pair');
  await move('live-fold');
  if (await visible('live-watch')) await fast();
  assert.equal(await id('live-question').getAttribute('data-skill'), 'Watch');
  if (await visible('live-question')) {
    await snap('watch');
    await move('live-answer-0');
    if (/Observation saved/.test(await id('live-feedback').innerText())) await snap('observation');
  }
  await finish();
  await click('result-drills');
  await move('train-straddle');
  await answer('Raise to $8');
  await answer('$4');
  await click('live-settings');
  await click('menu-costs');
  await id('house-timer').selectOption('10');
  await id('house-rakePct').selectOption('5');
  await id('house-tip').selectOption('1');
  await id('house-straddle').check();
  await id('house-etiquette').check();
  await move('house-save');
  await id('decision-clock').waitFor();
  await snap('straddle');
  await page.waitForFunction(() =>
    document.querySelector('[data-testid=decision-clock]')?.innerText.match(/^[1-9]s$/),
  );
  assert.ok(await visible('live-actions'));
  await click('live-raise');
  await click('live-size-0');
  await click('live-commit');
  await click('say-2');
  assert.match(await page.locator('dialog').innerText(), /string bet/);
  await snap('announce');
  await move('say-1');
  await finish();
  await click('result-drills');
  await move('train-locked');
  await answer('35%');
  await move('live-answer-0');
  await move('live-continue');
  await click('live-match');
  await move('say-1');
  assert.equal(await page.locator('.live-community .playing-card').count(), 3);
  await id('assess').waitFor();
  await move('rate-Rethink');
  assert.equal(await page.locator('.live-community .playing-card').count(), 5);
  await click('live-settings');
  await click('menu-levels');
  await move('level-7');
  await click('live-settings');
  await click('menu-costs');
  await id('house-etiquette').uncheck();
  await move('house-save');
  await move('live-deal');
  assert.equal(await id('live-pot').innerText(), 'Pot $7');
  await snap('shuffled');
  await finish();
  await click('live-seat-7');
  assert.match(await page.locator('dialog').innerText(), /shuffled hands/);
  await close();
  await click('result-report');
  await snap('report');
  assert.match(await id('report').innerText(), /Level 7/);
  await move('cashout');
  await snap('cashout');
  await page.reload();
  await click('resume-btn');
  await id('buy-in').waitFor();
  assert.match(await id('report').innerText(), /CASHED OUT/i);
  await move('buy-in');
  await id('live-table').waitFor();
  console.log(
    '✓ Levels, routine, range weights, outs, blind review, scenarios, verbal practice, straddle, timer, session report, cash-out and buy-in',
  );
}
