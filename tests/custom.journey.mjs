/**
 * Ember custom-deck journey — write, validate, persist, and confirm custom cards draw.
 * Run: node tests/custom.journey.mjs   (needs preview on :4173)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

// The header above says :4173, and every other journey in this directory defaults to :4173 — this one was left on a
// port from a two-preview debugging session, so the default sweep hit ERR_CONNECTION_REFUSED:4183 and reported a red
// that had nothing to do with the code. BASE still overrides for an isolated run.
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot
  await page.waitForTimeout(400);

  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await page.getByTestId('custom-open').click();
  await page.waitForTimeout(400);
  check('custom deck opens', await page.getByTestId('custom-deck').count() === 1);
  check('empty state shown', /No cards yet/.test(await page.locator('body').textContent() || ''));

  // P2: at 390px the brand stays one line and both author-tab bounding boxes are inside the viewport
  const head = page.locator('.head');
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
  await page.waitForTimeout(300);
  await page.getByTestId('custom-text').fill('Kiss their shoulder blade slowly while telling them one plan you have for tonight.');
  await page.waitForTimeout(250);
  let errs = await page.locator('.err').allTextContents();
  check('soften required for dares', errs.some(e => /softer/.test(e)), errs.join(';'));
  check('validation errors announced (role=status)', (await page.locator('.err[role="status"]').count()) >= 1, String(await page.locator('.err[role="status"]').count()));

  // 2. fill soften — still missing nothing else
  await page.getByTestId('custom-soften').fill('Kiss their shoulder blade slowly, no words needed.');
  await page.waitForTimeout(250);
  errs = await page.locator('.err').allTextContents();
  check('validation passes with soften', !(await page.getByTestId('custom-save').isDisabled()), errs.join(';'));

  // next-50 A1+A2 (support lane, composed per ef1b 7698): editor fields carry visible
  // labels + accessible names (not placeholder-only)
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
  await page.waitForTimeout(300);
  check('card listed after save', /Kiss their shoulder blade/.test(await page.getByTestId('custom-list').textContent() || ''));

  // 4. sense gate: a card with "my" outside quotes gets flagged
  await page.getByTestId('write-truth').click();
  await page.waitForTimeout(200);
  await page.getByTestId('custom-text').fill('Tell them my favorite thing about their hands.');
  await page.waitForTimeout(250);
  errs = await page.locator('.err').allTextContents();
  check('sense gate fires on "my"', errs.some(e => /my\/I/.test(e) || /not "my/.test(e)), errs.join(';'));

  // 5. fix it and save
  await page.getByTestId('custom-text').fill('Tell them the favorite thing about their hands — then prove it with one touch.');
  await page.waitForTimeout(250);
  await page.getByTestId('custom-save').click();
  await page.waitForTimeout(250);
  check('two custom cards now', (await page.locator('.row').count()) === 2);

  // 6. persisted in localStorage
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.custom') || '[]'));
  check('custom cards persisted', Array.isArray(stored) && stored.length === 2, String(stored.length));

  // 7. author attribution recorded
  check('author stored', stored[0].author === 'a', JSON.stringify(stored[0].author));

  // 8. custom cards are IN the draw pool: deterministic via ember.focusCustom seed hook
  await page.getByTestId('custom-close').click();
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.setItem('ember.focusCustom', '1'));
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  await page.waitForTimeout(300);
  // UX-8: seeded nights mean Start lands on the late splash
  await stepThroughSplash(page);
  await page.waitForTimeout(500);
  let found = false;
  for (let i = 0; i < 6 && !found; i++) {
    const t = await page.getByTestId('card').textContent() || '';
    if (/Kiss their shoulder blade|favorite thing about their hands/.test(t)) found = true;
    else {
      if (!(await page.getByTestId('next').count())) break;
      await page.getByTestId('next').click();
      await page.waitForTimeout(80);
    }
  }
  check('custom card drew when it is the only pool left (deterministic via focusCustom)', found);

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nCUSTOM JOURNEY FAIL (${fail})` : '\nCUSTOM JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
