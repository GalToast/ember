/**
 * Recovery surface journey (#21) — an uncaught error must never blank mid-night.
 * Boots the built app, dispatches an uncaught window error, asserts the styled recovery
 * screen + action semantics (export downloads Ember localStorage snapshot; reload restores
 * the app; clear-current-night removes ember.night and restarts while keeping other data).
 * Run: BASE=http://127.0.0.1:4173 node tests/recovery.journey.mjs
 */
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { stepThroughSplash } from './lib/splash.mjs';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const b = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
const page = await ctx.newPage();

let pass = 0;
let fail = 0;
const check = (name, ok, detail = '') => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ' — ' + String(detail).slice(0, 180) : ''}`);
};

const errors = [];
page.on('pageerror', (e) => { if (!/journey recovery boom/.test(String(e))) errors.push(String(e)); });

async function boot() {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page);
  await page.waitForFunction(() => (document.querySelector('#app')?.children.length ?? 0) > 0, null, { timeout: 10000 });
}

async function triggerError() {
  await page.evaluate(() => {
    window.dispatchEvent(new ErrorEvent('error', { message: 'journey recovery boom', error: new Error('journey recovery boom') }));
  });
}

await boot();
check('app booted before error', (await page.getByTestId('recovery-screen').count()) === 0);
await page.evaluate(() => {
  localStorage.setItem('ember.night', JSON.stringify({ cardId: 'spark-001', sentinel: 'recovery-test' }));
  localStorage.setItem('ember.recovery.sentinel', 'keep-me');
  localStorage.setItem('ember.seeds', '[]');
});

await triggerError();
await page.getByTestId('recovery-screen').waitFor({ state: 'visible', timeout: 5000 });
check('recovery screen appears on uncaught error', await page.getByTestId('recovery-screen').isVisible());
check('recovery heading explains the situation', /something broke mid-night/i.test((await page.getByTestId('recovery-screen').textContent()) || ''));
check('error detail is shown', /journey recovery boom/.test((await page.getByTestId('recovery-detail').textContent()) || ''));
check('all three actions are present', (await page.getByTestId('recovery-reload').count()) === 1 && (await page.getByTestId('recovery-export').count()) === 1 && (await page.getByTestId('recovery-clear-night').count()) === 1);
check('action targets are >=44px tall', await page.evaluate(() => [...document.querySelectorAll('[data-testid^="recovery-"]')].filter((el) => el.tagName === 'BUTTON').every((el) => el.getBoundingClientRect().height >= 44)));

// Export: downloads a JSON snapshot of ember.* localStorage keys only.
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 6000 }),
  page.getByTestId('recovery-export').click(),
]);
check('export filename is ember-recovery-data.json', download.suggestedFilename() === 'ember-recovery-data.json', download.suggestedFilename());
const dlPath = await download.path();
let exported = null;
try { exported = JSON.parse(readFileSync(dlPath, 'utf8')); } catch { /* checked below */ }
check('export is valid JSON with local data', !!exported && exported.app === 'ember' && !!exported.localStorage);
// fix300 #44: the recovery export carries only keys Privacy import accepts (so the file
// re-imports); allowlisted keys ride along, the non-allowlisted sentinel is dropped.
check('export includes ember.night + importable keys', /recovery-test/.test(exported?.localStorage?.['ember.night'] || '') && exported?.localStorage?.['ember.seeds'] === '[]');
check('export drops non-importable sentinel', !!exported?.localStorage && !('ember.recovery.sentinel' in exported.localStorage));
check('export status is announced', /saved ember-recovery-data\.json/i.test((await page.getByTestId('recovery-status').textContent().catch(() => '')) || ''));

// Reload: page reloads and the app mounts clean (recovery is in-memory only).
await page.getByTestId('recovery-reload').click();
await page.waitForFunction(() => !document.querySelector('[data-testid="recovery-screen"]') && (document.querySelector('#app')?.children.length ?? 0) > 0, null, { timeout: 10000 });
check('reload clears recovery and mounts app', (await page.getByTestId('recovery-screen').count()) === 0);
check('reload preserves saved data', await page.evaluate(() => localStorage.getItem('ember.recovery.sentinel') === 'keep-me' && !!localStorage.getItem('ember.night')));
await stepThroughSplash(page);

// Clear current night: removes ember.night (and current card) then reloads; other data kept.
await triggerError();
await page.getByTestId('recovery-screen').waitFor({ state: 'visible', timeout: 5000 });
await page.getByTestId('recovery-clear-night').click();
await page.waitForFunction(() => localStorage.getItem('ember.night') === null && !document.querySelector('[data-testid="recovery-screen"]') && (document.querySelector('#app')?.children.length ?? 0) > 0, null, { timeout: 10000 });
check('clear current night removes ember.night', await page.evaluate(() => localStorage.getItem('ember.night') === null));
check('clear current night keeps unrelated saved data', await page.evaluate(() => localStorage.getItem('ember.recovery.sentinel') === 'keep-me'));
check('recovery screen gone after clear + reload', (await page.getByTestId('recovery-screen').count()) === 0);
check('zero unexpected page errors', errors.length === 0, errors.join(' | ').slice(0, 200));

await b.close();
console.log(fail ? `\nRECOVERY JOURNEY FAIL (${fail})` : '\nRECOVERY JOURNEY PASS');
process.exit(fail ? 1 : 0);
