/**
 * Recap-share journey: one recap template, two surfaces (plan 05 §5, task #419).
 *  1. The record screen renders a shareable PNG card of the kept record
 *     (counts/dates only — the book's hard rail) via native share when
 *     available, else download. Seeds counters + book, opens Record.
 *  2. The finale (Celebration) shares tonight's counted slice through the
 *     same template: plays a night to END, then share-native + download
 *     fallback, with the privacy rail re-asserted (no names, no card text)
 *     and the double-tap guard checked.
 * Run: BASE=http://127.0.0.1:4186 node tests/recap-share.journey.mjs
 */
import { createRequire } from 'node:module';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';
import { finishToCelebration } from './lib/closing.mjs';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4186';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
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

/**
 * Play a night to the finale: fresh storage, names, heat set, consent, start,
 * three cards dealt, end (arm-to-confirm + warm-landing finish). Returns a
 * short sample of the first card's text so the share payload can be proven
 * not to carry card content. Pattern shared with tests/recap.journey.mjs.
 */
async function reachFinale(page) {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  const rail = page.getByTestId('heat-matrix-track');
  await rail.waitFor({ timeout: 8000 });
  await rail.focus();
  await page.keyboard.press('Home');
  for (let i = 1; i < 4; i++) await page.keyboard.press('ArrowRight');
  await acceptAdultConsent(page);
  await page.waitForFunction(() => {
    const b = document.querySelector('[data-testid="start"]');
    return b && !b.hasAttribute('disabled');
  }, null, { timeout: 15000 });
  await page.getByTestId('start').click();
  await page.locator('.cardzone, [data-testid="next"]').first().waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  await page.getByTestId('card').waitFor({ state: 'visible', timeout: 10000 });
  const cardSample = ((await page.getByTestId('card').first().innerText()) || '').trim().split('\n')[0].trim().slice(0, 24);
  for (let i = 0; i < 2; i++) {
    await page.waitForFunction(() => {
      const b = document.querySelector('[data-testid="next"]');
      return b && !b.hasAttribute('disabled');
    }, null, { timeout: 15000 });
    await page.getByTestId('next').click();
    const prev = await page.locator('[data-testid="card"]').first().innerText().catch(() => '');
    await page.waitForFunction((p) => { const el = document.querySelector('[data-testid="card"]'); return !!el && (el.innerText || '').trim() !== p; }, prev.trim(), { timeout: 10000 }).catch(() => {});
  }
  // end the night: arm-to-confirm, warm landing, anchor closing ritual, then celebration
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  await finishToCelebration(page);
  return cardSample;
}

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
  await (await dockOpen(p1, 'record-open')).click();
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
  await (await dockOpen(p2, 'record-open')).click();
  await p2.waitForSelector('[data-testid="record"]', { state: 'visible', timeout: 10000 });
  const dlPromise = p2.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await p2.locator('[data-testid="record-share"]').click();
  const dl = await dlPromise;
  check('download fallback fires', !!dl, dl ? await dl.suggestedFilename() : 'no download');
  if (dl) check('download is ember-record.png', (await dl.suggestedFilename()) === 'ember-record.png');
  await ctx2.close();

  // Context 3: finale share — native sheet (stubbed), privacy rail + double-tap guard.
  const ctx3 = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true });
  const p3 = await ctx3.newPage();
  p3.on('pageerror', (e) => errors.push(e.message));
  const cardSample = await reachFinale(p3);
  const fbtn = p3.locator('[data-testid="finale-share"]');
  check('finale share button present', await fbtn.count() === 1);
  check('finale share button is type=button', (await fbtn.getAttribute('type')) === 'button');
  await p3.evaluate(() => {
    window.__shareCalls = 0;
    Object.defineProperty(navigator, 'share', {
      value: async (data) => {
        window.__shareCalls += 1;
        window.__shared = data;
        // hold the sheet open long enough that a second tap must be refused
        await new Promise((r) => setTimeout(r, 1200));
      },
      configurable: true,
    });
    Object.defineProperty(navigator, 'canShare', {
      value: (d) => !!(d && d.files && d.files.length), configurable: true,
    });
  });
  await fbtn.click();
  // the button must refuse a second tap while the first card is still being made
  await p3.waitForFunction(() => document.querySelector('[data-testid="finale-share"]')?.hasAttribute('disabled'), null, { timeout: 2000 }).catch(() => {});
  const refused = await fbtn.click({ timeout: 400 }).then(() => false, () => true);
  check('double tap refused while sharing', refused);
  await p3.waitForFunction(() => !!window.__shared, null, { timeout: 10000 });
  const calls = await p3.evaluate(() => window.__shareCalls);
  check('exactly one share call (no double-count)', calls === 1, `calls=${calls}`);
  const shared3 = await p3.evaluate(() => {
    const s = window.__shared;
    if (!s) return null;
    const f = s.files?.[0];
    return { title: s.title ?? '', text: s.text ?? '', name: f?.name ?? '', type: f?.type ?? '', size: f?.size ?? 0 };
  });
  check('finale share calls native share with PNG',
    !!shared3 && shared3.type === 'image/png' && shared3.size > 5000,
    JSON.stringify(shared3));
  check('finale card file is ember-tonight.png', shared3?.name === 'ember-tonight.png', shared3?.name);
  const payload = `${shared3?.title ?? ''} ${shared3?.text ?? ''}`;
  check('share text carries the counted-never-graded rail', payload.includes('Counted, never graded'), payload);
  check('share text carries a date', /\d{4}-\d{2}-\d{2}/.test(payload), payload);
  check('no partner names in share payload', !payload.includes('Fred') && !payload.includes('Christen'), payload);
  check('no card text in share payload', !cardSample || !payload.includes(cardSample), payload.slice(0, 80));
  check('finale status confirms Shared.', (await p3.locator('[data-testid="finale-share-msg"]').innerText().catch(() => '')).includes('Shared'));
  const recapCount3 = await p3.evaluate(() => {
    try { return JSON.parse(localStorage.getItem('ember.counters') || '{}').recapShares ?? null; } catch { return null; }
  });
  check('finale recapShares counter incremented (#48)', recapCount3 === 1, `recapShares=${recapCount3}`);
  await ctx3.close();

  // Context 4: finale share — no navigator.share, download fallback.
  const ctx4 = await browser.newContext({ viewport: { width: 360, height: 780 }, acceptDownloads: true });
  const p4 = await ctx4.newPage();
  p4.on('pageerror', (e) => errors.push(e.message));
  await reachFinale(p4);
  await p4.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true });
  });
  const dlPromiseFin = p4.waitForEvent('download', { timeout: 10000 }).catch(() => null);
  await p4.locator('[data-testid="finale-share"]').click();
  const dlFin = await dlPromiseFin;
  check('finale download fallback fires', !!dlFin, dlFin ? await dlFin.suggestedFilename() : 'no download');
  if (dlFin) check('finale download is ember-tonight.png', (await dlFin.suggestedFilename()) === 'ember-tonight.png');
  check('finale status confirms Downloaded.', (await p4.locator('[data-testid="finale-share-msg"]').innerText().catch(() => '')).includes('Downloaded'));
  await ctx4.close();

  check('no pageerrors', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fail === 0 ? '\nRECAP-SHARE ALL PASS' : `\n${fail} RECAP-SHARE CHECK(S) FAILED`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
