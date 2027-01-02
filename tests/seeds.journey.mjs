/**
 * Ember seeds journey — two-sided authorship must actually pay off.
 *
 * Proves the four things the mechanic is worthless without:
 *   1. PRIVACY  — a planted wish is absent from the DOM until its card is dealt,
 *                 and the other partner's wish never leaks early.
 *   2. ARRIVAL  — each wish arrives as a card at its engineered moment.
 *   3. ANONYMITY — the dealt card does not name its author (that is the reveal).
 *   4. ATTRIBUTION — the finale names who planted what.
 * Plus: a resumed night restores the seed card instead of stepping over it.
 *
 * Run: node tests/seeds.journey.mjs   (needs the preview server on :4173)
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { dockOpen } from './lib/dock.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
import { finishToCelebration } from './lib/closing.mjs';
const require = createRequire(import.meta.url);
// PW_ROOT: the shared box installs Playwright under semantic-explorer; override with
// PW_ROOT when running elsewhere. See AGENTS/README for the shared-tooling convention.
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const WISH_A = 'slow mornings where nobody reaches for a phone';
const WISH_B = 'twenty minutes of dancing in the kitchen';
const BOUNDARY_A = 'nothing about work tonight';

let fail = 0;
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}
const body = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--mute-audio'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const cardText = async () => {
  try {
    return ((await page.locator('[data-testid="card"]').first().innerText()) || '').trim();
  } catch {
    return '';
  }
};
// Wait for the dealt card to actually change: the old sleep hoped the swap had landed.
const waitCardChange = async (prev, ms = 10000) => {
  await page.waitForFunction((p) => {
    const el = document.querySelector('[data-testid="card"]');
    return !!el && (el.innerText || '').trim() !== p;
  }, prev, { timeout: ms }).catch(() => {});
};

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.locator('input[data-testid^="name-"]').first().waitFor({ state: 'visible', timeout: 10000 });
  // ITEM 1 (2026-11-20): the setup name fields are now labelled as players, so their
  // placeholders changed from the ambiguous "First name" to "Your name"/"Their name".
  // The selector follows the stable data-testid instead of the placeholder copy.
  const names = page.locator('input[data-testid^="name-"]');
  await names.nth(0).fill('Fred');
  await names.nth(1).fill('Christen');

  // ---- plant: A ----
  await (await dockOpen(page, 'seeds-open')).click();
  await page.getByTestId('seed-setup').waitFor({ state: 'visible', timeout: 5000 });
  check('seed entry opens', true);
  // font-size floor: the wish/boundary fields must stay >=16px at phone width or iOS Safari
  // auto-zooms on focus (app.css inputs guard this at 16px; this panel had its own 15px floor).
  const wishFont = await page.getByTestId('seed-wish').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  check('wish field font-size >= 16px (no iOS focus zoom)', wishFont >= 16, `${wishFont}px`);
  await page.getByTestId('seed-wish').fill(WISH_A);
  await page.getByTestId('seed-boundary').fill(BOUNDARY_A);
  // Boundary truthfulness (2026-12-30): free-text alone can't filter cards, so the
  // finale only claims "stayed off the table" when an enforced tag was planted.
  // Plant one alongside the free-text note so both halves are exercised: the tag
  // is honoured, the words are never quoted.
  await page.getByTestId('seed-tag-photos-video').click();
  await page.getByTestId('seed-seal').click();
  await page.waitForFunction(() => /Pass the phone/i.test(document.activeElement?.textContent || ''), null, { timeout: 8000 }).catch(() => {});

  // ---- handoff: A's words must not be on screen while B takes the phone ----
  const handoffText = await body(page);
  check('handoff screen appears', /Pass the phone/i.test(handoffText));
  check("A's wish is not shown on the handoff screen", !handoffText.includes(WISH_A), handoffText.slice(0, 80));
  // focus follows the step: after sealing, focus must land on the handoff heading, not <body>
  const focusAfterSeal = await page.evaluate(() => {
    const a = document.activeElement;
    return a && a.getAttribute('data-testid') === 'seed-heading' ? (a.textContent || '') : '';
  });
  check('focus lands on handoff heading after seal', /Pass the phone/i.test(focusAfterSeal), focusAfterSeal.slice(0, 40));
  await page.getByTestId('seed-handoff').click();
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'seed-heading', null, { timeout: 8000 }).catch(() => {});

  // ---- plant: B; A's wish must not be visible while B types ----
  const bScreen = await body(page);
  check("A's wish is not shown while B is writing", !bScreen.includes(WISH_A));
  check("A's boundary is not shown while B is writing", !bScreen.includes(BOUNDARY_A));
  await page.getByTestId('seed-wish').fill(WISH_B);
  await page.getByTestId('seed-seal').click();
  await page.waitForFunction(() => /Pass the phone/i.test(document.activeElement?.textContent || ''), null, { timeout: 8000 }).catch(() => {});

  // ---- back on setup: both sealed, neither revealed ----
  const setupText = await body(page);
  const seedsBtnLabel = await (await dockOpen(page, 'seeds-open')).getAttribute('aria-label');
  const wishesDoorLabel = await page.getByTestId('dock-wishes').getAttribute('aria-label');
  check('setup shows both seeds sealed', /Planted — 2 sealed/i.test(setupText) || /Planted — 2 sealed/i.test(seedsBtnLabel ?? '') || /Wishes — 2 sealed/i.test(wishesDoorLabel ?? ''), setupText.slice(0, 120));
  check('setup does not reveal either wish', !setupText.includes(WISH_A) && !setupText.includes(WISH_B));

  // ---- play: the wishes must stay hidden until their cards ----
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.locator('.cardzone').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  await stepThroughSplash(page);
  await page.locator('.cardzone').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});

  check('card 1 does not leak a seed', !(await body(page)).includes(WISH_A));
  { const prev = await cardText(); await page.getByTestId('next').click(); await waitCardChange(prev); }
  check('card 2 does not leak a seed', !(await body(page)).includes(WISH_A));
  { const prev = await cardText(); await page.getByTestId('next').click(); await waitCardChange(prev); }

  // ---- card 3 is A's own turn, so A's seed defers (#7: it arrives as the
  // partner's card, never its author's) and lands on card 4 instead ----
  const card3 = await body(page);
  check("A's wish does not land on its author at card 3", !card3.includes(WISH_A), card3.slice(0, 90));
  { const prev = await cardText(); await page.getByTestId('next').click(); await waitCardChange(prev); }
  const card4 = await body(page);
  check("A's wish arrives as card 4 (partner's card)", card4.includes(WISH_A), card4.slice(0, 90));
  // Anonymity is about the CARD, not the whole screen: the topbar legitimately
  // names both players (request-token counters, whose-turn) and the economy
  // coach sits under it. Scope to the dealt card element — if the card itself
  // ever credits its author, this still fails.
  const dealtCard = await cardText();
  check('the dealt seed does not name its author', dealtCard.includes(WISH_A) && !/Fred|Christen/.test(dealtCard), dealtCard.slice(0, 90));
  check("B's wish has not leaked by card 4", !card4.includes(WISH_B));

  // ---- resume: the seed card must survive a reload, not be skipped ----
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.getByText(/Resume your night/i).first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  const resume = page.getByText(/Resume your night/i).first();
  check('resume offered after the seed card', (await resume.count()) > 0);
  if (await resume.count()) { await resume.click(); await page.locator('.cardzone').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {}); }
  const afterReload = await body(page);
  check('resumed night restores the seed card', afterReload.includes(WISH_A));
  check("B's wish still hidden after resume", !afterReload.includes(WISH_B));

  // ---- card 7: B's seed arrives (A's turn) ----
  for (let i = 0; i < 3; i++) { const prev = await cardText(); await page.getByTestId('next').click(); await waitCardChange(prev); }
  const card7 = await body(page);
  check("B's wish arrives as card 7", card7.includes(WISH_B), card7.slice(0, 90));

  // ---- finale: attribution ----
  { const dm = page.getByTestId('dock-more'); if (await dm.count()) { await dm.click(); await page.locator('button[aria-label="End the night"]').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {}); } }
  const endBtn = page.locator('button[aria-label="End the night"]');
  if (await endBtn.count()) {
    await endBtn.click(); await page.getByTestId('end-confirm-yes').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    const yes = page.getByTestId('end-confirm-yes');
    if (await yes.count()) await yes.click();
    await page.getByTestId('finish').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  }
  await finishToCelebration(page).catch(() => {});
  check('finale renders', (await page.getByTestId('celebration').count()) === 1);

  const reveal = page.getByTestId('seed-reveal');
  check('finale has a seed reveal', (await reveal.count()) === 1);
  if (await reveal.count()) {
    const revealText = (await reveal.innerText()).replace(/\s+/g, ' ');
    const rows = await page.getByTestId('seed-reveal-row').count();
    check('both seeds are attributed', rows === 2, `${rows} rows`);
    check('reveal names Fred with Fred\'s wish', /Fred/.test(revealText) && revealText.includes(WISH_A), revealText.slice(0, 120));
    check('reveal names Christen with Christen\'s wish', /Christen/.test(revealText) && revealText.includes(WISH_B));
    // r30: stale 2026-12-30 assertion. The overflow fix (6527e96, Dec 31) deliberately shows the
    // free-text boundary AT THE FINALE, in the author's words ("a note for the end of the night"
    // used to be collected and never rendered). It still must not appear on earlier screens —
    // see 'A's boundary is not shown while B is writing' above.
    check('the boundary note is shown at the finale, in their words', revealText.includes('off the table, in their words') && revealText.includes(BOUNDARY_A), revealText.slice(-200));
    check('the enforced tag was honoured', revealText.includes('One line stayed off the table, exactly as asked.'));
  }

  check('no console/page errors', errors.length === 0, errors[0] || '');

  await browser.close();
  console.log(fail ? `\nSEEDS JOURNEY FAIL (${fail})` : '\nSEEDS JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
