/**
 * Ember setup vibe-strip affordance journey — Fred signoff pick B (2026-12-26).
 * A: sliced 4th tile under a 28-48px right fade / overlay arrow read as a broken black box.
 * B: 3 full tiles + an explicit 84px (80px at <=340px) ember '› 4th' cue button,
 *    no fade mask; tapping the cue scrolls the strip to reveal remaining vibes.
 * Contract: cue visible at 390/360/320, tile 4 not sliced in the initial frame,
 * no page-level horizontal overflow, cue tap-scroll works, 44px tap floor held.
 * Run: node tests/vibe-strip.journey.mjs (needs preview on BASE)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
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
    const cs = getComputedStyle(strip);
    return {
      stripRight: Math.round(sr.right),
      cueLeft: Math.round(cr.left), cueRight: Math.round(cr.right), cueH: Math.round(cr.height),
      cueVisible: getComputedStyle(cue).display !== 'none' && cr.width >= 44 && cr.height >= 44,
      tile4Left: Math.round(t4.left),
      scrollable: strip.scrollWidth > strip.clientWidth,
      mask: (cs.maskImage || cs.webkitMaskImage || ''),
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      tileCount: tiles.length,
      scrollLeft: strip.scrollLeft,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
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
    check(`${w}px: explicit overflow affordance cue visible and >=44px`, m.cueVisible, `cue=${m.cueRight - m.cueLeft}x${m.cueH}`);
    check(`${w}px: cue fully inside strip`, m.cueRight <= m.stripRight + 2, `cueRight=${m.cueRight} stripRight=${m.stripRight}`);
    check(`${w}px: no edge fade mask`, !/linear-gradient/.test(m.mask), m.mask.slice(0, 60));
    check(`${w}px: tile 4 not sliced in initial frame`, m.tile4Left >= m.stripRight - 2, `tile4Left=${m.tile4Left} stripRight=${m.stripRight}`);
    check(`${w}px: no page-level horizontal overflow`, m.pageOverflow <= 1, `overflow=${m.pageOverflow}px`);
    check(`${w}px: strip scrollable`, m.scrollable, `cueRight=${m.cueRight} stripRight=${m.stripRight}`);
  }

  await page.getByTestId('vibe-more').click();
  await page.waitForTimeout(600);
  const after = await measure(page);
  check('cue tap scrolls to remaining vibes', !!after && after.scrollLeft > 40, `scrollLeft=${after?.scrollLeft}`);
  check('no page errors', errors.length === 0, errors.slice(0, 3).join('; '));
  await browser.close();
  console.log(fail ? `VIBE-STRIP FAIL (${fail})` : 'VIBE-STRIP PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('VIBE-STRIP ERROR', e && e.message ? e.message : e);
  process.exit(2);
});
