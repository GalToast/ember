/**
 * Ember offline-prefetch journey — after deck selection settles, chosen deck
 * chunks prefetch during idle and land in Cache Storage; the setup badge flips
 * to night-ready only when CURRENT-build chunk URLs are cached. saveData
 * contexts must never prefetch. Spec: C:/tmp/design-offline-prefetch.md.
 * Run: node tests/offline-prefetch.journey.mjs   (needs preview on :4173 or BASE set)
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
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

async function bootToSetup(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.locator('input').nth(0).fill('Fred');
  await page.locator('input').nth(1).fill('Christen');
  // SW active + controlling before any cache assertion is meaningful
  await page.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15000 });
}

async function cachedAssetUrls(page) {
  return page.evaluate(async () => {
    const names = await caches.keys();
    const urls = [];
    for (const n of names) {
      const c = await caches.open(n);
      for (const r of await c.keys()) urls.push(r.url);
    }
    return urls;
  });
}

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errors = [];

  // --- main flow: settle -> prefetch -> cached + badge ready ---
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await bootToSetup(page);

  const badge = page.getByTestId('night-ready-badge');
  // Attribution confound (research-spec #8086, named not hidden): App boot
  // preload + intent loads can populate Cache Storage before the idle
  // prefetch fires, so cache presence alone does not prove prefetch ran.
  // The discriminating evidence is the mutation proof in the slice receipt:
  // disabling the idle trigger reds the badge-ready assert below while
  // cache presence stays green. A timing-based assert was considered and
  // rejected — the settle clock starts at Setup mount, so it would race
  // legitimately-fast warming and flake.
  let badgeSeen = false;
  for (let i = 0; i < 20 && !badgeSeen; i++) {
    badgeSeen = (await badge.count()) === 1;
    if (!badgeSeen) await page.waitForTimeout(500);
  }
  check('night-ready badge surface exists on setup', badgeSeen);

  // deck chunks only (lowercase deck basename + hash + .js); fonts/screen chunks don't count
  const DECK_CHUNK = /\/(spark|closer|slowburn|afterdark|curious|inferno|extreme|mindfuck)-[^/]+\.js$/;
  const deadline = Date.now() + 20000;
  let urls = [];
  while (Date.now() < deadline) {
    urls = await cachedAssetUrls(page).catch(() => []);
    if (urls.some((u) => DECK_CHUNK.test(u))) break;
    await page.waitForTimeout(500);
  }
  const deckChunks = urls.filter((u) => DECK_CHUNK.test(u));
  check('chosen deck chunk(s) prefetched into Cache Storage', deckChunks.length >= 1, deckChunks.join(', ').slice(0, 160));

  // badge must flip to ready once cached — poll, the SW store lags the fetch
  let badgeText = '';
  for (let i = 0; i < 30; i++) {
    badgeText = ((await badge.textContent().catch(() => '')) || '').trim();
    if (/night-ready/i.test(badgeText)) break;
    await page.waitForTimeout(500);
  }
  check('badge flips to Night-ready once cached', /night-ready/i.test(badgeText), badgeText);
  check('zero page errors (main flow)', errors.length === 0, errors.join(' | ').slice(0, 200));
  await ctx.close();

  // --- saveData: never prefetch ---
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {
      value: { saveData: true, effectiveType: '4g', addEventListener() {}, removeEventListener() {} },
      configurable: true,
    });
  });
  const page2 = await ctx2.newPage();
  const errors2 = [];
  page2.on('pageerror', (e) => errors2.push(e.message));
  await bootToSetup(page2);
  // saveData: never prefetch — poll the cache across the whole idle window so a
  // late prefetch can't hide behind a single post-sleep sample.
  const DECK_CHUNK2 = /\/(spark|closer|slowburn|afterdark|curious|inferno|extreme|mindfuck)-[^/]+\.js$/;
  let saveDataPrefetched = false;
  const saveDeadline = Date.now() + 8000;
  while (Date.now() < saveDeadline) {
    const u2 = await cachedAssetUrls(page2).catch(() => []);
    if (u2.some((uu) => DECK_CHUNK2.test(uu))) { saveDataPrefetched = true; break; }
    await page2.waitForTimeout(250);
  }
  const urls2 = await cachedAssetUrls(page2).catch(() => []);
  const deckChunks2 = urls2.filter((u) => DECK_CHUNK2.test(u));
  check('saveData context prefetches nothing during idle window', !saveDataPrefetched && deckChunks2.length === 0, deckChunks2.join(', ').slice(0, 160));
  const badge2Text = ((await page2.getByTestId('night-ready-badge').textContent().catch(() => '')) || '').trim();
  check('saveData badge is honest Online-only', /online-only/i.test(badge2Text), badge2Text);
  check('zero page errors (saveData flow)', errors2.length === 0, errors2.join(' | ').slice(0, 200));
  await ctx2.close();

  await browser.close();
  console.log(fail === 0 ? 'OFFLINE-PREFETCH JOURNEY PASS' : `OFFLINE-PREFETCH JOURNEY FAIL (${fail} checks)`);
  process.exit(fail === 0 ? 0 : 1);
})().catch((e) => { console.error('OFFLINE-PREFETCH JOURNEY ERROR', e); process.exit(1); });
