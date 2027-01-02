/**
 * Tower Pull journey — prototype surface (not roster-registered yet).
 *_select → hold-to-pull (tremble) → steady/cool tokens → pause/resume → redeal.
 * Interaction contract (eeec060): tap block = select (aria-pressed), PULL is
 * press-and-hold (release commits with peak tremble; <250ms aborts free).
 * Run: BASE=http://127.0.0.1:5217 node tests/tower-pull.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
// Pin the tower's roll so the controls' enabled state is reproducible (TowerPull reads window.__towerRoll).
await page.addInitScript(() => { window.__towerRoll = () => 0.5; });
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
    const t = (el?.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
    return t ? Number(t[1]) * 100 : 0;
  });
const turnText = async () => ((await page.locator('.tower-pull .turn-line').textContent()) || '').trim();
const btnText = async (re) => {
  const loc = page.getByRole('button', { name: re }).first();
  return ((await loc.textContent()) || '').trim();
};
const tokensLeft = async (re) => {
  const t = await btnText(re);
  const m = t.match(/\((\d+) left\)/);
  return m ? Number(m[1]) : -1;
};
async function ensureBuild() {
  const t = await turnText();
  if (t.includes('fell')) {
    await page.getByRole('button', { name: /Rebuild together/ }).click();
    await page.waitForTimeout(250);
  }
}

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

// ---- select + hold-to-pull --------------------------------------------------
const firstLegal = page.locator('.tower-pull .block.legal').first();
await firstLegal.click();
await page.waitForTimeout(200);
check('tap selects block (aria-pressed)', (await firstLegal.getAttribute('aria-pressed')) === 'true');
const pullLabel = await btnText(/Hold to pull/);
check('pull button shows risk after select', /% risk/.test(pullLabel), pullLabel);

const pullBtn = page.getByRole('button', { name: /Hold to pull|Let go to pull/ }).first();
await pullBtn.scrollIntoViewIfNeeded();
const box = await pullBtn.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
// Wait for the hold to engage before timing it: on a loaded runner pointerdown+pointerup can dispatch
// back-to-back in one task (< the 250 ms minimum hold) and the release becomes a free abort.
await page.locator('.tower-pull .tower-wrap.struggling').waitFor({ state: 'attached', timeout: 4000 }).catch(() => {});
await page.waitForTimeout(2000); // KEPT ON PURPOSE: the hold duration is the interaction the app requires
check('hold engages struggling state', await page.locator('.tower-pull .tower-wrap').evaluate((el) => el.classList.contains('struggling')));
const trembleNow = await page.locator('.tower-pull [role="meter"][aria-label="Tower steadiness"]').getAttribute('aria-valuenow');
check('tremble meter rises while holding', Number(trembleNow) > 0, trembleNow);
await page.screenshot({ path: 'C:/tmp/tower-journey.png', fullPage: true });
await page.mouse.up();
// Wait for the release to actually resolve (placement or collapse beat) —
// the turn-line/fall-pile update can lag the mouse.up by >400ms.
await page.waitForFunction(() => {
  const el = document.querySelector('.tower-pull .bar-fill');
  const t = (el?.getAttribute('style') || '').match(/scaleX\(([\d.]+)\)/);
  const built = t ? Number(t[1]) * 100 : 0;
  const pile = document.querySelector('.tower-pull .fall-pile');
  const fellVisible = !!pile && pile.offsetParent !== null;
  const fell = /fell/.test(document.querySelector('.tower-pull .turn-line')?.textContent || '');
  return built > 0 || fellVisible || fell;
}, null, { timeout: 10000 }).catch(() => {});
const fell = (await turnText()).includes('fell');
const placed = (await builtPct()) > 0;
check('release resolves: placement OR collapse', placed || fell, `built=${await builtPct()} fell=${fell}`);
if (!fell) check('turn flips after placement', /Player B/.test(await turnText()), await turnText());
await ensureBuild();

// ---- abort is free ----------------------------------------------------------
await page.locator('.tower-pull .block.legal').first().click();
await page.waitForTimeout(150);
const beforeAbort = await builtPct();
const abortBtn = page.getByRole('button', { name: /Hold to pull/ }).first();
await abortBtn.scrollIntoViewIfNeeded();
const ab = await abortBtn.boundingBox();
await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2);
await page.mouse.down();
await page.mouse.up(); // <250ms = abort
await page.waitForTimeout(300);
check('quick tap aborts free (no placement consumed)', (await builtPct()) === beforeAbort && !(await turnText()).includes('fell'));

// ---- COOL + STEADY tokens ----------------------------------------------------
// (selection toggles on tap; COOL on a heat-1 block correctly no-ops, so pick a hot one)
{
  const legalBlocks = page.locator('.tower-pull .block.legal');
  const labels = await legalBlocks.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') || ''));
  const hotIdx = labels.findIndex((l) => /heat (?:[4-9]|10)/.test(l));
  check('a heat>=4 legal block exists for COOL', hotIdx >= 0, labels[hotIdx] || 'none');
  await legalBlocks.nth(Math.max(0, hotIdx)).click();
  await page.waitForTimeout(150);
}
const coolBefore = await tokensLeft(/Cool it down/);
await page.getByRole('button', { name: /Cool it down/ }).click();
await page.waitForTimeout(200);
const coolAfter = await tokensLeft(/Cool it down/);
check('COOL spends a token', coolBefore > 0 && coolAfter === coolBefore - 1, `${coolBefore}->${coolAfter}`);

const steadyBefore = await tokensLeft(/steady hand/);
await page.getByRole('button', { name: /Ask for a steady hand/ }).click();
await page.waitForTimeout(200);
const steadyAfter = await tokensLeft(/steady hand/);
check('STEADY spends a token', steadyBefore > 0 && steadyAfter === steadyBefore - 1, `${steadyBefore}->${steadyAfter}`);

// ---- pause / resume -----------------------------------------------------------
await page.getByRole('button', { name: /Pause & check in/ }).click();
await page.waitForTimeout(200);
check('pause shows repair state', (await turnText()).includes('Paused'));
await page.getByRole('button', { name: /Back to the tower/ }).click();
await page.waitForTimeout(200);
check('resume returns to build', (await turnText()).includes('choose a block'));

// ---- redeal -------------------------------------------------------------------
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
