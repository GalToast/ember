/**
 * Font-scale 1.3 journey pin — emulates Android system font_scale 1.3 (S23
 * device class) by scaling computed font sizes x1.3 in-page, then asserts the
 * two highest-traffic surfaces (Setup, play card) show no horizontal overflow,
 * no clipped prompt/speak, and no safeword-strip overlap.
 * Census: C:/tmp/audit-fontscale.md. Run: node tests/fontscale13.journey.mjs
 * (needs preview on :4183; BASE env overrides)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4183';
const SCALE = 1.3;
let fail = 0;
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

/** Emulate WebView textZoom: multiply every element's computed font-size. */
async function applyFontScale(page) {
  // CI determinism (#8776/#8809): in CI headless document.fonts.status reports
  // 'loaded' while the bundled Fraunces Variable face never actually applied —
  // metrics then fall back (~35px taller prompt) and the clip assert fails
  // spuriously. Don't trust status: force-load the display face and require a
  // real loaded match in document.fonts; fail loud with the face table if not.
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
    throw new Error(`Fraunces Variable not available for the prompt text (check=${fontInfo.check}; faces=${fontInfo.faces.join(', ') || 'none registered'}) — 1.3 measurements would use fallback metrics; refusing to judge clip geometry`);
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

const hOverflow = (page) => page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);

