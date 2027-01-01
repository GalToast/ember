/**
 * Ember deck-contract journey — the card's structural colour must come from its DECK.
 *
 * Owner brief (2026-11-30): the card should feel authored by its deck, so `--tint` drives the rim and
 * the hairline under the meta row. That only holds if `--tint` is a pure function of the card's deck.
 *
 * Two things this guards, both load-bearing:
 *   1. CONTRACT — for every card, the computed `--tint` must equal `var(--deck-<data-deck>)`.
 *      A drift here means a card silently wears another deck's colour.
 *   2. TIER-1 SEED-SAFETY — the tint may depend on deck and heat and NOTHING else. Two cards with the
 *      same deck and level but different text must resolve identical styling, or a planted "seed"
 *      card could be told apart by its appearance before its reveal.
 *
 * Run: node tests/deck-contract.journey.mjs   (needs a preview on :4173)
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
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const STYLE_PROPS = [
  'color', 'background-color', 'background-image', 'border-top-color', 'border-bottom-color',
  'outline-color', 'outline-width', 'box-shadow', 'font-family', 'font-size', 'font-weight',
];

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByTestId('begin').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {}) // REPLACED fixed wait: waits for splash screen to become visible before stepping through it
  await stepThroughSplash(page); // splash-first boot
  await page.getByTestId('name-a').waitFor({ state: 'enabled', timeout: 8000 }).catch(() => {}) // REPLACED fixed wait: waits for name input to be enabled before typing
  await page.getByTestId('name-a').fill('Alex');
  await page.getByTestId('name-b').fill('Sam');
  await page.getByTestId('adult-consent').check().catch(() => {});
  await page.getByTestId('start').click({ timeout: 8000 });
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 12000 });

  // Freeze motion for the duration of the measurement. The card's own computed values move while it deals in (entrance
  // animations, opacities, glows), and probing on 2026-12-01 showed Chromium reports no CSSTransition on the properties
  // this contract compares — so an animation-object predicate is vacuously true while a value-based one can chase an
  // animation that never ends (sample 0 timed out 10×80 ms). Freezing makes the values final and the comparison honest:
  // this contract is about static identity styling, not about how a card animates in.
  await page.addStyleTag({
    content: '*, *::before, *::after { animation: none !important; transition: none !important; }',
  });
  await page.waitForFunction((n) => { const cs = n.ownerDocument.defaultView.getComputedStyle(n); return !n.classList.contains('flying'); }, page.getByTestId('card').first()).catch(() => {}) // REPLACED fixed wait: proves card has settled before style sampling

  const seen = [];
  /**
   * Sampling the card's styles is only meaningful once nothing is moving. Two instruments were tried here, and the
   * first one was empty:
   *
   *   1. ASK THE BROWSER WHICH ANIMATIONS EXIST (previous version). Probed 2026-12-01 while a card dealt: Chromium
   *      reported CSSAnimations (`deal`, `flicker`, `deal-reveal`) and CSSTransitions on `opacity` only — **never** a
   *      transition on `box-shadow` or `background-image`, because the card node is replaced rather than mutated. A
   *      predicate that gates on CSSTransition-of-measured-property is therefore vacuously true: with the wait deleted
   *      entirely the suite still passed 6/6.
   *   2. WATCH THE MEASURED VALUES STOP CHANGING (this version), with motion frozen first. A value-based check cannot be
   *      vacuous — if the numbers move it waits, and if something animates forever it would hang, which is why the
   *      freeze comes first. This contract is about static identity styling, not about how a card animates in.
   *
   * A sample that never settles is recorded and reported by name; it is not silently sampled anyway.
   */
  const unsettled = [];
  const settledFlags = []; // per-sample: was THIS card measured after it stopped moving?
  for (let i = 0; i < 6; i++) {
    const snapshot = () =>
      page.getByTestId('card').first().evaluate((el, props) => {
        const cs = getComputedStyle(el);
        const style = {};
        for (const p of props) style[p] = cs.getPropertyValue(p);
        return { flying: el.classList.contains('flying'), key: JSON.stringify(style) };
      }, STYLE_PROPS).catch(() => null);
    // Two CONSECUTIVE identical windows (160 ms) rather than one: a 0.4 s transition is five windows long, and on a
    // loaded box a value can hold still for one tick in the middle of a transition. One window is a discriminator; two
    // is a claim that nothing is moving (pi-0037 review 1794520595073, nit 2).
    // STABILITY: wait for card to stop moving (2 consecutive identical readings).
    // Use waitForFunction in-page so the predicate sees the latest snapshot via the
    // shared __dcState object rather than closure variables (pi-0037 rule).
    // STYLE_PROPS is a Node-side module constant, pass it as the single arg.
    const settled = await page.waitForFunction(
      (args) => {
        const [sel, props] = args;
        const el = document.querySelector(sel);
        if (!el || el.classList.contains('flying')) return false;
        const cs = el.ownerDocument.defaultView.getComputedStyle(el);
        const key = JSON.stringify(props.map((p) => cs.getPropertyValue(p)));
        if (window.__dcLastKey === key) {
          window.__dcStable = (window.__dcStable || 0) + 1;
        } else {
          window.__dcLastKey = key;
          window.__dcStable = 0;
        }
        return window.__dcStable >= 2;
      },
      ['[data-testid="card"]', STYLE_PROPS],
      { timeout: 15000, polling: 50 }
    ).catch(() => false);
    settledFlags.push(settled);
    if (!settled) unsettled.push(i);
    const sampleIndex = i;
    const row = await page.getByTestId('card').first().evaluate((el, props) => {
      const cs = getComputedStyle(el);
      const deck = el.getAttribute('data-deck');
      const tint = cs.getPropertyValue('--tint').trim();
      const token = deck ? cs.getPropertyValue('--deck-' + deck).trim() : '';
      const style = {};
      for (const p of props) style[p] = cs.getPropertyValue(p);
      return { deck, level: el.getAttribute('data-level'), bomb: el.classList.contains('bomb'), tint, token, style };
    }, STYLE_PROPS).catch(() => null);
    if (row) seen.push({ ...row, index: sampleIndex });
    await page.getByTestId('next').click({ timeout: 5000 }).catch(async () => {
      await page.keyboard.press('ArrowRight').catch(() => {});
    });
    // REPLACED fixed wait: wait for the new card to arrive and finish its fly-in.
    await page.waitForFunction(() => {
      const el = document.querySelector('[data-testid="card"]');
      return !!el && !el.classList.contains('flying');
    }, null, { timeout: 10000 }).catch(() => {});
  }

  check('cards were dealt', seen.length >= 3, `${seen.length} cards`);
  check('every card exposes data-deck', seen.every((r) => !!r.deck), seen.map((r) => r.deck).join(','));
  check(
    'the structural tint is the card deck token',
    seen.every((r) => r.tint && r.tint === r.token),
    seen.map((r) => `${r.deck}:${r.tint === r.token ? 'ok' : r.tint + '≠' + r.token}`).join(' '),
  );

  // Tier-1: same card identity, different text → identical resolved styling.
  //
  // "Identity" is THREE axes, not two. `Card.svelte:283` adds the `bomb` class when the dealt card is a SPICE BOMB, and the
  // bomb class deliberately owns exactly `background-image` (`.card.bomb .hairline`, :391) and `box-shadow` (`.card.bomb`,
  // :664). Keying this contract on deck+level alone therefore fails whenever a deal happens to contain two cards of the same
  // deck and level where only one is a bomb — which is not rare: afterdark has 21 level-5 bombs, inferno 7, curious 6, and
  // six cards are dealt. pi-0037 proved the correlation 7/7 in an isolated worktree (the failing deal, C:/tmp/dcs-7.log).
  // The product is right; the premise was incomplete.
  const byDeckLevel = new Map();
  for (const r of seen) {
    const key = `${r.deck}:${r.level}:${r.bomb ? 'bomb' : 'plain'}`;
    if (!byDeckLevel.has(key)) { byDeckLevel.set(key, r); continue; }
    const other = byDeckLevel.get(key);
    const diff = STYLE_PROPS.filter((p) => String(other.style[p]) !== String(r.style[p]));
    // A style difference measured on an UNSETTLED card is a measurement artefact, not a styling
    // difference. Say which it is instead of printing a bare property list that reads like a
    // product bug (pi-0037's review note, 2026-12-01).
    // Scope the annotation to the TWO samples that formed this key. A global "somewhere a sample did not settle"
    // string appended to every key reads as if that key was the unsettled one (pi-0037 review 1794520595073, nit 1).
    const pair = [other.index, r.index].filter((n) => typeof n === 'number');
    const loose = pair.filter((n) => settledFlags[n] === false);
    const artefact = loose.length
      ? ` (NOT SETTLED at sample ${loose.join(',')} — value still moving when measured; re-run on a less loaded box)`
      : '';
    // The annotation lives in the check NAME only: putting it in both name and detail printed it twice on one line.
    check(
      `same deck+level+bomb resolves identical styling (${key})${artefact}`,
      diff.length === 0,
      diff.length === 0 ? 'identical' : diff.join(','),
    );
  }

  // The waits are the instrument, so an unsettled sample is itself a RED condition — but a named
  // one, so nobody has to reverse-engineer it from a style diff. If EVERY sample came back
  // unsettled, the wait never succeeded even once and the results are void — that is a broken
  // instrument, not a busy box (pi-0037 5065: hard red, not a detail).
  const allUnsettled = unsettled.length === 6;
  check(
    'settle-wait is functional (instrument check)',
    !allUnsettled,
    allUnsettled ? 'ALL 6 samples unsettled — the wait NEVER succeeded: predicate/selector broken or box hopelessly loaded; RESULTS VOID' : `wait succeeded on ${6 - unsettled.length}/6 samples`,
  );
  check('every card was settled before it was sampled', unsettled.length === 0, unsettled.length ? `unsettled samples: ${unsettled.join(',')}` : 'all settled');

  check('zero page errors', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  console.log(fail ? `\nDECK CONTRACT FAIL (${fail})` : '\nDECK CONTRACT PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
