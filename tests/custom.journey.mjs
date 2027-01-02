/**
 * Ember custom-deck journey — write, validate, persist, and confirm custom cards draw.
 * Run: node tests/custom.journey.mjs   (needs preview on :4173)
 *
 * Hardened 2026-12-16 (flake campaign): fixed sleeps replaced by bounded
 * condition waits. A wait timing out is NOT fatal - the following check()
 * reports the real state, so a slow box fails on the truth, not a stopwatch.
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

// The header above says :4173, and every other journey in this directory defaults to :4173 — this one was left on a
// port from a two-preview debugging session, so the default sweep hit ERR_CONNECTION_REFUSED:4183 and reported a red
// that had nothing to do with the code. BASE still overrides for an isolated run.
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const WAIT = Number(process.env.JOURNEY_WAIT_MS || 10000);
const waitFn = (page, fn, arg, timeout = WAIT) => page.waitForFunction(fn, arg, { timeout }).catch(() => {});
const waitTestId = (page, id, timeout = WAIT) => page.getByTestId(id).first().waitFor({ timeout }).catch(() => {});
const waitErr = (page, re) =>
  waitFn(page, (src) => [...document.querySelectorAll('.err')].some((e) => new RegExp(src).test(e.textContent || '')), re.source);
const waitSaveReady = (page) =>
  waitFn(page, () => {
    const b = document.querySelector('[data-testid="custom-save"]');
    return Boolean(b) && !b.disabled;
  });

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot
  const nameA = page.locator('input').nth(0);
  await nameA.waitFor({ timeout: WAIT }).catch(() => {});

  await nameA.fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await (await dockOpen(page, 'custom-open')).click();
  await waitTestId(page, 'custom-deck');
  check('custom deck opens', await page.getByTestId('custom-deck').count() === 1);
  check('empty state shown', /No cards yet/.test(await page.locator('body').textContent() || ''));

  // P2: at 390px the brand stays one line and both author-tab bounding boxes are inside the viewport
  const brand = page.locator('.brand');
  const whoBtns = page.locator('.who-btn');
  check('brand text fully inside viewport rect', await page.evaluate(
    (el) => el.getBoundingClientRect().right <= window.innerWidth,
    await brand.elementHandle()
  ));
  check('both author buttons present', await whoBtns.count() === 2);
  // bounding box checks: each author button must be fully inside viewport
  check('author button a fully inside viewport', await page.evaluate(
    (btn) => btn.getBoundingClientRect().right <= window.innerWidth && btn.getBoundingClientRect().bottom <= window.innerHeight,
    await whoBtns.nth(0).elementHandle()
  ));
  check('author button b fully inside viewport', await page.evaluate(
    (btn) => btn.getBoundingClientRect().right <= window.innerWidth && btn.getBoundingClientRect().bottom <= window.innerHeight,
    await whoBtns.nth(1).elementHandle()
  ));

  // 1. write a dare: validation should demand a soften
  await page.getByTestId('write-dare').click();
  await waitTestId(page, 'custom-text');
  await page.getByTestId('custom-text').fill('Kiss their shoulder blade slowly while telling them one plan you have for tonight.');
  await waitErr(page, /softer/);
  let errs = await page.locator('.err').allTextContents();
  check('soften required for dares', errs.some(e => /softer/.test(e)), errs.join(';'));
  check('validation errors announced (role=alert)', (await page.locator('.err[role="alert"]').count()) >= 1, String(await page.locator('.err[role="alert"]').count()));

  // 2. fill soften — still missing nothing else
  await page.getByTestId('custom-soften').fill('Kiss their shoulder blade slowly, no words needed.');
  await waitSaveReady(page);
  errs = await page.locator('.err').allTextContents();
  check('validation passes with soften', !(await page.getByTestId('custom-save').isDisabled()), errs.join(';'));

  // next-50 A1+A2: editor fields carry visible labels + accessible names (not placeholder-only)
  check('card text has an accessible label', (await page.getByLabel(/the card/i).count()) >= 1);
  check('soften has an accessible label', (await page.getByLabel(/softer variant/i).count()) >= 1);
  check('speak line has an accessible label', (await page.getByLabel(/say-while-it-happens/i).count()) >= 1);
  const fieldLabels = page.locator('.editor label');
  check('editor shows 3 visible field labels', (await fieldLabels.count()) === 3, String(await fieldLabels.count()));
  check('field labels are visible (non-empty boxes)', await fieldLabels.evaluateAll(els => els.every(el => el.getBoundingClientRect().height > 0 && el.textContent.trim().length > 0)));
  check('labelled card field is the testid field', await page.evaluate(() => {
    const ta = document.querySelector('[data-testid="custom-text"]');
    const lab = ta && document.querySelector(`label[for="${ta.id}"]`);
    return !!ta?.id && !!lab;
  }));

  // 3. save and see it listed
  await page.getByTestId('custom-save').click();
  await waitFn(page, () => /Kiss their shoulder blade/.test(document.querySelector('[data-testid="custom-list"]')?.textContent || ''));
  check('card listed after save', /Kiss their shoulder blade/.test(await page.getByTestId('custom-list').textContent() || ''));

  // 4. sense gate: a card with "my" outside quotes gets flagged
  await page.getByTestId('write-truth').click();
  await waitTestId(page, 'custom-text');
  await page.getByTestId('custom-text').fill('Tell them my favorite thing about their hands.');
  await waitErr(page, /my\/I|not "my/);
  errs = await page.locator('.err').allTextContents();
  check('sense gate fires on "my"', errs.some(e => /my\/I/.test(e) || /not "my/.test(e)), errs.join(';'));

  // 5. fix it and save
  await page.getByTestId('custom-text').fill('Tell them the favorite thing about their hands — then prove it with one touch.');
  await waitSaveReady(page);
  await page.getByTestId('custom-save').click();
  await waitFn(page, () => document.querySelectorAll('.row').length === 2);
  check('two custom cards now', (await page.locator('.row').count()) === 2);

  // 5b. polish (#36): Try an example fills all three fields; empty text shows inline alert + describedby
  await page.getByTestId('write-dare').click();
  await waitTestId(page, 'custom-text');
  await page.getByTestId('custom-example').click();
  const exText = await page.getByTestId('custom-text').inputValue();
  const exSoften = await page.getByTestId('custom-soften').inputValue().catch(() => '');
  const exSpeak = await page.getByTestId('custom-speak').inputValue();
  check('example fills text, soften, speak', exText.length > 10 && exSoften.length > 5 && exSpeak.length > 0, JSON.stringify({ exText, exSoften, exSpeak }).slice(0, 120));
  await waitSaveReady(page);
  check('example is valid and savable', !(await page.getByTestId('custom-save').isDisabled()));
  await page.getByTestId('custom-text').fill('');
  await waitErr(page, /write|text|card/i);
  errs = await page.locator('.err').allTextContents();
  check('empty text shows inline error', errs.length >= 1, errs.join(';'));
  check('inline error uses role=alert + aria-describedby', await page.evaluate(() => {
    const ta = document.querySelector('[data-testid="custom-text"]');
    const described = ta?.getAttribute('aria-describedby') || '';
    return !!document.querySelector('.err[role="alert"]') && described.split(/\s+/).some((id) => !!document.getElementById(id));
  }));
  check('empty text disables save', await page.getByTestId('custom-save').isDisabled());

  // 6. persisted in localStorage
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.custom') || '[]'));
  check('custom cards persisted', Array.isArray(stored) && stored.length === 2, String(stored.length));

  // 7. author attribution recorded
  check('author stored', stored[0].author === 'a', JSON.stringify(stored[0].author));

  // 8. custom cards are IN the draw pool: deterministic via ember.focusCustom seed hook
  // The editor still holds a deliberately dirty draft here (step 5b cleared the text);
  // Back is two-tap when a draft is unsaved (product contract, audit #38): first tap arms
  // "Tap again — lose the draft", second tap discards. Pin that contract, then close.
  await page.getByTestId('custom-close').click();
  check('dirty draft arms two-tap Back instead of closing', /Tap again/.test((await page.getByTestId('custom-close').textContent()) || ''));
  await page.getByTestId('custom-close').click();
  await page.getByTestId('custom-deck').waitFor({ state: 'hidden', timeout: WAIT }).catch(() => {});
  await page.evaluate(() => localStorage.setItem('ember.focusCustom', '1'));
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  // UX-8: seeded nights mean Start lands on the late splash
  await stepThroughSplash(page);
  await waitTestId(page, 'card');
  let found = false;
  for (let i = 0; i < 6 && !found; i++) {
    const t = await page.getByTestId('card').textContent() || '';
    if (/Kiss their shoulder blade|favorite thing about their hands/.test(t)) found = true;
    else {
      if (!(await page.getByTestId('next').count())) break;
      await page.getByTestId('next').click();
      // wait for the card to actually change instead of a fixed 80ms
      await waitFn(page, (prev) => (document.querySelector('[data-testid="card"]')?.textContent || '') !== prev, t, 5000);
    }
  }
  check('custom card drew when it is the only pool left (deterministic via focusCustom)', found);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nCUSTOM JOURNEY FAIL (${fail})` : '\nCUSTOM JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
