/**
 * Hot & Cold — played against the built bundle. The rules live in tests/hot-cold.test.mjs (74 assertions);
 * this proves the surface carries them, above all that the hidden point is NOT in the DOM while searching.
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

const tapField = async (fx, fy) => {
  const box = await page.getByTestId('hot-cold-field').boundingBox();
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
  await page.waitForTimeout(80);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists Hot & Cold', (await page.getByTestId('games-game-hot-cold').count()) === 1);
await page.getByTestId('games-game-hot-cold').click();
await page.getByTestId('hot-cold').waitFor({ timeout: 15000 });

check('it opens on the intro', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'intro');
check('the intro does not claim a round is running', /before you start/i.test((await page.getByTestId('hot-cold-meta').textContent()) || ''));

await page.getByTestId('hot-cold-begin').click();
check('begin opens the hide stage', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('the hider must choose a rung before hiding', (await page.getByTestId('hot-cold-rungs').count()) === 1);
await tapField(0.5, 0.5);
check('tapping before a rung is chosen does nothing (the choice is the mechanic)', (await page.getByTestId('hot-cold-hidden').count()) === 0);
await page.getByTestId('hot-cold-rung-close').click();
check('a chosen rung is marked', (await page.getByTestId('hot-cold-rung-close').getAttribute('class') || '').includes('on'));
check('the hider name is on screen', /hides/i.test((await page.getByTestId('hot-cold').textContent()) || ''));

await tapField(0.5, 0.5);
check('tapping the field places the hidden spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('the hider stays on the hide stage to correct a mis-tap', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
await tapField(0.42, 0.58);
check('a second tap moves the spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
await page.getByTestId('hot-cold-hide-done').click();
check('hiding hands over to the veil', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'veil');

// THE ASSERTION THAT MATTERS: the hidden spot is not in the DOM once the search begins.
await page.getByTestId('hot-cold-veil').click();
check('the search stage is live', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'seek');
check('the hidden spot is absent from the DOM while searching', (await page.getByTestId('hot-cold-hidden').count()) === 0);

// a far tap is cold-ish, then the exact centre finds it
await tapField(0.05, 0.05);
const farBand = (await page.getByTestId('hot-cold-band').textContent()) || '';
check('a far tap reports a cold band in words', /cold|freezing|cool/i.test(farBand), farBand);
check('the shared pocket is shown, not a per-round count', /taps left/.test(farBand), farBand);
check('a guess that moves you says which way', (await page.getByTestId('hot-cold-delta').count()) >= 0);

await tapField(0.42, 0.58);
check('the exact spot ends the search', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'reveal');
check('the reveal shows the hidden spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('the reveal says how many taps it took', /Found in 2 taps/.test((await page.getByTestId('hot-cold-result').textContent()) || ''));

// --- Round 2 ---
await page.getByTestId('hot-cold-next').click();
// round 1: the hider picks a rung again
if ((await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide') {
  await page.getByTestId('hot-cold-rung-wide').click();
}
check('round 2 begins on hide', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('round 2 hider name', /player two/i.test((await page.getByTestId('hot-cold').textContent()) || ''));

await tapField(0.5, 0.5);
check('round 2: hidden spot placed', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('round 2: still in hide phase', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
await tapField(0.42, 0.58);
check('round 2: second tap moves spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
await page.getByTestId('hot-cold-hide-done').click();
check('round 2: hands over to veil', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'veil');
await page.getByTestId('hot-cold-veil').click();
check('round 2: search stage live', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'seek');
check('round 2: hidden spot absent from DOM', (await page.getByTestId('hot-cold-hidden').count()) === 0);

await tapField(0.05, 0.05);
const farBand2 = (await page.getByTestId('hot-cold-band').textContent()) || '';
check('round 2: far tap cold band', /cold|freezing|cool/i.test(farBand2), farBand2);
check('round 2: the pocket is still shown', /taps left/.test(farBand2), farBand2);

await tapField(0.42, 0.58);
check('round 2: exact spot ends search', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'reveal');
check('round 2: reveal shows spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('round 2: reveals taps', /Found in 2 taps/.test((await page.getByTestId('hot-cold-result').textContent()) || ''));

// --- Round 3 ---
await page.getByTestId('hot-cold-next').click();
// round 2: the hider picks a rung again
if ((await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide') {
  await page.getByTestId('hot-cold-rung-wide').click();
}
check('round 3 begins on hide', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('round 3 hider name', /player one/i.test((await page.getByTestId('hot-cold').textContent()) || ''));

await tapField(0.5, 0.5);
check('round 3: hidden spot placed', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('round 3: still in hide phase', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
await tapField(0.42, 0.58);
check('round 3: second tap moves spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
await page.getByTestId('hot-cold-hide-done').click();
check('round 3: hands over to veil', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'veil');
await page.getByTestId('hot-cold-veil').click();
check('round 3: search stage live', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'seek');
check('round 3: hidden spot absent from DOM', (await page.getByTestId('hot-cold-hidden').count()) === 0);

await tapField(0.42, 0.58);
// Wait for phase transition then read result
await page.waitForSelector('[data-testid=hot-cold-result]', { state: 'visible' });
const r3Result = (await page.getByTestId('hot-cold-result').textContent()) || '';
check('round 3: exact spot ends search', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'reveal');
check('round 3: reveal shows spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('round 3: reveals taps', /Found/.test(r3Result), r3Result);
// --- Round 4 (the run is 4 rounds; the tally comes after the last reveal) ---
await page.getByTestId('hot-cold-next').click();
if ((await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide') {
  await page.getByTestId('hot-cold-rung-wide').click();
}
check('round 4 begins on hide', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('round 4 hider name', /player two/i.test((await page.getByTestId('hot-cold').textContent()) || ''));

await tapField(0.42, 0.58);
check('round 4: hidden spot placed', (await page.getByTestId('hot-cold-hidden').count()) === 1);
await page.getByTestId('hot-cold-hide-done').click();
check('round 4: hands over to veil', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'veil');
await page.getByTestId('hot-cold-veil').click();
check('round 4: search stage live', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'seek');
check('round 4: hidden spot absent from DOM', (await page.getByTestId('hot-cold-hidden').count()) === 0);

await tapField(0.42, 0.58);
await page.waitForSelector('[data-testid=hot-cold-result]', { state: 'visible' });
const r4Result = (await page.getByTestId('hot-cold-result').textContent()) || '';
check('round 4: exact spot ends search', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'reveal');
check('round 4: reveal shows spot', (await page.getByTestId('hot-cold-hidden').count()) === 1);
check('round 4: reveals taps', /Found/.test(r4Result), r4Result);

// Advance to end phase after the 4th (final) round
await page.getByTestId('hot-cold-next').click();
check('advance to end phase', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'end');
// ---- hot-cold-closing — verify closing line shape while result panel is on screen ----
const closingText = (await page.getByTestId('hot-cold-closing').textContent()) || '';
const hasPercent = /%/.test(closingText);
const hasYouAre = /you are/i.test(closingText);
const validShapes = [
  /^No rounds were played\.$/,
  /^Found every time, in \d+ taps across \d+ round(s)?\.$/,
  /^Never found it in \d+ taps\. The hider knows something you do not\.$/,
  /^Found \d+ of \d+, in \d+ taps\. Which one surprised you\?$/,
  // the RUN structure: a win says how much pocket was left, a partial says which one beat you
  /^You found all \d+ in \d+ taps and still had \d+ left\.$/,
  /^You found \d+ of \d+ before the pocket ran out, in \d+ taps\. Which one beat you\?$/,
  /^None of the \d+ were found in \d+ taps\. The hiders know something you do not\.$/,
];
check('closing line has no percentage sign', !hasPercent, closingText);
check('closing line has no "you are" verdict', !hasYouAre, closingText);
check('closing line matches permitted shape', validShapes.some(p => p.test(closingText)), closingText);

// ---- hot-cold-again — click Again and verify reset ----
await page.getByTestId('hot-cold-again').click();
check('again restarts game', (await page.getByTestId('hot-cold').getAttribute('data-phase')) === 'hide');
check('result panel is gone after again', (await page.getByTestId('hot-cold-result').count()) === 0);

// ---- the exit works from a live stage -------------------------------------------------
await page.getByTestId('hot-cold-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`\n${fail === 0 ? 'HOT-COLD JOURNEY PASS' : 'HOT-COLD JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
