/**
 * Dialog focus journey (support #46): the release dialog is a REAL modal —
 * use:dialogFocus focuses the first action on open, traps Tab inside, and
 * Escape closes + restores focus to the star. Pin all three behaviors.
 * The dock more-sheet is pinned the same way: focus-in, inert background,
 * Escape close + focus restore.
 *
 * Setup uses clicks/fills (this journey pins DIALOG behavior, not input
 * modality — keyboard-only setup is tests/keyboard-flow.journey.mjs).
 * Needs preview at BASE. PORT DISCIPLINE: isolation port + chunk verify.
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4181';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(page);
await page.getByTestId('name-a').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
await page.getByTestId('name-a').fill('Ava');
await page.getByTestId('name-b').fill('Ben');
// Adult consent renders only for adult vibes (mixup includes adult decks).
await page.getByTestId('mode-mixup').click();
await page.getByTestId('adult-consent').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
await page.getByTestId('adult-consent').check();
await page.getByTestId('start').click();
await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
check('play reached', await page.getByTestId('card-announce').textContent().then((t) => !!t?.trim()).catch(() => false));

// --- Release dialog: focus-in on open, Tab trap, Escape + restore.
await page.getByTestId('release').click();
await page.getByTestId('release-pop').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
check('release pop opened', await page.getByTestId('release-pop').isVisible().catch(() => false));
const inPop = () => page.evaluate(() => {
  const pop = document.getElementById('release-pop');
  return !!pop?.contains(document.activeElement);
});
check('focus moved inside release dialog on open', await inPop());
let trapped = true;
for (let i = 0; i < 6; i++) {
  await page.keyboard.press('Tab');
  if (!(await inPop())) { trapped = false; break; }
}
check('Tab cycles INSIDE release dialog (trap)', trapped);
await page.keyboard.press('Escape');
await page.getByTestId('release-pop').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
const closed = await page.getByTestId('release-pop').isVisible().catch(() => false);
check('Escape closes release dialog', !closed);
const restored = await page.evaluate(() =>
  document.activeElement?.getAttribute('data-testid') === 'release');
check('Escape restores focus to the release star', restored);

// --- Dock more-sheet: a real modal too — focus in, background inert,
// Escape closes and restores focus to the toggle.
await page.getByTestId('dock-more').click();
await page.getByTestId('dock-sheet').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
check('dock sheet opens', await page.getByTestId('dock-sheet').isVisible().catch(() => false));
const sheetState = await page.evaluate(() => {
  const sh = document.querySelector('[data-testid="dock-sheet"]');
  const toggle = document.querySelector('[data-testid="dock-more"]');
  return { focusIn: !!sh?.contains(document.activeElement), toggleInert: !!toggle?.closest('[inert]') };
});
check('focus moved inside dock sheet on open', sheetState.focusIn);
check('background is inert while dock sheet is open', sheetState.toggleInert);
await page.keyboard.press('Escape');
await page.getByTestId('dock-sheet').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
check('Escape closes dock sheet', !(await page.getByTestId('dock-sheet').isVisible().catch(() => false)));
const sheetRestored = await page.evaluate(() => ({
  focused: document.activeElement?.getAttribute('data-testid') === 'dock-more',
  inertLeft: !!document.querySelector('[data-testid="dock-more"]')?.closest('[inert]'),
}));
check('Escape restores focus to dock-more and lifts inert', sheetRestored.focused && !sheetRestored.inertLeft, sheetRestored);

check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
await browser.close();
console.log(`dialog-focus: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
