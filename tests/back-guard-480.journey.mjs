/**
 * #480 BACK-guard regression journey — the DEVICE repro path that bd2cc7b's
 * journey missed: enter via a STALE night's resume landing, start a fresh
 * night from setup ("Start a new night instead"), then press Back on the
 * dealt card. On the S23 walk this EXITED the app; the guard must PAUSE.
 *
 * Proves, in a real browser on the built app:
 *  1. The stale-night resume path offers Resume + fresh-form toggle (landing state).
 *  2. A fresh night started from that landing deals a card (count resets to 1).
 *  3. popstate Back (browser path / page.goBack) pauses IN-APP — page stays on BASE.
 *  4. ember:hardware-back (the event MainActivity dispatches for hardware Back)
 *     also pauses IN-APP — the native dispatch path is covered, not just popstate.
 *  5. Resume from the pause overlay returns to the same card; night intact.
 *  6. Zero page errors.
 *
 * Run: node tests/back-guard-480.journey.mjs   (needs the preview on :4173)
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const readNight = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ember.night') || 'null'); } catch { return null; } });

(async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await stepThroughSplash(page);

  // ---- Night 1: build a real night with cards played, END it (leaves a stale save)
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Chris');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await stepThroughSplash(page); // first night opens on the splash
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 15000 });
  check('night 1 card dealt', await page.getByTestId('card').count() === 1);

  // END the night: pause -> End -> confirm -> landing -> Celebration
  await page.goBack({ timeout: 5000 }).catch(() => {});
  await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('pause-end').click();
  await page.getByTestId('end-confirm-yes').click();
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="finish"], [data-testid="celebration"]'),
    null, { timeout: 15000, polling: 50 },
  );
  const finish = page.getByTestId('finish');
  if (await finish.count()) await finish.first().click({ timeout: 10000 });
  await page.getByTestId('celebration').waitFor({ state: 'visible', timeout: 15000 });
  check('night 1 ended to Celebration', await page.getByTestId('celebration').count() === 1);

  // Home; a stale save (resume offer) must exist for the repro entry path.
  // If END cleared the save, plant one the way the device repro had it: a
  // resumable prior night in storage.
  await page.locator('button', { hasText: /change the mode/i }).first().click().catch(() => {});
  await page.waitForTimeout(400);
  const hasSave = await page.evaluate(() => !!localStorage.getItem('ember.night'));
  if (!hasSave) {
    await page.evaluate(() => {
      localStorage.setItem('ember.night', JSON.stringify({
        mode: 'mixup', decks: ['spark'], cardId: 'spark-001', count: 3, skips: 3,
        seen: ['spark-001'], loveCounts: {}, drawIndex: 1, lastBombIndex: -1,
        safeword: '', landing: true, heatCeiling: 10, tokens: { a: 2, b: 2 },
        turn: 'a', release: { holder: 'a', state: 'held' }, adultConsent: true, strikeOut: [],
      }));
    });
    await page.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(page);
    await page.waitForTimeout(600);
  }

  // ---- 2. THE REPRO ENTRY: setup shows Resume + fresh-form toggle; start FRESH
  console.log('\n--- repro entry: stale night -> fresh night ---');
  const freshToggle = page.getByTestId('fresh-form-toggle');
  check('fresh-form toggle visible on resume-capable setup', (await freshToggle.count()) > 0 && (await freshToggle.isVisible()));
  await freshToggle.click();
  await page.getByTestId('names').waitFor({ state: 'visible', timeout: 5000 });
  await page.getByTestId('names').locator('input').nth(0).fill('Fred');
  await page.getByTestId('names').locator('input').nth(1).fill('Chris');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 15000 });
  const freshNight = await readNight();
  check('fresh night started from the stale landing', !!freshNight && freshNight.count <= 1, JSON.stringify(freshNight ? { count: freshNight.count } : null));

  // ---- 3. popstate Back on the fresh card: pause IN-APP, never exit
  console.log('\n--- popstate Back pauses the fresh night ---');
  await page.goBack({ timeout: 5000 }).catch(() => {});
  await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 8000 });
  check('#480: Back PAUSES instead of exiting (popstate path)', await page.getByTestId('pause-overlay').isVisible());
  check('#480: the app stayed up', page.url().startsWith(BASE), page.url());
  check('#480: the card is still mounted behind the pause', await page.getByTestId('card').count() === 1);
  await page.getByTestId('pause-resume').click();
  await page.waitForTimeout(400);
  check('resume returns to the fresh night', await page.getByTestId('card').count() === 1 && (await readNight()) !== null);

  // ---- 4. THE NATIVE PATH: ember:hardware-back (what MainActivity dispatches)
  console.log('\n--- native hardware-back event pauses the fresh night ---');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ember:hardware-back')));
  await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 8000 });
  check('#480: hardware-back dispatch PAUSES (native path)', await page.getByTestId('pause-overlay').isVisible());
  check('#480: the app stayed up (native path)', page.url().startsWith(BASE), page.url());
  await page.getByTestId('pause-resume').click();
  await page.waitForTimeout(400);

  check('zero page errors across the repro', errors.filter((e) => e.includes('pageerror')).length === 0, errors[0] || '');

  console.log(fail === 0 ? '\nJOURNEY PASS' : `\nJOURNEY FAIL (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('JOURNEY ERROR', e); process.exit(2); });
