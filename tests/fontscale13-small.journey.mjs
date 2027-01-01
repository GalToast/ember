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

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4181';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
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

  // Makeover audit 2026-12-23: the disabled Start kept the full primary gradient at opacity .6
  // and read as the live CTA. Disabled must drop the gradient and glow, at full opacity.
  const startLook = await page.evaluate(() => {
    const b = document.querySelector('[data-testid="start"]');
    if (!b) return null;
    const cs = getComputedStyle(b);
    return { disabled: b.disabled, bgImage: cs.backgroundImage, shadow: cs.boxShadow, opacity: cs.opacity };
  });
  check('320x568@1.3: disabled Start has no gradient or glow',
    !!startLook && startLook.disabled && startLook.bgImage === 'none' && startLook.shadow === 'none' && Number(startLook.opacity) > 0.95,
    JSON.stringify(startLook));

  // Makeover audit 2026-12-23: the six vibe tiles shrank to 44px and "Extreme"/"Mindfuck"
  // labels painted over each other at 320x568 + 1.3. Tiles must keep their label width.
  const tileGeo = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.modes > .mode')].map((el) => {
      const name = el.querySelector('.m-name');
      const tr = el.getBoundingClientRect();
      const nr = name ? name.getBoundingClientRect() : tr;
      return { name: name ? name.textContent.trim() : '', tile: { l: tr.left, r: tr.right, t: tr.top, b: tr.bottom }, lab: { l: nr.left, r: nr.right, t: nr.top, b: nr.bottom } };
    });
    const pairs = [];
    for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) {
      const a = tiles[i].lab, b = tiles[j].lab;
      if (a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1) pairs.push(tiles[i].name + ' | ' + tiles[j].name);
    }
    const outside = tiles.filter((x) => x.lab.l < x.tile.l - 1 || x.lab.r > x.tile.r + 1).map((x) => x.name);
    return { pairs, outside, n: tiles.length };
  });
  check('320x568@1.3: vibe tile labels do not overlap', tileGeo.n > 0 && tileGeo.pairs.length === 0, JSON.stringify(tileGeo));
  check('320x568@1.3: vibe tile labels stay inside their tiles', tileGeo.n > 0 && tileGeo.outside.length === 0, JSON.stringify(tileGeo.outside));

  check('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
  console.log(`fontscale13-small: ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e.message); process.exit(2); });
