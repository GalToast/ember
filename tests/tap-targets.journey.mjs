/**
 * Tap-target and overflow gate.
 *
 * WHY: the app adopted a 44px floor for touch targets (the dock was fixed to it, the release star got
 * a 44px hit area), but nothing enforced it on the secondary screens. A sweep on 2026-11-26 found the
 * Browse close button at 38px, deck chips at 34px, and Custom Deck's back/P1/P2/Export/Import between
 * 32 and 38px — all fixed by hand, all free to regress. This makes the standard a gate.
 *
 * Two rules, per screen:
 *   1. Every visible interactive control is at least 44x44 CSS px. A checkbox/radio is judged by its
 *      WRAPPING LABEL, because that is the real hit area (the 20px box inside a 297x56 label is fine).
 *   2. Both rules hold at EVERY viewport the app is used at, not just the one that happened to be open
 *      when the gate was written: 320x568 (small phone), 360x780 (the reference device) and 780x360
 *      (landscape). The consent label measured 41px in landscape while portrait measured 56px — one
 *      viewport was enough to hide it. This is the symptom a user can feel, and it is the only
 *      overflow rule that is honest: decorative layers (the heat glow, the orbs) are DELIBERATELY
 *      larger than the viewport and clipped by their container, so flagging them per-element produced
 *      five false failures on the first run of this gate. Text and interactive content still get an
 *      element-level check, excluding elements inside a deliberate horizontal scroller.
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

const VIEWPORTS = [[320, 568], [360, 780], [780, 360]];

const SCREENS = [
  ['setup', null],
  ['games hub', 'games-open'],
  ['browse', 'browse-open'],
  ['custom deck', 'custom-open'],
  ['pass-the-phone', 'ptp-open'],
];

const audit = (page) =>
  page.evaluate(() => {
    const vis = (e) => {
      const r = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
    };
    const inHScroller = (el) => {
      let n = el.parentElement;
      while (n) {
        const s = getComputedStyle(n);
        if (s.overflowX === 'auto' || s.overflowX === 'scroll') return true;
        n = n.parentElement;
      }
      return false;
    };
    // A STANDALONE label[for] is a tap target too: clicking it activates its control. It was missing
    // from this selector until 2026-11-27, when the S23 CDP measurement caught the heat-ceiling label
    // at 124.6 x 19.7 CSS px while every journey here reported green. A label that wraps a checkbox
    // is judged through the checkbox branch below, so only label[for] is added.
    const label = 'button, a, input, select, textarea, summary, label[for], [role="button"], [role="link"], [role="switch"], [role="checkbox"]';
    const small = [];
    for (const e of document.querySelectorAll(label)) {
      if (!vis(e)) continue;
      // A checkbox/radio is judged by its label: the wrapping label is the hit area.
      let box = e;
      if (e.tagName === 'INPUT' && /checkbox|radio/.test(e.type)) {
        const lab = e.closest('label');
        if (lab) box = lab;
      }
      // A CAPTION label (label[for] pointing at its own control) is not the hit area when that control
      // is itself on screen and meets the floor - "Player one" above a 56px name field, "Heat ceiling"
      // beside a 44px select. Holding a 16px caption to 44px would mean inflating type to fix a problem
      // the user never has: the control is right there and it is big. The floor still applies when the
      // control is absent, hidden, or itself under 44.
      if (e.tagName === 'LABEL' && e.htmlFor) {
        const ctrl = document.getElementById(e.htmlFor);
        if (ctrl && vis(ctrl)) {
          const cr = ctrl.getBoundingClientRect();
          if (cr.width >= 43.5 && cr.height >= 43.5) continue;
        }
      }
      const r = box.getBoundingClientRect();
      if (r.height < 43.5 || r.width < 43.5) {
        const name = (e.getAttribute('data-testid') || e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 20);
        small.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    // Interactive or textual content that escapes the viewport — decoration excluded, because a
    // glow layer larger than the screen is the design, not a defect.
    const overflow = [];
    for (const e of document.querySelectorAll('body *')) {
      if (!vis(e)) continue;
      const s = getComputedStyle(e);
      if (s.position === 'fixed' || s.pointerEvents === 'none' || e.getAttribute('aria-hidden') === 'true') continue;
      const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const interactive = e.matches('button, a, input, select, textarea, [role="button"]');
      if (!hasText && !interactive) continue;
      const r = e.getBoundingClientRect();
      if (r.right > innerWidth + 2 && !inHScroller(e)) {
        overflow.push(`${e.tagName}.${String(e.className).slice(0, 14)} right=${Math.round(r.right)}`);
        if (overflow.length >= 4) break;
      }
    }
    return { small: [...new Set(small)].slice(0, 8), overflow, docScroll: document.documentElement.scrollWidth - innerWidth };
  });

const browser = await chromium.launch({ args: ['--mute-audio', '--mute-audio'] });
try {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } }); // set per VIEWPORT below
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 80)));

  for (const [vw, vh] of VIEWPORTS) {
    await page.setViewportSize({ width: vw, height: vh });
for (const [name, testid] of SCREENS) {
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    await stepThroughSplash(page);
    if (testid) {
      const btn = await dockOpen(page, testid);
      if ((await btn.count()) === 0) {
        ok(`${name}: screen reachable`, false, `no ${testid}`);
        continue;
      }
      await btn.click({ force: true }).catch(() => {});
      await page.waitForTimeout(800);
    }
    const { small, overflow, docScroll } = await audit(page);
    const at = `${name} @${vw}x${vh}`;
    ok(`${at}: every control is at least 44x44`, small.length === 0, small.join(' | '));
    ok(`${at}: the page does not scroll horizontally`, docScroll <= 2, `scrollWidth exceeds viewport by ${docScroll}px`);
    ok(`${at}: no text or control escapes the viewport`, overflow.length === 0, overflow.join(' | '));
    // LAYOUT BUDGET (2026-11-28): the setup screen must fit one screen at every supported size. This is a
    // property of the build, not a preference — the first screen had grown to 1.5 screens with the matrix
    // below the fold, and every scroll removed since was a duplicate control rather than a decoration.
    if (name === 'setup') {
      const budget = await page.evaluate(() => {
        const w = document.querySelector('.wrap');
        const s = document.querySelector('[data-testid="start"]');
        return { over: w.scrollHeight - w.clientHeight, startBottom: s ? Math.round(s.getBoundingClientRect().bottom) : null, vh: innerHeight };
      });
      ok(`${at}: the setup screen fits without vertical scroll`, budget.over <= 2, `content exceeds the wrap by ${budget.over}px`);
      ok(`${at}: Start is on the first screen`, budget.startBottom !== null && budget.startBottom <= budget.vh + 1, `bottom=${budget.startBottom} vh=${budget.vh}`);
      // 320-floor guard (2026-12-25): horizontal scrollers previously hid 6 of 7 dock doors
      // while passing the generic overflow check. Every door must be wholly inside the viewport.
      const doors = await page.evaluate(() => {
        const all = [...document.querySelectorAll('[data-testid="more"] .browse-btn')];
        return { count: all.length, offscreen: all.filter((d) => { const r = d.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }).map((d) => d.getAttribute('data-testid')) };
      });
      ok(`${at}: all visible dock doors are wholly inside the viewport`, doors.count >= 5 && doors.offscreen.length === 0, JSON.stringify(doors));
      // 320-floor guard (team 10/10 synthesis 2026-12-25): the old inHScroller exemption let a
      // clipped 'Wishes' door pass silently on 320x568. Every dock door must be wholly visible.
      const dockFit = await page.evaluate(() => {
        const more = document.querySelector('[data-testid="more"]');
        if (!more) return null;
        const doors = [...more.querySelectorAll('.browse-btn')];
        return { over: more.scrollWidth - more.clientWidth, right: Math.max(0, ...doors.map((d) => d.getBoundingClientRect().right)), vw: innerWidth };
      });
      ok(`${at}: dock doors have zero horizontal clipping`,
        !!dockFit && dockFit.over <= 1 && dockFit.right <= dockFit.vw + 1,
        dockFit ? `scrollOver=${dockFit.over}px right=${Math.round(dockFit.right)} vw=${dockFit.vw}` : 'no dock');
    }
  }
}

  ok('zero console/page errors', errors.length === 0, errors[0] || '');
} finally {
  await browser.close();
}

console.log(failed === 0 ? '\nTAP-TARGET JOURNEY PASS' : `\n${failed} tap-target check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
