/**
 * The record — counted, never scored.
 *
 * What this proves, in the order the product claims it:
 *   1. the screen opens from setup and shows the counters that were actually stored,
 *   2. a night's counters reach the screen (not a placeholder),
 *   3. the BOOK renders entries when it has them,
 *   4. a note can be added and survives a reload (amend is persisted),
 *   5. there is NO score, no percentage and no cross-couple comparison anywhere on the screen.
 *
 * (5) is the rail. If a future change adds a compatibility index here, this journey fails.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

await page.goto(BASE, { waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot/reload (sweep)

// ---- seed a real record: counters from two sessions, one kept entry ----
await page.evaluate(() => {
  localStorage.setItem('ember.counters', JSON.stringify({
    nightsStarted: 2, nightsCompleted: 1, nightsAbandoned: 1, lastCardReached: 4, returningSessions: 1,
  }));
  localStorage.setItem('ember.book', JSON.stringify([
    { at: 1700000000000, kind: 'night', title: 'A night of cards', counts: { cards: 4 } },
    { at: 1700000100000, kind: 'game', title: 'Cascade', counts: { splits: 3 } },
  ]));
});
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await stepThroughSplash(page); // splash-first: seeded storage has no completed night

await (await dockOpen(page, 'record-open')).click();
await page.getByTestId('record').waitFor({ timeout: 8000 });
check('the record opens from setup', (await page.getByTestId('record').count()) === 1);

// ---- 2. counters are the stored ones, not placeholders ----
check('nights started are shown', (await page.getByTestId('record-nights').textContent())?.includes('2'), await page.getByTestId('record-nights').textContent());
check('returning sessions are shown', (await page.getByTestId('record-returning').textContent())?.includes('1'), await page.getByTestId('record-returning').textContent());
check('furthest card is shown', (await page.getByTestId('record-last-card').textContent())?.includes('4'), await page.getByTestId('record-last-card').textContent());

// ---- 3. the book renders what was kept ----
const bookText = (await page.getByTestId('record-book').textContent()) || '';
check('kept entries render', /A night of cards/.test(bookText) && /Cascade/.test(bookText), bookText.slice(0, 80));
check('kept count matches the entries', (await page.getByTestId('record-entries').textContent())?.includes('2'), await page.getByTestId('record-entries').textContent());

// ---- 4. a note is added and survives a reload ----
// next-50 A4: the save control says what it does ('Save note'), not the page verb ('Keep it')
check('note save button is named Save note', (await page.getByRole('button', { name: 'Save note' }).count()) >= 1);
check('note save button text is Save note', ((await page.getByTestId('record-note-save').textContent()) || '').trim() === 'Save note', (await page.getByTestId('record-note-save').textContent()) || '');
await page.getByTestId('record-note').fill('we have changed on money');
await page.getByTestId('record-note-save').click();
await page.waitForTimeout(300);
check('the note is acknowledged', /Noted/.test((await page.getByTestId('record').textContent()) || ''));
await page.reload({ waitUntil: 'networkidle' });
await stepThroughSplash(page); // splash-first boot/reload (sweep)
await page.waitForTimeout(300);
await (await dockOpen(page, 'record-open')).click();
await page.getByTestId('record').waitFor({ timeout: 8000 });
check('the note survived a reload', /we have changed on money/.test((await page.getByTestId('record-book').textContent()) || ''));

// ---- 5. THE RAIL: no score, no percentage, no comparison ----
const all = (await page.getByTestId('record').textContent()) || '';
check('no percentage anywhere', !/\d\s*%/.test(all), (all.match(/\d\s*%/) || [])[0]);
check('no score or compatibility language', !/(score|compatib|match percentage|out of \d+)/i.test(all), (all.match(/(score|compatib)/i) || [])[0]);
check('no comparison to other couples', !/(other couples|average couple|better than)/i.test(all));
check('zero console/page errors', errors.length === 0, errors[0] || '');

await b.close();
console.log(`\n${fail === 0 ? 'RECORD JOURNEY PASS' : `RECORD JOURNEY FAIL (${fail})`} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
