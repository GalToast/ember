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
import { finishToCelebration } from './lib/closing.mjs';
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
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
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
  await page.locator('.cardzone, [data-testid="next"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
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
    { const prev = await page.locator('[data-testid="card"]').first().innerText().catch(() => ''); await page.waitForFunction((p) => { const el = document.querySelector('[data-testid="card"]'); return !!el && (el.innerText || '').trim() !== p; }, prev.trim(), { timeout: 10000 }).catch(() => {}); }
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

  // ---- slice 2: keeper-pick (design-night-recap §1-4 + review conditions) ----
  // The couple picks ONE seen card as tonight's keeper; it persists on the night
  // record (it is the staging signal) and the consent scope is stated in one line.
  const chips = page.locator('[data-testid="pause-kept"] .kept-chip');
  check('kept chips are pickable buttons', (await chips.first().evaluate((el) => el.tagName)) === 'BUTTON');
  const firstChipText = (await chips.first().textContent() || '').trim();
  await chips.first().click();
await page.waitForFunction(() => { try { const k = JSON.parse(localStorage.getItem('ember.night') || '{}').keeper; return typeof k === 'string' && k.length > 0; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
  check('picked chip is pressed', (await chips.first().getAttribute('aria-pressed')) === 'true');
  const keeperLine = page.getByTestId('pause-keeper-line');
  check('keeper line appears after pick', (await keeperLine.count()) === 1);
  const keeperText = (await keeperLine.textContent() || '');
  check('keeper line speaks to players, no staging note', /tap it again|keep it tonight/i.test(keeperText) && !/staging/i.test(keeperText), keeperText.slice(0, 80));
  check('keeper line is clearable by the couple', (await page.getByTestId('pause-keeper-clear').count()) === 1);
  const persistedKeeper = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').keeper);
  check('keeper id persisted on the night record', typeof persistedKeeper === 'string' && persistedKeeper.length > 0, String(persistedKeeper));
  await page.getByTestId('pause-keeper-clear').click();
  await page.waitForFunction(() => { try { return JSON.parse(localStorage.getItem('ember.night') || '{}').keeper == null; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
  check('clear removes the keeper', (await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').keeper ?? null)) === null);
  check('cleared chip is unpressed', (await chips.first().getAttribute('aria-pressed')) === 'false');
  await chips.first().click();
await page.waitForFunction(() => { try { const k = JSON.parse(localStorage.getItem('ember.night') || '{}').keeper; return typeof k === 'string' && k.length > 0; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
  check('keeper re-picked before finale', typeof (await page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}').keeper)) === 'string');
  check('pause exit is still one tap (primary resume present)', (await page.getByTestId('pause-resume').count()) === 1);
  await page.getByTestId('pause-resume').click();
  await page.getByTestId('pause-overlay').waitFor({ state: 'detached', timeout: 5000 });

  // ---- finale recap card: same counted sentences, reconciling with the reducer ----
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  // warm landing comes first (peak-end), then the anchor closing ritual, then celebration
  await finishToCelebration(page);
  const finStats = (await page.getByTestId('finale-recap-stats').textContent()) || '';
  check('finale shows the recap stats', /4 cards\b/.test(finStats), finStats.slice(0, 60));
  check('finale stats never say NaN', !/NaN/.test(finStats));
  check('finale shows the chosen keeper', (await page.getByTestId('finale-keeper').count()) === 1, firstChipText.slice(0, 30));
  check('finale keeper names a card, not a raw id', /[a-z]/i.test((await page.getByTestId('finale-keeper').textContent()) || ''));

  check('zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(fail === 0 ? '\nRECAP JOURNEY PASS' : `\n${fail} RECAP CHECKS FAILED`);
  process.exit(fail === 0 ? 0 : 1);
})();
