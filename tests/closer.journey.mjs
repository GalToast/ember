/**
 * Ember Closer journey — the closeness / teamwork / togetherness suite, end to end.
 * Run: node tests/closer.journey.mjs   (needs the preview on :4173)
 *
 * What this proves, on a 390x844 phone in a real browser:
 *  1. A game starts from the games hub and shows its own name and framing line.
 *  2. The timer actually counts down (the reducer owns it; the screen renders it).
 *  3. Skip is free: it closes on the SAME warm line a completed round gets, and it
 *     does not spend a night skip.
 *  4. "Back to the night" goes to the night — the dock is there when it returns.
 *  5. The touch game's comfort pick is the way IN (choosing how to land starts it).
 *  6. A one-phone game makes no external network requests.
 *  7. The comfort pick is not persisted into the night.
 *  8. A reveal game shows its payoff, and Done moves on to the warm close.
 *  9. Zero console/page errors.
 *
 * Test 7 checks the Stack minigame opens from the hub on its own surface (and exits
 * back to the hub). The reveal stage has no game left after in-sync became Stack.
 */

import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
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
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await stepThroughSplash(page); // splash-first boot

  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForTimeout(500);
  // The FIRST night opens on the splash ("Get close."); step through it to the night.
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
  check('night started, dock visible', await page.getByTestId('dock').count() === 1);

  // ---- helpers -------------------------------------------------------------
  async function openGame(id) {
    await (await dockOpen(page, 'games-open')).click();
    await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
    await page.getByTestId(`games-game-${id}`).click();
    await page.waitForSelector('[data-testid="closer-screen"]', { state: 'visible', timeout: 10000 });
  }
  async function stage() {
    return page.getByTestId('closer-screen').getAttribute('data-stage');
  }
  async function skipsLeft() {
    // what the couple SEES: the skip dots in the topbar. Counting the DOM beats
    // reading localStorage — it is the surface that has to stay honest.
    return page.locator('[data-testid="skips"] i').count();
  }

  // ---- Test 1: a game starts ----------------------------------------------
  console.log('\n--- Test 1: a game starts ---');
  await openGame('hold-thought');
  check('closer screen rendered', await page.getByTestId('closer-screen').count() === 1);
  check('stage is intro', (await stage()) === 'intro', `stage=${await stage()}`);
  const introText = (await page.getByTestId('closer-intro').textContent()) || '';
  check('game name shown', /Hold That Thought/.test(introText), introText.slice(0, 60).trim());

  // ---- Test 2: the timer counts -------------------------------------------
  console.log('\n--- Test 2: the timer counts ---');
  await page.getByTestId('closer-begin').click();
  await page.waitForSelector('[data-testid="closer-timer"]', { state: 'visible', timeout: 10000 });
  const beforeText = (await page.getByTestId('closer-timer').textContent()) || '';
  const before = parseInt(beforeText, 10);
  // state-based: wait for the timer to actually tick (round running), not a clock.
  let ticked = false;
  const tickDeadline = Date.now() + 10000;
  while (Date.now() < tickDeadline && !ticked) {
    await page.waitForTimeout(250);
    if ((await page.getByTestId('closer-timer').textContent()) !== beforeText) ticked = true;
  }
  const after = parseInt((await page.getByTestId('closer-timer').textContent()) || '0', 10);
  check('timer counts down', after < before, `before=${before} after=${after}`);

  // ---- Test 3: skip is free and closes warmly -----------------------------
  console.log('\n--- Test 3: skip is free and closes warmly ---');
  const skipsBefore = await skipsLeft();
  await page.getByTestId('closer-skip').click();
  await page.waitForSelector('[data-testid="closer-close"]', { state: 'visible', timeout: 10000 });
  check('close stage reached by skip', (await stage()) === 'close', `stage=${await stage()}`);
  const warm = (await page.getByTestId('closer-warm-line').textContent()) || '';
  check('warm line shown after skip', /You both broke/.test(warm), warm.slice(0, 60).trim());
  check('night skips untouched', (await skipsLeft()) === skipsBefore, `before=${skipsBefore} after=${await skipsLeft()}`);

  // ---- Test 4: back to the night ------------------------------------------
  console.log('\n--- Test 4: back to the night ---');
  await page.getByTestId('closer-back').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
  check('the night is back, dock visible', await page.getByTestId('dock').count() === 1);
  check('hub closed', await page.getByTestId('games-hub').count() === 0);

  // ---- Test 5: the closing ritual is an optional door on the warm landing ----
  console.log('\n--- Test 5: the comfort pick is the way in (optional closing ritual) ---');
  // Audit 2026-12-22 #3: END -> warm landing -> "End the night warm" -> Celebration directly.
  // The anchor ritual is still offered from the landing ("Close together"), never forced.
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  await page.waitForFunction(
    () => !!document.querySelector('[data-testid="finish"], [data-testid="celebration"]'),
    null,
    { timeout: 15000, polling: 50 },
  );
  check('END lands on the warm landing, not the ritual', (await page.getByTestId('finish').count()) === 1 && (await page.getByTestId('closer-screen').count()) === 0);
  const closeTogether = page.getByRole('button', { name: 'Close together' });
  await closeTogether.waitFor({ state: 'visible', timeout: 10000 });
  await closeTogether.click({ timeout: 10000 });
  await page.waitForSelector('[data-testid="closer-comfort"]', { state: 'visible', timeout: 15000 });
  const ritualGame = await page.getByTestId('closer-screen').getAttribute('data-game');
  check('optional closing ritual opens anchor', ritualGame === 'anchor', `game=${ritualGame}`);
  check('comfort pick visible', await page.getByTestId('closer-comfort').count() === 1);
  check('no separate Begin button for a touch game', await page.getByTestId('closer-begin').count() === 0);
  await page.getByTestId('closer-comfort-hands').click();
  await page.waitForSelector('[data-testid="closer-timer"]', { state: 'visible', timeout: 10000 });
  check('choosing how to land starts the round', (await stage()) === 'run', `stage=${await stage()}`);
  const timerText = ((await page.locator('.timer').textContent()) || '').replace(/\s+/g, ' ').trim();
  check('countdown names its unit', /seconds left/i.test(timerText), timerText);
  const comfortPersisted = await page.evaluate(() => {
    const night = localStorage.getItem('ember.night') || '';
    return night.includes('comfort');
  });
  check('comfort not persisted to the night', comfortPersisted === false);
  await page.getByTestId('closer-skip').click();
  await page.waitForSelector('[data-testid="closer-close"]', { state: 'visible', timeout: 10000 });
  const finishLabel = ((await page.getByTestId('closer-back').textContent()) || '').trim();
  check('closing ritual primary button finishes the night', /Finish the night/.test(finishLabel), finishLabel);
  await page.getByTestId('closer-back').click();
  await page.waitForSelector('[data-testid="celebration"]', { state: 'visible', timeout: 15000 });
  check('finishing the closing ritual logs the night', (await page.getByTestId('celebration').count()) === 1);
  const comfortAfter = await page.evaluate(() => (localStorage.getItem('ember.night') || '').includes('comfort'));
  check('comfort not persisted after the night is logged', comfortAfter === false);
  // Tests 6-7 need a live night again: Celebration's "Keep going" opens one.
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

  // ---- Test 6: one phone, no outside calls -------------------------------
  console.log('\n--- Test 6: one phone, no outside calls ---');
  let externalRequests = 0;
  const watcher = (req) => {
    try {
      const host = new URL(req.url()).hostname;
      if (host && host !== '127.0.0.1' && host !== 'localhost') externalRequests++;
    } catch {}
  };
  page.on('request', watcher);
  await openGame('hold-thought');
  await page.getByTestId('closer-begin').click();
  await page.waitForSelector('[data-testid="closer-timer"]', { state: 'visible', timeout: 10000 });
  // state-based: wait for the timer to tick once so the round is demonstrably
  // running, then assert no external requests happened during that live window.
  const firstTickText = (await page.getByTestId('closer-timer').textContent()) || '';
  let ticked6 = false;
  const tickDeadline6 = Date.now() + 10000;
  while (Date.now() < tickDeadline6 && !ticked6) {
    await page.waitForTimeout(250);
    if ((await page.getByTestId('closer-timer').textContent()) !== firstTickText) ticked6 = true;
  }
  page.off('request', watcher);
  check('no external network requests during a one-phone game', externalRequests === 0, `found ${externalRequests}`);
  await page.getByTestId('closer-skip').click();
  await page.waitForSelector('[data-testid="closer-close"]', { state: 'visible', timeout: 10000 });
  await page.getByTestId('closer-back').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });

  // ---- Test 7: the new Stack minigame opens from the hub ------------------
  console.log('\n--- Test 7: Stack opens from the hub ---');
  await (await dockOpen(page, 'games-open')).click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  const twoPhone = (await page.getByTestId('games-game-hot-cold').textContent()) || '';
  check('hub marks a two-phone game', /two phones/.test(twoPhone), twoPhone.replace(/\s+/g, ' ').trim());
  await page.getByTestId('games-game-stack').click();
  await page.waitForSelector('[data-testid="stack"]', { state: 'visible', timeout: 10000 });
  check('Stack opens its own surface, not the prompt runner', (await page.getByTestId('stack-intro').count()) === 1 && (await page.getByTestId('closer-screen').count()) === 0);
  await page.getByTestId('stack-exit').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
  check('Stack exit returns to the night (hub closed)', (await page.getByTestId('dock').count()) === 1 && (await page.getByTestId('games-hub').count()) === 0);

  // ---- Test 8: zero errors ------------------------------------------------
  console.log('\n--- Test 8: zero errors ---');
  check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');

  await browser.close();
  console.log(`\n${fail ? `${fail} JOURNEY FAILS` : 'ALL JOURNEY TESTS PASS'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
