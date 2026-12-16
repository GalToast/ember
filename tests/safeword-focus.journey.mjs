/**
 * Safeword-focus journey (#8449 sev4): at Extreme vibe (level 7-10, ceiling
 * auto-8) with no safeword set, the hint must lead to a focusable, typeable
 * safeword input. Pre-fix: hint is inert text and the input sits inside a
 * collapsed <details> — unreachable as presented.
 * Run: node tests/safeword-focus.journey.mjs (needs preview on :4184)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4184';
let fail = 0;
const check = (name, cond, detail) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
};

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.waitForTimeout(500);
  await page.locator('[data-testid="name-a"]').fill('Fred');
  await page.locator('input[placeholder="Their name"]').fill('Christen');
  await page.waitForTimeout(600);
  await page.locator('[data-testid="mode-extreme"]').click();
  await page.waitForTimeout(800);
  const consent = page.locator('[data-testid="adult-consent"]');
  if (await consent.count()) await consent.check();
  await page.waitForTimeout(600);

  const hintShown = await page.waitForFunction(() =>
    !!document.querySelector('[data-testid="safeword-hint"]'), null, { timeout: 10000 })
    .then(() => true).catch(() => false);
  check('safeword hint shown (Extreme, empty safeword)', hintShown);

  const input = page.locator('[data-testid="safeword-input"]');
  const railsOpen0 = await page.evaluate(() =>
    document.querySelector('details.rails-d')?.hasAttribute('open') ?? false);

  // Path A (the user path #8449): follow the hint as presented.
  await page.locator('[data-testid="safeword-hint"]').click();
  await page.waitForTimeout(600);
  const railsOpen1 = await page.evaluate(() =>
    document.querySelector('details.rails-d')?.hasAttribute('open') ?? false);
  check('PATH A: hint opens the safety rails', railsOpen1, `was=${railsOpen0}`);
  let typedA = false;
  try {
    await input.click({ timeout: 2500 });
    await page.keyboard.type('lantern');
    typedA = (await input.inputValue().catch(() => '')).length > 0
      && await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'safeword-input');
  } catch { typedA = false; }
  check('PATH A: safeword input focusable+typeable via hint path', typedA);

  // Path B (regression): manual rails open still works.
  if (!railsOpen1) await page.locator('details.rails-d summary').click();
  await input.fill('').catch(() => {});
  await page.waitForTimeout(300);
  let typedB = false;
  try {
    await input.click({ timeout: 2500 });
    await page.keyboard.type('ember');
    typedB = (await input.inputValue().catch(() => '')).length > 0;
  } catch { typedB = false; }
  check('PATH B: rails-open manual path still typeable', typedB);

  check('no pageerrors', errors.length === 0, errors.join(' | '));
  await ctx.close();
  await browser.close();
  console.log(fail === 0 ? '\nALL SAFEFOCUS CHECKS PASS' : `\n${fail} SAFEFOCUS CHECK(S) FAILED`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
