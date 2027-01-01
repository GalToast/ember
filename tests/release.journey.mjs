/**
 * Ember release-token journey — one release per night: held → gifted → spent,
 * UI states, persistence, celebration line.
 * Run: node tests/release.journey.mjs   (needs preview on :4173)
 *
 * Hardened 2026-12-16 (flake campaign): fixed sleeps replaced by bounded
 * condition waits. A wait timing out is NOT fatal - the following check()
 * reports the real state, so a slow box fails on the truth, not on a stopwatch.
 */
import { createRequire } from 'node:module';
import { acceptAdultConsent } from './lib/consent.mjs';
import { stepThroughSplash } from './lib/splash.mjs';
import { finishToCelebration } from './lib/closing.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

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
const readNight = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('ember.night') || '{}'));
/** Wait until the persisted release state matches `want` (holder/state, both optional). */
const waitRelease = (page, want, timeout = WAIT) =>
  waitFn(page, (w) => {
    const n = JSON.parse(localStorage.getItem('ember.night') || '{}');
    return (!w.holder || n.release?.holder === w.holder) && (!w.state || n.release?.state === w.state);
  }, want, timeout);

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)

  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  await acceptAdultConsent(page);
  await page.getByTestId('start').click();
  // UX-8: seeded nights mean Start lands on the late splash
  await stepThroughSplash(page);

  // 1. release star visible while held
  await waitTestId(page, 'release');
  await waitRelease(page, { holder: 'b', state: 'held' });
  check('release star shows while held', await page.getByTestId('release').count() === 1);

  // r6#10 (2027-01-01): at 360 the release star used to shed its label and sit as a bare
  // glyph between Requests and Skips. The label is the word "release" at every width now,
  // so the star names itself; the holder stays in the aria-label/title and the popover
  // header ("<name> holds the release").
  await page.setViewportSize({ width: 360, height: 780 });
  const rel360 = await page.evaluate(() => {
    const rel = document.querySelector('[data-testid="release"]');
    const lbl = rel?.querySelector('.rel-lbl');
    const sk = document.querySelector('.skips');
    if (!rel || !lbl || !sk) return null;
    const r = lbl.getBoundingClientRect();
    const rb = rel.getBoundingClientRect();
    const sb = sk.getBoundingClientRect();
    return { text: (lbl.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height), relRight: Math.round(rb.right), skipsLeft: Math.round(sb.left), docW: document.documentElement.scrollWidth };
  });
  const relNamed = await page.getByRole('button', { name: /release/i }).count();
  check('360px: release shows the word label (not a bare star), names the button, and clears Skips',
    !!rel360 && rel360.text === 'release' && rel360.w > 20 && rel360.h > 8 && relNamed === 1 && rel360.relRight <= rel360.skipsLeft && rel360.docW <= 360,
    JSON.stringify({ rel360, relNamed }));
  // Same row at 1.3 text scale: the word label must still sit clear of Skips, no h-overflow.
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0) el.style.setProperty('font-size', (fs * 1.3) + 'px', 'important');
    }
  });
  await page.waitForTimeout(150);
  const rel13 = await page.evaluate(() => {
    const rel = document.querySelector('[data-testid="release"]');
    const lbl = rel?.querySelector('.rel-lbl');
    const sk = document.querySelector('.skips');
    if (!rel || !lbl || !sk) return null;
    const rb = rel.getBoundingClientRect();
    const sb = sk.getBoundingClientRect();
    return { gap: Math.round(sb.left - rb.right), docW: document.documentElement.scrollWidth, labelW: Math.round(lbl.getBoundingClientRect().width), labelText: (lbl.textContent || '').trim() };
  });
  check('360px + 1.3 text scale: release label clears Skips on one row with no h-overflow',
    !!rel13 && rel13.labelText === 'release' && rel13.labelW > 20 && rel13.gap >= 2 && rel13.docW <= 360,
    JSON.stringify(rel13));
  await page.evaluate(() => { for (const el of document.querySelectorAll('*')) el.style.removeProperty('font-size'); });
  await page.setViewportSize({ width: 390, height: 844 });

  // 2. Fred holds it → the gift/keep buttons show on his turn
  const night0 = await readNight(page);
  check('release initialized (holder b, held)', night0.release?.holder === 'b' && night0.release?.state === 'held', JSON.stringify(night0.release));
  await page.getByTestId('release').click();
  await waitTestId(page, 'release-pop');
  check('popover opens with gift + keep', await page.getByTestId('release-pop').count() === 1 && await page.getByTestId('release-gift').count() === 1);
  // Modal trap (e6cc924): background is inert, so the star cannot toggle-close;
  // the holder branch must carry its own visible Close or touch users are trapped
  // into gifting/spending to escape.
  check('holder popover has a visible Close (modal dismiss)', await page.getByTestId('release-close').count() === 1 && await page.getByTestId('release-close').isVisible());
  // S23 audit 2026-12-22 V2: the dialog must be an opaque panel, not glass the card reads through.
  const popStyle = await page.getByTestId('release-pop').evaluate((el) => {
    const cs = getComputedStyle(el);
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    const parts = m ? m[1].split(',').map((n) => parseFloat(n)) : [];
    return { bg: cs.backgroundColor, alpha: parts.length === 4 ? parts[3] : 1 };
  });
  check('release popover is fully opaque (not see-through)', popStyle.alpha === 1, JSON.stringify(popStyle));
  // S23 audit V2 + peer review nit 5: the tightest case is 320px with 1.3 text scale.
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => {
    for (const el of document.querySelectorAll('*')) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0) el.style.setProperty('font-size', (fs * 1.3) + 'px', 'important');
    }
  });
  await page.waitForTimeout(150);
  const pop320 = await page.evaluate(() => {
    const pop = document.querySelector('[data-testid="release-pop"]');
    if (!pop) return null;
    const r = pop.getBoundingClientRect();
    return {
      l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), vw: innerWidth,
      docW: document.documentElement.scrollWidth,
      btns: [...pop.querySelectorAll('button')].map((b) => { const br = b.getBoundingClientRect(); return { rt: Math.round(br.right), over: b.scrollWidth - b.clientWidth }; }),
    };
  });
  check('320px + 1.3 text scale: popover stays inside the viewport with no clipped buttons',
    !!pop320 && pop320.l >= 0 && pop320.r <= 320 && pop320.docW <= 320 && pop320.btns.every((b) => b.over <= 1 && b.rt <= 320),
    JSON.stringify(pop320));
  await page.evaluate(() => { for (const el of document.querySelectorAll('*')) el.style.removeProperty('font-size'); });
  await page.setViewportSize({ width: 390, height: 844 });

  // 3. gift it → holder flips to b, buttons hide (not Fred's turn-holder anymore)
  await page.getByTestId('release-gift').click();
  await waitRelease(page, { holder: 'a' });
  await page.getByTestId('release-close').click(); // modal Close (star is inert while open)
  await page.getByTestId('release-pop').waitFor({ state: 'hidden', timeout: WAIT }).catch(() => {});
  const night1 = await readNight(page);
  // fix300 #38 (72e787e): RELEASE_GIFT records state 'gifted' + gifted:true so the
  // celebration can name the hand-off; the new holder can still spend or re-gift it.
  check('gift flips holder to a and records the hand-off', night1.release?.holder === 'a' && night1.release?.state === 'gifted' && night1.release?.gifted === true, JSON.stringify(night1.release));
  await page.getByTestId('release').click();
  await waitTestId(page, 'release-pop');
  check('popover shows non-holder note', await page.getByTestId('release-pop').count() === 1 && /holds/.test(await page.getByTestId('release-pop').textContent() || ''), (await page.getByTestId('release-pop').textContent() || ''));
  await page.getByTestId('release-close').click();
  await page.getByTestId('release-pop').waitFor({ state: 'hidden', timeout: WAIT }).catch(() => {});

  // 4. persistence: reload + resume keeps the gifted state
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  const resume = page.locator('button', { hasText: /Resume/i });
  await resume.waitFor({ timeout: WAIT }).catch(() => {});
  await resume.click().catch(() => {});
  await waitTestId(page, 'release');
  const night2 = await readNight(page);
  check('gifted state survives resume', night2.release?.holder === 'a' && night2.release?.state === 'gifted', JSON.stringify(night2.release));

  // 5. the new holder spends it — spending ends the night (fix300 #38): the warm
  // landing or the celebration comes up and the saved night is cleared once the log
  // is written, so "spent" is read on the Celebration line below, not in ember.night.
  let spent = false;
  for (let i = 0; i < 8 && !spent; i++) {
    const n = await readNight(page);
    if (n.release?.holder === 'a' && n.turn === 'a' && n.release?.state !== 'spent') {
      if (await page.getByTestId('release').count()) {
        await page.getByTestId('release').click();
        await waitTestId(page, 'release-pop');
      }
      if (await page.getByTestId('release-spend').count()) {
        await page.getByTestId('release-spend').click();
        await waitFn(page, () => !!document.querySelector('[data-testid="finish"], [data-testid="closer-skip-intro"], [data-testid="celebration"]'));
        spent = true;
      }
    } else {
      const before = JSON.stringify(n);
      await page.getByTestId('next').click().catch(() => {});
      // wait for the night to actually change, not for a guessed duration
      await waitFn(page, (b) => JSON.stringify(JSON.parse(localStorage.getItem('ember.night') || '{}')) !== b, before);
    }
  }
  check('release spendable on holder turn (spending ends the night)', spent);
  check('release star hidden after spend', await page.getByTestId('release').count() === 0);

  // 6. spending the release ends the night warm (fix300 #38): the warm
  // landing (or celebration) is already up — finish from there.
  await finishToCelebration(page, { timeout: WAIT }).catch(() => {});
  check('celebration reached', await page.getByTestId('celebration').count() === 1);
  const relLine = await page.getByTestId('release-line').textContent() || '';
  check('celebration names the mutual last move', /last move together/.test(relLine), relLine);

  // S23 audit 2026-12-22 V8: the native shell (Capacitor APK) must not register the service worker.
  // Its bundle ships inside the install, so the "new version ready" toast is noise (on the S23 it
  // popped over the setup footer and truncated at font_scale 1.3). Emulate the APK bridge
  // (window.Capacitor.isNativePlatform() === true) and watch navigator.serviceWorker.register.
  const nativeCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await nativeCtx.addInitScript(() => {
    window.__swRegCalls = 0;
    try {
      const orig = navigator.serviceWorker && navigator.serviceWorker.register;
      if (orig) navigator.serviceWorker.register = function (...args) { window.__swRegCalls++; return orig.apply(this, args); };
    } catch {}
    window.Capacitor = { isNativePlatform: () => true };
  });
  const nativePage = await nativeCtx.newPage();
  await nativePage.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(nativePage);
  await nativePage.waitForTimeout(800);
  const nativeSw = await nativePage.evaluate(() => ({ calls: window.__swRegCalls, controlled: !!navigator.serviceWorker?.controller }));
  check('native shell registers no service worker', nativeSw.calls === 0 && !nativeSw.controlled, JSON.stringify(nativeSw));
  check('native shell shows no update banner', (await nativePage.getByTestId('sw-update').count()) === 0);
  await nativeCtx.close();
  // Peer review nit 4: the other native bridge (the APK's EmberPrivacy object, no Capacitor) must skip
  // registration too, and the normal web build must still register (two-sided pin).
  const bridgeCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await bridgeCtx.addInitScript(() => {
    window.__swRegCalls = 0;
    try {
      const orig = navigator.serviceWorker && navigator.serviceWorker.register;
      if (orig) navigator.serviceWorker.register = function (...args) { window.__swRegCalls++; return orig.apply(this, args); };
    } catch {}
    window.EmberPrivacy = { setSecure: () => {} };
  });
  const bridgePage = await bridgeCtx.newPage();
  await bridgePage.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(bridgePage);
  await bridgePage.waitForTimeout(800);
  const bridgeSw = await bridgePage.evaluate(() => ({ calls: window.__swRegCalls, controlled: !!navigator.serviceWorker?.controller }));
  check('EmberPrivacy-only shell registers no service worker', bridgeSw.calls === 0 && !bridgeSw.controlled, JSON.stringify(bridgeSw));
  await bridgeCtx.close();
  const webCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await webCtx.addInitScript(() => {
    window.__swRegCalls = 0;
    try {
      const orig = navigator.serviceWorker && navigator.serviceWorker.register;
      if (orig) navigator.serviceWorker.register = function (...args) { window.__swRegCalls++; return orig.apply(this, args); };
    } catch {}
  });
  const webPage = await webCtx.newPage();
  await webPage.goto(BASE, { waitUntil: 'networkidle' });
  await webPage.waitForTimeout(800);
  const webSw = await webPage.evaluate(() => ({ calls: window.__swRegCalls }));
  check('web build still registers the service worker', webSw.calls >= 1, JSON.stringify(webSw));
  await webCtx.close();

  check('zero console/page errors', errors.length === 0, errors[0] || '');
  await browser.close();
  console.log(fail ? `\nRELEASE JOURNEY FAIL (${fail})` : '\nRELEASE JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:', e.message); process.exit(2); });
