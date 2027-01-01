/**
 * Ember resume-consent journey — verifies the consent notice appears when
 * resuming a night that contains an adult deck without saved consent,
 * and that consent can be ticked to unblock the resume.
 * Run: node tests/resume-consent.journey.mjs   (needs the preview server on :4173)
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
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.locator('[data-testid="name-a"]').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

  // ─── STEP 1: write a saved night with an adult deck AND no adultConsent ────
  // loadNight() requires n.cardId && n.count > 0 to return a night.
  // The app's resume() checks hasAdultDeck(savedDecks) && !n.adultConsent.
  await page.evaluate(() => {
    const night = {
      mode: 'inferno',
      decks: ['inferno'],
      cardId: 'inferno-001',
      count: 3,
      safeword: '',
      heatCeiling: 6,
      tokens: { a: 3, b: 3 },
      turn: 'a',
      release: { holder: 'a', state: 'held' },
      // adultConsent is deliberately OMITTED (absent) so that
      // hasAdultDeck(savedDecks) && !n.adultConsent evaluates true.
    };
    localStorage.setItem('ember.night', JSON.stringify(night));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByRole('button', { name: /Resume your night/i }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});

  // ─── STEP 2: verify the resume button is visible with the expected label ────
  const resumeBtn = page.getByRole('button', { name: /Resume your night/i });
  const resumeVisible = await resumeBtn.count() > 0;
  check('resume button visible after reload with adult night', resumeVisible, resumeVisible ? 'button found' : 'no resume button');

  // ─── STEP 3: tap Resume → should enter setup with consent-pending state ────
  if (resumeVisible) {
    await resumeBtn.first().click();
    await page.getByTestId('resume-consent-notice').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  }

  // ─── STEP 4: assert the consent notice is visible ───────────────────────
  const notice = page.getByTestId('resume-consent-notice');
  const noticeVisible = await notice.count() > 0;
  check('resume consent notice appears when adult deck has no consent', noticeVisible, noticeVisible ? 'notice found' : 'notice NOT found');

  // ─── STEP 5: assert NO card is rendered while consent is pending ────────
  const cardCount = await page.locator('[data-testid="card"]').count();
  // THE LEGIBILITY CHECK: the notice must not overprint the generic consent line. On hardware both
// rendered into the same grid cell — "Confirm fo/nfirm you're both 18+..." — so existence alone was
// not enough. While the notice is up, the generic line must be ABSENT.
check('the generic consent line is not doubled under the notice', (await page.getByTestId('start-reason').count()) === 0);
check('no card rendered while consent is pending', cardCount === 0, `${cardCount} card(s) found`);

  // ─── STEP 6: tick the consent chip ─────────────────────────────────────
  // The chip's data-testid is 'adult-consent-needs' when resumeConsentPending && !adultConsent,
  // otherwise 'adult-consent'. Tick it regardless of which testid is present.
  await page.getByTestId('adult-consent-needs').check().catch(() => {
    // fallback: try the regular adult-consent testid if needs-testid isn't present
    return page.getByTestId('adult-consent').check();
  });
  await page.waitForFunction(() => !!document.querySelector('[data-testid="adult-consent-needs"], [data-testid="adult-consent"]')?.checked, null, { timeout: 5000 }).catch(() => {});

  // ─── STEP 7: tap Resume again → should now render a card ────────────────
  if (resumeVisible) {
    await resumeBtn.first().click();
    await page.locator('[data-testid="card"]').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  }

  // ─── STEP 8: assert a card IS rendered after consent is ticked ───────────
  const cardCount2 = await page.locator('[data-testid="card"]').count();
  check('card rendered after ticking consent chip', cardCount2 > 0, `${cardCount2} card(s) found`);

  // ─── STEP 9: zero console/page errors ───────────────────────────────────
  check('zero console/page errors', errors.length === 0, errors[0] || '');

  // --- STEP 10: a corrupt night is discarded, not crashed on ---------------------------------
  // loadNight() must reject a non-string cardId: resume() calls cardId.split('-'), so a numeric id
  // used to throw and leave the couple on a dead screen. Graceful = no resume control, no page error.
  {
    const page2 = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errs = [];
    page2.on('pageerror', (e) => errs.push(e.message));
    await page2.goto(BASE, { waitUntil: 'networkidle' });
    await stepThroughSplash(page2); // splash-first boot/reload (sweep)
    await page2.evaluate(() => {
      localStorage.setItem('ember.night', JSON.stringify({
        mode: 'inferno', decks: ['inferno'], cardId: 1, count: 3, safeword: '',
        tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' },
      }));
    });
    await page2.reload({ waitUntil: 'networkidle' });
    await stepThroughSplash(page2); // splash-first boot/reload (sweep)
    await page2.waitForFunction(() => document.querySelectorAll('button').length > 0, null, { timeout: 10000 }).catch(() => {});
    const resume2 = await page2.getByTestId('resume-row').count();
    check('a corrupt night is discarded, not resumed', resume2 === 0, `${resume2} resume control(s)`);
    check('a corrupt night raises no page errors', errs.length === 0, errs.join(' | '));
    await page2.close();
  }

  console.log(fail === 0 ? '\nRESUME-CONSENT JOURNEY PASS' : `\nRESUME-CONSENT JOURNEY FAIL (${fail})`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });