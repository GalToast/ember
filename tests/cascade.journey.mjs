/**
 * Cascade — played, not inspected. Opens the games hub, starts the real game, taps the two
 * halves like two people would, and asserts the run reaches a computed result.
 *
 * The arithmetic lives in tests/cascade.test.mjs; this suite proves the surface is actually
 * playable: the halves are separate targets, a split costs a thread, and the result screen shows
 * a number the game computed.
 */
import { chromium } from 'playwright';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => console.log(`  pageerror: ${e.message}`));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok   ${name}`);
  } else {
    fail++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await page.getByTestId('games-open').click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });

const tile = page.getByTestId('games-game-cascade');
check('the hub lists Cascade as a real entry', (await tile.count()) === 1);

await tile.click();
const game = page.getByTestId('cascade');
await game.waitFor({ timeout: 15000 });
check('Cascade opens on its intro stage', (await game.getAttribute('data-phase')) === 'intro');

await page.getByTestId('cascade-begin').click();
await page.waitForTimeout(300);
check('Begin starts the run', (await game.getAttribute('data-phase')) === 'run');

const chainBefore = await page.getByTestId('cascade-chain').textContent();
check('the chain meter is on screen', /chain\s*0/.test(chainBefore || ''), chainBefore);
check('the event is on screen', ((await page.getByTestId('cascade-event').textContent()) || '').length > 5);

// ---- a matched pair grows the chain ------------------------------------------------
await page.getByTestId('cascade-a-0').click();
await page.getByTestId('cascade-b-0').click();
await page.waitForTimeout(2600); // longer than the first window (2150ms)
const chainAfter = await page.getByTestId('cascade-chain').textContent();
if ((await game.getAttribute('data-phase')) === 'run') {
  check('matching both halves grows the chain', /chain\s*1/.test(chainAfter || ''), chainAfter);
} else {
  check('matching both halves grows the chain', false, 'the run ended early');
}

// ---- three splits end the run ------------------------------------------------------
if ((await game.getAttribute('data-phase')) === 'run') {
  for (let i = 0; i < 3; i++) {
    if ((await game.getAttribute('data-phase')) !== 'run') break;
    await page.getByTestId('cascade-a-0').click();
    await page.getByTestId('cascade-b-1').click();
    await page.waitForTimeout(2600);
  }
  check('three splits end the run', (await game.getAttribute('data-phase')) === 'result');
  const best = await page.getByTestId('cascade-best').textContent();
  check('the result shows a computed chain number', /^\d+$/.test((best || '').trim()), best);
  check('the result is a sentence, not a score board', ((await page.getByTestId('cascade-result').textContent()) || '').length > 10);
} else {
  check('three splits end the run', false, 'run already over');
}

// ---- exit from the RESULT screen ---------------------------------------------------
await page.getByTestId('cascade-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit from the result screen returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

// ---- exit MID-RUN, not only from the result screen ---------------------------------
// A game that can only be left at the end is a game you cannot stop, which is the one thing a couples
// product may never ship. Re-open, start, and leave while the clock is running.
await page.getByTestId('games-game-cascade').click();
await page.getByTestId('cascade').waitFor({ timeout: 15000 });
await page.getByTestId('cascade-begin').click();
await page.waitForTimeout(250);
check('a run can be left while it is live', (await page.getByTestId('cascade').getAttribute('data-phase')) === 'run');
await page.getByTestId('cascade-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('leaving mid-run returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

// ---- the record persisted (fragments -> anchors) -----------------------------------
const record = await page.evaluate(() => localStorage.getItem('ember:cascade:record'));
check('the run wrote a fragment record', !!record && record.length > 2, record);
check('the record holds category keys', !!record && /[a-z]+:\d/.test(record), record);

await b.close();
console.log(`
${fail === 0 ? 'CASCADE JOURNEY PASS' : 'CASCADE JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
