/**
 * Ember setup vibe-strip affordance journey — rewritten for the CURRENT product
 * contract (2027-01-02), replacing the 2026-12-26 5-tile contract:
 *
 *   - Fresh visits show an age gate BEFORE the splash; confirm it, then the
 *     splash 'begin' CTA lands on the setup picker.
 *   - The vibe strip renders SEVEN tiles (chill, mixup, heat, all, inferno,
 *     extreme, mindfuck — Fred 2026-12-30 'All Cards / 7th vibe' ruling) plus an
 *     explicit '›4th' cue button (.vibe-more) between tile 4 and tile 5.
 *   - On 390 / 360 / 320 the initial frame shows the four full tiles + the cue,
 *     no edge fade mask, no sliced tile (VT-rip style) behind the cue, no page
 *     horizontal overflow; the strip is scrollable.
 *   - Tapping the cue scrolls the strip to reveal the remaining vibes.
 *   - Keyboard focus on a vibe tile is fully visible in the strip (the onfocus
 *     handler centres any partially-clipped tile).
 *
 * Run: BASE=<preview> node tests/vibe-strip.journey.mjs
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4188';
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
    if (!strip || tiles.length < 7 || !cue) return null;
    const sr = strip.getBoundingClientRect();
    const cr = cue.getBoundingClientRect();
    const inferno = tiles[4].getBoundingClientRect();
    const cs = getComputedStyle(strip);
    return {
      stripRight: Math.round(sr.right),
      cueLeft: Math.round(cr.left), cueRight: Math.round(cr.right), cueH: Math.round(cr.height),
      cueVisible: getComputedStyle(cue).display !== 'none' && cr.width >= 44 && cr.height >= 44,
      cueFullyVisible: cr.left >= Math.round(sr.left) - 1 && cr.right <= Math.round(sr.right) + 1,
      infernoLeft: Math.round(inferno.left),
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

  // Fresh visits show the age gate first; confirm it to reach the splash/begin.
  const ageGate = page.getByTestId('age-gate');
  if (await ageGate.isVisible().catch(() => false)) {
    await page.getByTestId('age-gate-confirm').click();
    await page.waitForTimeout(300);
  }
  await stepThroughSplash(page);
  await page.waitForTimeout(300);

  for (const [w, h] of [[390, 780], [360, 780], [320, 568]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(350);
    const m = await measure(page);
    check(`${w}px: strip + cue render (7 tiles)`, !!m, m ? `tiles=${m.tileCount}` : 'missing');
    if (!m) continue;
    check(`${w}px: explicit cue visible and >=44px`, m.cueVisible, `cue=${m.cueRight - m.cueLeft}x${m.cueH}`);
    check(`${w}px: cue fully inside the strip`, m.cueFullyVisible, `cue=${m.cueLeft}..${m.cueRight}`);
    check(`${w}px: no edge fade mask`, !/linear-gradient/.test(m.mask), m.mask.slice(0, 60));
    check(`${w}px: first clipped tile not sliced in initial frame`, m.infernoLeft >= m.stripRight - 2, `infernoLeft=${m.infernoLeft} stripRight=${m.stripRight}`);
    check(`${w}px: no page-level horizontal overflow`, m.pageOverflow <= 1, `overflow=${m.pageOverflow}px`);
    check(`${w}px: strip scrollable`, m.scrollable, `cueRight=${m.cueRight} stripRight=${m.stripRight}`);
  }

  await page.getByTestId('vibe-more').click();
  await page.waitForTimeout(600);
  const after = await measure(page);
  check('cue tap scrolls to remaining vibes', !!after && after.scrollLeft > 40, `scrollLeft=${after?.scrollLeft}`);

  // Keyboard: a focused vibe tile must be fully visible in the strip. Focus the
  // first fully-clipped tile; the onfocus handler should centre it.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  await page.getByTestId('mode-extreme').focus();
  await page.waitForTimeout(300);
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
