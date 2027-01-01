/**
 * Cascade — played against the built bundle, as a RUN: goal, three acts, a beat that shows both choices, and a
 * win or a loss. The rules live in tests/cascade.test.mjs (47 assertions).
 */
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

const phase = async () => await page.getByTestId('cascade').getAttribute('data-phase');
const chainText = async () => ((await page.getByTestId('cascade-chain').textContent()) || '').trim();
const chainNum = async () => Number(((await chainText()).match(/chain\s*(\d+)/i) || [])[1] ?? -1);

/** Tap both halves and wait for the beat to close into the NEXT event (or the result). */
async function tapPair(a, b) {
  await page.getByTestId(`cascade-a-${a}`).click();
  await page.getByTestId(`cascade-b-${b}`).click();
  // the event resolves when its WINDOW closes (up to 2.4s), not when you tap: wait for the beat, then for the
  // beat to close. Waiting only for 'run' returned immediately and the loop burned its guard on one event.
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'beat',
    null,
    { timeout: 6000 },
  );
  await page.waitForFunction(
    () => ['run', 'result'].includes(document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') || ''),
    null,
    { timeout: 6000 },
  );
}

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Cascade as a real entry', (await page.getByTestId('games-game-cascade').count()) === 1);
await page.getByTestId('games-game-cascade').click();
await page.getByTestId('cascade').waitFor({ timeout: 15000 });

check('Cascade opens on its intro stage', (await phase()) === 'intro');
await page.getByTestId('cascade-begin').click();
await page.waitForTimeout(250);
check('Begin starts the run', (await phase()) === 'run');

// ---- the structure: an act, a goal, a stake mark -----------------------------------------
check('the act is announced', /warm-up|pressure|edge/i.test((await page.getByTestId('cascade-act').textContent()) || ''), await page.getByTestId('cascade-act').textContent());
// GOAL_CHAIN is 10 since the fix300 lane-e rebalance (eee0c5d: "goal 10, always-bold
// 961/1000 -> 0"); this pin still said 8 and failed on every run. Tripwire kept exact.
check('the goal is on screen, not just a chain count', /\/\s*10/.test(await chainText()), await chainText());
check('at least one option is marked bold', (await page.locator('[data-testid^="cascade-bold-"]').count()) >= 1);
check('the event is on screen', ((await page.getByTestId('cascade-event').textContent()) || '').length > 5);

// ---- a resolution shows a BEAT with both choices ------------------------------------------
{
  const wasBold = (await page.locator('[data-testid="cascade-bold-a-0"]').count()) === 1;
  const chainBefore = await chainNum();
  await page.getByTestId('cascade-a-0').click();
  await page.getByTestId('cascade-b-0').click();
  const inBeat = await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'beat',
    null,
    { timeout: 4000 },
  ).then(() => true).catch(() => false);
  check('a resolution holds a BEAT before the next event', inBeat, await phase());
  check('the beat shows both choices', (await page.getByTestId('cascade-beat-a').count()) === 1 && (await page.getByTestId('cascade-beat-b').count()) === 1);
  check('and says whether they matched', /same/.test((await page.getByTestId('cascade-beat').textContent()) || ''));
  await page.waitForFunction(
    () => ['run', 'result'].includes(document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') || ''),
    null,
    { timeout: 6000 },
  );
  const expected = wasBold ? 2 : 1;
  // The phase flips to `run` a tick before the chain text repaints, so reading immediately raced the render and once
  // produced "chain 0 / 8" (2026-12-01, HEAD 2befd30). Wait for the number to leave its pre-click value, then assert
  // the exact growth — the assertion is unchanged, only the moment it is taken.
  await page
    .waitForFunction(
      (prev) => {
        const el = document.querySelector('[data-testid="cascade-chain"]');
        const n = Number(((el?.textContent || '').match(/chain\s*(\d+)/i) || [])[1] ?? NaN);
        return n > prev;
      },
      chainBefore,
      { timeout: 4000 },
    )
    .catch(() => {});
  check(
    `the chain grew by the stake (${expected})`,
    (await chainNum()) === chainBefore + expected,
    `${await chainText()} (was ${chainBefore})`,
  );
}

// ---- three splits end the run -------------------------------------------------------------
{
  let guard = 0;
  while ((await phase()) === 'run' && guard++ < 6) {
    await tapPair(0, 1);
  }
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'result',
    null,
    { timeout: 8000 },
  ).catch(() => {});
  check('splitting until the threads run out ends the run', (await phase()) === 'result', await phase());
  const outcome = ((await page.getByTestId('cascade-outcome').textContent()) || '').trim();
  check('the end names the outcome (won or broke)', /did it|broke/i.test(outcome), outcome);
  check('and it is a computed chain number', /^\d+$/.test(((await page.getByTestId('cascade-best').textContent()) || '').trim()));
}

// ---- a game can be left mid-run ------------------------------------------------------------
await page.getByTestId('cascade-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

// ---- the record persisted ------------------------------------------------------------------
const record = await page.evaluate(() => localStorage.getItem('ember:cascade:record'));
check('the run wrote a fragment record', !!record, record);
check('the record holds category counts', !!record && /[a-z]+:\d/.test(record), record);

await b.close();
console.log(`\n${fail === 0 ? 'CASCADE JOURNEY PASS' : 'CASCADE JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
