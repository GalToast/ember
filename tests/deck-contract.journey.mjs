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

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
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
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.getByTestId('name-a').fill('Alex');
  await page.getByTestId('name-b').fill('Sam');
  await page.getByTestId('adult-consent').check().catch(() => {});
  await page.getByTestId('start').click({ timeout: 8000 });
  await stepThroughSplash(page);
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 12000 });

  const seen = [];
  for (let i = 0; i < 6; i++) {
    const row = await page.getByTestId('card').first().evaluate((el, props) => {
      const cs = getComputedStyle(el);
      const deck = el.getAttribute('data-deck');
      const tint = cs.getPropertyValue('--tint').trim();
      const token = deck ? cs.getPropertyValue('--deck-' + deck).trim() : '';
      const style = {};
      for (const p of props) style[p] = cs.getPropertyValue(p);
      return { deck, level: el.getAttribute('data-level'), tint, token, style };
    }, STYLE_PROPS).catch(() => null);
    if (row) seen.push(row);
    await page.getByTestId('next').click({ timeout: 5000 }).catch(async () => {
      await page.keyboard.press('ArrowRight').catch(() => {});
    });
    await page.waitForTimeout(650);
  }

  check('cards were dealt', seen.length >= 3, `${seen.length} cards`);
  check('every card exposes data-deck', seen.every((r) => !!r.deck), seen.map((r) => r.deck).join(','));
  check(
    'the structural tint is the card deck token',
    seen.every((r) => r.tint && r.tint === r.token),
    seen.map((r) => `${r.deck}:${r.tint === r.token ? 'ok' : r.tint + '≠' + r.token}`).join(' '),
  );

  // Tier-1: same deck + same level, different text → identical resolved styling.
  const byDeckLevel = new Map();
  for (const r of seen) {
    const key = `${r.deck}:${r.level}`;
    if (!byDeckLevel.has(key)) { byDeckLevel.set(key, r); continue; }
    const other = byDeckLevel.get(key);
    const diff = STYLE_PROPS.filter((p) => String(other.style[p]) !== String(r.style[p]));
    check(`same deck+level resolves identical styling (${key})`, diff.length === 0, diff.join(',') || 'identical');
  }

  check('zero page errors', errors.length === 0, errors.slice(0, 2).join(' | '));

  await browser.close();
  console.log(fail ? `\nDECK CONTRACT FAIL (${fail})` : '\nDECK CONTRACT PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
