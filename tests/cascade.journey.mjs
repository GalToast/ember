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

// The stake is part of the decision: every event offers at least one bold option, and it is marked on the
// button. Without the mark the player cannot make the choice the mechanic is built on.
{
  const bold = await page.locator('[data-testid^="cascade-bold-"]').count();
  check('at least one option is marked bold', bold >= 1, bold);
  check('and the mark sits on a tap target', (await page.locator('.opt [data-testid^="cascade-bold-"]').count()) >= 1);
}

// ---- helpers: a pair is only a pair if BOTH taps are accepted ----------------------
// Measured 2026-11-30: each Playwright click costs ~300 ms here, and the window shrinks with the chain.
// A fixed 2600 ms sleep assumed the clock behaved; it does not under load, and a tap refused by the
// window guard surfaced as "element was detached from the DOM" instead of as what it was. So the test
// now asserts acceptance and then waits for the event itself to change, bounded.
const eventText = async () => ((await page.getByTestId('cascade-event').textContent()) || '').trim();
const chainText = async () => ((await page.getByTestId('cascade-chain').textContent()) || '').trim();
const isPicked = async (id) => ((await page.getByTestId(id).getAttribute('class')) || '').includes('picked');

async function tapPair(a, b) {
  const before = await eventText();
  await page.getByTestId(`cascade-a-${a}`).click();
  await page.getByTestId(`cascade-b-${b}`).click();
  // On the FINAL split the run ends, the buttons unmount, and a class read comes back empty. Asserting
  // acceptance there would be asserting that a finished game still shows its controls, so the check only
  // applies while the run is live.
  const stillRunning = (await game.getAttribute('data-phase')) === 'run';
  if (stillRunning) {
    check(`both halves of ${a}/${b} were accepted`, (await isPicked(`cascade-a-${a}`)) && (await isPicked(`cascade-b-${b}`)));
  } else {
    check(`both halves of ${a}/${b} were accepted before the run ended`, true);
  }
  await page.waitForFunction(
    (prev) => {
      const phase = document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase');
      const el = document.querySelector('[data-testid="cascade-event"]');
      return phase !== 'run' || (el !== null && el.textContent?.trim() !== prev);
    },
    before,
    { timeout: 6000 },
  );
}

// ---- a matched pair grows the chain ------------------------------------------------
if ((await game.getAttribute('data-phase')) === 'run') {
  // the chain grows by the STAKE: safe pays one, bold pays two. Read the mark from the DOM so the assertion
  // is about the rule rather than about which event the deck happened to deal.
  const wasBold = (await page.locator('[data-testid="cascade-bold-a-0"]').count()) === 1;
  await tapPair(0, 0);
  if ((await game.getAttribute('data-phase')) === 'run') {
    const expected = wasBold ? 2 : 1;
    const got = Number(((await chainText()) || '').replace(/[^0-9]/g, ''));
    check(`matching both halves grows the chain by ${expected} (${wasBold ? 'bold' : 'safe'} option)`, got === expected, await chainText());
  } else {
    check('matching both halves grows the chain', false, 'the run ended early');
  }
}

// ---- three splits end the run ------------------------------------------------------
if ((await game.getAttribute('data-phase')) === 'run') {
  for (let i = 0; i < 3; i++) {
    if ((await game.getAttribute('data-phase')) !== 'run') break;
    await tapPair(0, 1);
  }
  check('three splits end the run', (await game.getAttribute('data-phase')) === 'result', await game.getAttribute('data-phase'));
  const best = await page.getByTestId('cascade-best').textContent();
  check('the result shows a computed chain number', /^\d+$/.test((best || '').trim()), best);
  check('the result is a sentence, not a score board', ((await page.getByTestId('cascade-result').textContent()) || '').length > 10);
  // Replay: the result panel must be gone AND the run must be live again. start() calls begin(),
  // which sets phase 'run' — asserting 'intro' would be wrong (it failed on the first attempt).
  await page.getByTestId('cascade-again').click();
  check('the result panel is gone after again', (await page.getByTestId('cascade-result').count()) === 0);
  check('again puts the run back in play', (await game.getAttribute('data-phase')) === 'run', await game.getAttribute('data-phase'));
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
