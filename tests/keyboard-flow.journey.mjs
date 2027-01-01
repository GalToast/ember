/**
 * Keyboard-only journey (support #15): the full setup -> play loop driven
 * exclusively by Tab/Enter/Space/arrows/typing — no mouse, no JS clicks.
 *
 * Asserts: splash CTA reachable+activatable by keyboard; name inputs take
 * typed text via Tab stops; a vibe tile selects via Enter (aria-pressed);
 * the heat slider steps via arrows; Start enables and launches play;
 * Next advances the card by keyboard; every asserted stop shows a visible
 * focus indicator (outline or shadow) while focused.
 *
 * Needs: preview at BASE (staticDev=1 local decks; no store needed).
 * PORT DISCIPLINE: isolation preview port + chunk-hash verify (see
 * rooms-double-submit header).
 */
import { chromium } from 'playwright';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();

const active = () => page.evaluate(() => {
  const a = document.activeElement;
  if (!a || a === document.body) return { tag: 'body' };
  const cs = getComputedStyle(a);
  return {
    tag: a.tagName.toLowerCase(),
    testid: a.getAttribute('data-testid') || '',
    id: a.id || '',
    type: a.getAttribute('type') || '',
    pressed: a.getAttribute('aria-pressed'),
    value: a.value ?? '',
    focusVisible: cs.outlineStyle !== 'none' && cs.outlineWidth !== '0px' || cs.boxShadow !== 'none',
  };
});

/** Tab until pred(descriptor) true; returns descriptor or null. */
async function tabUntil(pred, label, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const d = await active();
    if (pred(d)) return d;
  }
  check(`tab reaches ${label}`, false, await active());
  return null;
}

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
const { passAgeGate } = await import('./lib/splash.mjs');
await passAgeGate(page);
await page.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 15000 }).catch(() => {});

// Splash: Tab to the begin CTA and Enter it (keyboard only).
const begin = await tabUntil((d) => d.testid === 'begin', 'splash begin');
if (begin) {
  check('splash begin shows visible focus', begin.focusVisible, begin);
  await page.keyboard.press('Enter');
  await page.locator('[data-testid="name-a"]').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
}

// Names via Tab + typing.
const na = await tabUntil((d) => d.testid === 'name-a', 'name-a input');
if (na) {
  check('name-a shows visible focus', na.focusVisible, na);
  await page.keyboard.type('Ava');
  check('name-a took typed text', (await active()).value === 'Ava');
}
const nb = await tabUntil((d) => d.testid === 'name-b', 'name-b input');
if (nb) {
  await page.keyboard.type('Ben');
  check('name-b took typed text', (await active()).value === 'Ben');
}

// Vibe tile via Tab + Enter; aria-pressed flips.
const vibe = await tabUntil((d) => d.testid === 'mode-mixup', 'mixup vibe tile');
if (vibe) {
  check('vibe tile shows visible focus', vibe.focusVisible, vibe);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('[data-testid="mode-mixup"]')?.getAttribute('aria-pressed') === 'true', null, { timeout: 5000 }).catch(() => {});
  const pressed = await page.getByTestId('mode-mixup').getAttribute('aria-pressed');
  check('vibe selected by keyboard (aria-pressed)', pressed === 'true', pressed);
}

// Heat slider (role=slider rail in HeatMatrix) via Tab + arrows.
const slider = await tabUntil((d) => d.testid === 'heat-matrix-track', 'heat slider rail');
if (slider) {
  // (rail itself has no outline; ring is on .mx-handle — asserted below)
  const valuenow = () => page.getByTestId('heat-matrix-track').getAttribute('aria-valuenow');
  const before = Number(await valuenow());
  // Step DOWN: raising to 7+ trips the safeword gate (Start disabled) — by design.
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  const after = Number(await valuenow());
  check('heat slider steps by keyboard arrows', after < before, { before, after });
  // Focus ring lives on the handle child (.mx-rail:focus-visible .mx-handle),
  // not the rail itself — assert the handle gains a shadow/outline.
  const handleRing = await page.evaluate(() => {
    const h = document.querySelector('.mx-rail .mx-handle');
    if (!h) return false;
    const cs = getComputedStyle(h);
    return cs.boxShadow !== 'none' || cs.outlineStyle !== 'none';
  });
  check('heat slider handle shows focus ring', handleRing);
}

// Adult-consent checkbox gates Start (18+ confirm) — Space it by keyboard.
const consent = await tabUntil((d) => d.testid === 'adult-consent', 'adult consent checkbox');
if (consent) {
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('[data-testid="adult-consent"]')?.checked === true, null, { timeout: 5000 }).catch(() => {});
  const checked = await page.evaluate(() => document.querySelector('[data-testid="adult-consent"]')?.checked);
  check('adult consent toggled by keyboard', checked === true, checked);
}

// Start (enabled once names + consent exist) via Tab + Enter.
const start = await tabUntil((d) => d.testid === 'start', 'start button');
if (start) {
  check('start shows visible focus', start.focusVisible, start);
  const disabled = await page.getByTestId('start').isDisabled();
  check('start enabled after keyboard setup', !disabled);
  await page.keyboard.press('Enter');
  await page.getByTestId('card-announce').first().waitFor({ state: 'attached', timeout: 15000 }).catch(() => {});
}

// Play: a card is announced; Next advances it by keyboard.
const announce1 = await page.getByTestId('card-announce').textContent().catch(() => '');
check('play reached: card announced', !!announce1?.trim(), announce1);
const next = await tabUntil((d) => d.testid === 'next', 'next button', 30);
if (next) {
  check('next shows visible focus', next.focusVisible, next);
  await page.keyboard.press('Enter');
  { const prev = (await page.getByTestId('card-announce').textContent().catch(() => '')) || ''; await page.waitForFunction((p) => { const el = document.querySelector('[data-testid="card-announce"]'); return !!el && (el.textContent || '') !== p; }, prev, { timeout: 10000 }).catch(() => {}); }
  const announce2 = await page.getByTestId('card-announce').textContent().catch(() => '');
  check('next advanced the card by keyboard', !!announce2 && announce2 !== announce1, { announce1, announce2 });
}

await browser.close();
console.log(`keyboard-journey: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
