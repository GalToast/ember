/**
 * Ember FLAG_SECURE cold-start journey — a saved secure preference must be
 * applied when the app boots, without requiring a visit to Privacy.
 * Run: node tests/secure-boot.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';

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

async function openWithBootState(browser, { secure = false, bridge = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push('console: ' + message.text());
  });

  await page.addInitScript(({ secure, bridge }) => {
    if (secure) localStorage.setItem('ember.secure', '1');
    if (bridge) {
      window.EmberPrivacy = {
        calls: [],
        setSecure(value) { this.calls.push(value); },
      };
    }
  }, { secure, bridge });

  await page.goto(BASE, { waitUntil: 'networkidle' });

  await (await import("./lib/splash.mjs")).passAgeGate(page);
  return { context, page, errors };
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });

  const seeded = await openWithBootState(browser, { secure: true });
  await seeded.page.waitForFunction(() => !!window.EmberPrivacy, null, { timeout: 5000 });
  const seededCalls = await seeded.page.evaluate(() => window.EmberPrivacy.calls);
  const trueCalls = seededCalls.filter((value) => value === true);
  check(
    'stored secure preference calls setSecure(true) exactly once at boot',
    trueCalls.length === 1,
    `calls=${JSON.stringify(seededCalls)}`,
  );
  check(
    'boot applies secure preference without false calls',
    seededCalls.length === 1 && trueCalls.length === 1,
    `calls=${JSON.stringify(seededCalls)}`,
  );
  check(
    'Privacy is not visited during the boot assertion',
    (await seeded.page.getByTestId('privacy-screen').count()) === 0,
  );
  check('seeded boot has zero page errors', seeded.errors.length === 0, seeded.errors[0] || '');

  const control = await openWithBootState(browser);
  const controlCalls = await control.page.evaluate(() => window.EmberPrivacy.calls);
  check(
    'fresh context without ember.secure never calls setSecure(true)',
    !controlCalls.includes(true),
    `calls=${JSON.stringify(controlCalls)}`,
  );
  check('control boot has zero page errors', control.errors.length === 0, control.errors[0] || '');

  const missingBridge = await openWithBootState(browser, { secure: true, bridge: false });
  check(
    'stored secure preference tolerates a missing native bridge',
    missingBridge.errors.length === 0,
    missingBridge.errors[0] || '',
  );

  await browser.close();
  console.log(fail ? `\nSECURE BOOT JOURNEY FAIL (${fail})` : '\nSECURE BOOT JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((error) => {
  console.error('journey error:', error.message);
  process.exit(2);
});
