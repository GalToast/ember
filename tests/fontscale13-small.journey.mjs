/**
 * Font-scale 1.3 at 320x568 — the compound small-screen + large-text case
 * (support #9). fontscale13.journey.mjs pins 360x780; this pins the
 * smallest supported viewport: Setup must keep name inputs AND the Start
 * button inside the fold with NO scrolling (scrollHeight <= clientHeight),
 * and no horizontal overflow, all at system font_scale 1.3.
 *
 * Font-load guard cloned from fontscale13 (CI determinism #8776): refuse to
 * judge geometry on fallback metrics. Needs preview at BASE.
 * PORT DISCIPLINE: isolation port + chunk-hash verify (see
 * rooms-double-submit header).
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4181';
const SCALE = 1.3;
const VW = 320, VH = 568;
let fail = 0;
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function applyFontScale(page) {
  const fontInfo = await page.evaluate(async () => {
    try { await document.fonts.load('20px "Fraunces Variable"', 'Slow dance with no music'); } catch { /* reported below */ }
    return {
      faces: [...document.fonts]
        .filter((f) => /fraunces/i.test(f.family))
        .map((f) => `${f.family}|${f.weight}|${f.status}`),
      check: document.fonts.check('20px "Fraunces Variable"', 'Slow dance with no music'),
    };
  });
  console.log('FONTCHECK ' + JSON.stringify(fontInfo));
  if (!fontInfo.check || !fontInfo.faces.some((s) => s.endsWith('|loaded'))) {
    throw new Error(`Fraunces Variable not available (check=${fontInfo.check}; faces=${fontInfo.faces.join(', ') || 'none'}) — refusing to judge clip geometry`);
  }
  return page.evaluate((k) => {
    // Snapshot-then-write: reading computed size after a parent was already
    // scaled inline compounds relative (em/%/inherit) sizes per nesting
    // level (audit 2026-12-22: meta measured 100.4px vs true 20.8px).
    // Read every size first, then write; skip elements already scaled so a
    // re-apply (e.g. Browse surface) only scales new DOM.
    const plan = [];
    for (const el of document.querySelectorAll('*')) {
      if (el.dataset.fsScaled) continue;
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0) plan.push([el, fs]);
    }
    for (const [el, fs] of plan) {
      el.style.setProperty('font-size', (fs * k) + 'px', 'important');
      el.dataset.fsScaled = '1';
    }
    // Self-check: no element may end up scaled more than k (compounding).
    let worst = 0;
    for (const [el, fs] of plan) {
      const now = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0) worst = Math.max(worst, now / fs);
    }
    if (worst > k + 0.02) throw new Error(`font-scale compounding: worst ratio ${worst.toFixed(3)} > ${k}`);
    return plan.length;
  }, SCALE);
}

const box = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
}, sel);

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.waitForTimeout(500);
  const scaled = await applyFontScale(page);
  check('font-scale applied to elements', scaled > 100, scaled + ' elements');
  await page.waitForTimeout(300);

  const hOverflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check('320x568@1.3: no horizontal overflow', hOverflow <= 1, 'overflow=' + hOverflow + 'px');

  const vScroll = await page.evaluate(() =>
    document.documentElement.scrollHeight - document.documentElement.clientHeight);
  check('320x568@1.3: zero vertical scroll (content fits fold)', vScroll <= 1, 'scrollOverflow=' + vScroll + 'px');

  for (const [name, sel] of [
    ['name input a', 'input#name-a'],
    ['name input b', 'input#name-b'],
    ['start button', 'button[data-testid="start"]'],
  ]) {
    const b = await box(page, sel);
    check(`${name} found`, !!b, sel);
    if (b) check(`${name} inside viewport (no scroll needed)`,
      b.x >= -1 && b.right <= VW + 1 && b.y >= -1 && b.bottom <= VH + 1,
      JSON.stringify({ x: Math.round(b.x), right: Math.round(b.right), bottom: Math.round(b.bottom) }));
  }

  check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
  console.log(`fontscale13-small: ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(2); });
