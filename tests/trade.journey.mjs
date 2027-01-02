import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const phase = async () => await page.getByTestId('trade').getAttribute('data-phase');

const fill = async (preferTopId = null) => {
  // Each seat is shown the deal in a DIFFERENT order (fix300 #23), so identical
  // click sequences do not produce identical rankings. To force a shared TOP
  // pick, the second ranker must click the same prompt id first.
  if (preferTopId) {
    const t = page.locator(`[data-testid="trade-place-${preferTopId}"]`);
    if ((await t.count()) === 1) { await t.click(); await page.waitForTimeout(60); }
  }
  for (let i = 0; i < (preferTopId ? 2 : 3); i++) {
    const chip = page.locator('[data-testid^="trade-place-"]').first();
    if ((await chip.count()) === 0) break;
    await chip.click();
    await page.waitForTimeout(60);
  }
};
const fillCapture = async () => {
  // Click the first chip three times as rank one does; remember which prompt id it was.
  const first = page.locator('[data-testid^="trade-place-"]').first();
  const topId = (((await first.getAttribute('data-testid')) || '').replace('trade-place-', '')) || null;
  await fill();
  return topId;
};

const rankTurn = async (moveFirstDown) => {
  await fill();
  if (moveFirstDown) {
    const first = page.locator('[data-testid^="trade-down-"]').first();
    await first.click();
    await page.waitForTimeout(60);
  }
  await page.getByTestId('trade-commit').click();
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Trade', (await page.getByTestId('games-game-trade').count()) === 1);
await page.getByTestId('games-game-trade').click();
await page.getByTestId('trade').waitFor({ timeout: 15000 });

check('it opens on the intro', (await phase()) === 'intro');
check('the intro does not claim a round is running', /before you start/i.test((await page.getByTestId('trade-meta').textContent()) || ''));
await page.getByTestId('trade-begin').click();
check('begin opens the first player ranking', (await phase()) === 'rank' && /player one/i.test((await page.getByTestId('trade-who').textContent()) || ''));

// THE ASSERTION THAT MATTERS: player two's order does not exist while player one is ranking.
check('the other player has no order on screen', (await page.locator('[data-testid^="trade-side-"]').count()) === 0);

await fill();
check('a full ranking enables the lock', !(await page.getByTestId('trade-commit').isDisabled()));
check('the order holds exactly three prompts', (await page.locator('[data-testid^="trade-rank-"]').count()) === 3);
check('the ranker sees what each prompt is worth to them', (await page.locator('[data-testid^="trade-worth-"]').count()) >= 1);
check('every prompt the ranker places shows its worth', (await page.locator('[data-testid^="trade-worth-"]').count()) === 3, await page.locator('[data-testid^="trade-worth-"]').count());
await page.getByTestId('trade-commit').click();
check('locking hands over to the veil', (await phase()) === 'veil');
check('the veil shows no order', (await page.locator('[data-testid^="trade-rank-"]').count()) === 0);

await page.getByTestId('trade-veil').click();
check('player two ranks next', (await phase()) === 'rank' && /player two/i.test((await page.getByTestId('trade-who').textContent()) || ''));

// Player two moves their first pick down, so the two orders do NOT share a top prompt.
await rankTurn(true);
check('locking player two opens the negotiation', (await phase()) === 'negotiate', await phase());
check('the clock is counting', /\d+s/.test((await page.getByTestId('trade-clock').textContent()) || ''));
check('both orders are visible side by side', (await page.locator('[data-testid^="trade-side-"]').count()) === 2);

// Talk it out: the clock started at the reveal; settle on the first offered prompt.
await page.waitForTimeout(150);
if ((await phase()) === 'negotiate') {
  const pick = page.locator('[data-testid^="trade-pick-"]').first();
  check('an agreed pick is offered', (await pick.count()) === 1);
  await pick.click(); // propose
  await page.waitForTimeout(120);
  check('one tap only proposes, it does not settle', (await phase()) === 'negotiate', await phase());
  // fix200 #73: the tap always acts as the CURRENT proposer seat, so the other
  // seat must take the proposer seat before agreeing (one tap = one seat's act).
  await page.getByTestId('trade-switch').click();
  await page.waitForTimeout(60);
  await pick.click(); // the other seat agrees
}
check('the round settles into play', (await phase()) === 'play', await phase());
check('the played prompt is named', ((await page.getByTestId('trade-played').textContent()) || '').length > 8);
check('the round shows what it was worth to each of you', /worth \d+ to you and \d+ to them/.test((await page.getByTestId('trade-took').textContent()) || ''), await page.getByTestId('trade-took').textContent());

// ---- continue for rounds 2 and 3 ---------------------------------------------------
// Round 2: player one ranks, fills, commits, veils, player two ranks with same first prompt
await page.getByTestId('trade-next').click();
check('round 2 begins with player one ranking', (await phase()) === 'rank' && /player one/i.test((await page.getByTestId('trade-who').textContent()) || ''));

const r2top = await fillCapture();
check('round 2 player one ranking has 3 prompts', (await page.locator('[data-testid^="trade-rank-"]').count()) === 3);
await page.getByTestId('trade-commit').click();
check('locking round 2 hands over to the veil', (await phase()) === 'veil');
check('the veil shows no order', (await page.locator('[data-testid^="trade-rank-"]').count()) === 0);
await page.getByTestId('trade-veil').click();
check('player two ranks next', (await phase()) === 'rank' && /player two/i.test((await page.getByTestId('trade-who').textContent()) || ''));

await fill(r2top);
check('round 2 player two ranking has 3 prompts', (await page.locator('[data-testid^="trade-rank-"]').count()) === 3);
await page.getByTestId('trade-commit').click();
// Same top pick: settles free at the second lock, orders never shown.
check('locking round 2 player two settles the shared top', (await phase()) === 'play', await phase());
await page.waitForTimeout(150);
if ((await phase()) === 'negotiate') {
  const pick = page.locator('[data-testid^="trade-pick-"]').first();
  check('an agreed pick is offered', (await pick.count()) === 1);
  await pick.click(); // propose
  await page.waitForTimeout(120);
  check('one tap only proposes, it does not settle', (await phase()) === 'negotiate', await phase());
  // fix200 #73: the tap always acts as the CURRENT proposer seat, so the other
  // seat must take the proposer seat before agreeing (one tap = one seat's act).
  await page.getByTestId('trade-switch').click();
  await page.waitForTimeout(60);
  await pick.click(); // the other seat agrees
}
check('round 2 settles into play', (await phase()) === 'play', await phase());
check('the played prompt is named', ((await page.getByTestId('trade-played').textContent()) || '').length > 8);
check('the round shows what it was worth to each of you', /worth \d+ to you and \d+ to them/.test((await page.getByTestId('trade-took').textContent()) || ''), await page.getByTestId('trade-took').textContent());

// Round 3: same pattern
await page.getByTestId('trade-next').click();
check('round 3 begins with player one ranking', (await phase()) === 'rank' && /player one/i.test((await page.getByTestId('trade-who').textContent()) || ''));

const r3top = await fillCapture();
check('round 3 player one ranking has 3 prompts', (await page.locator('[data-testid^="trade-rank-"]').count()) === 3);
await page.getByTestId('trade-commit').click();
check('locking round 3 hands over to the veil', (await phase()) === 'veil');
check('the veil shows no order', (await page.locator('[data-testid^="trade-rank-"]').count()) === 0);
await page.getByTestId('trade-veil').click();
check('player two ranks next', (await phase()) === 'rank' && /player two/i.test((await page.getByTestId('trade-who').textContent()) || ''));

await fill(r3top);
check('round 3 player two ranking has 3 prompts', (await page.locator('[data-testid^="trade-rank-"]').count()) === 3);
await page.getByTestId('trade-commit').click();
// Same top pick: settles free at the second lock, orders never shown.
check('locking round 3 player two settles the shared top', (await phase()) === 'play', await phase());
await page.waitForTimeout(150);
if ((await phase()) === 'negotiate') {
  const pick = page.locator('[data-testid^="trade-pick-"]').first();
  check('an agreed pick is offered', (await pick.count()) === 1);
  await pick.click(); // propose
  await page.waitForTimeout(120);
  check('one tap only proposes, it does not settle', (await phase()) === 'negotiate', await phase());
  // fix200 #73: the tap always acts as the CURRENT proposer seat, so the other
  // seat must take the proposer seat before agreeing (one tap = one seat's act).
  await page.getByTestId('trade-switch').click();
  await page.waitForTimeout(60);
  await pick.click(); // the other seat agrees
}
check('round 3 settles into play', (await phase()) === 'play', await phase());
check('the played prompt is named', ((await page.getByTestId('trade-played').textContent()) || '').length > 8);
check('the round shows what it was worth to each of you', /worth \d+ to you and \d+ to them/.test((await page.getByTestId('trade-took').textContent()) || ''), await page.getByTestId('trade-took').textContent());

// After round 3, trade-next lands on phase end
await page.getByTestId('trade-next').click();
check('round 3 next lands on phase end', (await phase()) === 'end', await phase());

// Assert outcomes
check('trade-outcome text matches', /You did it|Not this time/.test((await page.getByTestId('trade-outcome').textContent()) || ''), await page.getByTestId('trade-outcome').textContent());
check('trade-goal-line includes numbers', /\d/.test((await page.getByTestId('trade-goal-line').textContent()) || ''), await page.getByTestId('trade-goal-line').textContent());
check('trade-counts visible', (await page.getByTestId('trade-counts').count()) > 0, await page.getByTestId('trade-counts').count());
check('trade-tally visible', (await page.getByTestId('trade-tally').count()) > 0, await page.getByTestId('trade-tally').count());

// Click trade-again and assert phase back to 'rank' (in play)
await page.getByTestId('trade-again').click();
check('phase back to rank (in play)', (await phase()) === 'rank', await phase());

// ---- the exit works from a live stage -----------------------------------------------
await page.getByTestId('trade-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'TRADE JOURNEY PASS' : 'TRADE JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
