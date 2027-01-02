/**
 * Ember first-night journey (D6 + D5) — one device, first night, start to finish.
 * Run: node tests/first-night.journey.mjs   (needs preview on :4173 or BASE set)
 *
 * What this proves, on a 390x844 phone against the built bundle:
 *  1. A first boot shows the "Get close." splash once (no second splash after Start).
 *  2. Default Mixup preselection carries no adult deck (no consent chip); tapping the
 *     Mixup vibe brings the adult decks in, the consent chip appears, and Start stays
 *     disabled until consent is checked.
 *  3. The first-night deal lands ON the own-ceiling card (level 6).
 *  4. The first-night hub badges exactly Cascade ("Start here") without reordering the
 *     roster; Cascade opens on its intro, starts a run with zero external requests, and
 *     its Back returns straight to the night (play-origin games return to play).
 *  5. Back to the night, END -> warm landing -> anchor closing ritual (D5) -> Celebration
 *     logs exactly one night in `ember.v1` and clears `ember.night`.
 *  6. "Keep going" opens a live night again; the hub no longer badges anything.
 *  7. Zero console/page errors.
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
const BASE = process.env.BASE || 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist

let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && detail ? ` — ${detail}` : ''}`);
};
const readJson = async (page, key) => page.evaluate((k) => {
  try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; }
}, key);

const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

try {
  // ---- 1. fresh boot -> one splash -> setup ---------------------------------
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const bootSplash = await stepThroughSplash(page);
  check('first boot shows the "Get close." splash', bootSplash === true);
  await page.getByTestId('name-a').waitFor({ state: 'visible', timeout: 10000 });
  check('setup shows both name fields', (await page.getByTestId('name-a').count()) === 1 && (await page.getByTestId('name-b').count()) === 1);

  // ---- 2. default Mixup has no adult deck; tapping the vibe asks for consent ----
  await page.getByTestId('name-a').fill('Fred');
  await page.getByTestId('name-b').fill('Christen');
  check('default setup carries no adult deck (no consent chip)', (await page.getByTestId('adult-consent').count()) === 0);
  await page.getByTestId('mode-mixup').click();
  await page.getByTestId('adult-consent').waitFor({ state: 'attached', timeout: 5000 });
  check('tapping Mixup brings the adult decks and the consent chip', (await page.getByTestId('adult-consent').count()) === 1);
  check('Start is disabled until consent is given', await page.getByTestId('start').isDisabled());
  await acceptAdultConsent(page);
  check('consent checks', await page.getByTestId('adult-consent').isChecked());
  check('Start is enabled after consent', !(await page.getByTestId('start').isDisabled()));

  // ---- 3. Start deals own-ceiling card, directly to the night (no second splash) ----
  await page.getByTestId('start').click();
  await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 15000 });
  check('night started, dock visible', (await page.getByTestId('dock').count()) === 1);
  await page.waitForFunction(() => {
    try {
      const n = JSON.parse(localStorage.getItem('ember.night') || 'null');
      return !!n && n.count === 1;
    } catch { return false; }
  }, null, { timeout: 5000, polling: 50 });
  const night = await readJson(page, 'ember.night');
  check('persisted night has count 1', night?.count === 1, JSON.stringify(night?.count));
  check('persisted night ceiling is 6', night?.heatCeiling === 6, JSON.stringify(night?.heatCeiling));
  check('persisted night holds a string cardId', typeof night?.cardId === 'string' && night.cardId.length > 0, JSON.stringify(night?.cardId));
  await page.getByTestId('card').first().waitFor({ state: 'visible', timeout: 10000 });
  const level = await page.getByTestId('card').first().getAttribute('data-level');
  check('first-night deal lands on the own-ceiling card (level 6)', level === '6', `data-level=${level}`);
  const persistedBefore = await readJson(page, 'ember.v1');
  check('no night logged before END', (persistedBefore?.nights?.length ?? 0) === 0, JSON.stringify(persistedBefore?.nights?.length));

  // ---- 4. first-night hub: Start here row for Cascade, roster not reordered ----
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ state: 'visible', timeout: 15000 });
  const hub = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid^="games-game-"]')];
    const hero = document.querySelector('[data-testid="games-first-night"]');
    return {
      tileCount: tiles.length,
      heroCount: document.querySelectorAll('[data-testid="games-first-night"]').length,
      heroText: hero ? (hero.textContent || '').replace(/\s+/g, ' ').trim() : null,
      heroTile: hero ? (hero.closest('[data-testid^="games-game-"]')?.getAttribute('data-testid') || '') : '',
      firstPicks: [...document.querySelectorAll('.first-pick')].map((el) => el.getAttribute('data-testid') || ''),
      cascadeBadge: !!document.querySelector('[data-testid="games-game-cascade"] .chip-badge'),
    };
  });
  // r31: stale fixture — The Read joined the roster in r27 (d600066, content/games.json the-read):
  // 9 hub tiles became 10. The roster itself is unchanged and still not re-ordered.
  check('hub roster is 10 games-game-* tiles', hub.tileCount === 10, String(hub.tileCount));
  check('exactly one Start here row naming Cascade', hub.heroCount === 1 && !!hub.heroText && /Start here/i.test(hub.heroText) && /Cascade/i.test(hub.heroText), JSON.stringify(hub));
  check('Start here is a separate row, not a badge on a roster tile', hub.heroTile === '' && !hub.cascadeBadge, JSON.stringify(hub));
  check('Start here is the only first-pick control', hub.firstPicks.length === 1 && hub.firstPicks[0] === 'games-first-night', JSON.stringify(hub.firstPicks));

  await page.getByTestId('games-game-cascade').click();
  await page.getByTestId('cascade').waitFor({ state: 'visible', timeout: 15000 });
  const phaseAttr = async () => await page.getByTestId('cascade').getAttribute('data-phase');
  check('Cascade opens on its intro stage', (await phaseAttr()) === 'intro', String(await phaseAttr()));
  let externalRequests = 0;
  const watcher = (req) => {
    try {
      const host = new URL(req.url()).hostname;
      if (host && host !== '127.0.0.1' && host !== 'localhost') externalRequests++;
    } catch { /* ignore */ }
  };
  page.on('request', watcher);
  await page.getByTestId('cascade-begin').click();
  await page.waitForTimeout(250);
  page.off('request', watcher);
  check('Begin starts the run', (await phaseAttr()) === 'run', String(await phaseAttr()));
  check('a one-phone Cascade run makes no external requests', externalRequests === 0, `found ${externalRequests}`);
  await page.getByTestId('cascade-exit').click();
  await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 15000 });
  check(
    'Cascade exit returns straight to the night (hub closed)',
    (await page.getByTestId('dock').count()) === 1 &&
      (await page.getByTestId('games-hub').count()) === 0 &&
      (await page.getByTestId('cascade').count()) === 0,
  );

  // ---- 5. END -> warm landing -> anchor closing ritual -> Celebration ----
  await page.getByTestId('dock-more').click();
  await page.locator('.icon-btn.end').click();
  await page.getByTestId('end-confirm-yes').click();
  const celebration = await finishToCelebration(page);
  check('finishing the closing ritual reaches Celebration', (await celebration.count()) === 1);
  const persistedAfter = await readJson(page, 'ember.v1');
  check('one night logged in ember.v1', persistedAfter?.nights?.length === 1, JSON.stringify(persistedAfter?.nights?.length));
  check('the logged night keeps the card count', (persistedAfter?.nights?.[0]?.cards ?? 0) >= 1, JSON.stringify(persistedAfter?.nights?.[0]?.cards));
  const nightAfter = await page.evaluate(() => localStorage.getItem('ember.night'));
  check('ember.night is cleared after the night is logged', nightAfter === null, String(nightAfter));

  // ---- 6. Keep going -> new live night, first-night badge is gone ----
  await page.getByRole('button', { name: 'Keep going' }).click();
  await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 15000 });
  check('Keep going starts a live night again', (await page.getByTestId('dock').count()) === 1);
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ state: 'visible', timeout: 15000 });
  const secondHub = await page.evaluate(() => ({
    badges: document.querySelectorAll('[data-testid="games-first-night"]').length,
    firstPicks: document.querySelectorAll('.first-pick').length,
  }));
  check('after the first night the hub badges nothing', secondHub.badges === 0 && secondHub.firstPicks === 0, JSON.stringify(secondHub));
  await page.getByTestId('games-close').click();
  await page.getByTestId('dock').waitFor({ state: 'visible', timeout: 10000 });
  check('hub closes back to the night', (await page.getByTestId('dock').count()) === 1);

  // ---- 7. zero errors ----
  check('zero console/page errors', errors.length === 0, errors[0] || 'no errors');
} catch (e) {
  fail++;
  console.error('journey error:', e.stack || e.message);
} finally {
  await browser.close();
}
console.log(`\n${fail === 0 ? 'FIRST-NIGHT JOURNEY PASS' : 'FIRST-NIGHT JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
