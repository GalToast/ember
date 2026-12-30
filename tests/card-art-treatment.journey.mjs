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
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_ROOT || process.cwd()) + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';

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
    const img = document.querySelector('[data-testid="card-art-open"] img');
    if (!img) return true; // no-art leg: settled means deal-in done
    if (!img.naturalWidth) return img.complete; // art present, wait while it decodes (lazy/async since 40c8978)
    const r = img.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    // Mid-flip (rotateY~88deg) the box is a sliver with a bogus ratio; under CPU load
    // rounded dims can repeat there and fake stability. Settled means real aspect too.
    if (Math.abs(r.width / r.height - img.naturalWidth / img.naturalHeight) > 0.2) { window.__caStable = 0; return false; }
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
      const heatLevels = document.querySelectorAll('[data-testid="heat-level"]');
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
        pipsPresent: !!pips,
        heatLevelCount: heatLevels.length,
        heatLevelText: heatLevels[0]?.textContent?.trim() ?? '',
        foldPresent: !!frame.querySelector('.art-fold'),
        embers: frame.querySelectorAll('.art-ember').length,
        shine: !!frame.querySelector('.art-shine'),
        eyebrow: document.querySelector('[data-testid="card-art-eyebrow"]')?.textContent?.trim() ?? '',
        artBottom: ir.bottom,
        textTop: tr.top,
        prompt: text.textContent?.trim().slice(0, 30) ?? '',
      };
    });
    check('art image loaded', !!m && m.naturalW > 0, m ? `${m.naturalW}x${m.naturalH}` : 'no metrics');
    check('art keeps its real aspect (no cover-crop)', !!m && Math.abs(m.boxRatio - m.naturalW / m.naturalH) < 0.05 && m.fit === 'contain', m ? `box ${m.boxRatio.toFixed(2)} vs natural ${(m.naturalW / m.naturalH).toFixed(2)}, fit=${m.fit}` : '');
    check('gold double frame (border + offset outline)', !!m && m.borderW === '2px' && m.outlineStyle === 'solid' && m.outlineW !== '0px', m ? `border ${m.borderW} ${m.borderC}, outline ${m.outlineW} ${m.outlineStyle}` : '');
    check('heat reads once (sheet meta, no art pips strip)', !!m && !m.pipsPresent && m.heatLevelCount === 1 && m.heatLevelText === `Heat ${artNight.cardLevel} of 10`, m ? `pips=${m.pipsPresent} heatCount=${m.heatLevelCount} '${m.heatLevelText}'` : '');
    check('deck eyebrow names the deck', !!m && m.eyebrow.toUpperCase() === artNight.deckName.toUpperCase(), m?.eyebrow + ' vs ' + artNight.deckName);
    check('prompt sits below the art', !!m && m.textTop >= m.artBottom - 4 && m.prompt.includes(artNight.cardText.slice(0, 20)), m ? `art bottom ${Math.round(m.artBottom)} text top ${Math.round(m.textTop)}` : '');
    // S23 finding #8451: on device the deck eyebrow overlapped the header meta (~78px)
    // and the prompt was scroll-clipped. Pin both geometries headlessly.
    const layout = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
      const eye = document.querySelector('[data-testid="card-art-eyebrow"]')?.getBoundingClientRect();
      const meta = document.querySelector('[data-testid="card"] .meta')?.getBoundingClientRect();
      const text = document.querySelector('[data-testid="card"] .text')?.getBoundingClientRect();
      if (!card || !eye || !meta || !text) return null;
      return { eyeBottom: eye.bottom, eyeTop: eye.top, metaTop: meta.top, metaBottom: meta.bottom, textBottom: text.bottom, cardBottom: card.bottom };
    });
    check('eyebrow does not overlap header meta', !!layout && layout.eyeBottom <= layout.metaTop + 2, layout ? `eyebrow ${Math.round(layout.eyeTop)}-${Math.round(layout.eyeBottom)} meta top ${Math.round(layout.metaTop)}` : 'missing rects');
    check('prompt is not clipped by the card bottom', !!layout && layout.textBottom <= layout.cardBottom + 2, layout ? `text bottom ${Math.round(layout.textBottom)} card bottom ${Math.round(layout.cardBottom)}` : 'missing rects');
    check('deal-in flip + Ken Burns + shine present, no ember dots or fold corner on art', !!m && /art-deal/.test(m.flipAnim) && /art-kenburns/.test(m.kbAnim) && m.shine && m.embers === 0 && !m.foldPresent, m ? `flip=${m.flipAnim} kb=${m.kbAnim} shine=${m.shine} embers=${m.embers} fold=${m.foldPresent}` : '');

    // 3D tilt follows the pointer over the art.
    const box = await page.getByTestId('card-art-open').boundingBox();
    if (box) {
      await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
      // REPLACED fixed wait: tilt cleared back to center after the pointer parks at 0.5x (the 0.92 move below is what rotates).
      await page.waitForFunction(() => { const el = document.querySelector('[data-testid="card-art-open"]'); const v = el ? parseFloat(el.style.getPropertyValue('--tilt-y')) : 0; return !isNaN(v) && Math.abs(v) < 1.5; }, null, { timeout: 5000 }).catch(() => {});
      await page.mouse.move(box.x + box.width * 0.92, box.y + box.height * 0.5);
      // REPLACED fixed wait: rotation followed the pointer to 0.92x (tilt rises and holds there).
      await page.waitForFunction(() => { const el = document.querySelector('[data-testid="card-art-open"]'); const v = el ? parseFloat(el.style.getPropertyValue('--tilt-y')) : 0; return v > 3; }, null, { timeout: 5000 }).catch(() => {});
    }
    const tiltY = await page.locator('[data-testid="card-art-open"]').evaluate((el) => el.style.getPropertyValue('--tilt-y'));
    check('pointer tilt rotates the frame (rotateY follows pointer)', parseFloat(tiltY) > 3, `--tilt-y=${tiltY}`);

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

    await page.screenshot({ path: join(SHOT_DIR, 'card-art-treatment.png') });
  }

  // No staged art -> current text card, untouched.
  await enterCard(page, noArtNight);
  check('card without staged art keeps the text card (no treatment)', (await page.getByTestId('card-art-treatment').count()) === 0);
  check('no-art card still renders prompt text', /./.test((await page.locator('[data-testid="card"] .text').first().textContent()) || ''));

  // Reduced motion: loops off, art still rendered.
  const reduced = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' });
  const rp = await reduced.newPage();
  rp.on('pageerror', (e) => errors.push('reduced pageerror: ' + e.message));
  await enterCard(rp, artNight);
  const rm = await rp.evaluate(() => {
    const img = document.querySelector('[data-testid="card-art-open"] img');
    const ember = document.querySelector('.art-ember');
    return img ? { anim: getComputedStyle(img).animationName, emberDisplay: ember ? getComputedStyle(ember).display : 'none' } : null;
  });
  check('reduced motion: art renders, Ken Burns off, no ember dots', !!rm && rm.anim === 'none' && rm.emberDisplay === 'none', rm ? JSON.stringify(rm) : 'no img');

  check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));

  await browser.close();
  console.log(fail ? `\nCARD-ART TREATMENT JOURNEY FAIL (${fail})` : '\nCARD-ART TREATMENT JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error: ' + e.stack); process.exit(1); });
