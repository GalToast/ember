/**
 * Privacy center honesty journey (#40) — the default view reads in human words and hides
 * mechanism jargon; the diagnostics disclosure lists stored ember.* keys by category
 * (never values); rooms copy states local vs server honestly; export covers ember keys only;
 * and Delete all data is a two-step arm that clears ember.* while keeping unrelated keys.
 * Run: BASE=http://127.0.0.1:4173 node tests/privacy-center.journey.mjs
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { stepThroughSplash, passAgeGate } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await ctx.newPage();

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok ? ' — ' + String(detail).slice(0, 180) : ''}`);
};
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(page);
await page.waitForFunction(() => !!document.querySelector('[data-testid="privacy-open"]'), null, { timeout: 15000 });

// Seed representative ember.* keys (valid JSON where app code parses them) + an unrelated key.
await page.evaluate(() => {
  const set = (k, v) => localStorage.setItem(k, v);
  set('ember.night', JSON.stringify({ cardId: 'spark-001', sentinel: 'privacy-journey' }));
  set('ember.custom', JSON.stringify([{ id: 'c1', type: 'truth', text: 'Tell them one true thing.' }]));
  set('ember.seeds', '[]');
  set('ember.themes', JSON.stringify({}));
  set('ember.muted', '1');
  set('ember.loopback.rooms.v1', '[]');
  set('ember.coach.economy.v1', '1');
  set('ember.privacy.sentinel', 'keep-me');
  set('unrelated.sentinel', 'do-not-touch');
});

await (await dockOpen(page, 'privacy-open')).click();
await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 10000 });
const visibleText = () => page.evaluate(() => document.querySelector('[data-testid="privacy-screen"]')?.innerText ?? '');
const defaultText = await visibleText();
check('default view is human words, no raw storage keys', !/ember\./.test(defaultText), defaultText.slice(0, 200));
// 'sideloaded' is deliberate install-guide copy (2b0056d; install journey pins
// it) and is explained in plain words in the same breath. It may appear ONLY
// inside the install section; every other jargon term stays banned everywhere.
const installText = await page.getByTestId('install-section').innerText().catch(() => '');
const outsideInstall = await page.evaluate(() => {
  const screen = document.querySelector('[data-testid="privacy-screen"]');
  if (!screen) return '';
  const clone = screen.cloneNode(true);
  clone.querySelector('[data-testid="install-section"]')?.remove();
  // Diagnostics is collapsed/hidden by default (asserted below); its technical
  // copy is the disclosure's whole point, so it is out of this check's scope.
  clone.querySelector('[data-testid="privacy-diagnostics"]')?.remove();
  return clone.textContent ?? '';
});
check('default view hides mechanism jargon', !/FLAG_SECURE|seat token|keeper art|sideloaded|loopback/i.test(outsideInstall), outsideInstall.slice(0, 200));
check('sideloaded appears only in the install guide, explained in plain words',
  /sideloaded — installed directly by the makers, not from a store/i.test(installText), installText.slice(0, 200));
check('diagnostics disclosure starts collapsed', await page.getByTestId('privacy-diagnostics').evaluate((d) => d.open === false));
check('inventory is hidden until diagnostics is opened', (await page.getByTestId('privacy-inventory').isVisible()) === false);
await page.getByTestId('privacy-diagnostics').locator('summary').click();
const invText = (await page.getByTestId('privacy-inventory').textContent()) || '';
check('inventory panel lists stored keys by category', /Stored on this phone/.test(invText) && /keys?/.test(invText), invText.slice(0, 120));
check('inventory shows night/cards keys', /ember\.night/.test(invText) && /ember\.custom/.test(invText), invText.slice(0, 180));
check('inventory shows settings keys', /ember\.muted/.test(invText), invText.slice(0, 180));
check('inventory shows identity/loopback room key', /ember\.loopback\.rooms\.v1/.test(invText), invText.slice(0, 180));
check('inventory shows coach/counter key', /ember\.coach\.economy\.v1/.test(invText), invText.slice(0, 180));
check('inventory never prints stored values', !/privacy-journey|keep-me|Tell them one true thing/.test(invText), invText.slice(0, 180));

const roomsCopy = (await page.getByTestId('privacy-rooms-copy').textContent()) || '';
check('rooms copy states local loopback or server honestly', /rooms live on the room server/i.test(roomsCopy) || /rooms live only on this phone/i.test(roomsCopy), roomsCopy);
check('rooms copy mentions seat tokens / export-delete scope', /seat tokens|Export\/Delete everything|Export everything/i.test(roomsCopy), roomsCopy);

// Export includes ember.* keys only (and not unrelated.*).
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 6000 }),
  page.getByTestId('privacy-export').click(),
]);
check('export filename is ember-private-data.json', download.suggestedFilename() === 'ember-private-data.json', download.suggestedFilename());
let exported = null;
try { exported = JSON.parse(readFileSync(await download.path(), 'utf8')); } catch { /* checked below */ }
check('export payload has version 1 + data map', exported?.version === 1 && !!exported?.data && typeof exported.data === 'object');
// fix300 #44 / privacy-ops exportableData: the export carries exactly the import
// allowlist. Importable seeds (night, custom) round-trip; the journey sentinel is a
// transient test key and is excluded by design.
check('export includes the importable seeded ember keys', !!exported?.data?.['ember.night'] && !!exported?.data?.['ember.custom'], Object.keys(exported?.data || {}).slice(0, 8).join(','));
check('export excludes the non-importable journey sentinel (allowlist contract)', exported?.data && !('ember.privacy.sentinel' in exported.data));
check('export excludes unrelated localStorage keys', exported?.data && !('unrelated.sentinel' in exported.data));

