/**
 * Ember adult-art journey — validates the explicit-adult card-art slice.
 * Run with a preview on :4402:
 *   BASE=http://127.0.0.1:4402 PW_ROOT=C:/tmp/ember-adult-20261125 node tests/adult-art.journey.mjs
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require((process.env.PW_ROOT || process.cwd()) + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4402';
await assertBase(BASE); // N4: never silently test a foreign/stale dist

/**
 * This suite is written for its own build on :4402 (see the header). When that preview is not running, say so and
 * exit 3 — "precondition missing" — which the journey runner reports as *skipped*, by name. Pretending to fail makes a
 * regression and a missing server look identical; pretending to pass is worse.
 *
 * A reachability probe is NOT enough: a sweep that sets `BASE=<the main preview>` finds a live server and then runs these
 * assertions against a different build. Measured 2026-12-02 — a verifier ran this suite at BASE=:4207, it "passed", and
 * that result said nothing about the adult slice. So the port must actually be the adult one, unless the override is set.
 */
const ADULT_PORT = 4402;
const ALLOW_ANY_BASE = process.env.ADULT_BASE_ALLOW_OVERRIDE === '1';
{
  let port = 0;
  try {
    port = Number(new URL(BASE).port || (new URL(BASE).protocol === 'https:' ? 443 : 80));
  } catch {
    port = 0;
  }
  if (port !== ADULT_PORT && !ALLOW_ANY_BASE) {
    console.log(`SKIP adult-art journey — BASE ${BASE} is not the adult build (port ${ADULT_PORT})`);
    console.log('  this suite would otherwise assert against a different app and could pass without meaning anything');
    console.log('  set ADULT_BASE_ALLOW_OVERRIDE=1 only if you know BASE serves the adult slice');
    process.exit(3);
  }
}
{
  let reachable = false;
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(3000) });
    reachable = r.ok;
  } catch {
    reachable = false;
  }
  if (!reachable) {
    console.log(`SKIP adult-art journey — no preview at ${BASE}`);
    console.log('  run it with: BASE=http://127.0.0.1:4402 PW_ROOT=C:/tmp/ember-adult-20261125 node tests/adult-art.journey.mjs');
    process.exit(3);
  }
}
const SHOT_DIR = process.env.ART_SHOT_DIR || join(tmpdir(), 'ember-adult-motion');
mkdirSync(SHOT_DIR, { recursive: true });
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const NIGHT = {
  mode: 'inferno',
  decks: ['inferno'],
  cardId: 'inferno-054',
  count: 1,
  skips: 0,
  seen: [],
  loveCounts: {},
  drawIndex: 0,
  lastBombIndex: -1,
  safeword: '',
  landing: false,
  adultConsent: true,
  heatCeiling: 10,
  tokens: { a: 3, b: 3 },
  turn: 'a',
  release: { holder: 'a', state: 'held' },
};

async function seedNight(page, night) {
  await page.evaluate((night) => {
    localStorage.setItem('ember.v1', JSON.stringify({
      names: { a: 'Fred', b: 'Christen' },
      nights: [{ date: '2026-11-26', cards: 1, mode: 'inferno' }],
      retired: [],
    }));
    localStorage.setItem('ember.night', JSON.stringify(night));
  }, night);
}

async function enterCard(page, night = NIGHT) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await (await import("./lib/splash.mjs")).passAgeGate(page);
  await seedNight(page, night);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  const resume = page.locator('button:visible', { hasText: /resume|continue|tonight/i }).first();
  if (await resume.count()) await resume.click();
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(400);
}

