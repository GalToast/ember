/**
 * D1+D2 coherence (D2 slice) — game completion deals ONE card via the normal
 * advanceNight path, inside the night ceiling, with rails; leaving early
 * deals nothing. Spec: C:/tmp/design-d1d2-coherence.md (D2). Award copy is
 * PRESENTATION-TBD (Fred line 1); cadence cap is Fred line 2 (not enforced
 * beyond one-per-completion here).
 * Run: node tests/coherence.journey.mjs   (needs preview on :4173 or BASE set)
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

async function startNight(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  // Inferno night at ceiling 6: the pool CONTAINS above-ceiling cards, so the
  // ≤6 assert on the awarded card is a real filter check, not a pool triviality.
  await page.getByTestId('mode-inferno').click();
  // edge to 6 via the real slider (End=10, arrows down), deterministic
  const rail = page.getByTestId('heat-matrix-track');
  await rail.waitFor({ timeout: 8000 });
  await rail.focus();
  await page.keyboard.press('End');
  let now = Number(await rail.getAttribute('aria-valuenow'));
  while (now !== 6) {
    await page.keyboard.press(now < 6 ? 'ArrowRight' : 'ArrowLeft');
    now = Number(await rail.getAttribute('aria-valuenow'));
  }
  await page.locator('.rails-d summary').click();
  await page.getByTestId('safeword-input').fill('amber');
  await page.locator('.rails-d summary').click();
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForTimeout(350);
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 10000 });
}

const nightCount = (page) => page.evaluate(() => {
  const n = JSON.parse(localStorage.getItem('ember.night') || '{}');
  return n.count ?? n.seen?.length ?? -1;
});

// Drive Cascade to a natural result with deliberate mismatches. Retries taps
// per round: a tap can land after the window closes (guard ignores it) or on
// a freshly dealt event (element detached) — both are normal play, so the
// driver polls phase instead of assuming one tap pair resolves one event.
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

  await startNight(page);
  const before = await nightCount(page);
  check('night started (count readable)', before >= 1, String(before));

  // --- (a) completion deals exactly one in-ceiling card with rails ---
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-game-cascade').click();
  await page.getByTestId('cascade').waitFor({ timeout: 15000 });
  await page.getByTestId('cascade-begin').click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="cascade"]')?.getAttribute('data-phase') === 'run',
    null, { timeout: 6000 });
  // Deliberate losses: mismatched taps split the thread; 3 splits end the run
  // (completion, not victory — spec: either result counts, exit does not).
  // On completion the award navigates to the play screen (cascade unmounts).
  const phase = await driveToResult(page);
  const awarded = (await page.getByTestId('card').count()) === 1;
  check('completion deals a card (play surface)', awarded, `phase=${phase}`);
  if (awarded) {
    const heatText = (await page.getByTestId('heat-level').textContent()) || '';
    const level = Number((heatText.match(/Heat\s*(\d+)/i) || [])[1] ?? 99);
    check('awarded card inside ceiling (<=6)', level <= 6, heatText.trim());
    check('awarded card came from the hot pool (level>=4)', level >= 4, heatText.trim());
    check('rails present on dealt card (soften)', (await page.locator('.dock .btn-ghost', { hasText: 'Soften' }).count()) >= 1);
  }
  const afterAward = await nightCount(page);
  check('exactly one card dealt by completion', afterAward === before + 1, `${before} -> ${afterAward}`);

  // --- (b) early exit deals nothing ---
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-game-cascade').click();
  await page.getByTestId('cascade').waitFor({ timeout: 15000 });
  await page.getByTestId('cascade-exit').click();
  // state-based: poll the night count until it reads stable across two
  // samples, so a late card dealt on exit can't hide behind a fixed sleep.
  let exitCount = await nightCount(page);
  let stable = 0;
  const exitDeadline = Date.now() + 8000;
  while (stable < 2 && Date.now() < exitDeadline) {
    await page.waitForTimeout(250);
    const c = await nightCount(page);
    if (c === exitCount) stable++; else { stable = 0; exitCount = c; }
  }
  const afterExit = exitCount;
  check('early exit deals no card', afterExit === afterAward, `${afterAward} -> ${afterExit}`);

  check('zero page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await ctx.close();
  await browser.close();
  console.log(fail === 0 ? 'COHERENCE JOURNEY PASS' : `COHERENCE JOURNEY FAIL (${fail} checks)`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('COHERENCE JOURNEY ERROR', e); process.exit(1); });