// Delete all data: must arm first (two-step), then clear ember.* and keep unrelated key.
await page.getByTestId('privacy-delete').click();
await page.getByTestId('privacy-delete-confirm').waitFor({ state: 'visible', timeout: 3000 });
check('delete-all arms before deleting', await page.evaluate(() => localStorage.getItem('ember.privacy.sentinel') === 'keep-me'));
check('keep-it cancel is focused on arm', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'privacy-delete-cancel'));
await page.getByTestId('privacy-delete-confirm').click();
await page.waitForFunction(() => localStorage.getItem('ember.privacy.sentinel') === null, null, { timeout: 5000 });
const leftoverEmber = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ember.')));
// privacy-ops DATA_EPOCH_KEY: the opaque epoch marker deliberately SURVIVES delete-all
// (no personal data; other tabs need the bump to avoid resurrecting deleted keys). Every
// other ember.* key must be gone.
check('delete-all clears every ember.* key except the opaque data-epoch marker',
  leftoverEmber.length === 0 || leftoverEmber.every((k) => k === 'ember.data-epoch'), leftoverEmber.join(','));
check('delete-all preserves unrelated keys', await page.evaluate(() => localStorage.getItem('unrelated.sentinel') === 'do-not-touch'));
// Delete-all also clears the 18+ confirmation, so restoreData re-arms the age
// gate over the privacy screen (delete-resurrection fix): the gate, not the
// inventory, is what a user sees next. Re-confirming writes back exactly one
// key (ember.age.v1) and returns to this screen.
await page.getByTestId('age-gate').waitFor({ state: 'visible', timeout: 5000 });
check('delete-all re-arms the age gate', (await page.getByTestId('age-gate').count()) === 1);
await passAgeGate(page);
await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 10000 });
if (!(await page.getByTestId('privacy-diagnostics').evaluate((d) => d.open))) await page.getByTestId('privacy-diagnostics').locator('summary').click();
const afterText = (await page.getByTestId('privacy-inventory').textContent()) || '';
const afterKeys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ember.')));
// Re-confirming age re-writes ember.age.v1; the epoch marker persists by design.
check('inventory after delete-all holds the re-confirmed age key (+ epoch marker)',
  afterKeys.includes('ember.age.v1') && afterKeys.every((k) => k === 'ember.age.v1' || k === 'ember.data-epoch') && /ember\.age\.v1/.test(afterText),
  `${afterKeys.join(',')} :: ${afterText.slice(0, 180)}`);
check('zero page errors', errors.length === 0, errors.join(' | ').slice(0, 200));

await b.close();
console.log(fail ? `\nPRIVACY CENTER JOURNEY FAIL (${fail})` : '\nPRIVACY CENTER JOURNEY PASS');
process.exit(fail ? 1 : 0);
