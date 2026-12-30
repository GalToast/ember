/**
 * Ember card-fit journey � validates that timed card with speak (slowburn-006)
 * is fully readable at 360x780: no clipping of prompt or speak text,
 * timer is compact, and fade affordances render.
 * Run: node tests/card-fit.journey.mjs   (needs preview on :4183)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
let fail = 0;
function check(name, cond, detail) {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` � ${detail}` : ''));
  if (!cond) fail++;
}
const body = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.getByTestId('start').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  // Seed both global and live night state so the night is never empty
  await page.evaluate(() => {
    localStorage.setItem('ember.v1', JSON.stringify({
      names: { a: 'Fred', b: 'Christen' },
      nights: [{ date: '2026-11-25', cards: 1, mode: 'mixup' }],
      retired: []
    }));
    localStorage.setItem('ember.night', JSON.stringify({
      mode: 'mixup',
      decks: ['slowburn'],
      cardId: 'slowburn-006',
      count: 1,
      skips: 6,
      seen: [],
      loveCounts: {},
      drawIndex: 0,
      lastBombIndex: -1,
      safeword: '',
      landing: false,
      // Slow Burn reclassified adult 2026-12-24: this seeded layout-measurement
      // night needs mutual consent or resume waits on the legacy consent renewal gate.
      adultConsent: true,
      heatCeiling: 6,
      tokens: { a: 3, b: 3 },
      turn: 'a',
      release: { holder: 'a', state: 'held' }
    }));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot/reload (sweep)
  await page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  // Resume the night (proven pattern from verify-ember-p1p2.mjs): target the VISIBLE BUTTON,
  // not a text node — the setup copy also contains the word 'tonight'.
  const resume = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
  check('resume offer visible', await resume.count() > 0);
  if (await resume.count()) await resume.click();
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
await page.evaluate(() => document.fonts?.ready).catch(() => {});
await page.waitForFunction(() => {
  const c = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
  const t = document.querySelector('.textscroll')?.getBoundingClientRect();
  const now = [c?.bottom, t?.bottom, t?.height].join(',');
  if (window.__cfLast === now) window.__cfStable = (window.__cfStable || 0) + 1; else { window.__cfLast = now; window.__cfStable = 0; }
  return window.__cfStable >= 10;
}, null, { timeout: 10000, polling: 50 }).catch(() => {});

  // Check the card is visible and has the expected content
  const card = page.locator('[data-testid="card"]');
  check('card rendered after night seed', await card.count() > 0);

  // Round-4 #16: heat level word+number is the visual primary in the header —
  // present, matches the 1-10 scale, and larger than the 12px floor-era size.
  const heatLvl = page.locator('[data-testid="heat-level"]').first();
  const heatText = heatLvl.count() ? (await heatLvl.innerText()).trim() : '';
  check('heat level word+number visible', /^Heat \d{1,2} of 10$/.test(heatText), heatText);
  const heatSize = heatLvl.count()
    ? await heatLvl.evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize))
    : 0;
  check('heat level >= 12px (readable in the dark)', heatSize >= 12, heatSize + 'px');

  // Check prompt text is fully rendered (not clipped) using scrollHeight check
  const textscrollHeight = await page.evaluate(() => {
    const w = document.querySelector('.textscroll');
    return w ? w.scrollHeight - w.clientHeight : 0;
  });
  check('prompt scroll gap <= 4px (no clip)', textscrollHeight <= 4, textscrollHeight + 'px gap');

  // Check .textscroll .more tracks real overflow (no false fade once the card fits)
  const textscrollHasMore = await page.locator('.textscroll.more').count() > 0;
  check('.textscroll.more tracks overflow', textscrollHasMore === (textscrollHeight > 4),
    `more=${textscrollHasMore} gap=${textscrollHeight}`);

  // Check speak text is fully rendered (not clipped)
  const speakSection = page.locator('.speak');
  const speakHasSection = await speakSection.count() > 0;
  check('speak section rendered after seed', speakHasSection);
  if (speakHasSection) {
    // Check speak overflow gap
    const speakGap = await page.evaluate(() => {
      const w = document.querySelector('.speak');
      return w ? w.scrollHeight - w.clientHeight : 0;
    });
    check('speak scroll gap <= 4px (no clip)', speakGap <= 4, speakGap + 'px gap');

    // Check .speak .more tracks real overflow (no false fade once the card fits)
    const speakHasMore = await page.locator('.speak.more').count() > 0;
    check('.speak.more tracks overflow', speakHasMore === (speakGap > 4),
      `more=${speakHasMore} gap=${speakGap}`);
  }

  // Check timer is compact (texty class should be applied since shown.speak && timebox > 0)
  const cardHasTexty = await card.first().getAttribute('class');
  check('timer compact for timed card with speak (texty class)', cardHasTexty && cardHasTexty.includes('texty'),
    cardHasTexty ? cardHasTexty : '');

  // Check position: relative on .speak
  const speakPos = await page.locator('.speak').evaluate((el) => {
    return window.getComputedStyle(el).position;
  });
  check('.speak has position: relative', speakPos === 'relative', speakPos);

  // next-50 A13 (round-5 #16): watermark confined to the header/edge band — never behind prompt text.
  // 2026-12-30 (pi-main, #481): the v4 card (CardFace.svelte:45+50) renders TWO watermarks by
  // design (decorative bleed motif + head mark), so "rendered" is >=1; the three geometry
  // checks below carry A13's real intent and are unchanged.
  const wmCount = await page.locator('.deck-watermark').count();
  check('deck watermark rendered', wmCount >= 1, String(wmCount));
  const wmBoxes = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
    const wm = document.querySelector('.deck-watermark')?.getBoundingClientRect();
    const ts = document.querySelector('.textscroll')?.getBoundingClientRect();
    return card && wm && ts ? { cardTop: card.top, cardH: card.height, wmTop: wm.top, wmH: wm.height, wmBottom: wm.bottom, tsTop: ts.top } : null;
  });
  check('watermark anchored to card top edge', !!wmBoxes && Math.abs(wmBoxes.wmTop - wmBoxes.cardTop) <= 2, wmBoxes ? `wmTop-cardTop=${Math.round(wmBoxes.wmTop - wmBoxes.cardTop)}` : 'missing boxes');
  check('watermark confined to top band (<=42% of card height)', !!wmBoxes && wmBoxes.wmH <= wmBoxes.cardH * 0.42, wmBoxes ? `wmH=${Math.round(wmBoxes.wmH)} cardH=${Math.round(wmBoxes.cardH)}` : 'missing boxes');
  check('watermark never behind prompt text', !!wmBoxes && wmBoxes.wmBottom <= wmBoxes.tsTop + 2, wmBoxes ? `wmBottom-tsTop=${Math.round(wmBoxes.wmBottom - wmBoxes.tsTop)}` : 'missing boxes');

  // ---- phase 2 (next-50 A12 / round-5 #17): ring-form timer stays secondary to the prompt ----
  await page.evaluate(() => {
    const n = JSON.parse(localStorage.getItem('ember.night'));
    n.cardId = 'spark-002'; n.decks = ['spark']; n.seen = []; n.count = 1;
    localStorage.setItem('ember.night', JSON.stringify(n));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
  const resume2 = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
  if (await resume2.count()) await resume2.click();
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
await page.evaluate(() => document.fonts?.ready).catch(() => {});
await page.waitForFunction(() => {
  const c = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
  const t = document.querySelector('.textscroll')?.getBoundingClientRect();
  const now = [c?.bottom, t?.bottom, t?.height].join(',');
  if (window.__cfLast === now) window.__cfStable = (window.__cfStable || 0) + 1; else { window.__cfLast = now; window.__cfStable = 0; }
  return window.__cfStable >= 10;
}, null, { timeout: 10000, polling: 50 }).catch(() => {});
  const ringCardClass = (await page.locator('[data-testid="card"]').first().getAttribute('class')) || '';
  check('ring-form card is not texty', !ringCardClass.includes('texty'), ringCardClass);
  const ringMetrics = await page.evaluate(() => {
    const t = document.querySelector('.timer'); const inner = document.querySelector('.timer-inner'); const txt = document.querySelector('.text');
    if (!t || !inner || !txt) return null;
    const r = t.getBoundingClientRect(); const cs = getComputedStyle(t);
    // saturation proxy (max-min)/max over sRGB channels — convert oklab computed colors
    // properly (CSS Color 4) so the metric means the same thing pre/post color-mix fix
    const toRgb = (c) => {
      const rgb = c.match(/rgba?\(([^)]+)\)/); if (rgb) return rgb[1].split(',').slice(0, 3).map(Number);
      const ok = c.match(/oklab\(([^)]+)\)/); if (!ok) return [0, 0, 0];
      const p = ok[1].trim().split(/\s+/).map((v) => v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v));
      const [L, a, b] = p; const l = L + 0.3963377774 * a + 0.2158037573 * b, mm = L - 0.1055613458 * a - 0.0638541728 * b, s = L - 0.0894841775 * a - 1.2914855480 * b;
      const l3 = l ** 3, m3 = mm ** 3, s3 = s ** 3;
      const lin = [4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3, -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3, -0.0041960863 * l3 - 0.7034186147 * m3 + 1.7076147010 * s3];
      return lin.map((v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)));
    };
    const m = toRgb(cs.color); const max = Math.max(m[0], m[1], m[2]), min = Math.min(m[0], m[1], m[2]);
    const card = document.querySelector('[data-testid="card"]');
    return { h: r.height, w: r.width, cardW: card ? card.clientWidth : 0, sat: max ? (max - min) / max : 0, timerFont: parseFloat(getComputedStyle(inner).fontSize), promptFont: parseFloat(getComputedStyle(txt).fontSize) };
  });
  check('ring timer present', !!ringMetrics);
  // UI-upgrade pass: the ring becomes a slim hairline (full-width on art-less cards);
  // 2026-12-26 staged-art cards put a compact pill to the RIGHT of the art heat pips,
  // because Option 3 full-bleed art makes CardFace absolute and the old full-width bar
  // cut through the deck eyebrow and crowded the pips. Both forms stay <=30px tall.
  const stagedArt = await page.locator('[data-testid="card-art-pips"]').count();
  const pipsBox = stagedArt ? await page.locator('[data-testid="card-art-pips"]').boundingBox() : null;
  const timerBox = await page.locator('.timer').boundingBox();
  if (stagedArt && pipsBox && timerBox) {
    check('staged-art timer is a compact pill clearing the heat pips',
      ringMetrics.h <= 30 && timerBox.x >= pipsBox.x + pipsBox.width + 8 && Math.abs((timerBox.y + timerBox.height / 2) - (pipsBox.y + pipsBox.height / 2)) <= 14,
      `timerX=${Math.round(timerBox.x)} pipsRight=${Math.round(pipsBox.x + pipsBox.width)} timerH=${ringMetrics.h}`);
  } else {
    check('timer is a slim hairline (height <= 30px, width >= 72% of card)', !!ringMetrics && ringMetrics.h <= 30 && ringMetrics.w >= ringMetrics.cardW * 0.72, ringMetrics ? `timer=${Math.round(ringMetrics.w)}x${Math.round(ringMetrics.h)} cardW=${Math.round(ringMetrics.cardW)}` : '');
  }
  check('timer color desaturated (sat <= 0.45)', !!ringMetrics && ringMetrics.sat <= 0.45, ringMetrics ? 'sat=' + ringMetrics.sat.toFixed(2) : '');
  check('prompt type dominates timer type (>=1.4x)', !!ringMetrics && ringMetrics.promptFont >= ringMetrics.timerFont * 1.4, ringMetrics ? `prompt=${ringMetrics.promptFont}px timer=${ringMetrics.timerFont}px` : '');
  // UI slice 4 pin: the slim timer must name its unit so a bare MM:SS cannot drift back.
  const timerCopy = ((await page.locator('.timer').textContent()) || '').trim();
  check('timer names its unit (time left)', /time left/i.test(timerCopy), timerCopy);

  // ---- next-50 A16 (round-5 #3 remainder): art-less stage — compact band, prompt not stranded low ----
  // 2026-12-25 PWA art: pinned card now renders a keeper frame when one exists; art-less cards
  // keep the motif fallback. Both must satisfy their own focal-band contract.
  const stageMetrics = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]')?.getBoundingClientRect();
    const band = document.querySelector('.band.motif')?.getBoundingClientRect();
    const art = document.querySelector('[data-testid="card-art-treatment"]')?.getBoundingClientRect();
    const txt = document.querySelector('.text')?.getBoundingClientRect();
    const focal = band || art || null;
    const kind = band ? 'motif' : art ? 'art' : 'none';
    const present = { card: !!card, focal: kind, text: !!txt };
    if (!card || !focal || !txt) return { present };
    return { present, kind, cardTop: card.top, cardH: card.height, bandH: focal.height, focalBottom: focal.bottom, promptTop: txt.top, promptCenterPct: ((txt.top + txt.height / 2) - card.top) / card.height };
  });
  check('focal band fits above prompt (motif <=124px / art above prompt)',
    !!stageMetrics && (stageMetrics.kind === 'motif' ? stageMetrics.bandH <= 124 : stageMetrics.kind === 'art' && stageMetrics.focalBottom <= stageMetrics.promptTop + 4 && stageMetrics.bandH <= stageMetrics.cardH * 0.6),
    stageMetrics ? `${stageMetrics.kind} bandH=${Math.round(stageMetrics.bandH)} cardH=${Math.round(stageMetrics.cardH)} bottom=${Math.round(stageMetrics.focalBottom)} promptTop=${Math.round(stageMetrics.promptTop)}` : 'missing ' + JSON.stringify(stageMetrics?.present));
  // Option 3 (locked 2026-12-24): the play face is full-bleed art with the prompt in a floating
  // bottom sheet, so the focal band is the lower half, not the old middle band.
  check('prompt sits in the Option-3 sheet band (lower half of card)', !!stageMetrics && stageMetrics.promptCenterPct >= 0.5 && stageMetrics.promptCenterPct <= 0.98, stageMetrics ? `promptCenter=${Math.round(stageMetrics.promptCenterPct * 100)}%` : 'missing ' + JSON.stringify(stageMetrics?.present));

  check('no console/page errors', errors.length === 0, errors[0] || '');

  await browser.close();
  console.log(fail ? '\nCARD-FIT JOURNEY FAIL (' + String(fail) + ')' : '\nCARD-FIT JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error:' + e.message); process.exit(1); });
