/**
 * Card composition invariants — the design floor the structural suites don't check.
 *
 * The card is "full-bleed art (.bleed) behind a floating .sheet" (CardFace, Option 3 locked
 * 2026-12-24). The sheet grows with the prompt (min 46% / max 72%), so a long prompt can
 * smother the art. These invariants protect the composition without fighting the readability
 * tuning: the art window must never vanish, the meta chips must stay inside the sheet, the
 * prompt must not spill out of it, and the card must never overflow horizontally.
 *
 * Build-agnostic: measures geometry, not the (APK-gated) photo art, so it runs on the PWA too.
 * Run: BASE=<preview> node tests/card-composition.journey.mjs
 */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { stepThroughSplash } = await import('./lib/splash.mjs');
const PW_ROOT = process.env.PW_ROOT || process.cwd();
const { chromium } = require(PW_ROOT + '/node_modules/playwright/index.js');

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist

let fail = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail ? ` — ${detail}` : ''}`);
  if (!ok) fail++;
};

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--enable-unsafe-swiftshader'] });

async function dealCard(page, mode) {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  await page.getByTestId(`mode-${mode}`).click().catch(() => {});
  await page.getByTestId('adult-consent').check().catch(() => {});
  await page.locator('.rails-d summary').click().catch(() => {});
  await page.getByTestId('safeword-input').fill('FFFF').catch(() => {});
  await page.locator('.rails-d summary').click().catch(() => {});
  await page.getByTestId('start').click();
  await page.waitForFunction(() => !!document.querySelector('[data-testid="begin"], [data-testid="safeword-gate"], [data-testid="card"], [data-testid="dock"]'), null, { timeout: 15000 }).catch(() => {});
  if (await page.getByTestId('begin').count()) await page.getByTestId('begin').click();
  if (await page.getByTestId('safeword-gate').count()) { await page.getByTestId('safeword-gate-input').fill('FFFF'); await page.getByTestId('safeword-gate-set').click(); }
  await page.waitForSelector('[data-testid="card"]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(700);
}

for (const [w, h, mode] of [[360, 780, 'mixup'], [390, 844, 'mixup'], [320, 568, 'mixup']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await dealCard(page, mode);
  const m = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="card"]');
    const sheet = card.querySelector('.sheet');
    const cr = card.getBoundingClientRect();
    const sr = sheet.getBoundingClientRect();
    // art window = the card area above the sheet's top edge (what the eye sees of the art)
    const artWindowH = Math.max(0, sr.top - cr.top);
    const chips = [...sheet.querySelectorAll('[data-testid], .chip, .heat, .bomb, .meta > *')]
      .filter((el) => el.children.length <= 2 && (el.textContent || '').trim().length > 0);
    const chipsInside = chips.every((el) => { const r = el.getBoundingClientRect(); return r.top >= sr.top - 1 && r.bottom <= sr.bottom + 1; });
    const prompt = sheet.querySelector('[data-testid="card-text"], .prompt, .m-text, p');
    const pr = prompt ? prompt.getBoundingClientRect() : null;
    return {
      cardH: Math.round(cr.height), sheetH: Math.round(sr.height), artWindowH: Math.round(artWindowH),
      sheetPct: Math.round((sr.height / cr.height) * 100),
      artPct: Math.round((artWindowH / cr.height) * 100),
      chipCount: chips.length, chipsInside,
      promptSpills: pr ? pr.bottom > sr.bottom + 1 : null,
      overflow: Math.round(document.documentElement.scrollWidth - window.innerWidth),
    };
  });
  check(`${w}x${h}: art window never smothered (>=22% of card)`, m.artPct >= 22, `art=${m.artPct}% sheet=${m.sheetPct}%`);
  check(`${w}x${h}: meta chips stay inside the sheet`, m.chipCount >= 1 && m.chipsInside, `chips=${m.chipCount} inside=${m.chipsInside}`);
  check(`${w}x${h}: prompt does not spill out of the sheet`, m.promptSpills === false, `spills=${m.promptSpills}`);
  check(`${w}x${h}: no horizontal overflow`, m.overflow <= 0, `overflow=${m.overflow}px`);
  console.log(`     census ${w}x${h}: card=${m.cardH}px sheet=${m.sheetH}px(${m.sheetPct}%) art-window=${m.artWindowH}px(${m.artPct}%)`);
  await ctx.close();
}

await browser.close();
console.log(fail === 0 ? `CARD COMPOSITION PASS` : `CARD COMPOSITION FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
