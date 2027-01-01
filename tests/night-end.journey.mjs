/**
 * Night-end journey — audit 2026-12-22 finding #3 (P0): END must actually end, Back must
 * never exit mid-night, the overflow sheet must be usable, and a fresh night must not
 * inherit the last night's tallies.
 *
 * Run: node tests/night-end.journey.mjs   (needs the preview on :4173)
 * Viewport: 360x780 (the audit device's CSS size).
 *
 * What this proves, in a real browser on the built app:
 *  1. Back mid-night pauses instead of leaving (history sentinel keeps the page up).
 *  2. Pause carries an End control: pause -> End the night -> End it -> landing -> Celebration.
 *  3. A finished night logs ONE night, writes ONE record-book entry, clears ember.night.
 *  4. "Keep going" starts a fresh night at count 1 (no inherited tallies).
 *  5. The More sheet: scrim covers the whole screen, sheet is opaque and phone-wide, the END
 *     row is a full-width icon+label row, and the request banner is hidden while it is open.
 *  6. END through the sheet (with a live request banner) reaches Celebration and clears the night.
 *  7. Home after Celebration offers NO Resume.
 *  8. Zero console/page errors.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { acceptAdultConsent } from './lib/consent.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
let fail = 0;
function check(name, cond, detail = '') {
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (detail ? ` — ${detail}` : ''));
  if (!cond) fail++;
}

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const readNight = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ember.night') || 'null'); } catch { return null; } });
const readNights = () => page.evaluate(() => { try { return (JSON.parse(localStorage.getItem('ember.v1') || '{}').nights) || []; } catch { return []; } });
const readBook = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('ember.book') || '[]'); } catch { return []; } });

await page.goto(BASE, { waitUntil: 'networkidle' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'networkidle' });
await page.waitForTimeout(300);
await stepThroughSplash(page); // splash-first boot

await page.locator('input').nth(0).fill('Fred');
await page.locator('input').nth(1).fill('Chris');
await acceptAdultConsent(page);
await page.getByTestId('start').click();
await stepThroughSplash(page); // the FIRST night opens on the splash
await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
check('night started, dock visible', await page.getByTestId('dock').count() === 1);

// ---- 1. Back mid-night pauses, never exits --------------------------------
console.log('\n--- 1. Back mid-night pauses, never exits ---');
await page.goBack({ timeout: 5000 }).catch(() => {});
await page.getByTestId('pause-overlay').waitFor({ state: 'visible', timeout: 8000 });
check('Back pauses instead of leaving the night', await page.getByTestId('pause-overlay').isVisible());
check('the page stayed on the app', page.url().startsWith(BASE), page.url());
check('the card is still mounted behind the pause', await page.getByTestId('card').count() === 1);
// A second Back while already paused must not leave either.
await page.goBack({ timeout: 5000 }).catch(() => {});
await page.waitForTimeout(300);
check('Back while paused keeps the night paused', (await page.getByTestId('pause-overlay').isVisible()) && page.url().startsWith(BASE), page.url());

// ---- 2. Pause carries an End control --------------------------------------
console.log('\n--- 2. Pause carries End ---');
await page.getByTestId('pause-end').waitFor({ state: 'visible', timeout: 5000 });
check('pause offers "End the night"', await page.getByTestId('pause-end').count() === 1);
await page.getByTestId('pause-end').click();
await page.getByTestId('end-confirm-yes').waitFor({ state: 'visible', timeout: 5000 });
check('End from pause arms the existing confirm pill', await page.getByTestId('end-confirm').count() === 1);
check('the pause overlay closed when End was chosen', await page.getByTestId('pause-overlay').count() === 0);
await page.getByTestId('end-confirm-yes').click();
await page.waitForFunction(
  () => !!document.querySelector('[data-testid="finish"], [data-testid="celebration"]'),
  null,
  { timeout: 15000, polling: 50 },
);
const finish1 = page.getByTestId('finish');
check('END shows the warm landing summary first', (await finish1.count()) === 1);
if (await finish1.count()) await finish1.first().click({ timeout: 10000 });
await page.getByTestId('celebration').waitFor({ state: 'visible', timeout: 15000 });
check('landing -> Celebration', (await page.getByTestId('celebration').count()) === 1);
check('exactly one night logged', (await readNights()).length === 1, String((await readNights()).length));
check('saved night cleared', (await readNight()) === null);
const book1 = await readBook();
check('exactly one record-book night entry', book1.filter((e) => e.kind === 'night').length === 1, JSON.stringify(book1.map((e) => e.kind)));

// ---- 3. Keep going starts a fresh night -----------------------------------
console.log('\n--- 3. Keep going starts a fresh night ---');
await page.getByRole('button', { name: 'Keep going' }).click();
await page.waitForSelector('[data-testid="dock"]', { state: 'visible', timeout: 15000 });
await page.waitForFunction(() => { try { return (JSON.parse(localStorage.getItem('ember.night') || 'null')?.count ?? 0) >= 1; } catch { return false; } }, null, { timeout: 5000 }).catch(() => {});
const n2 = await readNight();
check('Keep going counts its first card as 1', n2?.count === 1, JSON.stringify({ count: n2?.count, skips: n2?.skips, landing: n2?.landing, keeper: n2?.keeper }));
check('Keep going refills skips to 6', n2?.skips === 6, String(n2?.skips));
check('Keep going does not inherit the landing flag or keeper', n2?.landing !== true && (n2?.keeper ?? null) === null, JSON.stringify({ landing: n2?.landing, keeper: n2?.keeper }));

// ---- 4. More sheet: scrim, opaque panel, full-width END row ---------------
console.log('\n--- 4. More sheet layout + request banner ---');
await page.getByTestId('dock-more').click();
await page.getByTestId('token').click();
// 2026-12-30 (pi-main, #469): the product added a confirm step before spending a request
// token (token -> token-confirm -> "Use request"); the sheet closes and the banner only
// shows after confirming. Walk the real UX instead of the retired one-step path.
await page.getByTestId('token-use').click();
await page.getByTestId('command-banner').waitFor({ state: 'visible', timeout: 5000 });
check('request banner shows after Request', await page.getByTestId('command-banner').count() === 1);
check('banner is dismissible', await page.locator('.commandbanner .cb-close').count() === 1);
// Opening the sheet hides the banner (it used to sit over/under the sheet's END control).
await page.getByTestId('dock-more').click();
await page.getByTestId('dock-sheet').waitFor({ state: 'visible', timeout: 5000 });
check('request banner hidden while the sheet is open', await page.getByTestId('command-banner').count() === 0);
const geom = await page.evaluate(() => {
  const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
  const sheetEl = document.querySelector('[data-testid="dock-sheet"]');
  const scrimEl = document.querySelector('.sheet-scrim');
  const endBtn = document.querySelector('[data-testid="dock-sheet"] .icon-btn.end');
  const icon = endBtn?.querySelector('svg');
  const label = endBtn?.querySelector('.lbl');
  const cs = sheetEl ? getComputedStyle(sheetEl) : null;
  const bg = cs ? cs.backgroundColor : '';
  const m = bg.match(/rgba?\(([^)]+)\)/);
  const alpha = m ? (m[1].split(',')[3] ?? '1').trim() : '';
  return {
    vw: window.innerWidth, vh: window.innerHeight,
    sheet: sheetEl ? r(sheetEl) : null, scrim: scrimEl ? r(scrimEl) : null,
    bg, alpha, endBtn: endBtn ? r(endBtn) : null, icon: icon ? r(icon) : null, label: label ? r(label) : null,
    labelText: label ? (label.textContent || '').trim() : '',
  };
});
check('sheet scrim covers the whole viewport', !!geom.scrim && geom.scrim.x <= 0 && geom.scrim.y <= 0 && geom.scrim.w >= geom.vw && geom.scrim.h >= geom.vh, JSON.stringify(geom.scrim) + ` vp=${geom.vw}x${geom.vh}`);
check('sheet panel is opaque', geom.alpha === '1', geom.bg);
check('sheet is phone-wide (>= 85% of viewport)', !!geom.sheet && geom.sheet.w >= geom.vw * 0.85, JSON.stringify(geom.sheet));
check('END row spans the sheet width', !!geom.endBtn && !!geom.sheet && geom.endBtn.w >= geom.sheet.w - 40, JSON.stringify(geom.endBtn));
check('END shows a readable label', geom.labelText === 'End the night', geom.labelText);
check('END icon and label do not overlap', !!geom.icon && !!geom.label && geom.label.x >= geom.icon.x + geom.icon.w - 1, JSON.stringify({ icon: geom.icon, label: geom.label }));

// ---- 5. END through the sheet actually ends -------------------------------
console.log('\n--- 5. END through the sheet reaches Celebration ---');
await page.locator('[data-testid="dock-sheet"] .icon-btn.end').click();
await page.getByTestId('end-confirm-yes').waitFor({ state: 'visible', timeout: 5000 });
check('END in the sheet arms the confirm pill', await page.getByTestId('end-confirm').count() === 1);
check('sheet closed when END was tapped', await page.getByTestId('dock-sheet').count() === 0);
await page.getByTestId('end-confirm-yes').click();
await page.waitForFunction(
  () => !!document.querySelector('[data-testid="finish"], [data-testid="celebration"]'),
  null,
  { timeout: 15000, polling: 50 },
);
const finish2 = page.getByTestId('finish');
if (await finish2.count()) await finish2.first().click({ timeout: 10000 });
await page.getByTestId('celebration').waitFor({ state: 'visible', timeout: 15000 });
check('END through the sheet reaches Celebration', (await page.getByTestId('celebration').count()) === 1);
check('second night logged once (2 total)', (await readNights()).length === 2, String((await readNights()).length));
check('saved night cleared after the sheet END', (await readNight()) === null);
check('banner is gone on Celebration', await page.getByTestId('command-banner').count() === 0);

// ---- 6. Home after Celebration offers NO Resume ---------------------------
console.log('\n--- 6. Home after Celebration offers NO Resume ---');
await page.getByRole('button', { name: /change the mode/i }).click();
await page.getByTestId('start').waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
check('Home (setup) is showing', await page.getByTestId('start').count() === 1);
check('no "Resume your night" on Home', await page.getByText(/Resume your night/i).count() === 0);
check('ember.night stays cleared', (await readNight()) === null);

// ---- 7. Zero errors --------------------------------------------------------
console.log('\n--- 7. zero errors ---');
check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');

await browser.close();
console.log(`\n${fail ? `${fail} NIGHT-END FAILS` : 'NIGHT-END JOURNEY PASS'}`);
process.exit(fail ? 1 : 0);
