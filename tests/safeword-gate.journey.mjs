/**
 * Ember safeword-gate journey — level 7+ cards cannot deal until the couple has
 * set a safeword (P0, 50-audit: ADULT_GATE/NEGOTIATION_GATE were referenced nowhere,
 * and the card reminder only rendered when a safeword ALREADY existed).
 * Run: node tests/safeword-gate.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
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

async function fresh(page, { mode = 'mixup', heat = 6 } = {}) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  if (mode !== 'mixup') await page.getByTestId(`mode-${mode}`).click();
  const rail = page.getByTestId('heat-matrix-track');
  await rail.waitFor({ timeout: 8000 });
  await rail.focus();
  await page.keyboard.press(heat >= 6 ? 'End' : 'Home');
  let now = Number(await rail.getAttribute('aria-valuenow'));
  while (now !== Number(heat)) {
    await page.keyboard.press(now < Number(heat) ? 'ArrowRight' : 'ArrowLeft');
    now = Number(await rail.getAttribute('aria-valuenow'));
  }
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  // ---- A: Extreme (every card level 7-10) with NO safeword set ----
  await fresh(page, { mode: 'extreme', heat: 7 });
  await acceptAdultConsent(page);
  check('setup hints a safeword is needed at heat 7+', await page.getByTestId('safeword-hint').count() === 1);
  await page.locator('.rails-d summary').click();
  await page.getByTestId('safeword-input').waitFor({ state: 'visible', timeout: 5000 });
  check('setup rails expose a safeword field', await page.getByTestId('safeword-input').count() === 1);
  await page.locator('.rails-d summary').click(); // collapse again

  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="safeword-gate"], [data-testid="card"]'), null, { timeout: 10000 }).catch(() => {});
  const splashBegin = page.getByTestId('begin');
  if (await splashBegin.count()) await splashBegin.click();
  await page.waitForFunction(
    () => document.querySelector('[data-testid="safeword-gate"]') || document.querySelector('[data-testid="card"]'),
    null, { timeout: 10000 },
  );
  await page.getByTestId('safeword-gate').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  check('first level-7+ deal is HELD at the safeword gate', await page.getByTestId('safeword-gate').count() === 1);
  check('no card is rendered while gated', (await page.getByTestId('card').count()) === 0);

  // Focus management (#46): gate takes focus on open; Tab cycles INSIDE the dialog.
  const gateFocus = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
  check('gate input takes focus on open', gateFocus === 'safeword-gate-input', gateFocus);
  const gateIds = new Set(['safeword-gate-input', 'safeword-gate-set', 'safeword-gate-under', 'safeword-gate-end']);
  let escaped = false;
  for (let i = 0; i < 6; i++) {
    const prevFocus = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
    await page.keyboard.press('Tab');
    await page.waitForFunction((p) => (document.activeElement?.getAttribute('data-testid') || '') !== p, prevFocus, { timeout: 2000 }).catch(() => {});
    const id = await page.evaluate(() => document.activeElement?.getAttribute('data-testid') || '');
    if (!gateIds.has(id)) { escaped = id; break; }
  }
  check('Tab cycles inside the gate (no escape)', escaped === false, String(escaped));

  // the dock must not be able to deal past the gate. The gate is a real modal
  // (dialogFocus inerts the background), so Next is inert and a real hit-test
  // click lands on the stage — force:true performs that hit test instead of
  // waiting forever for actionability. Handler guard covers synthetic clicks.
  if (await page.getByTestId('next').count()) {
    const nextInert = await page.evaluate(() =>
      !!document.querySelector('[data-testid="next"]')?.closest('[inert]'));
    check('dock Next is inert while gate is open', nextInert);
    await page.getByTestId('next').click({ force: true }).catch(() => {});
    await page.evaluate(() => document.querySelector('[data-testid="next"]')?.click());
    await page.waitForTimeout(300);
  }
  check('Next cannot bypass the gate', (await page.getByTestId('card').count()) === 0 && (await page.getByTestId('safeword-gate').count()) === 1);

  // set the safeword at the gate -> the held card deals, reminder strip shows the word
  await page.getByTestId('safeword-gate-input').fill('amber');
  await page.getByTestId('safeword-gate-set').click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 8000 });
  check('setting the safeword releases the held card', true);
  check('gate is gone after setting', (await page.getByTestId('safeword-gate').count()) === 0);
  check('safeword reminder names the word on the level-7+ card', /amber/i.test((await page.getByTestId('card').textContent()) || ''));

  // ---- B: persisted — reload resumes WITHOUT re-gating ----
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByRole('button', { name: /resume/i }).waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  await page.getByRole('button', { name: /resume/i }).click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  check('resumed night does not re-gate (safeword persisted)', (await page.getByTestId('safeword-gate').count()) === 0);
  check('resumed card still names the safeword', /amber/i.test((await page.getByTestId('card').textContent()) || ''));

  // ---- C2: stay-under escape — Extreme pool empties at ceiling 6 -> warm celebration ----
  await fresh(page, { mode: 'extreme', heat: 7 });
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="safeword-gate"], [data-testid="card"]'), null, { timeout: 10000 }).catch(() => {});
  const beginU = page.getByTestId('begin');
  if (await beginU.count()) await beginU.click();
  await page.getByTestId('safeword-gate').waitFor({ state: 'visible', timeout: 8000 });
  await page.keyboard.press('Escape'); // #46: Escape = stay-under (safe default)
  await page.waitForFunction(() => !document.querySelector('[data-testid="safeword-gate"]'), null, { timeout: 8000 }).catch(() => {});
  check('stay-under clears the gate without a safeword', (await page.getByTestId('safeword-gate').count()) === 0);
  check('stay-under on extreme-only ends warm (celebration) or deals a low card', (await page.getByTestId('celebration').count()) === 1 || (await page.getByTestId('card').count()) === 1);

  // ---- C: chill control — no level-7 pool, no gate ----
  await fresh(page, { mode: 'chill' });
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="card"]'), null, { timeout: 10000 }).catch(() => {});
  const begin2 = page.getByTestId('begin');
  if (await begin2.count()) await begin2.click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 10000 });
  check('chill night deals with no gate', (await page.getByTestId('safeword-gate').count()) === 0);

  check('zero page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nSAFEWORD GATE JOURNEY FAIL (${fail})` : '\nSAFEWORD GATE JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
