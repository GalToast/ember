/**
 * Ember setup vibe-strip affordance journey — UI/UX round-4 #10.
 * Issue: on the setup first frame the vibe strip's overflow is invisible (hidden
 * scrollbar, no edge fade, next tile fully offscreen) — a couple can conclude
 * only the visible vibes exist. Fix contract: right-edge fade mask + a guaranteed
 * peek of the next tile, without introducing page-level horizontal overflow.
 * Run: node scripts/run-journeys.mjs --only=vibe-strip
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

async function measurePeek(page) {
  return page.evaluate(() => {
    const strip = document.querySelector('.modes');
    const tiles = [...document.querySelectorAll('.modes .mode')];
    if (!strip || tiles.length < 3) return null;
    const sr = strip.getBoundingClientRect();
    const t3 = tiles[2].getBoundingClientRect();
    const t4 = tiles[3] ? tiles[3].getBoundingClientRect() : null;
    const cs = getComputedStyle(strip);
    return {
      stripRight: Math.round(sr.right),
      tile3Left: Math.round(t3.x),
      peek: Math.round(sr.right - t3.x),
      peek4: t4 ? Math.round(sr.right - t4.x) : -9999,
      tileH: Math.round(t3.height),
      scrollable: strip.scrollWidth > strip.clientWidth,
      mask: (cs.maskImage || cs.webkitMaskImage || ''),
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
      tileCount: tiles.length,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await stepThroughSplash(page); // splash-first boot: cleared storage lands on the splash
  await page.waitForTimeout(300);

  const m360 = await measurePeek(page);
  check('vibe strip + tiles render', !!m360 && m360.tileCount >= 5, m360 ? `tiles=${m360.tileCount}` : 'no strip');
  if (m360) {
    check('strip is scrollable (more vibes exist)', m360.scrollable, `peek=${m360.peek}px`);
    // Affordance contract (round-4 #10): overflow must be VISIBLE. Pre-3688b9b that was the
    // right-edge fade mask; at <=480px the explicit .modes-next scroll cue replaces it
    // (3688b9b, owner-directed polish). Accept either affordance, per width.
    const cueVisible = await page.evaluate(() => {
      const c = document.querySelector('.modes-next');
      return !!c && getComputedStyle(c).display !== 'none';
    });
    check('overflow affordance present (fade mask >480px, scroll cue <=480px)',
      (360 <= 480) ? (cueVisible || /linear-gradient/.test(m360.mask)) : /linear-gradient/.test(m360.mask),
      `mask=${(m360.mask || '').slice(0, 40)} cue=${cueVisible}`);
    check('third tile peeks at 360px (>=8px visible)', m360.peek >= 8, `peek=${m360.peek}px stripRight=${m360.stripRight} tile3Left=${m360.tile3Left}`);
    check('no page-level horizontal overflow at 360px', m360.pageOverflow <= 1, `overflow=${m360.pageOverflow}px`);
  }

  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(400);
  const m320 = await measurePeek(page);
  if (m320) {
    check('third tile peeks at 320px (>=8px visible)', m320.peek >= 8, `peek=${m320.peek}px stripRight=${m320.stripRight} tile3Left=${m320.tile3Left}`);
    check('no page-level horizontal overflow at 320px', m320.pageOverflow <= 1, `overflow=${m320.pageOverflow}px`);
    check('fourth tile peeks at 320px (>=12px visible)', m320.peek4 >= 12, `peek4=${m320.peek4}px tileH=${m320.tileH}`);
  } else {
    check('vibe strip measurable at 320px', false, 'no strip');
  }

  check('fourth tile peeks at 360px (>=12px visible)', m360.peek4 >= 12, `peek4=${m360.peek4}px tileH=${m360.tileH}`);
  check('no page errors', errors.length === 0, errors.slice(0, 3).join('; '));
  await browser.close();
  console.log(fail ? `VIBE-STRIP FAIL (${fail})` : 'VIBE-STRIP PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  console.error('VIBE-STRIP ERROR', e && e.message ? e.message : e);
  process.exit(2);
});
