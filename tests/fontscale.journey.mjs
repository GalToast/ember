/**
 * Font-scale 1.3 journey — Wave-1 slice (UX50 items 1/43), salvaged + repaired
 * main-lane 2026-12-15 (worker draft died pre-run with vacuous checks).
 *
 * Emulation honesty: Android font_scale scales px text in WebView; desktop
 * Chromium has no exact equivalent (root fontSize % only moves rem text —
 * this app is px/clamp/vmin — and CDP page-scale is pinch zoom, not text
 * scale). So this journey pins (a) GEOMETRY at 1.0 (no overflow, controls
 * visible) and (b) the CSS contracts the 1.3 fix relies on (wrap-where-safe
 * classes are `normal`, floor heights intact, resume-row nowrap RETAINED per
 * its measured 107px-wrap comment). Device recheck at real 1.3 remains owed
 * (next free S23 window) — stated plainly, not papered over.
 *
 * Run: BASE=http://127.0.0.1:4194 node scripts/run-journeys.mjs --only=fontscale
 */
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const Errors = [];
page.on('pageerror', (e) => Errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') Errors.push('console: ' + m.text()); });

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4194';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'ok' : 'FAIL'}  ${name}` + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}
const tbbox = (tid) => page.evaluate((t) => {
  const el = document.querySelector(`[data-testid="${t}"]`);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), right: Math.round(b.right), bottom: Math.round(b.bottom) };
}, tid);
const wsOf = (sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  return el ? getComputedStyle(el).whiteSpace : 'missing';
}, sel);

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(400);
await stepThroughSplash(page);
await page.waitForTimeout(300);

// ---- Geometry at 1.0 (the control state) ----
const SB = await tbbox('start');
const RB = await tbbox('start-reason');
const TL = await tbbox('teach-line');
const HT = await tbbox('heat-matrix');
check('start button exists within viewport', !!SB && SB.y >= 0 && SB.bottom <= 844, SB ? `y=${SB.y} bottom=${SB.bottom}` : 'missing');
check('start-reason exists within viewport', !!RB && RB.y >= 0 && RB.bottom <= 844, RB ? `y=${RB.y} bottom=${RB.bottom}` : 'missing');
check('teach line exists', !!TL);
check('heat matrix exists', !!HT);
const tileCount = await page.locator('[data-testid^="mode-"]').count();
// Fred's 2026-12-30 "All Cards" ruling added a 7th vibe (recorded in setup-item1 +
// heat-matrix tests); this suite predates it and pinned 6.
check('7 vibe tiles present', tileCount === 7, String(tileCount));
const hOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow at 390px', hOverflow <= 0, `overflow=${hOverflow}px`);

// ---- Emulation probe (informational; asserts only what actually moves) ----
const before = { SB, TL };
await page.evaluate(() => { document.documentElement.style.fontSize = '130%'; });
await page.waitForTimeout(200);
const after130 = { SB: await tbbox('start'), TL: await tbbox('teach-line') };
await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
await page.waitForTimeout(200);
const moved = before.SB && after130.SB && (before.SB.h !== after130.SB.h || before.TL?.h !== after130.TL?.h);
console.log(`NOTE emulation: root fontSize 130% ${moved ? 'MOVED geometry (pin below uses it)' : 'moves NOTHING (px/clamp app) — contracts pinned instead; device recheck owed'}`);

// ---- CSS contracts the 1.3 fix relies on ----
// Measured semantics (2026-12-15 salvage): .pname was the only true truncate-loss
// (player names). .mx-line already wraps. .mx-chip is nowrap but flex-auto-grow
// (chips widen/wrap — no truncation, no overflow:hidden). .edge-line is DEAD CSS
// (no element carries the class — verified by grep) so no contract. .resume-row
// only renders with a resumed night (absent after clear) and its nowrap is a
// measured tradeoff (107px wrap cost) left intact by design.
check('.pname wraps (names never silently truncate)', (await wsOf('.pname')) === 'normal', await wsOf('.pname'));
check('.mx-line wraps by default (edge summary never truncated)', (await wsOf('.mx-line')) !== 'nowrap', await wsOf('.mx-line'));
// Compact deck chips were removed 2026-12-18 (matrix rows are the override surface);
// the setup heat control is now the rail — pin its 44px floor instead of the dead chip.
const chip = await page.evaluate(() => {
  const el = document.querySelector('[data-testid="heat-matrix-track"]');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { h: el.getBoundingClientRect().height, overflow: cs.overflow };
});
check('heat rail keeps 44px floor, no truncation (chip contract successor)', !!chip && chip.h >= 44 && chip.overflow !== 'hidden', JSON.stringify(chip));
const unnamed = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !b.getAttribute('aria-label') && !(b.textContent || '').trim()).length);
check('every button has an accessible name', unnamed === 0, `${unnamed} unnamed`);
check('zero page errors', Errors.length === 0, Errors[0] || '');

await browser.close();
console.log(fail ? `\nFONTSCALE JOURNEY FAIL (${fail})` : '\nFONTSCALE JOURNEY PASS');
process.exit(fail ? 1 : 0);
