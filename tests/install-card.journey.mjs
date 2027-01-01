/**
 * Ember install-card journey — first-run install reminder inside Setup's
 * safety rails (collapsed by default: zero fold cost): visible until dismissed/installed, its button only
 * ever enabled by a genuine deferred prompt, dismissal persists, and an
 * `appinstalled` event hides it permanently. Completion of the muse 7756
 * sketch whose Privacy section shipped first (v1 deferred this card for
 * fold-budget safety — it sits below the fold by construction).
 * Run: node tests/install-card.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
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

async function bootSetup(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.waitForTimeout(400);
  await page.getByTestId('names').waitFor({ state: 'visible', timeout: 10000 });
  // the card lives inside the collapsed safety rails (zero closed-state height:
  // the setup fold budget is spent) — open them like a couple would
  await page.locator('.rails-d summary').click();
  await page.waitForTimeout(250);
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await bootSetup(page);

  const card = page.getByTestId('install-card');
  check('install card shows on first-run setup', (await card.count()) === 1);
  if (await card.count()) await card.scrollIntoViewIfNeeded();
  check('install card is visible after scroll', await card.isVisible().catch(() => false));

  const btn = page.getByTestId('install-card-btn');
  const preStash = await page.evaluate(() => !!(window).__emberInstallPrompt);
  const preDisabled = await btn.evaluate((el) => el.disabled).catch(() => null);
  check('card button enabled iff a real deferred prompt is captured', preDisabled === !preStash, `stash=${preStash} disabled=${preDisabled}`);

  if (!preStash && (await btn.count()) === 1) {
    await page.evaluate(() => {
      const e = new Event('beforeinstallprompt');
      e.preventDefault = () => {};
      e.prompt = async () => { window.__emberPromptCalled = (window.__emberPromptCalled || 0) + 1; };
      e.userChoice = Promise.resolve({ outcome: 'dismissed', platform: 'web' });
      window.dispatchEvent(e);
    });
    await page.waitForFunction(() => !document.querySelector('[data-testid="install-card-btn"]')?.disabled, null, { timeout: 5000 }).catch(() => {});
    check('card button enables on the deferred event', !(await btn.evaluate((el) => el.disabled).catch(() => true)));
    await btn.click().catch(() => {});
    await page.waitForTimeout(400);
    check('card prompt invoked exactly once', (await page.evaluate(() => window.__emberPromptCalled || 0)) === 1);
  }

  // dismiss persists across reload
  await page.getByTestId('install-card-dismiss').click().catch(() => {});
  await page.waitForTimeout(300);
  check('dismiss hides the card', (await card.count()) === 0);
  await bootSetup(page);
  check('dismissal persists across reload', (await page.getByTestId('install-card').count()) === 0);

  // appinstalled hides it permanently (even with the dismiss flag cleared)
  await page.evaluate(() => {
    localStorage.removeItem('ember.install-card-dismissed');
    window.dispatchEvent(new Event('appinstalled'));
  });
  await bootSetup(page);
  check('installed state hides the card on later boots', (await page.getByTestId('install-card').count()) === 0);

  check('zero page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nINSTALL CARD JOURNEY FAIL (${fail})` : '\nINSTALL CARD JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
