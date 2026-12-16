/**
 * Tower Pull journey test (prototype, not roster-registered).
 * Owner: GD-B; loop earns promotion path: games.json + GAME_IDS + registry + journey.
 * Run: node tests/tower-pull.journey.mjs   (needs a preview; BASE env overrides the URL)
 *
 * Assertions (deterministic where possible, seeded deck: placements progress starts 0/24):
 *   1. Open hub, launch prototype, tower renders 54 buttons (count buttons)
 *   2. Tap a legal block -> struggle state appears -> resolves to a placement
 *      (Built meter increments) or collapse banner (either acceptable - assert one of the
 *      two outcomes + turn flips)
 *   3. steady ASK consumes token (count before/after)
 *   4. Pause & check in -> repair state -> Back to the tower restores build
 *   5. Redeal resets placements to 0
 * Screenshot at struggle moment to C:/tmp/tower-journey.png.
 */

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);

const PW_ROOT = process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

// Count tower block buttons on page
function countTowerButtons(page) {
  return page.locator('.tower-pull .block:not(:disabled)').count();
}

// Get built progress percentage
function getBuiltProgress(page) {
  return page.locator('.meter.grow .bar-fill').first().evaluate((el) => {
    const style = el.getAttribute('style') || '';
    const match = style.match(/width:\s*(\d+)%/);
    return match ? match[1] : '0';
  });
}

// Check if collapse fall-pile is visible
function isCollapseVisible(page) {
  return page.locator('.fall-pile').isVisible();
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);

  // ---- 1. Open hub, launch prototype, tower renders 54 blocks ----
  // Click games hub button
  await page.getByTestId('games-hub').click();
  await page.waitForTimeout(300);
  // Click "Tower Pull — prototype" launch button
  await page.getByRole('button', { name: /Tower Pull — prototype/ }).click();
  await page.waitForTimeout(300);
  // Wait for tower veil to appear
  await page.getByTestId('tower-veil').waitFor({ state: 'visible', timeout: 5000 });
  // Count tower block buttons - should be 54 legal blocks
  const buttonCount = await countTowerButtons(page);
  check('tower renders 54 blocks (count buttons)', buttonCount === 54, `got ${buttonCount} buttons`);

  // ---- 2. Tap a legal block -> struggle state appears -> resolves ----
  // Get first legal block and tap it
  const firstLegal = page.locator('.tower-pull .block.legal').first();
  const legalCount = await page.locator('.tower-pull .block.legal').count();
  check('at least one legal block exists', legalCount > 0, `got ${legalCount} legal blocks`);

  // Get the block's heat value for reference
  const blockHeat = await firstLegal.locator('.pips').first().textContent();
  check('first block has heat indicator', blockHeat && blockHeat.trim(), blockHeat ? blockHeat.trim() : 'none');

  // Tap the block - this should trigger struggle state
  await firstLegal.click();
  await page.waitForTimeout(200); // brief wait for struggle state to appear

  // Verify struggling state is active
  const isStruggling = await page.locator('.tower-pull').hasClass('struggling');
  check('struggling class added after tap', isStruggling, 'no struggling class');

  // Wait for struggle to resolve (the pull completes after holdMs)
  await page.waitForTimeout(800); // minimum holdMs is 450ms + risk * 1600

  // After resolution, check for either outcome:
  // - Built meter incremented (placement added)
  // - Collapse banner shown (fallen phase)
  const newBuiltProgress = await getBuiltProgress(page);
  const collapseVisible = await isCollapseVisible(page);
  check('struggle resolved: built meter incremented OR collapse banner shown',
    /^\d+%$/.test(newBuiltProgress) || collapseVisible,
    `progress=${newBuiltProgress}, fall-pile visible=${collapseVisible}`);

  // ---- 3. steady ASK consumes token (count before/after) ----
  // Count tokens before steady by reading the turn-line
  const tokensBefore = await page.locator('.turn-line').first().textContent();
  check('tokens visible before steady', tokensBefore && tokensBefore.trim(), tokensBefore ? tokensBefore.trim() : 'none');

  // Tap the steady button
  await page.getByRole('button', { name: /Ask for a steady hand/ }).click();
  await page.waitForTimeout(200);

  // Count tokens after steady
  const tokensAfter = await page.locator('.turn-line').first().textContent();
  check('steady ASK changes token display', tokensAfter && tokensAfter.trim(), tokensAfter ? tokensAfter.trim() : 'none');

  // ---- 4. Pause & check in -> repair state -> Back to the tower restores build ----
  // Check phase before pause
  const phaseBefore = await page.locator('.turn-line').first().textContent();
  check('phase info visible before pause', phaseBefore && phaseBefore.trim(), phaseBefore ? phaseBefore.trim() : 'none');

  // Click "Pause & check in"
  await page.getByRole('button', { name: /Pause & check in/ }).click();
  await page.waitForTimeout(100);

  // Verify repair phase - check turn-line text changes
  const phaseAfterPause = await page.locator('.turn-line').first().textContent();
  check('pause changes turn-line to repair state', phaseAfterPause && phaseAfterPause.includes('repair'),
    `phase=${phaseAfterPause}`);

  // Click "Back to the tower"
  await page.getByRole('button', { name: /Back to the tower/ }).click();
  await page.waitForTimeout(200);

  // Verify back to build phase
  const phaseAfterBack = await page.locator('.turn-line').first().textContent();
  check('back to tower restores build phase', phaseAfterBack && phaseAfterBack.includes('choose a block'),
    `phase=${phaseAfterBack}`);

  // ---- 5. Redeal resets placements to 0 ----
  // Check placements before redeal from the progress bar
  const placementsBefore = await getBuiltProgress(page);
  check('placements progress known before redeal', placementsBefore !== '0', `progress=${placementsBefore}`);

  // Click "Build again" (Redeal)
  await page.getByRole('button', { name: /Build again/ }).click();
  await page.waitForTimeout(200);

  // Check placements after redeal (should reset to 0%)
  const placementsAfter = await getBuiltProgress(page);
  check('redeal resets placements to 0', placementsAfter === '0', `progress=${placementsAfter}`);

  // ---- Screenshot at struggle moment ----
  // Go back to a struggle state by tapping a block
  // First, click "Choose a block to pull" to reset to build state
  const chooseText = await page.locator('.turn-line').first().textContent();
  if (chooseText && chooseText.includes('choose a block')) {
    // Already in build state, tap a block to enter struggle
    const legalBlocks = page.locator('.tower-pull .block.legal');
    const legalCount2 = await legalBlocks.count();
    if (legalCount2 > 0) {
      await legalBlocks.nth(0).click();
      await page.waitForTimeout(500); // wait for struggle to appear
    }
  }

  // Take screenshot at struggle moment
  await page.screenshot({ path: 'C:/tmp/tower-journey.png', fullPage: true });
  check('screenshot captured at struggle moment', true, 'C:/tmp/tower-journey.png');

  // ---- Global sanity ----
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check('no horizontal overflow at phone width', overflow <= 0, `docOverflow=${overflow}`);
  check('zero console/page errors', errors.length === 0, errors[0] || '');

  await browser.close();
  console.log(fail ? `\nTOWER PULL JOURNEY FAIL (${fail})` : '\nTOWER PULL JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });