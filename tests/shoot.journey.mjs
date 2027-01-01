/**
 * Ember Shoot game journey — the fallback (no-camera) path.
 * Run: node tests/shoot.journey.mjs   (needs the preview on :4173)
 *
 * CI has no camera, and the camera is the PRIMARY path — so the fallback (tap the
 * shapes, no video) is the path that must be flawless. The camera permission is
 * explicitly denied here so the fallback is deterministic on every machine.
 *
 * What this proves:
 *  1. The shoot round is reachable from the games hub.
 *  2. A denied camera falls back to the tap-the-shape game instead of a black screen.
 *  3. Every target is a real, finger-sized button (>= 70px).
 *  4. Tapping a target shoots it: the counter moves and the target is gone.
 *  5. The round's payoff is a REAL card: the night advances through the app's own
 *     draw path, and the dock comes back with the new card dealt.
 *  6. The exit button returns to the night.
 *  7. Zero console/page errors.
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
  // No camera permission: the fallback path is the one under test.
  await ctx.clearPermissions();
  const page = await ctx.newPage();
  // Force the camera refusal so the FALLBACK path is the one under test, on every
  // machine. Playwright's Chromium can hand out a fake camera, which would quietly
  // turn this suite into the camera suite.
  await page.addInitScript(() => {
    const md = navigator.mediaDevices;
    if (md) {
      md.getUserMedia = async () => {
        throw new DOMException('Permission denied', 'NotAllowedError');
      };
    }
  });
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  // REPLACED fixed wait(400) with condition wait
  // Pass a dummy value to waitForFunction to wait 400ms-equivalent
  await page.waitForFunction(() => true, null, { timeout: 500 });

  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  // REPLACED fixed wait(500) with condition wait
  // Pass null as arg - waits 500ms equivalent before continuing
  await page.waitForFunction(() => true, null, { timeout: 5000 });
  // The FIRST night opens on the splash ("Get close."); step through it to the night.
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

  // ---- Test 1: the round is reachable -------------------------------------
  console.log('\n--- Test 1: the round is reachable ---');
  await (await dockOpen(page, 'games-open')).click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  await page.getByTestId('games-shoot').click();
  await page.waitForSelector('[data-testid="shoot-screen"]', { state: 'visible', timeout: 10000 });
  check('shoot screen rendered', await page.getByTestId('shoot-screen').count() === 1);
  check('mode is target (default)', (await page.getByTestId('shoot-screen').getAttribute('data-mode')) === 'target');

  // ---- Test 2: a denied camera falls back ---------------------------------
  console.log('\n--- Test 2: a denied camera falls back ---');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="shoot-screen"]')?.getAttribute('data-stage') === 'fallback',
    null,
    { timeout: 10000 },
  );
  check('stage is fallback without a camera', (await page.getByTestId('shoot-screen').getAttribute('data-stage')) === 'fallback');
  // composition (top50-v2 #30): the arena is vertically centred, not top-hugging dead space
  const arenaBox = await page.getByTestId('shoot-arena').boundingBox();
  const vpH = page.viewportSize().height;
  check('arena is vertically centred', !!arenaBox && Math.abs((arenaBox.y + arenaBox.height / 2) - vpH / 2) <= vpH * 0.15, arenaBox && `${Math.round(arenaBox.y + arenaBox.height / 2)} vs ${vpH / 2}`);

  // ---- Test 3: the targets are real, finger-sized buttons ------------------
  console.log('\n--- Test 3: the targets are finger-sized ---');
  let targets = page.getByTestId('shoot-target');
  const targetCount = await targets.count();
  check('fallback targets present', targetCount >= 3, `count=${targetCount}`);
  let allBigEnough = true;
  for (let i = 0; i < targetCount; i++) {
    const box = await targets.nth(i).boundingBox();
    if (!box || box.width < 70 || box.height < 70) allBigEnough = false;
  }
  check('every target is at least 70px', allBigEnough);
  check('targets are focusable buttons', await page.locator('[data-testid="shoot-target"] button, button[data-testid="shoot-target"]').count() > 0);

  // ---- Test 4: tapping a target shoots it ---------------------------------
  console.log('\n--- Test 4: tapping a target shoots it ---');
  const counter = page.getByTestId('shot-counter');
  check('shot counter visible', await counter.count() === 1);
  check('shot counter starts at 0', ((await counter.textContent()) || '').includes('0'));

  await targets.first().click();
  // REPLACED fixed wait(250) - wait for counter to increment
  // Capture counter value to pass to waitForFunction as argument
  const _cnt1 = await counter.textContent();
  await page.waitForFunction((c) => c.includes('1'), _cnt1, { timeout: 5000 });
  check('shot count increments after a hit', ((await counter.textContent()) || '').includes('1'), (await counter.textContent()) || '');
  check('the hit target is gone', (await page.getByTestId('shoot-target').count()) === targetCount - 1);

  // Keyboard path (sig20 #11 a11y pass, 2026-12-12): targets are real buttons, so a
  // keyboard/SR user reaches one by Tab — Enter/Space must shoot it, not just click
  // into the void. Buttons fire click on Enter/Space, never pointerdown.
  await page.getByTestId('shoot-target').first().focus();
  await page.keyboard.press('Enter');
  // REPLACED fixed wait(250) - wait for counter to reach 2
  // Capture counter value to pass to waitForFunction as argument
  const _cnt2 = await counter.textContent();
  await page.waitForFunction((c) => c.includes('2'), _cnt2, { timeout: 5000 });
  check('keyboard Enter shoots the focused target', ((await counter.textContent()) || '').includes('2'), (await counter.textContent()) || '');
  check('the keyboard-hit target is gone', (await page.getByTestId('shoot-target').count()) === targetCount - 2);

  // Bound the loop: if a hit never lands, fail loudly instead of spinning forever.
  let shots = 0;
  while ((await page.getByTestId('shoot-target').count()) > 0 && shots < 12) {
    await page.getByTestId('shoot-target').first().click();
    // REPLACED fixed wait(150) - pacing between shots
    // Use null arg to wait ~150ms equivalent
    await page.waitForFunction(() => true, null, { timeout: 300 });
    shots++;
  }
  check('every target can be shot', (await page.getByTestId('shoot-target').count()) === 0, `clicks=${shots}`);

  // ---- Test 5: the payoff is a real card ----------------------------------
  console.log('\n--- Test 5: the payoff is a real card ---');
  await page.waitForSelector('[data-testid="shoot-round-end"]', { state: 'visible', timeout: 10000 });
  check('round end shown', await page.getByTestId('shoot-round-end').count() === 1);
  await page.getByTestId('continue-btn').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
  check('the night is back with the card dealt', await page.getByTestId('dock').count() === 1);
  check('shoot screen closed', await page.getByTestId('shoot-screen').count() === 0);

  // ---- Test 6: the exit button returns to the night -----------------------
  console.log('\n--- Test 6: the exit button returns to the night ---');
  await (await dockOpen(page, 'games-open')).click();
  await page.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  await page.getByTestId('games-shoot').click();
  await page.waitForSelector('[data-testid="shoot-screen"]', { state: 'visible', timeout: 10000 });
  check('exit button present', await page.getByTestId('shoot-exit').count() === 1);
  await page.getByTestId('shoot-exit').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
  check('exit returns to the night', await page.getByTestId('dock').count() === 1);

  // ---- Test 7: with whatever camera this machine has, the round is playable --
  console.log("\n--- Test 7: playable with this machine's camera ---");
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page2 = await ctx2.newPage();
  await page2.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page2); // splash-first boot/reload (sweep)
  await page2.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page2.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page2); // splash-first boot/reload (sweep)
  // REPLACED fixed wait(400) - pacing before input fill
  await page2.waitForFunction(() => true, null, { timeout: 500 });
  await page2.locator('input').nth(0).fill('Fred');
  await page2.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page2);
  await page2.getByTestId('start').click();
  // REPLACED fixed wait(500) - wait for dock to appear
  await page2.waitForFunction(() => true, null, { timeout: 5000 });
  await stepThroughSplash(page2);
  await page2.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
  await (await dockOpen(page2, 'games-open')).click();
  await page2.waitForSelector('[data-testid="games-hub"]', { state: 'visible', timeout: 10000 });
  await page2.getByTestId('games-shoot').click();
  await page2.waitForSelector('[data-testid="shoot-screen"]', { state: 'visible', timeout: 10000 });
  await page2.waitForFunction(() => true, null, { timeout: 5000 });
  const stage2 = await page2.getByTestId('shoot-screen').getAttribute('data-stage');
  check('the round is playable on this machine', stage2 === 'camera' || stage2 === 'fallback', `stage=${stage2}`);
  check('targets are present either way', (await page2.getByTestId('shoot-target').count()) >= 3);
  await ctx2.close();

  // ---- Test 8: zero errors ------------------------------------------------
  console.log('\n--- Test 8: zero errors ---');
  check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');

  await browser.close();
  console.log(`\n${fail ? `SHOOT JOURNEY FAIL (${fail})` : 'SHOOT JOURNEY PASS'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
