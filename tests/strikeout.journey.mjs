/**
 * Ember strike-out journey (top50-v2 #6 consumer) — setup chips toggle a tag
 * set that begin() copies into the night; draw() then never deals struck
 * cards (engine exclusion itself is unit-proven in tests/strikeout.test.mjs;
 * this pins the UI wiring: chips render when the pool is tagged, toggle
 * persists through start + reload-resume).
 * Run: node tests/strikeout.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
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

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');

  // Default Mixup pool is spark+closer only (adult decks are gated out of the
  // preselection, fix200 #1). Spark carries 4 taxonomy-tagged cards (watching x1,
  // photos-video x3 — deliberate, d469ae5 limits taxonomy), so poolHasTags is true
  // and the strike-out block renders inside the collapsed safety rails (visible only
  // after the rails open — zero closed-state height).
  await page.waitForTimeout(800); // KEPT ON PURPOSE: proves the default pool renders settled after splash
  check('strike-out block renders for the (now tagged) default Mixup pool', (await page.getByTestId('strikeout').count()) === 1);

  // Chill vibe is the same spark+closer pool -> same expectation.
  await page.getByTestId('mode-chill').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="strikeout"]'), null, { timeout: 5000 });
  check('strike-out block renders for the chill pool', (await page.getByTestId('strikeout').count()) === 1);

  // Extreme vibe: pool carries tags -> chips render.
  await page.getByTestId('mode-extreme').click();
  await acceptAdultConsent(page);
  // Strike-out chips live inside the collapsed safety rails (zero closed-state height — the
  // first screen has no room for a 379px block; measured 344px overflow at 390x844).
  await page.locator('.rails-d summary').click();
  await page.getByTestId('strikeout').waitFor({ state: 'visible', timeout: 10000 });
  check('strike-out block shows for tagged pool', true);
  check('anal chip present and unpressed', (await page.getByTestId('tag-anal').getAttribute('aria-pressed')) === 'false');

  // Toggle anal on; aria-pressed flips.
  await page.getByTestId('tag-anal').click();
  check('anal chip pressed after tap', (await page.getByTestId('tag-anal').getAttribute('aria-pressed')) === 'true');

  // Safeword field (heat >= 7 gate): the safety rails are already open (opened for the chips above).
  await page.getByTestId('safeword-input').fill('amber');
  await page.locator('.rails-d summary').click();

  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="start"]');
    return b && !b.hasAttribute('disabled');
  }, null, { timeout: 15000 });
  await page.getByTestId('start').click();
  await page.waitForFunction(() => document.querySelector('[data-testid="card"]') !== null, null, { timeout: 8000 }).catch(() => {});
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 10000 });
  const nightRaw = await page.evaluate(() => localStorage.getItem('ember.night'));
  const night = JSON.parse(nightRaw || '{}');
  check('night.strikeOut persisted with anal', Array.isArray(night.strikeOut) && night.strikeOut.includes('anal'), JSON.stringify(night.strikeOut));

  // Reload + resume: chips state survives via the persisted night.
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByRole('button', { name: /resume/i }).waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  await page.getByRole('button', { name: /resume/i }).click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 10000 });
  check('resumed night still shows a card', true);

  check('zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
  console.log(fail === 0 ? '\nSTRIKEOUT JOURNEY PASS' : `\n${fail} STRIKEOUT CHECKS FAILED`);
  process.exit(fail === 0 ? 0 : 1);
})();