async function motionState(page) {
  return page.evaluate(() => {
    const band = document.querySelector('.band[data-motion-seed]');
    const svg = band?.querySelector('svg');
    const path = band?.querySelector('.motif');
    const card = document.querySelector('[data-testid="card"]');
    if (!band || !svg || !path || !card) return null;
    const svgStyle = getComputedStyle(svg);
    const pathStyle = getComputedStyle(path);
    return {
      seed: band.getAttribute('data-motion-seed'),
      shape: band.getAttribute('data-shape'),
      svgAnimation: svgStyle.animationName,
      pathAnimation: pathStyle.animationName,
      dashOffset: pathStyle.strokeDashoffset,
      bandHeight: band.getBoundingClientRect().height,
      svgHeight: svg.getBoundingClientRect().height,
      cardHeight: card.getBoundingClientRect().height,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const errors = [];

  const portrait = await browser.newContext({ viewport: { width: 360, height: 780 } });
  const page = await portrait.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

  await enterCard(page);
  const first = await motionState(page);
  check('explicit-adult art band rendered', !!first);
  if (!first) throw new Error('art band missing');

  check('deterministic motion seed present', !!first.seed && /^\d+$/.test(first.seed), String(first.seed));
  check('deterministic shape index present', ['0', '1', '2', '3', '4', '5', '6', '7'].includes(first.shape), String(first.shape));
  check('normal mode has a real animation', first.svgAnimation !== 'none' && first.pathAnimation !== 'none',
    `svg=${first.svgAnimation} path=${first.pathAnimation}`);
  check('band stays inside its letterbox budget', first.bandHeight <= first.cardHeight / 3 + 1,
    `${Math.round(first.bandHeight)} of ${Math.round(first.cardHeight)}px`);
  check('motif is not clipped by the band', first.svgHeight <= first.bandHeight + 1,
    `svg ${Math.round(first.svgHeight)} / band ${Math.round(first.bandHeight)}px`);
  check('no horizontal overflow at 360x780', first.overflow <= 1, `${first.overflow}px`);
  // Let the 900ms draw-on stroke finish before capturing visual proof.
  await page.waitForTimeout(1000);
  await page.screenshot({ path: join(SHOT_DIR, 'adult-360x780.png') });

  // Same card id after reload must produce the same seed and shape.
  await enterCard(page);
  const second = await motionState(page);
  check('same cardId is deterministic across reload',
    !!second && second.seed === first.seed && second.shape === first.shape,
    `${first.seed}/${first.shape} -> ${second?.seed}/${second?.shape}`);

  // Gentle decks must keep the original motif, not the adult motion band.
  const gentleNight = { ...NIGHT, mode: 'chill', decks: ['spark'], cardId: 'spark-001' };
  await enterCard(page, gentleNight);
  const gentleBand = await page.evaluate(() => {
    const band = document.querySelector('.band');
    return { band: !!band, adultMotion: !!document.querySelector('.band[data-motion-seed]') };
  });
  check('gentle deck keeps its original art', gentleBand.band && !gentleBand.adultMotion,
    JSON.stringify(gentleBand));

  // Reduced motion: artwork lands instantly, no infinite animation.
  const reduced = await browser.newContext({ viewport: { width: 360, height: 780 }, reducedMotion: 'reduce' });
  const rp = await reduced.newPage();
  rp.on('pageerror', (e) => errors.push('reduced pageerror: ' + e.message));
  await enterCard(rp);
  const reducedState = await motionState(rp);
  check('reduced-motion band still renders', !!reducedState);
  check('reduced motion cancels all loops',
    !!reducedState && reducedState.svgAnimation === 'none' && reducedState.pathAnimation === 'none',
    reducedState ? `svg=${reducedState.svgAnimation} path=${reducedState.pathAnimation}` : 'no band');
  check('reduced motion lands with stroke drawn',
    !!reducedState && (reducedState.dashOffset === '0' || reducedState.dashOffset === '0px'),
    reducedState?.dashOffset);

  // Landscape: no clipping, and capture visual proof.
  const landscape = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const lp = await landscape.newPage();
  lp.on('pageerror', (e) => errors.push('landscape pageerror: ' + e.message));
  await enterCard(lp);
  const wide = await motionState(lp);
  check('no horizontal overflow at 1280x720', !!wide && wide.overflow <= 1, `${wide?.overflow}px`);
  check('landscape motif is not clipped', !!wide && wide.svgHeight <= wide.bandHeight + 1,
    wide ? `svg ${Math.round(wide.svgHeight)} / band ${Math.round(wide.bandHeight)}px` : 'no band');
  await lp.waitForTimeout(1000);
  await lp.screenshot({ path: join(SHOT_DIR, 'adult-1280x720.png') });

  check('no page errors', errors.length === 0, errors.join(' | '));

  await browser.close();
  console.log(fail ? `\nADULT-ART JOURNEY FAIL (${fail})` : '\nADULT-ART JOURNEY PASS');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('journey error: ' + e.stack); process.exit(1); });
