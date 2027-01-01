/**
 * Compliment Rally — played against the built bundle: the write → pass → partner-rate loop, the goal on
 * screen, and the exit back to the hub. The rules live in tests/compliment-rally.test.mjs (69 assertions).
 * Run: BASE=http://127.0.0.1:4173 node tests/compliment-rally.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const text = async (testid) => ((await page.getByTestId(testid).textContent()) || '').trim();
const scoreNum = async () => Number((await text('cr-score')) || NaN);

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Compliment Rally', (await page.getByTestId('games-game-compliment-rally').count()) === 1);
await page.getByTestId('games-game-compliment-rally').click();
await page.getByTestId('compliment-rally').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('compliment-rally').getAttribute('data-phase')) === 'intro');
await page.getByTestId('cr-begin').click();
await page.waitForFunction(
  () => document.querySelector('[data-testid="compliment-rally"]')?.getAttribute('data-phase') === 'run',
  null,
  { timeout: 6000 },
);
check('Begin starts the run', (await page.getByTestId('compliment-rally').getAttribute('data-phase')) === 'run');
check('the goal is on screen (N / 14)', /\/\s*14/.test(await text('cr-goal')), await text('cr-goal'));
check('the first act is announced', /warm-up/i.test(await text('cr-act')), await text('cr-act'));

// ---- the writer writes; the writer does NOT rate ------------------------------------------------
check('the write step shows no heat picker (the writer cannot rate their own line)', (await page.getByTestId('cr-heat').count()) === 0);
await page.locator('[data-testid="cr-input"] textarea').fill('You always notice when I need a pause.');
check('the writer calls the rating before passing', (await page.getByTestId('cr-call-2').getAttribute('aria-pressed')) === 'true');
await page.getByTestId('cr-submit').click();
await page.getByTestId('cr-pass').waitFor({ timeout: 4000 });
check('submitting passes the phone behind a veil (line hidden)', (await page.getByTestId('cr-pass').count()) === 1 && (await page.getByTestId('cr-pending-line').count()) === 0);
await page.getByTestId('cr-pass-confirm').click();
await page.getByTestId('cr-veil').waitFor({ timeout: 4000 });
check('the partner sees the line they are rating', (await text('cr-pending-line')).includes('need a pause'), await text('cr-pending-line'));
check('three rating buttons are offered', (await page.getByTestId('cr-rate-1').count()) === 1 && (await page.getByTestId('cr-rate-2').count()) === 1 && (await page.getByTestId('cr-rate-3').count()) === 1);
check('the score is still 0 until the partner rates', (await scoreNum()) === 0, await scoreNum());

await page.getByTestId('cr-rate-2').click();
await page.waitForFunction(
  () => (document.querySelector('[data-testid="compliment-rally"]')?.getAttribute('data-mode') || '') === 'write',
  null,
  { timeout: 4000 },
);
check('hot + matched call scores 3 (2 + 1 bonus)', (await scoreNum()) === 3, await scoreNum());
check('the rating is fed back to the writer', (await text('cr-last-rating')).includes('hot'), await text('cr-last-rating'));
check('the rater becomes the next writer', /player two/i.test(await text('cr-who')), await text('cr-who'));

// ---- the second exchange flips the turn back ----------------------------------------------------
// The component debounces accidental double-submits for 300 ms; this is a new line, so wait past it.
await page.waitForTimeout(350);
await page.locator('[data-testid="cr-input"] textarea').fill('You make ordinary evenings feel like a plan.');
await page.getByTestId('cr-submit').click();
await page.getByTestId('cr-pass').waitFor({ timeout: 4000 });
await page.getByTestId('cr-pass-confirm').click();
await page.getByTestId('cr-veil').waitFor({ timeout: 4000 });
check('the second line is the other writer\'s', /player two/i.test(await text('cr-pending-line')) || (await page.getByTestId('cr-veil').textContent() || '').includes('Player two'), await text('cr-veil'));
await page.getByTestId('cr-rate-3').click();
await page.waitForFunction(
  () => (document.querySelector('[data-testid="compliment-rally"]')?.getAttribute('data-mode') || '') === 'write',
  null,
  { timeout: 4000 },
);
check('the score accumulates across partners (3 + 3 = 6)', (await scoreNum()) === 6, await scoreNum());
check('the turn returns to player one', /player one/i.test(await text('cr-who')), await text('cr-who'));
check('the rated log shows both lines', (await page.locator('[data-testid^="cr-entry-"]').count()) === 2);

// ---- a game can be left mid-run ----------------------------------------------------------------
await page.getByTestId('cr-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'COMPLIMENT RALLY JOURNEY PASS' : 'COMPLIMENT RALLY JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
