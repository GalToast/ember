/**
 * Ember card-art treatment journey (board #8280, Fred GO) — staged art on the
 * card itself: flip/deal-in reveal, full-width real aspect (no cover-crop),
 * gold double frame, heat pips on the art, deck eyebrow, prompt below, tap-art
 * fullscreen stage, thumb-height dock controls; no-art cards keep the text card.
 *
 * Fixtures resolve from the UNION of the sideload corpus (art-local) and the committed
 * public PWA corpus (public/art/manifest.json), so the suite runs on APK and PWA builds
 * alike. Against an APK-mode preview on :4403 it runs with no env; on any other port pass
 * CARD_ART_BASE_ALLOW_OVERRIDE=1:
 *   BASE=http://127.0.0.1:4282 CARD_ART_BASE_ALLOW_OVERRIDE=1 node tests/card-art-treatment.journey.mjs
 * (PW_ROOT defaults to cwd.)
 *
 * 2.9.43 re-anchor (r6 P1#1) — the card face changed under this journey (the suite was red on
 * clean HEAD before the art pass):
 *  - heat pips strip in the art band was deduped; heat now reads in the sheet cartouche
 *    (`heat-level`), so the band pins pipsStrip === 0 and the cartouche states the level;
 *  - pointer parallax lives in --px on .art-treatment (lerped rAF), the old --tilt-y is gone;
 *  - the prompt sits in the floating sheet plate over the lower card (Option 3), so the
 *    prompt pin is "plate under the art top" instead of "text below img bottom";
 *  - rising embers are .art-motes (the old .art-ember element is gone);
 *  - NEW: play-card art must render at the shared keeper brightness — no multiply grain or
 *    vignette ::after on the frame, bleed above the card paper tooth, shared filter only,
 *    and a visible art strip (>= 40px) above the floating sheet.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_ROOT || process.cwd()) + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist

// Precondition gate (adult-art precedent): staged art exists ONLY in an
// APK-mode build (public/ is tracked; the Pages build is art-free by
// construction). This suite is written for its own APK preview on :4403;
// against the ordinary PWA battery preview it would fail its art asserts
// for a build property, not a regression — so skip with exit 3 instead.
const CARD_ART_PORT = 4403;
const ALLOW_ANY_BASE = process.env.CARD_ART_BASE_ALLOW_OVERRIDE === '1';
{
  let port = 0;
  try {
    port = Number(new URL(BASE).port || (new URL(BASE).protocol === 'https:' ? 443 : 80));
  } catch {
    port = 0;
  }
  if (port !== CARD_ART_PORT && !ALLOW_ANY_BASE) {
    console.log(`SKIP card-art-treatment journey — BASE ${BASE} is not the APK-mode build (port ${CARD_ART_PORT})`);
    console.log('  staged art exists only in an APK build; the PWA battery preview would fail its precondition');
    console.log('  run it with: npm run build:apk && npx vite preview --host 127.0.0.1 --port 4403 --strictPort');
    console.log('  BASE=http://127.0.0.1:4403 node tests/card-art-treatment.journey.mjs');
    process.exit(3);
  }
}
const SHOT_DIR = process.env.ART_SHOT_DIR || join(tmpdir(), 'ember-card-art');
mkdirSync(SHOT_DIR, { recursive: true });

let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const artKey = (id) => (id.startsWith('extreme-') ? id.slice('extreme-'.length) : id);
const deckMode = { spark: 'chill', closer: 'chill', slowburn: 'mixup', afterdark: 'mixup', curious: 'mixup', mindfuck: 'mindfuck', inferno: 'inferno', extreme: 'extreme' };

// Staged-art corpus = sideload corpus (art-local, when present) UNION the committed public
// PWA corpus (public/art/manifest.json). In a PWA worktree art-local is absent while the app
// still renders staged art from public/art, so an art-local-only fixture would call an
// art-bearing card "art-less" and SKIP this whole suite (measured 2026-12-28: exit 3 on every
// wave). public/art/manifest.json is the gate's own source of truth, so reading it is safe.
function stagedIds() {
  const ids = new Set();
  const artDir = join(ROOT, 'art-local');
  if (existsSync(artDir)) for (const f of readdirSync(artDir)) if (f.endsWith('.webp')) ids.add(f.slice(0, -5));
  const manifest = join(ROOT, 'public', 'art', 'manifest.json');
  if (existsSync(manifest)) for (const id of JSON.parse(readFileSync(manifest, 'utf8'))) ids.add(id);
  return ids;
}
const STAGED = stagedIds();

function allCards() {
  const out = [];
  for (const f of readdirSync(join(ROOT, 'content', 'decks')).filter((f) => f.endsWith('.json'))) {
    const d = JSON.parse(readFileSync(join(ROOT, 'content', 'decks', f), 'utf8'));
    for (const c of d.cards || []) out.push({ ...c, deckName: d.name || d.id, adult: !!d.adult });
  }
  return out;
}
const CARDS = allCards();
const baseNight = {
  count: 1,
  skips: 6,
  seen: [],
  loveCounts: {},
  drawIndex: 0,
  lastBombIndex: -1,
  safeword: 'ember',
  landing: false,
  adultConsent: true,
  tokens: { a: 3, b: 3 },
  turn: 'a',
  release: { holder: 'a', state: 'held' },
};

// ART fixture: the highest-heat staged card below heat 10 (deterministic). On an APK machine
// with the full sideload corpus this still resolves to extreme-EXA-001 (level 9).
const artCard = CARDS
  .filter((c) => STAGED.has(artKey(c.id)) && (c.level || 1) < 10)
  .sort((a, b) => (b.level || 1) - (a.level || 1) || a.id.localeCompare(b.id))[0];
const artNight = artCard
  ? {
      ...baseNight,
      mode: deckMode[artCard.deck] || 'mixup',
      decks: [artCard.deck],
      cardId: artCard.id,
      heatCeiling: Math.max(artCard.level || 1, 6),
      cardLevel: artCard.level || 1,
      cardText: artCard.text || '',
      deckName: artCard.deckName,
    }
  : null;

// No-art fixture is derived, not hardcoded: art batches land deck by deck, so a static id
// can start rendering WITH art. Pick the first low-heat card with no staged frame.
function pickNoArtNight() {
  const card = CARDS.find((c) => (c.level || 1) <= 6 && !STAGED.has(artKey(c.id)));
  if (card) return { ...baseNight, mode: deckMode[card.deck] || 'chill', decks: [card.deck], cardId: card.id, heatCeiling: 6 };
  return { ...baseNight, mode: 'chill', decks: ['spark'], cardId: 'spark-001', heatCeiling: 6 };
}
const noArtNight = pickNoArtNight();

async function enterCard(page, night) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await (await import("./lib/splash.mjs")).passAgeGate(page);
  await page.evaluate((n) => {
    localStorage.setItem('ember.v1', JSON.stringify({
      names: { a: 'Fred', b: 'Christen' },
      nights: [{ date: '2026-12-14', cards: 1, mode: n.mode }],
      retired: [],
    }));
    localStorage.setItem('ember.night', JSON.stringify(n));
  }, night);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /resume|continue|tonight/i.test(x.textContent || '') && x.offsetParent !== null); return !!b || document.querySelector('[data-testid="card"]'); }, null, { timeout: 8000 }).catch(() => {});
  const resume = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
  if (await resume.count()) await resume.click();
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
  // REPLACED fixed wait: sample only once the deal-in scale has settled (box dims stable for ~200ms, card no longer flying).
  // Stability - not the aspect value itself - is the precondition, so the cover-crop check below keeps its teeth.
  await page.waitForFunction(() => {
    const card = document.querySelector('[data-testid="card"]');
    if (!card || card.classList.contains('flying')) return false;
    // 2.9.43: the deal-in flip (art-deal, 0.8s) starts near rotateY(88deg) where the projected
    // rect is ~19px wide; the 4-sample stability counter could lock onto that plateau and
    // measure a skewed box (boxRatio 0.08 — observed on the extreme fixture). Hold the wait
    // until the flip + finite card animations have finished; only the infinite loops
    // (glow/shine/motes/kenburns/breathe/pulse/sweep/flash) may still be running.
    const fin = (el, allow) => !!el && !!el.getAnimations && el.getAnimations().some((a) => a.playState === 'running' && !(allow || /^$/).test(a.animationName || ''));
    if (fin(document.querySelector('.art-flip'), null)) return false;
    if (fin(card, /glow|shine|motes|kenburns|breathe|pulse|sweep|flash/i)) return false;
    const img = document.querySelector('[data-testid="card-art-open"] img');
    if (!img) return true; // no-art leg: settled means deal-in done
    if (!img.naturalWidth) return img.complete; // art present, wait while it decodes (lazy/async since 40c8978)
    const r = img.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const now = [Math.round(r.width), Math.round(r.height)].join(',');
    if (window.__caLast === now) window.__caStable = (window.__caStable || 0) + 1;
    else { window.__caLast = now; window.__caStable = 0; }
    return window.__caStable >= 4;
  }, null, { timeout: 10000, polling: 50 }).catch(() => {});
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const errors = [];
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await enterCard(page, artNight);

  const treatment = page.getByTestId('card-art-treatment');
  const treatmentCount = artNight ? await treatment.count() : 0;
  if (treatmentCount === 0) {
    // APK-mode build with NO staged art (CI asserts no explicit art; art-local is
    // gitignored). This is a build property, not a regression - skip honestly (exit 3).
    console.log('SKIP card-art-treatment journey - this APK build carries no staged art (art-local absent / assert-no-art)');
    await browser.close();
    process.exit(3);
  }
  check('staged-art treatment renders (APK build precondition)', treatmentCount === 1);
  if (treatmentCount) {
    const m = await page.evaluate(() => {
      const img = document.querySelector('[data-testid="card-art-open"] img');
      const frame = document.querySelector('[data-testid="card-art-open"]');
      const flip = document.querySelector('.art-flip');
      const text = document.querySelector('[data-testid="card"] .text');
      const pips = document.querySelector('[data-testid="card-art-pips"]');
      if (!img || !frame || !text) return null;
      const ir = img.getBoundingClientRect();
      const tr = text.getBoundingClientRect();
      const fs = getComputedStyle(frame);
      return {
        naturalW: img.naturalWidth,
        naturalH: img.naturalHeight,
        boxRatio: ir.width / Math.max(1, ir.height),
        fit: getComputedStyle(img).objectFit,
        borderW: fs.borderTopWidth,
        borderC: fs.borderTopColor,
        outlineW: fs.outlineWidth,
        outlineStyle: fs.outlineStyle,
        flipAnim: flip ? getComputedStyle(flip).animationName : '',
        kbAnim: getComputedStyle(img).animationName,
        // 2.9.43 (r6 P1#1): heat moved out of the art band into the sheet cartouche; the band
        // keeps a dedupe pin (count 0) and the cartouche states the same level.
        pipsStrip: document.querySelectorAll('[data-testid="card-art-pips"]').length,
        heatLabel: document.querySelector('[data-testid="heat-level"]')?.textContent?.trim() ?? '',
        motes: frame.querySelectorAll('.art-motes').length,
        shine: !!frame.querySelector('.art-shine'),
        frameAfter: getComputedStyle(frame, '::after').content,
        imgFilter: getComputedStyle(img).filter,
        bleedZ: (() => { const b = document.querySelector('.bleed'); return b ? getComputedStyle(b).zIndex : ''; })(),
        eyebrow: document.querySelector('[data-testid="card-art-eyebrow"]')?.textContent?.trim() ?? '',
        artTop: ir.top,
        artBottom: ir.bottom,
        textTop: tr.top,
        prompt: text.textContent?.trim().slice(0, 30) ?? '',
      };
    });
    check('art image loaded', !!m && m.naturalW > 0, m ? `${m.naturalW}x${m.naturalH}` : 'no metrics');
    check('art keeps its real aspect (no cover-crop)', !!m && Math.abs(m.boxRatio - m.naturalW / m.naturalH) < 0.05 && m.fit === 'contain', m ? `box ${m.boxRatio.toFixed(2)} vs natural ${(m.naturalW / m.naturalH).toFixed(2)}, fit=${m.fit}` : '');
    check('gold double frame (border + offset outline)', !!m && m.borderW === '2px' && m.outlineStyle === 'solid' && m.outlineW !== '0px', m ? `border ${m.borderW} ${m.borderC}, outline ${m.outlineW} ${m.outlineStyle}` : '');
    // 2.9.41+ card face: the prompt lives in a floating sheet plate over the lower card, so
    // "below the art" is pinned as: the prompt text starts at/below the art frame's top and
    // carries the card's copy (the sheet may overlap the frame's lower part by design).
    check('prompt sits in the sheet plate under the art band', !!m && m.textTop >= m.artTop - 1 && m.prompt.includes(artNight.cardText.slice(0, 20)), m ? `art top ${Math.round(m.artTop)} text top ${Math.round(m.textTop)}` : '');
    check('heat pips strip stays deduped off the art band', !!m && m.pipsStrip === 0, m ? 'pips strips=' + m.pipsStrip : '');
    check('sheet cartouche states the card heat', !!m && m.heatLabel === `Heat ${artNight.cardLevel} of 10`, m?.heatLabel + ' expected Heat ' + artNight.cardLevel + ' of 10');
    check('deck eyebrow names the deck', !!m && m.eyebrow.toUpperCase() === artNight.deckName.toUpperCase(), m?.eyebrow + ' vs ' + artNight.deckName);
    // r6 P1#1: play-card art renders at the shared keeper brightness — no multiply grain or
    // vignette layer on the frame, no paper tooth over the bleed, Browse's filter only.
    check('art frame has no dimming overlay (::after grain/vignette removed)', !!m && m.frameAfter === 'none', m ? 'frame::after content=' + m.frameAfter : '');
    check('bleed paints above the card paper tooth (z-index 1)', !!m && m.bleedZ === '1', m ? 'bleed z=' + m.bleedZ : '');
    check('art keeps the shared keeper filter only (sepia .14 / contrast 1.06 / saturate .94)', !!m && /^sepia\(0\.14\) contrast\(1\.06\) saturate\(0\.94\)$/.test(m.imgFilter), m?.imgFilter);
    // S23 finding #8451: on device the deck eyebrow overlapped the header meta (~78px)
    // and the prompt was scroll-clipped. Pin both geometries headlessly.
    const layout = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
      const eye = document.querySelector('[data-testid="card-art-eyebrow"]')?.getBoundingClientRect();
      const meta = document.querySelector('[data-testid="card"] .meta')?.getBoundingClientRect();
      const text = document.querySelector('[data-testid="card"] .text')?.getBoundingClientRect();
      const sheet = document.querySelector('[data-testid="card"] .sheet')?.getBoundingClientRect();
      const frame = document.querySelector('[data-testid="card-art-open"]')?.getBoundingClientRect();
      if (!card || !eye || !meta || !text || !sheet || !frame) return null;
      return { eyeBottom: eye.bottom, eyeTop: eye.top, metaTop: meta.top, metaBottom: meta.bottom, textBottom: text.bottom, cardBottom: card.bottom, sheetTop: sheet.top, frameTop: frame.top, frameBottom: frame.bottom };
    });
    check('eyebrow does not overlap header meta', !!layout && layout.eyeBottom <= layout.metaTop + 2, layout ? `eyebrow ${Math.round(layout.eyeTop)}-${Math.round(layout.eyeBottom)} meta top ${Math.round(layout.metaTop)}` : 'missing rects');
    check('prompt is not clipped by the card bottom', !!layout && layout.textBottom <= layout.cardBottom + 2, layout ? `text bottom ${Math.round(layout.textBottom)} card bottom ${Math.round(layout.cardBottom)}` : 'missing rects');
    // r6 P1#1 (2.9.43): a readable art strip stays visible above the floating sheet on the
    // phone viewport (was 26px at 360x691 @1.3 before the 64% sheet cap + padding trim).
    check('art strip above the sheet is at least 40px (visible keeper frame)', !!layout && layout.sheetTop - layout.frameTop >= 40, layout ? `strip ${Math.round(layout.sheetTop - layout.frameTop)}px (frame top ${Math.round(layout.frameTop)} sheet top ${Math.round(layout.sheetTop)})` : 'missing rects');
    // 2.9.45 (S23 2.9.44 audit): the safeword pill used to overlap the deck eyebrow cartouche
    // (38.6px at 360x780 @1.0; FFFF covered the cartouche border on the S23 @1.3).
    const pillClear = await page.evaluate(() => {
      const pill = document.querySelector('.safeword')?.getBoundingClientRect();
      const eye = document.querySelector('[data-testid="card-art-eyebrow"]')?.getBoundingClientRect();
      if (!pill || !eye) return null;
      return { pillRight: pill.right, eyeLeft: eye.left, gap: eye.left - pill.right };
    });
    check('safeword pill clears the deck eyebrow (portrait)', !!pillClear && pillClear.gap >= 4, pillClear ? `pill right ${Math.round(pillClear.pillRight)} eyebrow left ${Math.round(pillClear.eyeLeft)} gap ${pillClear.gap.toFixed(1)}` : 'missing rects');
    check('deal-in flip + Ken Burns + shine + motes present', !!m && /art-deal/.test(m.flipAnim) && /art-kenburns/.test(m.kbAnim) && m.shine && m.motes >= 1, m ? `flip=${m.flipAnim} kb=${m.kbAnim} shine=${m.shine} motes=${m.motes}` : '');

    // Living art (2026-12-30): pointer over the band drives --px/--py (lerped in rAF) and the
    // frame rotates via rotateX/rotateY calc(var(--px)) — the old --tilt-y variable is gone.
    const box = await page.getByTestId('card-art-open').boundingBox();
    if (box) {
      // Hover the VISIBLE art strip: the floating sheet overlaps the frame's lower part, and a
      // pointer over the sheet does not reach the band's pointermove handler.
      const sheetBox = await page.locator('[data-testid="card"] .sheet').boundingBox();
      const visBottom = sheetBox ? Math.min(box.y + box.height, sheetBox.y) : box.y + box.height;
      const hy = Math.max(box.y + 6, (box.y + visBottom) / 2);
      await page.mouse.move(box.x + box.width * 0.5, hy);
      await page.waitForFunction(() => { const el = document.querySelector('[data-testid="card-art-treatment"]'); const v = el ? parseFloat(el.style.getPropertyValue('--px')) : 0; return !isNaN(v) && Math.abs(v) < 0.1; }, null, { timeout: 5000 }).catch(() => {});
      await page.mouse.move(box.x + box.width * 0.92, hy);
      await page.waitForFunction(() => { const el = document.querySelector('[data-testid="card-art-treatment"]'); const v = el ? parseFloat(el.style.getPropertyValue('--px')) : 0; return v > 0.3; }, null, { timeout: 5000 }).catch(() => {});
    }
    const px = await page.locator('[data-testid="card-art-treatment"]').evaluate((el) => el.style.getPropertyValue('--px'));
    const frameTx = await page.locator('.art-frame').evaluate((el) => getComputedStyle(el).transform);
    check('pointer parallax tilts the art frame (frame rotate follows --px)', parseFloat(px) > 0.3 && /matrix/.test(frameTx), `--px=${px} frame transform=${frameTx}`);

    // Tap art -> fullscreen stage; close returns.
    await page.getByTestId('card-art-open').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="card-art-stage"]').open, null, { timeout: 8000 }).catch(() => {});
    const stage = page.getByTestId('card-art-stage');
    check('tap art opens the fullscreen stage', (await stage.evaluate((el) => el.open)) === true);
    const stageImgOk = await page.locator('[data-testid="card-art-stage"] img').evaluate((img) => img.naturalWidth > 0).catch(() => false);
    check('stage shows the same art loaded', stageImgOk === true);
    const closeBox = await page.getByTestId('card-art-close').boundingBox();
    check('stage close is thumb-height (>=44px)', !!closeBox && closeBox.height >= 44, closeBox ? `${Math.round(closeBox.height)}px` : 'no box');
    await page.getByTestId('card-art-close').click();
    await page.waitForFunction(() => document.querySelector('[data-testid="card-art-stage"]') && !document.querySelector('[data-testid="card-art-stage"]').open, null, { timeout: 8000 }).catch(() => {});
    check('stage closes', (await stage.evaluate((el) => el.open)) === false);

    // Dock Done/Next + Skip stay thumb-height beside the treated card.
    const nextBox = await page.getByTestId('next').boundingBox();
    const skipBox = await page.getByTestId('skip').boundingBox();
    check('dock Next/Done is thumb-height (>=44px)', !!nextBox && nextBox.height >= 44, nextBox ? `${Math.round(nextBox.height)}px` : 'no box');
    check('dock Skip is thumb-height (>=44px)', !!skipBox && skipBox.height >= 44, skipBox ? `${Math.round(skipBox.height)}px` : 'no box');

    // 2.9.45: the dock More button is a full ghost tile (same border/radius as Skip, not the topbar
    // underline stamp); and while the More sheet is open the dock action tiles de-press (r6#7).
    const moreChrome = await page.evaluate(() => {
      const m = document.querySelector('[data-testid="dock-more"]');
      const s = document.querySelector('[data-testid="skip"]');
      if (!m || !s) return null;
      const a = getComputedStyle(m), b = getComputedStyle(s);
      return { mTop: a.borderTopWidth, mBot: a.borderBottomWidth, sTop: b.borderTopWidth, mRadius: a.borderTopLeftRadius, sRadius: b.borderTopLeftRadius };
    });
    check('dock More is a full ghost tile like Skip (border + radius match)', !!moreChrome && moreChrome.mTop !== '0px' && moreChrome.mBot !== '0px' && moreChrome.mTop === moreChrome.sTop && moreChrome.mRadius === moreChrome.sRadius, moreChrome ? JSON.stringify(moreChrome) : 'missing');
    await page.getByTestId('dock-more').click();
    await page.getByTestId('dock-sheet').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    // .btn transitions opacity, so wait for the de-press to settle rather than reading on frame 1.
    await page.waitForFunction(() => { const n = document.querySelector('[data-testid="next"]'); return !!n && +getComputedStyle(n).opacity < 0.6; }, null, { timeout: 3000 }).catch(() => {});
    const dim = await page.evaluate(() => {
      const n = document.querySelector('[data-testid="next"]');
      const m = document.querySelector('[data-testid="dock-more"]');
      return n && m ? { next: +getComputedStyle(n).opacity, more: +getComputedStyle(m).opacity } : null;
    });
    check('dock action tiles de-press while the More sheet is open', !!dim && dim.next < 0.6 && dim.more === 1, dim ? JSON.stringify(dim) : 'missing');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('[data-testid="dock-sheet"]'), null, { timeout: 5000 }).catch(() => {});

    await page.screenshot({ path: join(SHOT_DIR, 'card-art-treatment.png') });
  }

  // No staged art -> current text card, untouched.
  await enterCard(page, noArtNight);
  check('card without staged art keeps the text card (no treatment)', (await page.getByTestId('card-art-treatment').count()) === 0);
  check('no-art card still renders prompt text', /./.test((await page.locator('[data-testid="card"] .text').first().textContent()) || ''));

  // Landscape (Q3 / r6 #6, 2.9.44): the keeper frame owns the left bleed panel beside the
  // sheet instead of collapsing to the ~80x57 thumbnail the plate void showed in r6-12.
  const land = await browser.newContext({ viewport: { width: 780, height: 360 } });
  const lp = await land.newPage();
  lp.on('pageerror', (e) => errors.push('landscape pageerror: ' + e.message));
  await enterCard(lp, artNight);
  const lm = await lp.evaluate(() => {
    const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    const card = R(document.querySelector('[data-testid="card"]'));
    const frame = R(document.querySelector('.art-frame'));
    const sheet = R(document.querySelector('[data-testid="card"] .sheet'));
    const eye = R(document.querySelector('[data-testid="card-art-eyebrow"]'));
    const art = R(document.querySelector('[data-testid="card-art-treatment"]'));
    return card && frame && sheet && eye && art
      ? { card, frame, sheet, eye, art, docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth }
      : null;
  });
  check('landscape: art band fills the left panel (height >= 90% of card)', !!lm && lm.art.h >= lm.card.h * 0.9, lm ? `art ${Math.round(lm.art.h)} card ${Math.round(lm.card.h)}` : 'missing');
  check('landscape: keeper frame gets real size (>= 110px tall, 4:3 ratio)', !!lm && lm.frame.h >= 110 && lm.frame.w / lm.frame.h >= 1.25 && lm.frame.w / lm.frame.h <= 1.45, lm ? `frame ${Math.round(lm.frame.w)}x${Math.round(lm.frame.h)} ratio ${(lm.frame.w / lm.frame.h).toFixed(2)}` : 'missing');
  check('landscape: frame sits left of the sheet (no overlap)', !!lm && lm.frame.right <= lm.sheet.x + 2, lm ? `frame right ${Math.round(lm.frame.right)} sheet left ${Math.round(lm.sheet.x)}` : 'missing');
  check('landscape: no horizontal overflow', !!lm && lm.docOver <= 1, lm ? `overflow=${lm.docOver}px` : 'missing');
  await land.close();

  // Reduced motion: loops off, art still rendered.
  const reduced = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' });
  const rp = await reduced.newPage();
  rp.on('pageerror', (e) => errors.push('reduced pageerror: ' + e.message));
  await enterCard(rp, artNight);
  // 2.9.43: enterCard's settle wait returns early while the art img is absent (no-art leg);
  // in the reduced-motion context the keeper frame can decode a beat later, so wait for it.
  await rp.waitForFunction(() => { const i = document.querySelector('[data-testid="card-art-open"] img'); return !!i && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => {});
  const rm = await rp.evaluate(() => {
    const img = document.querySelector('[data-testid="card-art-open"] img');
    const flip = document.querySelector('.art-flip');
    const motes = document.querySelector('.art-motes');
    const frame = document.querySelector('.art-frame');
    return img ? { anim: getComputedStyle(img).animationName, flip: flip ? getComputedStyle(flip).animationName : '', motes: motes ? getComputedStyle(motes).animationName : 'none', frameTx: frame ? getComputedStyle(frame).transform : '' } : null;
  });
  check('reduced motion: art renders, deal/Ken Burns/motes off, frame untransformed', !!rm && rm.anim === 'none' && rm.flip === 'none' && rm.motes === 'none' && rm.frameTx === 'none', rm ? JSON.stringify(rm) : 'no img');

  // Font scale 1.3 (2.9.46 layout pass): at the old 66% tall-phone sheet cap the 1.3 prompt
  // slab filled the whole sheet and the keeper-frame band collapsed to ~120px (cut at the
  // faces on the S23). The 56% cap must hold a real art window above the floating sheet.
  const fs13 = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const fp = await fs13.newPage();
  fp.on('pageerror', (e) => errors.push('fs13 pageerror: ' + e.message));
  await enterCard(fp, artNight);
  await fp.evaluate(() => {
    const plan = [];
    for (const el of document.querySelectorAll('*')) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      if (fs > 0) plan.push([el, fs]);
    }
    for (const [el, fs] of plan) el.style.setProperty('font-size', (fs * 1.3) + 'px', 'important');
  });
  await fp.waitForTimeout(600);
  const f13 = await fp.evaluate(() => {
    const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { y: b.y, bottom: b.bottom, h: b.height }; };
    const card = R(document.querySelector('[data-testid="card"]'));
    const frame = R(document.querySelector('.art-frame'));
    const sheet = R(document.querySelector('[data-testid="card"] .sheet'));
    return card && frame && sheet
      ? { strip: sheet.y - frame.y, sheetPct: sheet.h / card.h, frameH: frame.h, docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth }
      : null;
  });
  check('font scale 1.3: art strip above the sheet holds >= 150px (360x780)', !!f13 && f13.strip >= 150, f13 ? `strip ${Math.round(f13.strip)}px of frame ${Math.round(f13.frameH)}px (sheet ${Math.round(f13.sheetPct * 100)}%)` : 'missing rects');
  check('font scale 1.3: sheet stays <= 58% of the card', !!f13 && f13.sheetPct <= 0.58, f13 ? `sheet ${Math.round(f13.sheetPct * 100)}%` : 'missing rects');
  check('font scale 1.3: no horizontal overflow', !!f13 && f13.docOver <= 1, f13 ? `overflow=${f13.docOver}px` : 'missing rects');
  await fs13.close();

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(fail ? `\nCARD-ART TREATMENT JOURNEY FAIL (${fail})` : '\nCARD-ART TREATMENT JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error: ' + e.stack); process.exit(1); });
