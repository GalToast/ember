/**
 * A Life — played to the record, not inspected.
 *
 * Proves the surface carries the mechanics: the two objective veils (no objective visible at the same time),
 * private sequential chapter picks (one hand at a time, pass veil between, revealed together), the paired
 * debrief per chapter, the hidden ledger (no resource numbers on screen), the forced chapter when a
 * resource runs out, and the record with its exposures and the objectives revealed. The rules themselves live in
 * tests/life.test.mjs.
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
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot

// SEED THE CARRY. This journey used to pass only because earlier runs had left enough splits in localStorage
// for a category to reach the carry threshold; on a clean profile the line never appeared. A test that depends
// on the previous run's storage is not testing this run.
await page.evaluate(() => localStorage.setItem('ember:life:carry', JSON.stringify({ money: 2 })));
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub lists A Life', (await page.getByTestId('games-game-life').count()) === 1);

// D3: the hub presents two tiers, and the real games come first. Before this, a 20-minute game and a 45-second
// staring contest sat in the same list with nothing to tell them apart.
{
  const order = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[data-testid^="games-game-"]')].map((el) => el.getAttribute('data-testid').replace('games-game-', ''));
    const headings = [...document.querySelectorAll('.hub h3')].map((h) => (h.textContent || '').trim());
    return { ids, headings };
  });
  check('the hub has a Games tier', order.headings.includes('Games'), order.headings);
  // r29: the list was frozen before The Read, Stack and Compliment Rally shipped; the roster order
  // is still checked (every real game before the prompt games) — only the fixture grew.
  const realIds = ['life', 'the-read', 'blind-draw', 'signal', 'cascade', 'trade', 'hot-cold', 'stack', 'compliment-rally'];
  const firstPrompt = order.ids.findIndex((id) => !realIds.includes(id));
  const lastReal = Math.max(...realIds.map((id) => order.ids.indexOf(id)));
  check('every real game is listed', realIds.every((id) => order.ids.includes(id)), order.ids);
  check('the real games come before the prompts', firstPrompt === -1 || lastReal < firstPrompt, JSON.stringify({ lastReal, firstPrompt, ids: order.ids }));
}
await page.getByTestId('games-game-life').click();
await page.getByTestId('life').waitFor({ timeout: 15000 });

// ---- the veil: one objective at a time, never both ---------------------------------
const objA = ((await page.getByTestId('life-obj-a').textContent()) || '').trim();
check('player one is shown their objective first', objA.length > 10, objA);
check('player two has no objective on screen yet', (await page.getByTestId('life-obj-b').count()) === 0);
await page.getByTestId('life-pass-to-b').click();
const objB = ((await page.getByTestId('life-obj-b').textContent()) || '').trim();
check('player two then sees their own', objB.length > 10, objB);
check('the two objectives differ (deliberate tension)', objA !== objB, `${objA} vs ${objB}`);
check('player one\'s objective is gone from the DOM', (await page.getByTestId('life-obj-a').count()) === 0);

await page.getByTestId('life-begin').click();
await page.waitForFunction(() => { const el = document.querySelector('[data-testid="life"]'); return el && el.getAttribute('data-phase') === 'decide'; }, null, { timeout: 8000 }).catch(() => {});
check('the life begins on a chapter', (await page.getByTestId('life').getAttribute('data-phase')) === 'decide');

// ---- play it out: both partners choose, close, advance ------------------------------
let chapters = 0;
let sawForced = false;
let sawOutcome = false;
for (let i = 0; i < 30; i++) {
  const phase = await page.getByTestId('life').getAttribute('data-phase');
  if (phase === 'end') break;
  if (phase === 'decide') {
    if ((await page.getByTestId('life-forced').count()) > 0) sawForced = true;
    // agree on the first option most of the time, split on family to produce an exposure.
    // Picks are private and sequential: exactly one hand is on screen, a veil passes the
    // phone between them, and both picks appear together only once both are locked in.
    const ev = ((await page.getByTestId('life-event').textContent()) || '').toLowerCase();
    const split = /family|parent|sunday|kids/.test(ev);
    const pickFor = (who) => (who === 'b' && split ? 1 : 0);
    for (let turn = 0; turn < 2; turn++) {
      const hands = await page.locator('[data-testid^="life-hand-"]').count();
      check('exactly one private hand is on screen', hands === 1, hands);
      const who = (await page.getByTestId('life-hand-a').count()) === 1 ? 'a' : 'b';
      check('no pick is shown before it is made', (await page.locator('.opt.picked').count()) === 0);
      await page.getByTestId(`life-${who}-${pickFor(who)}`).click();
      if (turn === 0) {
        await page.getByTestId('life-choice-veil').waitFor({ timeout: 5000 });
        check('the first pick hides behind the pass veil', (await page.locator('[data-testid^="life-hand-"]').count()) === 0
          && (await page.getByTestId('life-event').count()) === 0);
        await page.getByTestId('life-pass-choice').click();
      }
    }
    check('both picks are revealed together', (await page.getByTestId('life-both-in').count()) === 1
      && (await page.locator('.opt.picked').count()) === 2);
    await page.getByTestId('life-close-chapter').click();
    chapters++;
    await page.waitForFunction(() => { const el = document.querySelector('[data-testid="life"]'); return el && el.getAttribute('data-phase') === 'chapter'; }, null, { timeout: 5000 }).catch(() => {});
  } else if (phase === 'chapter') {
    sawOutcome = true;
    check('the chapter hides the shared numbers', (await page.locator('[data-testid^="life-res-"]').count()) === 0);
    const outcomeText = ((await page.getByTestId('life-outcome').textContent()) || '').trim();
    check('the chapter still says what happened', /chose|split|said anything/i.test(outcomeText), outcomeText);
    await page.getByTestId('life-next').click();
    await page.waitForFunction(() => { const el = document.querySelector('[data-testid="life"]'); return el && el.getAttribute('data-phase') !== 'chapter'; }, null, { timeout: 5000 }).catch(() => {});
  } else {
    break;
  }
}
check('chapters were played', chapters >= 3, chapters);
check('each chapter produced a debrief', sawOutcome);

// ---- the record ---------------------------------------------------------------------
const endPhase = await page.getByTestId('life').getAttribute('data-phase');
check('the life reaches its record', endPhase === 'end', endPhase);
if (endPhase === 'end') {
  check('the record names the years', /\d{2}–\d{2}/.test(((await page.getByTestId('life-years').textContent()) || '').trim()));
  check('the record carries an epilogue', ((await page.getByTestId('life-epilogue').textContent()) || '').length > 20);
  const recordText = ((await page.getByTestId('life-record').textContent()) || '').trim();
  check('the record hides the resource numbers', (await page.locator('[data-testid^="life-res-"]').count()) === 0 && !/\b(friction|closeness|energy|money)\s+\d/i.test(recordText) && !/\bof 10\b/.test(recordText), recordText.slice(0, 160));
  const exposures = await page.getByTestId('life-exposure').count();
  check('the record carries at least one computed exposure', exposures >= 1, exposures);
  const objectives = await page.getByTestId('life-objective').count();
  check('both secret objectives are revealed at the end', objectives === 2, objectives);
  check('the record asks one question', ((await page.getByTestId('life-question').textContent()) || '').trim().endsWith('?'));
  const bookRaw = await page.evaluate(() => localStorage.getItem('ember.book'));
  let book = [];
  try { book = bookRaw ? JSON.parse(bookRaw) : []; } catch { book = []; }
  const lifeEntry = Array.isArray(book) ? book.find((e) => e && e.kind === 'life') : null;
  check('the finished life lands in the book', !!lifeEntry, bookRaw);
  check('the book entry is titled A Life', lifeEntry?.title === 'A Life', JSON.stringify(lifeEntry));
  check('the book entry carries chapter counts', !!lifeEntry && Number(lifeEntry?.counts?.chapters) > 0, JSON.stringify(lifeEntry?.counts));
  await page.getByTestId('life-again').click();
  await page.getByTestId('life-obj-a').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  check('another life returns to the veils', (await page.getByTestId('life-obj-a').count()) === 1);
}

// ---- between lives: the carry is a COUNTS table, shown and clearable (D1) -------------
{
  const stored = await page.evaluate(() => localStorage.getItem('ember:life:carry'));
  check('a finished life writes a carry table', !!stored, stored);
  check('the table holds category counts, no choices', !!stored && /^\{[^}]*"[a-z]+":\d+/.test(stored), stored);
  check('the seeded carry is still there and counted', !!stored && Number(JSON.parse(stored).money) >= 2, stored);
    // we are already on the veils (the leg above tapped Another life), so the carry line must be visible HERE
  const showedCarry = (await page.getByTestId('life-carry').count()) === 1;
  check('a new life says what it carried over', showedCarry);
  if (showedCarry) {
    check('and offers one-tap forget', (await page.getByTestId('life-carry-clear').count()) === 1);
    await page.getByTestId('life-carry-clear').click();
    await page.waitForFunction(() => localStorage.getItem('ember:life:carry') === null, null, { timeout: 5000 }).catch(() => {});
    check('forgetting wipes the table', (await page.evaluate(() => localStorage.getItem('ember:life:carry'))) === null);
    check('and the line disappears', (await page.getByTestId('life-carry').count()) === 0);
  }
}

// ---- exit from the record screen -----------------------------------------------------
await page.getByTestId('life-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('the exit from the record returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

// ---- and from the veil, before a single chapter is played ----------------------------
await page.getByTestId('games-game-life').click();
await page.getByTestId('life').waitFor({ timeout: 15000 });
check('the veil offers an exit', (await page.getByTestId('life-exit').count()) === 1);
// The device capture caught this: the veil showed "24 YEARS" before the life had begun.
check('the veil does not claim an age the life has not reached', /the deal/i.test((await page.getByTestId('life-age').textContent()) || ''), (await page.getByTestId('life-age').textContent()));
await page.getByTestId('life-exit').click();
await page.getByTestId('games-hub').waitFor({ timeout: 10000 });
check('leaving from the veil returns to the hub', (await page.getByTestId('games-hub').count()) === 1);

await b.close();
console.log(`
${fail === 0 ? 'LIFE JOURNEY PASS' : 'LIFE JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
