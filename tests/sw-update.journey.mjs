/**
 * Service-worker update prompt journey (50-shittiest 2026-12-14 Tier-1 #6).
 * Returning couples used to stay on old builds silently: sw.js skipWaiting +
 * clients.claim swaps the worker while the open page keeps the old bundle.
 * This drives a REAL update: after the first load controls the page, the
 * served dist/sw.js gains a comment → the next registration check installs a
 * new worker → the page must show the "new version ready — reload" banner.
 *
 * The original dist/sw.js bytes are restored in finally so later suites see
 * the stamped build file.
 * Run: node tests/sw-update.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const SW = `${PW_ROOT}/dist/sw.js`;
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

const original = readFileSync(SW, 'utf8');
try {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await (await import("./lib/splash.mjs")).passAgeGate(page);
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  check('first load registers the SW controller', true);
  check('first-ever install shows no update banner', (await page.getByTestId('sw-update').count()) === 0);

  // A byte-changed worker = a new deploy. Append after the first load so the
  // reload finds a genuinely new sw.js to install.
  writeFileSync(SW, original + `\n// sw-update-journey-${Date.now()}\n`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  const banner = page.getByTestId('sw-update');
  await banner.waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  check('new worker activation surfaces the update banner', (await banner.count()) === 1);
  const text = ((await banner.textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  check('banner is honest about what it is', /new version.*ready/i.test(text), text);
  check('banner offers a reload action', (await page.getByTestId('sw-update-reload').count()) === 1);
  check('banner is dismissible', (await page.getByTestId('sw-update-dismiss').count()) === 1);

  await page.getByTestId('sw-update-dismiss').click();
  await page.waitForTimeout(200);
  check('dismiss removes the banner', (await page.getByTestId('sw-update').count()) === 0);

  // second update: the reload button actually adopts the new build
  writeFileSync(SW, original + `\n// sw-update-journey-b-${Date.now()}\n`);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
  await page.getByTestId('sw-update').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  check('second update surfaces the banner again', (await page.getByTestId('sw-update').count()) === 1);
  await page.getByTestId('sw-update-reload').click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
  check('after reload the new build has no pending prompt', (await page.getByTestId('sw-update').count()) === 0);
  check('page still renders after adopting the update', (await page.evaluate(() => document.body.innerText.length)) > 20);

  check('zero page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
} finally {
  writeFileSync(SW, original); // restore the stamped dist/sw.js for later suites
}
await ctx.close();
await browser.close();
console.log(fail === 0 ? 'SW-UPDATE JOURNEY PASS' : `SW-UPDATE JOURNEY FAIL (${fail} checks)`);
process.exit(fail === 0 ? 0 : 1);
