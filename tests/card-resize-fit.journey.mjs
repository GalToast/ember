/**
 * Regression journey: card-fit must recompute on viewport resize (Fred 1804).
 * Run: BASE=http://127.0.0.1:4189 node tests/card-resize-fit.journey.mjs
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('../node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
const check = (name, cond, detail) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
};

const measure = () => {
  const card = document.querySelector('[data-testid="card"]');
  const ts = document.querySelector('.textscroll'), sp = document.querySelector('.speak');
  return {
    fit: card ? parseFloat(card.style.getPropertyValue('--fit') || '1') : null,
    textGap: ts ? ts.scrollHeight - ts.clientHeight : null,
    speakGap: sp ? sp.scrollHeight - sp.clientHeight : null,
  };
};

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
const page = await ctx.newPage();
await page.goto(BASE, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await page.evaluate(() => {
  localStorage.setItem('ember.v1', JSON.stringify({ names: { a: 'Fred', b: 'Christen' }, nights: [{ date: '2026-11-25', cards: 1, mode: 'mixup' }], retired: [] }));
  localStorage.setItem('ember.night', JSON.stringify({ mode: 'mixup', decks: ['slowburn'], cardId: 'slowburn-006', count: 1, skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -1, safeword: '', landing: false, heatCeiling: 6, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' } }));
});
await page.reload({ waitUntil: 'networkidle' });
await stepThroughSplash(page);
const resume = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
if (await resume.count()) await resume.click();
// Resuming an adult-deck night asks for the 18+ confirmation first (resumeConsentPending):
// tick the consent chip and press Start when the resume tap alone did not open the card.
await page.waitForTimeout(200);
if ((await page.locator('[data-testid="card"]').count()) === 0 && (await page.getByTestId('adult-consent').count()) > 0) {
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
}
await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
// Let webfonts settle before the baseline read: the fit floor is measured against real Fraunces metrics.
await page.evaluate(() => document.fonts?.ready).catch(() => {});
await page.waitForTimeout(350);
const before = await page.evaluate(measure);
// Card 10/10 pass: at ≤700px-tall portrait the sheet fills the whole card (art band hidden), so
// 320x568 is no longer a starved card and the fit can legitimately RISE there. To test the Fred
// 1804 regression deterministically — "card-fit must recompute on viewport resize" — plant a
// stale --fit, then resize and require the loop to replace it with a freshly measured value.
const staleFit = () => page.evaluate(() => document.querySelector('[data-testid="card"]')?.style.setProperty('--fit', '0.68'));
await staleFit();
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(300);
const after = await page.evaluate(measure);
check('fit recomputes on shrink to 320x568 (stale --fit replaced)', after.fit !== 0.68 && after.fit <= 1 && after.fit >= 0.5, `before=${before.fit} after=${after.fit}`);
check('prompt never clips after resize', after.textGap <= 4, `textGap=${after.textGap}`);
check('speak overflow bounded after resize fit (<205 unfitted)', after.speakGap < 205, `before=${before.speakGap} after=${after.speakGap}`);
check('speak fade tracks residual overflow', (await page.locator('.speak.more').count() > 0) === (after.speakGap > 4), `speakGap=${after.speakGap}`);
await staleFit();
await page.setViewportSize({ width: 360, height: 780 });
await page.waitForTimeout(300);
const back = await page.evaluate(measure);
check('fit recomputes on resize back to 360x780 (stale --fit replaced)', back.fit !== 0.68 && back.fit <= 1 && back.fit >= 0.5, `before=${before.fit} after=${after.fit} back=${back.fit}`);
check('prompt still fits after resizing back', back.textGap <= 4, `textGap=${back.textGap}`);
await browser.close();
console.log(fail === 0 ? '\nCARD-RESIZE-FIT JOURNEY PASS' : `\nCARD-RESIZE-FIT JOURNEY FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
