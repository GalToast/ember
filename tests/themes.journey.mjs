/**
 * D1 theme record — per-category counts ONLY (split/agreed), never answer
 * text. Spec: C:/tmp/design-d1d2-coherence.md (D1). Journey: cascade splits
 * land in ember.themes as numbers; no option text anywhere in storage;
 * Privacy shows counted sentences with denominators; clear-all zeroes it.
 * Run: node tests/themes.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { dockOpen } from './lib/dock.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function driveToResult(page) {
  for (let i = 0; i < 60; i++) {
    const phase = await page.evaluate(() => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') ?? 'gone');
    if (phase === 'result' || phase === 'gone') return phase;
    if (phase === 'run') {
      await page.getByTestId('cascade-a-0').click().catch(() => {});
      await page.getByTestId('cascade-b-1').click().catch(() => {});
    }
    await page.waitForTimeout(400);
  }
  return 'timeout';
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.locator('.rails-d summary').click();
  await page.getByTestId('safeword-input').fill('amber');
  await page.locator('.rails-d summary').click();
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForTimeout(350);
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });

  // play cascade to a result (deliberate splits), capturing one event's option texts
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-game-cascade').click();
  await page.getByTestId('cascade').waitFor({ timeout: 15000 });
  await page.getByTestId('cascade-begin').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'run',
    null, { timeout: 6000 });
  const optA = ((await page.getByTestId('cascade-a-0').textContent()) || '').replace(/bold/i, '').trim();
  const optB = ((await page.getByTestId('cascade-b-1').textContent()) || '').replace(/bold/i, '').trim();
  await driveToResult(page);

  // award navigates to play; themes record must exist with numeric counts only
  const themesRaw = await page.evaluate(() => localStorage.getItem('ember.themes'));
  check('theme record persisted (ember.themes)', !!themesRaw);
  const themes = themesRaw ? JSON.parse(themesRaw) : {};
  const cats = Object.keys(themes);
  check('record has at least one category', cats.length >= 1, cats.join(','));
  const shapeOk = cats.every((c) => typeof themes[c]?.split === 'number' && typeof themes[c]?.agreed === 'number');
  check('every entry is {split:number, agreed:number}', shapeOk, JSON.stringify(themes).slice(0, 160));
  check('splits were recorded', cats.some((c) => themes[c].split >= 1), JSON.stringify(themes).slice(0, 160));

  // falsifier: NO answer text anywhere in storage
  const dump = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ember.')).map((k) => localStorage.getItem(k) || '').join('\n'));
  check('no option text stored (optA)', !optA || !dump.includes(optA), optA);
  check('no option text stored (optB)', !optB || !dump.includes(optB), optB);

  // Privacy surface: counted sentence + one-tap clear
  await (await dockOpen(page, 'games-open')).click().catch(() => {});
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 5000 });
  const section = page.getByTestId('privacy-themes');
  check('themes section present on Privacy', (await section.count()) === 1);
  const sectionText = ((await section.textContent().catch(() => '')) || '').trim();
  check('counted sentence with denominator', /\d+\s+of\s+\d+/i.test(sectionText), sectionText.slice(0, 140));
  await page.getByTestId('privacy-themes-clear').click();
  await page.waitForTimeout(400);
  const afterClear = await page.evaluate(() => localStorage.getItem('ember.themes'));
  const cleared = !afterClear || Object.values(JSON.parse(afterClear || '{}')).every((v) => v.split === 0 && v.agreed === 0);
  check('clear zeroes the theme record', cleared, String(afterClear).slice(0, 120));

  // #19 follow-through: a FAILING cascades-record/themes write at finish must
  // surface the shared storage warning (previously both catches were silent).
  // Fresh page (no live night — phase 1's award path would unmount Cascade
  // before the exit click), stub applied AFTER load, then SPA-only navigation
  // (storageHealth is in-memory and resets on reload): cascade exit -> hub
  // -> close -> setup -> privacy.
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear()); // phase 1's night must not leak in
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      // Fail every Ember key, as a real quota/private-mode outage does. A
      // two-key stub is masked by the exit's ember.book keep() write, which
      // legitimately clears storageHealth on success (last-write-wins).
      if (k.startsWith('ember.') || k.startsWith('ember:')) throw new Error('stubbed quota');
      return orig.call(this, k, v);
    };
  });
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-game-cascade').click();
  await page.getByTestId('cascade').waitFor({ timeout: 15000 });
  await page.getByTestId('cascade-begin').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'run',
    null, { timeout: 6000 });
  await driveToResult(page);
  await page.getByTestId('cascade-exit').click();
  await page.getByTestId('games-close').click();
  await (await dockOpen(page, 'privacy-open')).waitFor({ timeout: 10000 });
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 5000 });
  check('failing cascade/themes writes surface storage warning', (await page.getByTestId('privacy-storage-warning').count()) === 1);

  check('zero page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await ctx.close();
  await browser.close();
  console.log(fail === 0 ? 'THEMES JOURNEY PASS' : `THEMES JOURNEY FAIL (${fail} checks)`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('THEMES JOURNEY ERROR', e); process.exit(1); });
