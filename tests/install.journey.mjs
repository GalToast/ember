/**
 * Ember install-path journey — stranger install flow lives on Privacy:
 * a REAL beforeinstallprompt affordance (enabled only by a genuine deferred
 * event, one-shot) plus honest manual/APK guide copy (sideload-only, no
 * store claim). Pre-fix: no handling existed anywhere (grep: zero hits).
 * Run: node tests/install.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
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
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.waitForTimeout(400);
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');

  await (await dockOpen(page, 'privacy-open')).click();
  await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 5000 });

  check('install section present on Privacy', (await page.getByTestId('install-section').count()) === 1);
  const guide = (await page.getByTestId('install-guide').textContent()) || '';
  check('guide covers Add to Home Screen (manual path)', /add to home screen/i.test(guide));
  // 2026-12-30 (pi-main, #481): the shipped copy (Privacy.svelte:385) reads "installed directly
  // by the makers, not from a store" — same honesty, different wording than the bare token
  // "sideload". Accept either phrasing; the assertion's intent (APK honesty) is unchanged.
  check('guide is honest about the APK (sideload, no store)',
    /sideload|makers, not from a store|not from a store/i.test(guide));

  const btn = page.getByTestId('install-pwa');
  check('install button exists', (await btn.count()) === 1);
  const preStash = await page.evaluate(() => !!(window).__emberInstallPrompt);
  const preDisabled = await btn.evaluate((el) => el.disabled).catch(() => null);
  check('button enabled iff a real deferred prompt is captured', preDisabled === !preStash, `stash=${preStash} disabled=${preDisabled}`);

  if (!preStash && (await btn.count()) === 1) {
    // simulate the browser's deferred-prompt event with a counting prompt() stub
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt');
      e.preventDefault = () => {};
      e.prompt = async () => { window.__emberPromptCalled = (window.__emberPromptCalled || 0) + 1; };
      e.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
      window.dispatchEvent(e);
    });
    await page.waitForFunction(() => !document.querySelector('[data-testid="install-pwa"]')?.disabled, null, { timeout: 5000 }).catch(() => {});
    check('button enables once the deferred event arrives', !(await btn.evaluate((el) => el.disabled).catch(() => true)));
    await btn.click().catch(() => {});
    await page.waitForTimeout(400);
    const called = await page.evaluate(() => window.__emberPromptCalled || 0);
    check('clicking invokes the deferred prompt exactly once', called === 1, String(called));
    const postDisabled = await btn.evaluate((el) => el.disabled).catch(() => null);
    check('deferred prompt is one-shot (disabled after use)', postDisabled === true, String(postDisabled));
  }

  // appinstalled flips the section to its installed state
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await page.waitForTimeout(400);
  check('installed state replaces the button', (await btn.count()) === 0);
  check('installed hint confirms', /installed/i.test((await page.getByTestId('install-pwa-hint').textContent()) || ''));

  check('zero page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nINSTALL JOURNEY FAIL (${fail})` : '\nINSTALL JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
