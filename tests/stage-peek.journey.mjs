/**
 * Ember stage-mode peek journey — UI/UX round-4 #17 (code slice).
 * Contract: entering stage mode fades chrome to 0.5 and shows a first-entry hint
 * that tells the truth about the gesture ("tap", not "press and hold"); tapping
 * the stage toggles the chrome back on and it STAYS on (no timed expiry while
 * someone is trying to read the controls in the dark); tapping again fades it.
 * Device verify on a real handset remains owed (#17) — this gates the behavior.
 * Run: node scripts/run-journeys.mjs --only=stage-peek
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

async function stageState(page) {
  return page.evaluate(() => {
    const main = document.querySelector('[data-testid="stage"]');
    const dock = document.querySelector('.dock');
    const hint = document.querySelector('.stage-hint');
    return {
      stageMode: !!main && main.classList.contains('stage-mode'),
      peek: !!main && main.classList.contains('chrome-peek'),
      dockOpacity: dock ? parseFloat(getComputedStyle(dock).opacity) : -1,
      hintText: hint ? hint.textContent.trim() : null,
    };
  });
}

async function tapStage(page, expects = 'shown') {
  const box = await page.getByTestId('stage').boundingBox();
  if (!box) return false;
  // PWA art (owner ruling 2026-12-25) makes the card's .art-frame nearly full-width;
  // the old fixed 6%-of-stage point now lands on the art button and opens the fullscreen
  // art dialog. Target the stage BACKGROUND left of the card instead, so this journey
  // still tests chrome peek rather than card-art interaction.
  const cardLeft = await page.evaluate(() => document.querySelector('[data-testid="card"]')?.getBoundingClientRect().left ?? -1);
  const x = cardLeft > box.x + 8 ? box.x + (cardLeft - box.x) * 0.5 : box.x + Math.max(10, box.width * 0.06);
  const y = box.y + box.height * 0.45;
  await page.mouse.click(x, y);
  // Wait for the transition to reach the state the caller asserts. Waiting for
  // 'settled' was wrong: before the fade starts, opacity is still 1 (settled).
  await page.waitForFunction((mode) => {
    const d = document.querySelector('[data-testid="dock"]');
    const o = d ? parseFloat(getComputedStyle(d).opacity) : -1;
    return mode === 'shown' ? o > 0.9 : o < 0.5;
  }, expects, { timeout: 5000 }).catch(() => {});
  return true;
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  // r13f: the stage hint shows ONCE per session (ember.stagehint.v1) — clear it so the
  // first-entry assertion below sees the hint on this fresh context.
  await page.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page);
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="stage"], .cardzone'), null, { timeout: 10000 }).catch(() => {});
  await stepThroughSplash(page); // no-op on play
  await page.locator('.cardzone').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

  // enter stage mode via the topbar toggle
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await page.waitForFunction(() => document.querySelector('main')?.classList.contains('stage-mode'), null, { timeout: 8000 }).catch(() => {});
  // 2026-12-30 (pi-main, #481): stage mode now fades chrome fully OUT (App.svelte
  // .stage-mode .dock { opacity: 0 }); the old 0.4-0.6 band was the retired "dim, not hide"
  // design. Wait for the fade to SETTLE so we never sample the 0.3s transition mid-way.
  const settledDock = () => page.waitForFunction(() => { const d = document.querySelector('[data-testid="dock"]'); const o = d ? parseFloat(getComputedStyle(d).opacity) : -1; return o >= 0 && o < 0.05; }, null, { timeout: 5000 }).catch(() => {});
  await settledDock();
  let s = await stageState(page);
  check('stage mode entered', s.stageMode, JSON.stringify(s));
  check('chrome faded in stage mode', s.dockOpacity <= 0.1, `opacity=${s.dockOpacity}`);
  check('first-entry hint shows', !!s.hintText, s.hintText || 'absent');
  check('hint says TAP (not press-and-hold)', !!s.hintText && /tap/i.test(s.hintText) && !/press and hold/i.test(s.hintText), s.hintText || '');
  check('peek starts off', !s.peek);

  // tap stage -> chrome back, and STAYS back (no 2.5s expiry)
  check('stage tap lands', await tapStage(page, 'shown'));
  s = await stageState(page);
  check('tap restores chrome (peek on)', s.peek && s.dockOpacity > 0.9, `peek=${s.peek} opacity=${s.dockOpacity}`);
  await page.waitForTimeout(2700); // KEPT ON PURPOSE: proves peek PERSISTS past the old 2.5s auto-hide - only elapsed time can show something does not happen
  s = await stageState(page);
  check('peek persists past the old 2.5s expiry', s.peek && s.dockOpacity > 0.9, `peek=${s.peek} opacity=${s.dockOpacity}`);

  // tap again -> fade back
  check('second stage tap lands', await tapStage(page, 'faded'));
  await settledDock();
  s = await stageState(page);
  check('second tap fades chrome again', !s.peek && s.dockOpacity <= 0.1, `peek=${s.peek} opacity=${s.dockOpacity}`);

  // v3 #9: dock/topbar taps must NOT toggle peek (they bubble through
  // main.stage; peek is for the stage background only). Dispatch real
  // bubbling pointerdowns at the chrome elements — no click side effects.
  await page.evaluate(() => {
    for (const sel of ['.dock', '.topbar']) {
      document.querySelector(sel)?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
    }
  });
  await page.waitForTimeout(500);
  s = await stageState(page);
  check('dock/topbar taps do not toggle peek (v3 #9)', !s.peek, JSON.stringify(s));

  // PWA now ships non-explicit keeper art (279 frames), so a stage tap can land
  // on the card-art button and open the fullscreen art <dialog>. Close it via its
  // real close control before exiting stage mode — art zoom is intended behavior,
  // not a stage-peek failure.
  if (await page.locator('[data-testid="card-art-stage"][open]').count()) {
    await page.getByTestId('card-art-close').click();
  }
  // exit stage mode cleanly
  await page.getByRole('button', { name: 'Fullscreen' }).click();
  await page.waitForFunction(() => !document.querySelector('main')?.classList.contains('stage-mode'), null, { timeout: 8000 }).catch(() => {});
  s = await stageState(page);
  check('stage mode exited', !s.stageMode && !s.peek, JSON.stringify(s));

  check('no page errors', errors.length === 0, errors.slice(0, 3).join('; '));
  await browser.close();
  console.log(fail ? `STAGE-PEEK FAIL (${fail})` : 'STAGE-PEEK PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('STAGE-PEEK ERROR', e && e.message ? e.message : e);
  process.exit(2);
});
