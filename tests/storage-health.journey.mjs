/**
 * Ember storage-health journey (next-50 B5).
 *
 * A couple's night must never vanish silently: when a localStorage write throws
 * (private mode, quota, a hostile webview), the app has to SAY so where it can be
 * acted on (Privacy), instead of a resume chip that lies. This journey stubs
 * setItem to fail for ember.* keys, triggers a real save, and asserts the honest
 * warning appears; restoring storage clears it.
 * Run: node tests/storage-health.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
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

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);

  // healthy storage: no warning
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ timeout: 8000 });
  check('no warning while storage is healthy', (await page.getByTestId('privacy-storage-warning').count()) === 0);
  await page.getByTestId('privacy-close').click();

  // make ember writes fail, then trigger a real save (names persist on input)
  await page.evaluate(() => {
    const orig = Storage.prototype.setItem;
    window.__restoreSetItem = () => { Storage.prototype.setItem = orig; };
    Storage.prototype.setItem = function (k, v) {
      if (String(k).startsWith('ember.')) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return orig.call(this, k, v);
    };
  });
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.waitForTimeout(400);

  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ timeout: 8000 });
  const warn = page.getByTestId('privacy-storage-warning');
  check('failed write surfaces a warning', (await warn.count()) === 1);
  const warnText = (await warn.textContent()) || '';
  check('warning is honest about the consequence', /isn.t saving|not sav|can.t sav|cannot sav|won.t be here|won.t be saved/i.test(warnText), warnText.slice(0, 90));
  check('warning names the export way out', /export/i.test(warnText), warnText.slice(0, 90));
  check('warning is announced', (await warn.getAttribute('role')) === 'alert' || (await warn.getAttribute('role')) === 'status');

  // restore storage, take an export (a real action that does not need setItem),
  // then trigger a successful save: the warning must clear
  await page.evaluate(() => window.__restoreSetItem());
  await page.getByTestId('privacy-close').click();
  await page.getByTestId('name-a').fill('Frederick');
  await page.waitForTimeout(400);
  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ timeout: 8000 });
  check('warning clears after storage recovers', (await page.getByTestId('privacy-storage-warning').count()) === 0);

  check('zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fail ? `\nSTORAGE HEALTH FAIL (${fail})` : '\nSTORAGE HEALTH PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
