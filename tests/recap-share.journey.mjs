/**
 * Recap-share journey: the record screen renders a shareable PNG card of the
 * kept record (counts/dates only — the book's hard rail) via native share
 * when available, else download. Seeds counters + book, opens Record.
 * Run: BASE=http://127.0.0.1:4186 node tests/recap-share.journey.mjs
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
const BASE = process.env.BASE || 'http://127.0.0.1:4186';
let fail = 0;
const check = (name, cond, detail) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
};

const seed = (page) => page.evaluate(() => {
  localStorage.setItem('ember.counters', JSON.stringify({
    nightsStarted: 3, nightsCompleted: 2, nightsAbandoned: 1,
    lastCardReached: 14, returningSessions: 2,
  }));
  const day = 86400000, t0 = Date.now() - 20 * day;
  localStorage.setItem('ember.book', JSON.stringify([
    { at: t0, kind: 'night', title: 'First night', counts: { cards: 12 } },
    { at: t0 + day, kind: 'game', title: 'Signal, round 1', counts: { rounds: 4 } },
    { at: t0 + 2 * day, kind: 'night', title: 'Long night in', counts: { cards: 14 }, note: '2026-12-01T00:00:00.000Z: we have changed on this' },
  ]));
});

(async () => {
  const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
  const errors = [];

  // Context 1: native share available (stubbed capture).
  const ctx1 = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true });
  const p1 = await ctx1.newPage();
  p1.on('pageerror', (e) => errors.push(e.message));
  await p1.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p1);
  await seed(p1);
  await p1.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(p1);
  await p1.evaluate(() => {
    Object.defineProperty(navigator, 'share', {
      value: async (data) => { window.__shared = data; }, configurable: true,
    });
    Object.defineProperty(navigator, 'canShare', {
      value: (d) => !!(d && d.files && d.files.length), configurable: true,
    });
  });
  await p1.locator('[data-testid="record-open"]').click();
  await p1.waitForSelector('[data-testid="record"]', { state: 'visible', timeout: 10000 });
  const btn = p1.locator('[data-testid="record-share"]');
  check('share button present', await btn.count() === 1);
  await btn.click();
  // state-based: the stubbed share sets window.__shared; wait for that,
  // not a fixed clock.
  await p1.waitForFunction(() => !!window.__shared, null, { timeout: 10000 });
  const shared = await p1.evaluate(() => {
    const s = window.__shared;
    if (!s) return null;
    const f = s.files?.[0];
    return { hasFiles: !!f, type: f?.type ?? '', size: f?.size ?? 0, name: f?.name ?? '' };
  });
  check('native share called with PNG file',
    !!shared && shared.hasFiles && shared.type === 'image/png' && shared.size > 5000,
    JSON.stringify(shared));
  check('status confirms Shared.', (await p1.locator('[data-testid="record"] [role="status"]').last().innerText().catch(() => '')).includes('Shared'));
  const recapCount = await p1.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('ember.counters') || '{}').recapShares ?? null; } catch { return null; }
  });
  check('recapShares counter incremented (#48)', recapCount === 1, `recapShares=${recapCount}`);
  await ctx1.close();

  // Context 2: no navigator.share -> download fallback.
  const ctx2 = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true });
  const p2 = await ctx2.newPage();
  p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(p2);
  await seed(p2);
  await p2.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(p2);
  await p2.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
  });
  await p2.locator('[data-testid="record-open"]').click();
  await p2.waitForSelector('[data-testid="record"]', { state: 'visible', timeout: 10000 });
  const dlPromise = p2.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await p2.locator('[data-testid="record-share"]').click();
  const dl = await dlPromise;
  check('download fallback fires', !!dl, dl ? await dl.suggestedFilename() : 'no download');
  if (dl) check('download is ember-record.png', (await dl.suggestedFilename()) === 'ember-record.png');
  await ctx2.close();

  check('no pageerrors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fail === 0 ? '\nRECAP-SHARE ALL PASS' : `\n${fail} RECAP-SHARE CHECK(S) FAILED`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
