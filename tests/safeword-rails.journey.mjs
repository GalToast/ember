/**
 * Safeword-rails reachability journey (UX50 item 5, device finding #8449).
 *
 * Bug: on short viewports (<661px height) `.go-row .rails { display:none }`
 * hid the ENTIRE safety-rails section — including the safeword input — while
 * the hint text told couples to "set one in the safety rails". The input was
 * unreachable exactly when required. Fix: `.go-row.reserve .rails` stays
 * displayed while safewordRequired && !safeword (reserve tracks that state).
 *
 * Run: BASE=http://127.0.0.1:4192 node scripts/run-journeys.mjs --only=safeword-rails
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4192';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'ok' : 'FAIL'}  ${name}` + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 600 } }); // < 661px: rails would hide
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
await stepThroughSplash(page);
await page.getByTestId('mode-extreme').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});

// Pick Extreme (auto-lifts ceiling to 8 → level>=7 cards in pool → safeword required)
await page.getByTestId('mode-extreme').click({ timeout: 8000 });
await page.getByTestId('adult-consent').waitFor({ state: 'attached', timeout: 8000 }).catch(() => {});
await acceptAdultConsent(page);
await page.getByTestId('safeword-hint').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});

const hintVisible = await page.getByTestId('safeword-hint').isVisible().catch(() => false);
check('safeword hint shows (required + missing)', hintVisible);

const railsVisible = await page.getByTestId('rails').isVisible().catch(() => false);
check('rails section VISIBLE at 600px height while safeword required (the bug)', railsVisible);

// Open the disclosure and use the field like a person would
await page.getByTestId('rails').locator('summary').click();
await page.getByTestId('safeword-input').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
const input = page.getByTestId('safeword-input');
check('safeword input visible after opening rails', await input.isVisible());
await input.click();
await page.keyboard.type('ember');
await page.waitForFunction(() => document.querySelector('[data-testid="safeword-input"]')?.value === 'ember' && !document.querySelector('[data-testid="safeword-hint"]'), null, { timeout: 5000 }).catch(() => {});
const val = await input.inputValue();
check('safeword input accepts typing', val === 'ember', val);
const hintAfter = await page.getByTestId('safeword-hint').count();
check('hint clears once safeword is set', hintAfter === 0, `count=${hintAfter}`);
const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'safeword-input');
check('safeword input takes focus', focused);
check('zero page errors', errors.length === 0, errors[0] || '');

await browser.close();
console.log(fail ? `\nSAFEWORD-RAILS JOURNEY FAIL (${fail})` : '\nSAFEWORD-RAILS JOURNEY PASS');
process.exit(fail ? 1 : 0);
