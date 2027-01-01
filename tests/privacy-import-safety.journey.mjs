/**
 * Privacy import-safety journey — an import is staged, not executed: nothing hits
 * localStorage until the user confirms after seeing a diff summary. Rejected files
 * (not JSON, wrong version, foreign keys) change nothing; a failing write rolls
 * every existing ember.* key back to its exact pre-import value, and a failing
 * write that landed a newly added key removes that key on rollback.
 * Run: BASE=http://127.0.0.1:4173 node tests/privacy-import-safety.journey.mjs
 */
import { chromium } from 'playwright';
import { mkdtempSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok ? ' — ' + String(detail).slice(0, 180) : ''}`);
};
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const dir = mkdtempSync(path.join(os.tmpdir(), 'import-safety-'));
const fileFor = (name, obj) => { const p = path.join(dir, name); writeFileSync(p, JSON.stringify(obj, null, 2)); return p; };

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(page);
await page.waitForFunction(() => !!document.querySelector('[data-testid="privacy-open"]'), null, { timeout: 15000 });

// Seed: an updatable key, an unrelated key that must survive, nothing else.
await page.evaluate(() => {
  window.__nativeSetItem = Storage.prototype.setItem;
  localStorage.setItem('ember.muted', '1');
  localStorage.setItem('ember.night', JSON.stringify({ cardId: 'old-night' }));
  localStorage.setItem('unrelated.sentinel', 'do-not-touch');
});

await (await dockOpen(page, 'privacy-open')).click();
await page.getByTestId('privacy-screen').waitFor({ state: 'visible', timeout: 10000 });

const importFile = (f) => page.getByTestId('privacy-import').setInputFiles(f);
const staged = page.getByTestId('privacy-import-diff');
const msg = async () => (await page.getByTestId('privacy-message').count()) ? ((await page.getByTestId('privacy-message').textContent()) || '') : '';
// importAll() awaits file.text() before it sets the message, so the message
// lands a few ticks after setInputFiles resolves. Poll for it instead of
// reading once and racing the FileReader.
const waitMsg = async (re, timeout = 5000) => {
  const t0 = Date.now();
  let t = '';
  while (Date.now() - t0 < timeout) {
    t = await msg();
    if (re.test(t)) return t;
    await page.waitForTimeout(50);
  }
  return t;
};

// 1. Rejected files never stage a confirm and never write.
await importFile(fileFor('bad-version.json', { version: 2, data: { 'ember.muted': '0' } }));
const wrongVersionMsg = await waitMsg(/could not be imported/);
check('wrong-version file is rejected without a confirm', (await staged.count()) === 0);
check('rejection says nothing was changed', /could not be imported/.test(wrongVersionMsg), wrongVersionMsg);
check('rejection left storage untouched', await page.evaluate(() => localStorage.getItem('ember.muted') === '1'));

await importFile(fileFor('foreign-key.json', { version: 1, data: { 'evil.key': 'x' } }));
const foreignKeyMsg = await waitMsg(/not importable: evil\.key/);
check('foreign-key file is rejected without a confirm', (await staged.count()) === 0);
check('rejection names the offending key problem', /not importable: evil\.key/.test(foreignKeyMsg), foreignKeyMsg);

// 2. A valid file stages a diff summary and writes NOTHING until confirmed.
const good = fileFor('good.json', {
  version: 1,
  data: { 'ember.muted': '0', 'ember.night': JSON.stringify({ cardId: 'imported-night' }), 'ember.secure': '1' },
});
await importFile(good);
await staged.waitFor({ state: 'visible', timeout: 3000 });
const diffText = (await staged.textContent()) || '';
check('diff summary counts new + updated', /1 new/.test(diffText) && /2 updated/.test(diffText), diffText.slice(0, 200));
check('diff names the keys it will touch', /ember\.secure/.test(diffText) && /ember\.muted/.test(diffText), diffText.slice(0, 200));
check('diff promises the rollback safety net', /backup/i.test(diffText) && /rolls? back/i.test(diffText), diffText.slice(0, 200));
check('cancel is the focused safe choice when armed', await page.evaluate(() => document.activeElement?.getAttribute('data-testid') === 'privacy-import-cancel'));
check('nothing was written before the confirm', await page.evaluate(() =>
  localStorage.getItem('ember.muted') === '1'
  && localStorage.getItem('ember.night')?.includes('old-night')
  && localStorage.getItem('ember.secure') === null));

// 3. Cancel leaves storage exactly as found.
await page.getByTestId('privacy-import-cancel').click();
check('cancel closes the confirm', (await staged.count()) === 0);
const cancelMsg = await waitMsg(/cancelled/i);
check('cancel says nothing was changed', /cancelled/i.test(cancelMsg), cancelMsg);
check('cancel left storage exactly as found', await page.evaluate(() => localStorage.getItem('ember.muted') === '1' && localStorage.getItem('ember.secure') === null));

// 4. Confirm performs the import and reports success.
await importFile(good);
await staged.waitFor({ state: 'visible', timeout: 3000 });
await page.getByTestId('privacy-import-confirm').click();
await page.waitForFunction(() => localStorage.getItem('ember.muted') === '0', null, { timeout: 5000 });
check('confirmed import writes new + updated keys', await page.evaluate(() =>
  localStorage.getItem('ember.muted') === '0'
  && JSON.parse(localStorage.getItem('ember.night') ?? 'null')?.cardId === 'imported-night'
  && localStorage.getItem('ember.secure') === '1'));
check('unrelated keys survive an import', await page.evaluate(() => localStorage.getItem('unrelated.sentinel') === 'do-not-touch'));
const successMsg = await waitMsg(/Imported/);
check('success message shows, confirm block cleared', /Imported/.test(successMsg) && (await staged.count()) === 0, successMsg);

// 5. A failing write rolls back to the pre-import backup.
await importFile(fileFor('broken.json', { version: 1, data: { 'ember.muted': '1' } }));
await staged.waitFor({ state: 'visible', timeout: 3000 });
await page.evaluate(() => {
  // Simulate a storage failure: only the initial write fails; rollback writes succeed.
  const orig = Storage.prototype.setItem;
  let failNextMutedWrite = true;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'ember.muted' && String(v) === '1' && failNextMutedWrite) {
      failNextMutedWrite = false;
      throw new Error('quota exceeded');
    }
    return orig.call(this, k, v);
  };
});
await page.getByTestId('privacy-import-confirm').click();
const rollbackMsg = await waitMsg(/restored/);
check('failed write reports a rollback, not a success', /restored/.test(rollbackMsg) && !/Imported/.test(rollbackMsg), rollbackMsg);
check('rollback restored the exact pre-import value', await page.evaluate(() => localStorage.getItem('ember.muted') === '0'));
check('rollback preserved every other key', await page.evaluate(() =>
  localStorage.getItem('ember.secure') === '1' && localStorage.getItem('unrelated.sentinel') === 'do-not-touch'));
check('confirm block closed after the failure', (await staged.count()) === 0);
await page.evaluate(() => { Storage.prototype.setItem = window.__nativeSetItem; });

// 6. A failing write that involves a NEW key: the landed added key must not
//    survive the rollback, and the pre-existing restore still happens.
await importFile(fileFor('broken-added.json', {
  version: 1,
  // File order matters: ember.install-card-dismissed lands first, then the ember.muted write
  // blows up — so rollback has a real added key to remove.
  data: { 'ember.install-card-dismissed': '1', 'ember.muted': '1' },
}));
await staged.waitFor({ state: 'visible', timeout: 3000 });
await page.evaluate(() => {
  const orig = Storage.prototype.setItem;
  let failNextMutedWrite = true;
  Storage.prototype.setItem = function (k, v) {
    if (k === 'ember.muted' && String(v) === '1' && failNextMutedWrite) {
      failNextMutedWrite = false;
      throw new Error('quota exceeded');
    }
    return orig.call(this, k, v);
  };
});
await page.getByTestId('privacy-import-confirm').click();
const addedRollbackMsg = await waitMsg(/restored/);
check('failed write with a new key reports a rollback, not a success', /restored/.test(addedRollbackMsg) && !/Imported/.test(addedRollbackMsg), addedRollbackMsg);
check('the landed added key is absent after rollback', await page.evaluate(() => localStorage.getItem('ember.install-card-dismissed') === null));
check('added-key rollback still restored the exact pre-import value', await page.evaluate(() => localStorage.getItem('ember.muted') === '0'));
check('added-key rollback preserved every other key', await page.evaluate(() =>
  localStorage.getItem('ember.secure') === '1' && localStorage.getItem('unrelated.sentinel') === 'do-not-touch'));
check('confirm block closed after the added-key failure', (await staged.count()) === 0);
await page.evaluate(() => { Storage.prototype.setItem = window.__nativeSetItem; });

check('zero page errors', errors.length === 0, errors.join(' | ').slice(0, 200));

await b.close();
console.log(fail ? `\nIMPORT SAFETY JOURNEY FAIL (${fail})` : '\nIMPORT SAFETY JOURNEY PASS');
process.exit(fail ? 1 : 0);
