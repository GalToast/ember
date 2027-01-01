/**
 * Tower Pull journey — prototype surface (not roster-registered yet).
 * Flow: boot -> games hub -> tower -> pull mode -> tap a legal block (auto-extraction)
 * -> steady token -> pause/resume -> redeal.
 *
 * Interaction contract (current — TowerPull.svelte + lib/minigames/tower-pull.ts):
 * tapping a legal block starts an AUTO-RESOLVING extraction. The block enters a
 * `held` state (tower-wrap gains `struggling`) and resolves on a risk-scaled timer
 * (450ms + risk*1600) to a placement (placements++, turn flips) or a collapse
 * (phase 'fallen'). There is NO press-and-hold gesture, NO aria-pressed, NO separate
 * pull button, and NO tremble meter on the current surface — the old eeec060 contract
 * (tap -> aria-pressed -> "Hold to pull" press-and-hold) is gone, and the COOL token
 * button no longer exists. Outcomes draw Math.random, so this suite asserts the
 * resolution is *either* a placement or a collapse and gates the turn-flip check on
 * the placement branch.
 *
 * Run: BASE=http://127.0.0.1:4198 node tests/tower-pull.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const builtPct = async () =>
  page.locator('.tower-pull .bar-fill').first().evaluate((el) => {
    const m = (el.getAttribute('style') || '').match(/width:\s*(\d+)%/);
    return m ? Number(m[1]) : 0;
  });
// Placements counter straight off the Built meter's aria-label ("Placements X of Y"),
// robust to a large summitAt where the bar width would round to 0.
const placementsNow = async () => {
  const al = (await page.locator('.tower-pull .meter.grow').getAttribute('aria-label')) || '';
  const m = al.match(/Placements (\d+) of/);
  return m ? Number(m[1]) : 0;
};
const turnText = async () => ((await page.locator('.tower-pull .turn-line').textContent()) || '').trim();
const btnText = async (re) => ((await page.getByRole('button', { name: re }).first().textContent()) || '').trim();
const tokensLeft = async (re) => {
  const m = (await btnText(re)).match(/\((\d+) left\)/);
  return m ? Number(m[1]) : -1;
};
async function ensureBuild() {
  const t = await turnText();
  if (t.includes('fell')) {
    await page.getByRole('button', { name: /Rebuild together/ }).click();
    await page.waitForTimeout(250);
  }
}
// Block until an in-flight extraction auto-resolves (the struggling class clears).
const waitExtraction = () =>
  page.waitForFunction(() => !document.querySelector('.tower-pull .tower-wrap.struggling'), null, { timeout: 6000 });

// ---- boot: splash -> hub -> prototype -------------------------------------
await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
await page.getByTestId('games-tower').click();
await page.getByTestId('tower-chooser-veil').waitFor({ state: 'visible', timeout: 3000 });
await page.getByTestId('tower-mode-pull').click();
await page.getByTestId('tower-veil').waitFor({ state: 'visible', timeout: 5000 });
const totalBlocks = await page.locator('.tower-pull .block').count();
check('tower renders 54 blocks', totalBlocks === 54, totalBlocks);
const legalCount = await page.locator('.tower-pull .block.legal').count();
check('legal pulls = all but top row (51)', legalCount === 51, legalCount);
check('built starts at 0%', (await builtPct()) === 0);

// ---- tap starts an auto-resolving extraction -------------------------------
const placementsBefore = await placementsNow();
const firstLegal = page.locator('.tower-pull .block.legal').first();
await firstLegal.click();
await page.waitForTimeout(120); // hold is >=450ms, so the block is still mid-struggle here
check('tap puts the tower in the struggling state', (await page.locator('.tower-pull .tower-wrap.struggling').count()) === 1);
check('exactly one block is held mid-extraction', (await page.locator('.tower-pull .block.held').count()) === 1);
await waitExtraction();
const fell = (await turnText()).includes('fell');
const placed = (await placementsNow()) > placementsBefore;
check('extraction resolves: placement OR collapse', placed || fell, `placed=${placed} fell=${fell}`);
if (!fell) check('turn flips after placement', /Player B/.test(await turnText()), await turnText());
await ensureBuild();

// ---- (removed) abort-is-free ------------------------------------------------
// The eeec060 press-and-hold abort (<250ms = free abort) no longer exists: a tap
// always starts a full auto-resolving extraction and Pause is disabled mid-extraction,
// so there is no current-surface behavior to rewrite this section against.

// ---- STEADY token -----------------------------------------------------------
// The COOL token is gone from the surface; "Ask for a steady hand" is the only
// consumable. steady() decrements tokens[turn] and damps wobble.
const steadyBefore = await tokensLeft(/steady hand/);
check('steady token starts available', steadyBefore > 0, steadyBefore);
await page.getByRole('button', { name: /Ask for a steady hand/ }).click();
await page.waitForTimeout(200);
const steadyAfter = await tokensLeft(/steady hand/);
check('STEADY spends a token', steadyAfter === steadyBefore - 1, `${steadyBefore}->${steadyAfter}`);

// ---- pause / resume ----------------------------------------------------------
await page.getByRole('button', { name: /Pause & check in/ }).click();
await page.waitForTimeout(200);
check('pause shows repair state', (await turnText()).includes('Paused'));
await page.getByRole('button', { name: /Back to the tower/ }).click();
await page.waitForTimeout(200);
check('resume returns to build', (await turnText()).includes('choose a block'));

// ---- redeal ------------------------------------------------------------------
await page.getByRole('button', { name: /^Redeal$/ }).click();
await page.waitForTimeout(250);
check('redeal resets built to 0%', (await builtPct()) === 0);

// ---- global sanity -------------------------------------------------------------
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow at phone width', overflow <= 0, overflow);
check('zero page errors', errors.length === 0, errors[0] || '');

await browser.close();
console.log(fail ? `\nTOWER PULL JOURNEY FAIL (${fail})` : '\nTOWER PULL JOURNEY PASS');
process.exit(fail ? 1 : 0);
