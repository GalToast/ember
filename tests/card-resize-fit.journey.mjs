/**
 * Regression journey: card-fit must recompute on viewport resize (Fred 1804).
 * Run: BASE=http://127.0.0.1:4189 node tests/card-resize-fit.journey.mjs
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('../node_modules/playwright/index.js');
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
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
  // Slow Burn is an adult deck since 2026-12-24: without adultConsent the merged consent
  // gate holds resume and the card never appears (same fixture rule as card-fit.journey.mjs).
  localStorage.setItem('ember.night', JSON.stringify({ mode: 'mixup', decks: ['slowburn'], cardId: 'slowburn-006', count: 1, skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -1, safeword: '', landing: false, adultConsent: true, heatCeiling: 6, tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' } }));
});
await page.reload({ waitUntil: 'networkidle' });
await stepThroughSplash(page);
const resume = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
if (await resume.count()) await resume.click();
await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
await page.waitForTimeout(250);
const before = await page.evaluate(measure);
await page.setViewportSize({ width: 320, height: 568 });
await page.waitForTimeout(250);
const after = await page.evaluate(measure);
check('fit shrinks on shrink to 320x568', after.fit < 1, `before=${before.fit} after=${after.fit}`);
check('prompt never clips after resize', after.textGap <= 4, `textGap=${after.textGap}`);
check('speak overflow bounded after resize fit (<205 unfitted)', after.speakGap < 205, `before=${before.speakGap} after=${after.speakGap}`);
check('speak fade tracks residual overflow', (await page.locator('.speak.more').count() > 0) === (after.speakGap > 4), `speakGap=${after.speakGap}`);
await page.setViewportSize({ width: 360, height: 780 });
await page.waitForTimeout(250);
const back = await page.evaluate(measure);
check('fit recovers on resize back to 360x780', back.fit > after.fit, `after=${after.fit} back=${back.fit}`);
await browser.close();
console.log(fail === 0 ? '\nCARD-RESIZE-FIT JOURNEY PASS' : `\nCARD-RESIZE-FIT JOURNEY FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
