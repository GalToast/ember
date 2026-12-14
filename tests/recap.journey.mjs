/**
 * Ember recap journey — the pause screen is the night's "tonight so far":
 * heat arc, honest counters, kept-cards row. Pins the design spec
 * (C:/tmp/design-night-recap.md §1-§2) so the numbers cannot drift from the
 * reducer and an empty night never prints NaN.
 * Run: node tests/recap.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function fresh(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  // same settle the other journeys use: the rail must exist before Start enables
  const rail = page.getByTestId('heat-matrix-track');
  await rail.waitFor({ timeout: 8000 });
  await rail.focus();
  await page.keyboard.press('Home');
  for (let i = 1; i < 4; i++) await page.keyboard.press('ArrowRight');
  // Mixup includes After Dark by default, so Start waits on the 18+ gate
  await acceptAdultConsent(page);
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await fresh(page);
  // the setup enter animation makes the button unstable, and it stays disabled
  // until the deck chunks resolve: wait for both rather than a fixed sleep
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="start"]');
    return b && !b.hasAttribute('disabled');
  }, null, { timeout: 15000 });
  await page.getByTestId('start').click();
  await page.waitForTimeout(400);
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 10000 });
  check('first card is dealt', true);

  // ---- 1 card: the arc is a dot, not a line ----
  await page.getByTestId('pause').click();
  await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 5000 });
  check('pause shows the recap', (await page.getByTestId('pause-recap').count()) === 1);
  check('one card = one arc point', (await page.getByTestId('pause-heat-arc').getAttribute('data-points')) === '1');
  check('one card draws no line segment', (await page.locator('[data-testid="pause-heat-arc"] path').count()) === 0);
  check('stats say one card', /1 card\b/.test((await page.getByTestId('pause-stats').textContent()) || ''));
  check('stats never say NaN', !/NaN/.test((await page.getByTestId('pause-stats').textContent()) || ''));
  check('kept row has the first card', (await page.locator('[data-testid="pause-kept"] .kept-chip').count()) === 1);
  await page.getByTestId('pause-resume').click();
  await page.getByTestId('pause-overlay').waitFor({ state: 'detached', timeout: 5000 });

  // ---- 3 cards: the arc is a line with a current-position marker ----
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="next"]');
      return b && !b.hasAttribute('disabled');
    }, null, { timeout: 15000 });
    await page.getByTestId('next').click();
    await page.waitForTimeout(500);
  }
  await page.getByTestId('pause').click();
  await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 5000 });
  const points = Number(await page.getByTestId('pause-heat-arc').getAttribute('data-points'));
  check('three cards = three arc points', points === 3, points);
  check('three cards draw the line', (await page.locator('[data-testid="pause-heat-arc"] path').count()) === 1);
  const d = await page.locator('[data-testid="pause-heat-arc"] path').getAttribute('d');
  check('line has a segment per gap', (d?.match(/L/g) ?? []).length === 2, d);
  check('current position marker is drawn', (await page.locator('[data-testid="pause-heat-arc"] circle').count()) === 1);
  check('stats say three cards', /3 cards\b/.test((await page.getByTestId('pause-stats').textContent()) || ''));
  check('kept row grew to three', (await page.locator('[data-testid="pause-kept"] .kept-chip').count()) === 3);
  check('arc is labelled for a screen reader', /heat across 3 cards/i.test(await page.getByTestId('pause-heat-arc').getAttribute('aria-label') || ''));

  check('zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(fail === 0 ? '\nRECAP JOURNEY PASS' : `\n${fail} RECAP CHECKS FAILED`);
  process.exit(fail === 0 ? 0 : 1);
})();
