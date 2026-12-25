/**
 * Book writers + the record reader, end to end.
 *
 * The record screen reads localStorage['ember.book']; for one commit it read an empty table because
 * nothing wrote to it. This journey closes the loop: play a night, end it, then open the record and
 * find the night there.
 *
 * It also encodes the two traps that cost real time while proving it:
 *   - the dock's END arms on the first tap and confirms on the second (`end-confirm-yes`);
 *   - names go to `name-a`/`name-b` by testid, because `fill('input', …)` twice writes the same field
 *     and leaves Start disabled.
 *
 * Audit 2026-12-22 #3 (night-end): END lands on the warm landing; its "End the night warm" finishes
 * the night at Celebration, and THAT is where the single record-book entry is written, where the
 * saved night is cleared (no resurrection) and where the night is counted as completed.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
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
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
await stepThroughSplash(page); // splash-first boot: cleared storage lands on the splash
await page.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});

await page.getByTestId('name-a').fill('Fred');
await page.getByTestId('name-b').fill('Christen');
await page.getByTestId('adult-consent').check().catch(() => {});
await page.getByTestId('start').click({ timeout: 8000 });
await stepThroughSplash(page);
await page.waitForSelector('[data-testid="card"]', { timeout: 15000 });

const beforeEnd = await page.evaluate(() => localStorage.getItem('ember.book'));
check('no night entry while the night is still running', beforeEnd === null, beforeEnd);

// end the night: arm, then confirm
await page.getByTestId('dock-more').click();
await page.locator('.icon-btn.end').first().click({ timeout: 20000 });
await page.getByTestId('end-confirm-yes').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
await page.getByTestId('end-confirm-yes').click({ timeout: 20000 });
// Audit 2026-12-22 #3: END lands on the warm landing; "End the night warm" finishes the night
// at Celebration — the single book entry, the cleared saved night and the completed count all
// happen there. (With no warm-landing card, END goes straight to Celebration and there is no
// finish button to click.)
await page.waitForFunction(
  () => !!document.querySelector('[data-testid="finish"], [data-testid="celebration"]'),
  null,
  { timeout: 15000, polling: 50 },
);
const finishBtn = page.getByTestId('finish');
if (await finishBtn.count()) await finishBtn.first().click({ timeout: 5000 });
await page.getByTestId('celebration').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
// The end-of-night save is async: under load the read below ran before the clear/counter
// happened (it failed in the full run and passed alone). Wait for the expected state.
await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('ember.book') || '[]').length >= 1; } catch { return false; } }, null, { timeout: 10000 }).catch(() => {});
await page.waitForFunction(() => localStorage.getItem('ember.night') === null, null, { timeout: 20000 }).catch(() => {});
await page.waitForFunction(() => (JSON.parse(localStorage.getItem('ember.counters') || '{}').nightsCompleted ?? 0) >= 1, null, { timeout: 20000 }).catch(() => {});
const afterEnd = await page.evaluate(() => ({
  night: localStorage.getItem('ember.night'),
  completed: JSON.parse(localStorage.getItem('ember.counters') || '{}').nightsCompleted ?? 0,
}));
check('ending the night clears the saved night (no resurrection)', afterEnd.night === null, afterEnd.night);
check('ending the night records a completed night', afterEnd.completed >= 1, afterEnd.completed);

const raw = await page.evaluate(() => localStorage.getItem('ember.book'));
const book = raw ? JSON.parse(raw) : [];
check('ending the night writes exactly one book entry', book.length === 1, raw);
check('the entry is a night with a card count', book[0]?.kind === 'night' && (book[0]?.counts?.cards ?? 0) >= 1, book[0]);

// and the record screen shows it
// Celebration is on screen now; a reload boots to setup (the night is cleared), which is
// where the record link lives.
await page.reload({ waitUntil: 'networkidle' });
await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
await stepThroughSplash(page); // reload before the night is booked lands on splash-first
await (await dockOpen(page, 'record-open')).waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
await (await dockOpen(page, 'record-open')).click({ timeout: 8000 });
await page.getByTestId('record').waitFor({ timeout: 8000 });
const kept = (await page.getByTestId('record-book').textContent()) || '';
check('the record shows the night that was just kept', /A night of cards/.test(kept), kept.slice(0, 80));
check('the kept count is at least one', (await page.getByTestId('record-entries').textContent())?.includes('1'), await page.getByTestId('record-entries').textContent());
check('zero console/page errors', errors.length === 0, errors[0] || '');

await b.close();
console.log(`\n${fail === 0 ? 'BOOK WRITERS JOURNEY PASS' : `BOOK WRITERS JOURNEY FAIL (${fail})`} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
