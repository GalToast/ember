/**
 * Ember setup vibe-strip affordance journey — Fred signoff fix 2026-12-26.
 * A: 24px clipped 4th tile under a 28px fade read as a broken black box.
 * B: 3 full tiles + an explicit 84px (80px at <=340px) ember '› 4th' cue button,
 *    no fade mask; tapping the cue scrolls the strip to reveal remaining vibes.
 * Grade fix 2026-12-31: All Cards joins the first row (Chill/Mixup/Heat/All
 * Cards + cue); only Inferno/Extreme/Mindfuck sit behind the cue, and vibe
 * blurbs wrap in full instead of ellipsis-truncating.
 * Contract: cue visible at 390/360/320, All Cards fully visible, tile 5
 * (Inferno) not sliced in the initial frame, first-row blurbs unclipped,
 * no page-level horizontal overflow, cue tap-scroll works, 44px tap floor held,
 * keyboard focus on a vibe tile is fully visible in the strip.
 * Run: node tests/vibe-strip.journey.mjs (needs preview on BASE)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4188';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

async function measure(page) {
  return page.evaluate(() => {
    const strip = document.querySelector('.modes');
    const tiles = [...document.querySelectorAll('.modes .mode')];
    const cue = document.querySelector('.modes .vibe-more');
    if (!strip || tiles.length < 5 || !cue) return null;
    const sr = strip.getBoundingClientRect();
    const cr = cue.getBoundingClientRect();
    const t4 = tiles[3].getBoundingClientRect();
    const t5 = tiles[4].getBoundingClientRect();
    const blurbClip = Math.max(...tiles.slice(0, 4).map((t) => {
      const b = t.querySelector('.m-blurb');
      return b && getComputedStyle(b).display !== 'none' ? b.scrollWidth - b.clientWidth : 0;
    }));
    const cs = getComputedStyle(strip);
    return {
      stripRight: Math.round(sr.right),
      cueLeft: Math.round(cr.left), cueRight: Math.round(cr.right), cueH: Math.round(cr.height),
      cueVisible: getComputedStyle(cue).display !== 'none' && cr.width >= 44 && cr.height >= 44,
      tile4Left: Math.round(t4.left), tile4Right: Math.round(t4.right),
      tile5Left: Math.round(t5.left), blurbClip,
      scrollable: strip.scrollWidth > strip.clientWidth,
      mask: (cs.maskImage || cs.webkitMaskImage || ''),
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      tileCount: tiles.length,
      scrollLeft: strip.scrollLeft,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await stepThroughSplash(page);
  await page.waitForTimeout(300);

  for (const [w, h] of [[390, 780], [360, 780], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(350);
    const m = await measure(page);
    check(`${w}px: strip + cue render`, !!m, m ? `tiles=${m.tileCount}` : 'missing');
    if (!m) continue;
    check(`${w}px: explicit cue visible and >=44px`, m.cueVisible, `cue=${m.cueRight - m.cueLeft}x${m.cueH}`);
    check(`${w}px: no edge fade mask`, !/linear-gradient/.test(m.mask), m.mask.slice(0, 60));
    check(`${w}px: All Cards fully in the first frame`, m.tile4Right <= m.stripRight + 1, `tile4Right=${m.tile4Right} stripRight=${m.stripRight}`);
    check(`${w}px: tile 5 (Inferno) not sliced in the initial frame`, m.tile5Left >= m.stripRight - 2, `tile5Left=${m.tile5Left} stripRight=${m.stripRight}`);
    check(`${w}px: first-row vibe blurbs wrap unclipped`, m.blurbClip <= 1, `blurbClip=${m.blurbClip}px`);
    check(`${w}px: no page-level horizontal overflow`, m.pageOverflow <= 1, `overflow=${m.pageOverflow}px`);
    check(`${w}px: strip scrollable`, m.scrollable, `cueRight=${m.cueRight} stripRight=${m.stripRight}`);
  }

  await page.getByTestId('vibe-more').click();
  await page.waitForTimeout(600);
  const after = await measure(page);
  check('cue tap scrolls to remaining vibes', !!after && after.scrollLeft > 40, `scrollLeft=${after?.scrollLeft}`);

  // Keyboard (preserved from the 2026-12-23 lane): a focused vibe must be FULLY
  // visible in the strip. Tab order now includes the cue button between tile 3 and
  // tile 4; the onfocus handler centres any partially-clipped tile.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.getByTestId('mode-chill').focus();
  for (const id of ['mode-mixup', 'mode-heat', 'mode-all', 'vibe-more', 'mode-inferno']) {
    await page.keyboard.press('Tab');
    const act = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'));
    check(`tab reaches ${id}`, act === id, `active=${act}`);
  }
  const focusVis = await page.evaluate(() => {
    const el = document.activeElement;
    const row = document.querySelector('.modes');
    if (!el || !row || !el.classList.contains('mode')) return null;
    const er = el.getBoundingClientRect();
    const rr = row.getBoundingClientRect();
    return { id: el.getAttribute('data-testid'), left: er.left, right: er.right,
      rowLeft: rr.left, rowRight: rr.right, scrollLeft: row.scrollLeft,
      inView: er.left >= rr.left - 1 && er.right <= rr.right + 1 };
  });
  check('keyboard focus on a vibe tile is fully visible in the strip', !!focusVis && focusVis.inView,
    focusVis ? `${focusVis.id} left=${Math.round(focusVis.left)} right=${Math.round(focusVis.right)} row=${Math.round(focusVis.rowLeft)}..${Math.round(focusVis.rowRight)} scroll=${Math.round(focusVis.scrollLeft)}` : 'no focus');

  check('no page errors', errors.length === 0, errors.slice(0, 3).join('; '));
  await browser.close();
  console.log(fail ? `VIBE-STRIP FAIL (${fail})` : 'VIBE-STRIP PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('VIBE-STRIP ERROR', e && e.message ? e.message : e);
  process.exit(2);
});