const box = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, bottom: r.bottom, right: r.right };
}, sel);

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const errors = [];

  // ---- Surface 1: Setup (fresh boot, no night seeded) ----
  const ctx1 = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const p1 = await ctx1.newPage();
  p1.on('pageerror', (e) => errors.push('setup pageerror: ' + e.message));
  await p1.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p1);
  await p1.locator('input').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {});
  const scaled1 = await applyFontScale(p1);
  check('setup: font-scale applied to elements', scaled1 > 100, scaled1 + ' elements');
  await p1.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  check('setup: no horizontal overflow at 1.3', (await hOverflow(p1)) <= 1,
    'overflow=' + (await hOverflow(p1)) + 'px');
  const vw = 360, vh = 780;
  for (const [name, sel] of [
    ['name input a', 'input#name-a, input[placeholder*="Your name"]'],
    ['start button', 'button[data-testid="start"]'],
  ]) {
    const b = await box(p1, sel);
    check(`setup: ${name} found`, !!b, sel);
    if (b) check(`setup: ${name} inside viewport at 1.3`,
      b.x >= -1 && b.right <= vw + 1 && b.y >= -1 && b.bottom <= vh + 1,
      JSON.stringify({ x: Math.round(b.x), right: Math.round(b.right), bottom: Math.round(b.bottom) }));
  }
  // HeatMatrix surface (same Setup screen, census #2): rail + eligible line fit.
  const ecClip = await p1.evaluate(() => {
    const el = document.querySelector('[data-testid="eligible-count"]');
    return el ? el.scrollWidth - el.clientWidth : null;
  });
  check('setup: eligible-count not clipped at 1.3', ecClip !== null && ecClip <= 2, `clip=${ecClip}px`);
  const track = await box(p1, '[data-testid="heat-matrix-track"]');
  check('setup: heat slider track in viewport at 1.3',
    !!track && track.x >= -1 && track.right <= vw + 1, track ? JSON.stringify({ x: Math.round(track.x), right: Math.round(track.right) }) : 'missing');

  // Browse surface (census #4): open Browse, re-scale new DOM, chips must fit.
  await (await dockOpen(p1, 'browse-open')).click().catch(() => {});
  await p1.locator('[data-testid="browse"]').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
  const browseShown = await p1.evaluate(() =>
    !!document.querySelector('input[type="search"], [data-testid="browse"]'));
  if (browseShown) {
    await applyFontScale(p1);
  await p1.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    check('browse: no horizontal overflow at 1.3', (await hOverflow(p1)) <= 1,
      'overflow=' + (await hOverflow(p1)) + 'px');
    const chipOut = await p1.evaluate((w) => {
      const chips = [...document.querySelectorAll('[data-testid^="chip-"], .chip, .tag-chip')];
      return chips.filter((c) => { const r = c.getBoundingClientRect(); return r.right > w + 1 || r.x < -1; }).length;
    }, vw);
    check('browse: no chip outside viewport at 1.3', chipOut === 0, `out=${chipOut}`);
    // S23 audit 2026-12-22 V6: the title must not elide to "Bro…" at 360px + 1.3 (the decorative
    // progress bar yields on phones; the count still gives position).
    const browseHead = await p1.evaluate(() => {
      const brand = document.querySelector('[data-testid="browse"] .brand');
      const prog = document.querySelector('[data-testid="browse"] .prog');
      if (!brand) return null;
      return { clip: brand.scrollWidth - brand.clientWidth, progDisplay: prog ? getComputedStyle(prog).display : 'none' };
    });
    check('browse: title not elided at 360px + 1.3', !!browseHead && browseHead.clip <= 1 && browseHead.progDisplay === 'none', JSON.stringify(browseHead));
  } else {
    check('browse: surface opened', false, 'browse-open did not land on Browse');
  }
  await ctx1.close();

  // ---- Surface 2: play card (seeded night, card-fit pattern) ----
  // Front B (10/10 sequence 1825): the fit residual was only asserted leniently. Run the
  // card surface at three sizes and PIN textscroll scrollHeight == clientHeight where the
  // audit measured hidden overflow (360x640 ~67px, 390x844 ~35px).
  const VPS = [
    { width: 360, height: 780, strict: false },
    { width: 360, height: 640, strict: true },
    { width: 390, height: 844, strict: true },
  ];
  // CARD_VP=360x640 lets a developer isolate one size while debugging; CI runs all three.
  for (const vp of (process.env.CARD_VP ? VPS.filter((v) => `${v.width}x${v.height}` === process.env.CARD_VP) : VPS)) {
  const tag = `${vp.width}x${vp.height}`;
  const ctx2 = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push('card pageerror: ' + e.message));
  await p2.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p2);
  await p2.evaluate(() => {
    localStorage.setItem('ember.v1', JSON.stringify({
      names: { a: 'Fred', b: 'Christen' },
      nights: [{ date: '2026-11-25', cards: 1, mode: 'mixup' }],
      retired: []
    }));
    localStorage.setItem('ember.night', JSON.stringify({
      mode: 'mixup', decks: ['slowburn'], cardId: 'slowburn-091', count: 1,
      skips: 6, seen: [], loveCounts: {}, drawIndex: 0, lastBombIndex: -1,
      safeword: '', landing: false, heatCeiling: 6,
      tokens: { a: 3, b: 3 }, turn: 'a', release: { holder: 'a', state: 'held' }
    }));
  });
  await p2.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(p2);
  await p2.waitForFunction(() => !!document.querySelector('[data-testid="card"]') || [...document.querySelectorAll('button')].some((b) => /resume/i.test(b.textContent || '')), null, { timeout: 10000 }).catch(() => {});
  const resume = p2.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
  if (await resume.count()) await resume.click();
  // Resuming an adult-deck night asks for the 18+ confirmation first (resumeConsentPending):
  // tick the consent chip and press Start when the resume tap alone did not open the card.
  await p2.waitForTimeout(200);
  if ((await p2.locator('[data-testid="card"]').count()) === 0 && (await p2.getByTestId('adult-consent').count()) > 0) {
    await acceptAdultConsent(p2);
    await p2.getByTestId('start').click();
  }
  await p2.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
  await p2.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const baseGeo = await p2.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
    const ts = document.querySelector('.textscroll');
    return card && ts ? ts.getBoundingClientRect().bottom <= card.bottom + 2 : null;
  });
  check(tag + ' card: control at 1.0 textscroll inside card bounds', baseGeo === true);
  const scaled2 = await applyFontScale(p2);
  check(tag + ' card: font-scale applied to elements', scaled2 > 100, scaled2 + ' elements');
  // The fit loop runs after a font-scale change: wait for the card/textscroll
  // geometry to stop changing (and for fonts to be ready) instead of a fixed 700ms.
  await p2.evaluate(() => document.fonts?.ready).catch(() => {});
  await p2.waitForFunction(() => {
    const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
    const ts = document.querySelector('.textscroll')?.getBoundingClientRect();
    const now = [card?.bottom, ts?.bottom, ts?.height].join(',');
    if (window.__fsLast === now) window.__fsStable = (window.__fsStable || 0) + 1;
    else { window.__fsLast = now; window.__fsStable = 0; }
    return window.__fsStable >= 10;
  }, null, { timeout: 10000, polling: 50 }).catch(() => {});
  // The fit effect listens for resize; the 1.3 emulation mutates styles without one, so ask
  // for the refit before judging geometry (otherwise --fit is stale and the pin is an artifact).
  await p2.evaluate(() => window.dispatchEvent(new Event('resize')));
  await p2.waitForTimeout(400);
  check(tag + ' card: no horizontal overflow at 1.3', (await hOverflow(p2)) <= 1,
    'overflow=' + (await hOverflow(p2)) + 'px');
  const geo = await p2.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
    const ts = document.querySelector('.textscroll');
    const sw = document.querySelector('.safeword-strip, [data-testid="safeword-strip"]');
    const fitVar = document.querySelector('[data-testid="card"]')
      ? getComputedStyle(document.querySelector('[data-testid="card"]')).getPropertyValue('--fit').trim() : '';
    const t = ts?.getBoundingClientRect();
    return {
      tsBottomOver: card && t ? Math.round(t.bottom - card.bottom) : null,
      cardH: card ? Math.round(card.height) : null,
      tsW: t ? Math.round(t.width) : null,
      cw: document.documentElement.clientWidth,
      iw: innerWidth,
      tsFs: ts ? getComputedStyle(ts).fontSize : null,
      tsFf: ts ? getComputedStyle(ts).fontFamily.slice(0, 40) : null,
      tsGap: ts ? ts.scrollHeight - ts.clientHeight : -1,
      tsInCard: card && ts ? (ts.getBoundingClientRect().bottom <= card.bottom + 2) : false,
      swOverlap: card && ts && sw
        ? (ts.getBoundingClientRect().bottom > sw.getBoundingClientRect().top + 2) : false,
      fitVar
    };
  });
  // 2026-12-16 (#8809 follow-up): CI (Ubuntu/FreeType) measures the SAME loaded Fraunces face
  // ~35px taller than Windows for this prompt (FONTCHECK faces loaded + check=true; tsW/cw/fs
  // identical local vs CI), while the local gap is a hairline 3px. With min-height:0 the
  // .textscroll panel is designed to shrink+scroll at 1.3 (fontscale-cardfix), so a positive gap
  // means 'scrolls inside the card', not 'clipped'. The regression class this pin was born for
  // is the panel OUTGROWING the card (129px pre-fix -> tsInCard false). So: pass if it fits /
  // fit-compensated, or the panel is inside the card and scrolls at most ~2 lines.
  check(tag + ' card: prompt fits, is fit-compensated, or scrolls inside the card at 1.3',
    geo.tsGap <= 4 || (geo.fitVar !== '' && parseFloat(geo.fitVar) < 1) || (geo.tsInCard === true && geo.tsGap <= 60),
    `gap=${geo.tsGap}px fit=${geo.fitVar || 'n/a'} tsInCard=${geo.tsInCard}`);
  // Front B pin (10/10 sequence 1825): at the audited sizes the prompt must FULLY fit -
  // no hidden overflow behind the scroll region.
  if (vp.strict) check(tag + ' card: textscroll fully fits (scrollHeight == clientHeight)', geo.tsGap === 0, `gap=${geo.tsGap}px`);
  check(tag + ' card: textscroll inside card bounds at 1.3', geo.tsInCard === true,
    JSON.stringify(geo));
  check(tag + ' card: safeword strip does not overlap prompt at 1.3', geo.swOverlap === false);
  await ctx2.close();
  }

  // ---- Surface 3: Setup landscape 780x360 at 1.3, Extreme vibe ----
  // Pins the S22 follow-up defects: the 480px .picker slid under the right-column Start button,
  // the safeword hint overlapped the start reason (both sat in the go-row 'reason' cell), the
  // safeword rails blew the cta column out to 1024px, and the warning landed in an implicit grid
  // row below the fold. No horizontal overflow, no overlap, Start inside the viewport.
  const ctx3 = await browser.newContext({ viewport: { width: 780, height: 360 } });
  const p3 = await ctx3.newPage();
  p3.on('pageerror', (e) => errors.push('setup-landscape pageerror: ' + e.message));
  await p3.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p3);
  if (!(await p3.getByTestId('name-a').waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false))) await stepThroughSplash(p3);
  await p3.getByTestId('name-a').fill('Fred');
  await p3.getByTestId('name-b').fill('Christen');
  await p3.getByTestId('mode-extreme').click();
  await applyFontScale(p3);
  await p3.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const land = await p3.evaluate(() => {
    const R = (s) => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const ov = (a, b) => !!(a && b && a.l < b.r - 2 && a.r > b.l + 2 && a.t < b.b - 2 && a.b > b.t + 2);
    const wrap = document.querySelector('.wrap');
    const picker = R('.wrap .picker'), go = R('.wrap .go-row'), warn = R('.wrap .warning');
    const start = R('button[data-testid="start"]');
    const swHint = R('.wrap .sw-hint'), reason = R('.wrap [data-testid="start-reason"]');
    return {
      docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      wrapOver: wrap.scrollWidth - wrap.clientWidth,
      picker, go, warn, start,
      pickerFitsCol: !!picker && !!go && picker.r <= go.l + 1,
      pickerVsGo: ov(picker, go),
      hintVsReason: ov(swHint, reason),
      warnInWidth: !!warn && warn.l >= -1 && warn.r <= innerWidth + 1,
      startInView: !!start && start.l >= -1 && start.r <= innerWidth + 1 && start.t >= -1 && start.b <= innerHeight + 1,
    };
  });
  check('landscape 1.3 Extreme: no horizontal overflow', land.docOver <= 1 && land.wrapOver <= 1, JSON.stringify({ doc: land.docOver, wrap: land.wrapOver }));
  check('landscape 1.3 Extreme: picker stays in its column (no slide under Start)', land.pickerFitsCol && !land.pickerVsGo, JSON.stringify({ pickerR: Math.round(land.picker?.r || 0), goL: Math.round(land.go?.l || 0) }));
  check('landscape 1.3 Extreme: safeword hint does not overlap the start reason', !land.hintVsReason, JSON.stringify({ swHint: land.swHint, reason: land.reason }));
  check('landscape 1.3 Extreme: warning stays inside the viewport width', land.warnInWidth, JSON.stringify(land.warn));
  check('landscape 1.3 Extreme: Start button inside the viewport', land.startInView, JSON.stringify(land.start));
  await ctx3.close();

  // ---- Surface 4: 320x568 @1.3 play card (makeover audit 2026-12-23) ----
  // At 320x568 + font_scale 1.3 the coach row pushed the topbar to 186px and the card's
  // chrome (band, in-flow badge, 14px gaps) filled the 240px card: the prompt panel collapsed
  // to 0px and SAY THIS to 20px. Pin the compact layout: prompt >= 2 lines, speak visible,
  // card does not overflow its own box, meta row inside the card.
  const ctx4 = await browser.newContext({ viewport: { width: 320, height: 568 } });
  const p4 = await ctx4.newPage();
  p4.on('pageerror', (e) => errors.push('card320 pageerror: ' + e.message));
  // The dealt card is random (game.svelte.ts uses Math.random) and 1,477 of the 1,820 cards have no
  // `speak` line, while the assertions below pin the prompt + SAY THIS layout. Without a pinned RNG this
  // check flaked on every card that had no speak panel (measured 2026-12-23: CI run 51437272630 spH=0).
  // Seed 42 deals a curious-deck card with a speak line, so the compact layout is always measured.
  await p4.addInitScript(() => {
    let s = 42 >>> 0;
    Math.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  });
  await p4.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p4);
  if (!(await p4.getByTestId('name-a').waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false))) await stepThroughSplash(p4);
  await p4.getByTestId('name-a').fill('Alex');
  await p4.getByTestId('name-b').fill('Sam');
  await p4.getByTestId('mode-mixup').click();
  await acceptAdultConsent(p4);
  await p4.getByTestId('start').click();
  await p4.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 15000 });
  if (await p4.getByTestId('begin').count()) await p4.getByTestId('begin').click().catch(() => {});
  await p4.waitForTimeout(900);
  await applyFontScale(p4);
  // The fit loop re-measures on resize; real WebView textZoom is already in effect at mount.
  await p4.evaluate(() => window.dispatchEvent(new Event('resize')));
  await p4.waitForTimeout(600);
  const small = await p4.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]');
    const cr = card?.getBoundingClientRect();
    const ts = card?.querySelector('.textscroll');
    const sp = card?.querySelector('.speak');
    const meta = card?.querySelector('header.meta');
    const mr = meta?.getBoundingClientRect();
    return {
      docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cardH: cr ? Math.round(cr.height) : 0,
      cardScroll: card ? card.scrollHeight - card.clientHeight : null,
      tsH: ts ? ts.clientHeight : 0, tsScroll: ts ? ts.scrollHeight : 0,
      spH: sp ? sp.clientHeight : 0, spScroll: sp ? sp.scrollHeight : 0,
      metaInside: !!(cr && mr && mr.left >= cr.left - 1 && mr.right <= cr.right + 1),
      fit: card ? getComputedStyle(card).getPropertyValue('--fit').trim() : '',
    };
  });
  check('320x568 card @1.3: no horizontal overflow', small.docOver <= 1, 'overflow=' + small.docOver + 'px');
  check('320x568 card @1.3: card does not overflow its own box', small.cardScroll !== null && small.cardScroll <= 2, 'scrollH-clientH=' + small.cardScroll);
  check('320x568 card @1.3: prompt panel shows at least 2 lines', small.tsH >= 40, `tsH=${small.tsH} scrollH=${small.tsScroll} fit=${small.fit}`);
  check('320x568 card @1.3: SAY THIS panel is visible', small.spH >= 30, `spH=${small.spH} scrollH=${small.spScroll}`);
  check('320x568 card @1.3: meta row stays inside the card', small.metaInside === true, 'cardH=' + small.cardH);
  await ctx4.close();

  check('no pageerrors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fail === 0 ? '\nALL FONTSCALE13 CHECKS PASS' : `\n${fail} FONTSCALE13 CHECK(S) FAILED`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
