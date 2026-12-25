#!/usr/bin/env node
/**
 * scripts/measure-first-card.mjs — PERF0 #25 local measurement (NOT CI-gated).
 *
 * Boots a local preview (BASE env, default http://127.0.0.1:4239), walks
 * splash → setup (two names + start) → first-night splash → first card, and
 * reports: first-card visible time (first navigation → card visible), paint
 * timings (FCP), LCP, and image resource timings. Prints one JSON object.
 *
 * Usage:
 *   BASE=http://127.0.0.1:4239 timeout 60 node scripts/measure-first-card.mjs
 *
 * The preview must already be serving BASE (start it separately, e.g.
 * `node scripts/preview.mjs --port 4239` after `npm run build`); this script
 * never starts or stops the preview itself, and it never pins a pid — stop
 * the preview with `node scripts/preview.mjs --port 4239 --stop`.
 *
 * Owner ruling 2026-12-25 enables PWA keeper art; when art-local is empty no art
 * images load here — the receipt records the app's first-card paint instead,
 * and the report notes the APK-art limitation.
 */

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');
import { stepThroughSplash } from '../tests/lib/splash.mjs';
import { acceptAdultConsent } from '../tests/lib/consent.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4239';
const VIEWPORT = { width: 390, height: 844 };
const t0 = Date.now();

const log = (msg) => process.stdout.write(`${msg}\n`);

(async () => {
  const browser = await chromium.launch({
    args: ['--no-sandbox', '--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  });
  const ctx = await browser.newContext({ viewport: VIEWPORT });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await acceptAdultConsent(page); // no-op on the default (non-adult) night
  await page.getByTestId('start').click();
  await stepThroughSplash(page); // first night opens on the splash
  await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });

  const card = page.locator('[data-testid="card"]');
  await card.first().waitFor({ state: 'visible', timeout: 15000 });
  const tCard = Date.now();
  // settle so LCP and layout-shift entries are dispatched before we read them
  await page.waitForTimeout(1000);

  const perf = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paint = performance.getEntriesByType('paint');
    const lcp = performance.getEntriesByType('largest-contentful-paint');
    const shifts = performance.getEntriesByType('layout-shift');
    const last = (arr) => (arr.length ? arr[arr.length - 1] : null);
    const images = performance
      .getEntriesByType('resource')
      .filter((e) => e.initiatorType === 'img')
      .map((e) => ({
        name: e.name,
        startTime: Math.round(e.startTime),
        responseEnd: Math.round(e.responseEnd),
        duration: Math.round(e.duration),
        transferSize: e.transferSize,
        encodedBodySize: e.encodedBodySize,
        decodedBodySize: e.decodedBodySize,
      }));
    return {
      navigation: nav
        ? {
            navigationStart: Math.round(nav.navigationStart),
            domInteractive: Math.round(nav.domInteractive),
            domContentLoadedEventEnd: Math.round(nav.domContentLoadedEventEnd),
            loadEventEnd: Math.round(nav.loadEventEnd),
            domComplete: Math.round(nav.domComplete),
            responseEnd: Math.round(nav.responseEnd),
          }
        : null,
      paint: paint.map((e) => ({ name: e.name, startTime: Math.round(e.startTime) })),
      lcp: last(lcp)
        ? {
            startTime: Math.round(last(lcp).startTime),
            size: last(lcp).size,
            url: last(lcp).url,
            element: last(lcp).element ? String(last(lcp).element.tagName) : null,
          }
        : null,
      images,
      layoutShift: shifts
        .filter((s) => !s.hadRecentInput)
        .map((s) => ({ startTime: Math.round(s.startTime), value: s.value })),
      layoutShiftTotal: shifts.filter((s) => !s.hadRecentInput).reduce((a, s) => a + s.value, 0),
    };
  });

  const result = {
    base: BASE,
    viewport: VIEWPORT,
    wallClockMs: {
      navigationStart: t0,
      firstCardVisible: tCard - t0,
    },
    perf,
    errors,
    note:
      'PWA keeper art enabled (owner ruling 2026-12-25); first-card paint measured, art timings reported when present.',
  };
  console.log(JSON.stringify(result, null, 2));

  await browser.close();
  process.exit(0);
})().catch((e) => {
  console.error('MEASURE-FIRST-CARD ERROR', String(e.message || e));
  process.exit(2);
});
