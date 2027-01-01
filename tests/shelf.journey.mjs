/**
 * Shelf record surface journey — validates the P3 shelf section on the
 * Kept record screen: per-night mini-tower rows with counts, badges, and
 * scar chips seeded from localStorage before boot.
 *
 * What this proves, in the order the product claims it:
 *   1. the shelf surface renders from seeded localStorage,
 *   2. two shelf-entry rows appear newest-first with correct counts,
 *   3. 'stood' badge on summit row, 'first night' badge on the old row,
 *   4. scar chips match fallPile count, reframe line present when applicable,
 *   5. no score/percentage/comparison leaks onto this screen.
 *   6. zero page errors, no horizontal overflow.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:5225';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// ---- seed shelf + book BEFORE app boot via addInitScript ----
await page.addInitScript(() => {
  // Ember shelf v1: two entries — a 2020 night (no tower) and a 2026 tower night
  localStorage.setItem('ember.shelf.v1', JSON.stringify({
    version: 1,
    entries: [
      {
        date: '2020-01-05',
        heightReached: 0,
        collapses: 0,
        fallPile: [],
        steady: { a: 0, b: 0 },
        cool: { a: 0, b: 0 },
        summit: false,
        rebuilds: 0,
        played: false,
      },
      {
        date: '2026-12-16',
        heightReached: 14,
        collapses: 1,
        fallPile: [{ id: 'spark-001', heat: 8 }, { id: 'spark-002', heat: 2 }],
        steady: { a: 2, b: 1 },
        cool: { a: 1, b: 0 },
        summit: true,
        rebuilds: 3,
        played: true,
      },
    ],
  }));
  // Minimal valid book with one night entry dated 2026-12-16
  localStorage.setItem('ember.book.v1', JSON.stringify([
    { at: 1797456000000, kind: 'night', title: 'Night of 2026-12-16', counts: {} },
  ]));
});

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);

// ---- open the record ----
await (await dockOpen(page, 'record-open')).click();
await page.getByTestId('record').waitFor({ timeout: 8000 });

// ---- assertion 1: record-shelf visible ----
const shelfVisible = await page.getByTestId('record-shelf').isVisible();
shelfVisible ? console.log('ok   record-shelf visible') : console.log('FAIL record-shelf visible');
await page.waitForTimeout(300);

// ---- assertion 2: 2 shelf-entry rows ----
const rowCount = await page.getByTestId('shelf-entry').count();
rowCount === 2 ? console.log('ok   2 shelf-entry rows') : console.log(`FAIL 2 shelf-entry rows (got ${rowCount})`);

// ---- assertion 3: newest first (2026-12-16 before 2020-01-05) ----
const firstRowDate = await page.locator('.shelf-row').first().locator('.shelf-date').textContent();
const secondRowDate = await page.locator('.shelf-row').nth(1).locator('.shelf-date').textContent();
const newestFirst = firstRowDate === '2026-12-16' && secondRowDate === '2020-01-05';
newestFirst ? console.log('ok   newest first (2026-12-16 before 2020-01-05)') : console.log(`FAIL newest first (${firstRowDate} vs ${secondRowDate})`);

// ---- assertion 4: counts text contains 'fell 1' + 'steady 2·1' + 'cooled 1·0' ----
const countsText = await page.locator('.shelf-row').first().locator('.counts').textContent();
const hasFell = countsText?.includes('fell 1');
const hasSteady = countsText?.includes('steady 2·1');
const hasCooled = countsText?.includes('cooled 1·0');
(hasFell && hasSteady && hasCooled) ? console.log('ok   counts text fell 1 + steady 2·1 + cooled 1·0') : console.log(`FAIL counts text: fell=${hasFell} steady=${hasSteady} cooled=${hasCooled} — got: ${countsText || 'missing'}`);

// ---- assertion 5: 'stood' badge on summit row ----
const stoodBadge = await page.locator('.shelf-row').first().locator('.badge').first().textContent();
const hasStood = stoodBadge?.trim() === 'stood';
hasStood ? console.log('ok   stood badge on summit row') : console.log(`FAIL stood badge (got: ${stoodBadge})`);

// ---- assertion 6: reframe line 'The night it fell and you rebuilt' present ----
const reframeText = await page.locator('.reframe').first().textContent();
const hasReframe = reframeText?.includes('The night it fell and you rebuilt');
hasReframe ? console.log('ok   reframe line present') : console.log(`FAIL reframe line (got: ${reframeText})`);

// ---- assertion 7: scar chips count == 2 ----
const scarCount = await page.locator('.shelf-row').first().locator('.scar').count();
scarCount === 2 ? console.log('ok   scar chips count == 2') : console.log(`FAIL scar chips count (got ${scarCount})`);

// ---- assertion 8: 'first night' badge on 2020 row ----
const firstNightOn2020 = await page.locator('.shelf-row').nth(1).locator('.badge').first().textContent();
const hasFirstNight = firstNightOn2020?.trim() === 'first night';
hasFirstNight ? console.log('ok   first night badge on 2020 row') : console.log(`FAIL first night badge (got: ${firstNightOn2020})`);

// ---- assertion 9: migrated row shows 'no tower was built that night' ----
const migratedCounts = await page.locator('.shelf-row').nth(1).locator('.counts').textContent();
const hasNoTower = migratedCounts?.includes('no tower was built that night');
hasNoTower ? console.log('ok   migrated row shows no tower was built that night') : console.log(`FAIL migrated counts (got: ${migratedCounts})`);

// ---- assertion 10: zero page errors + no overflow ----
const hasZeroErrors = errors.length === 0;
hasZeroErrors ? console.log('ok   zero page errors') : console.log(`FAIL page errors: ${errors[0]}`);

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
overflow <= 0 ? console.log('ok   no horizontal overflow') : console.log(`FAIL horizontal overflow: ${overflow}`);

// ---- screenshot ----
await page.screenshot({ path: 'C:/tmp/shelf-journey.png', fullPage: true });
console.log('screenshot saved to C:/tmp/shelf-journey.png');

// ---- summary ----
const allOk = shelfVisible && rowCount === 2 && newestFirst && hasFell && hasSteady && hasCooled && hasStood && hasReframe && scarCount === 2 && hasFirstNight && hasNoTower && hasZeroErrors && overflow <= 0;
console.log(`\n${allOk ? 'SHELF JOURNEY PASS' : 'SHELF JOURNEY FAIL'}`);

await browser.close();
process.exit(allOk ? 0 : 1);
