/**
 * Tower Pull async journey — play-by-notification surface over the move log.
 * Start (seat A init) → select block (face panel) → hold-pull commits an event
 * → log persists (localStorage blob) → demo-seat B can act → refresh re-reads.
 * Run: BASE=http://127.0.0.1:5221 node tests/tower-async.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE || 'http://127.0.0.1:5221';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
// Loaded CI root cause (#479): startTower() uses Date.now() and endHold() uses
// Math.random() for seed/roll/tremble, so a 600ms hold randomly collapsed on
// some shards. Pin a deterministic PRNG in the test context only — no app hook.
await page.addInitScript(() => {
  let a = 0x9e3779b9 >>> 0;
  Math.random = () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};
const turnText = async () => ((await page.locator('.tower-async .turn-line').textContent()) || '').trim();
// CI store/CPU latency varies: poll for turn text instead of fixed sleeps
// (ef1b CI red 49744274555 was this race, not a turn-logic regression).
async function waitTurn(substr) {
  await page.waitForFunction(
    (t) => document.querySelector('.tower-async .turn-line')?.textContent?.includes(t),
    substr,
    // Loaded CI shards (553-684s runs) can lag catchUp past 10s; poll up to 30s
    // without adding any fixed sleep to fast runs.
    { timeout: 30000 },
  );
}
const readLog = () =>
  page.evaluate(() => {
    const raw = localStorage.getItem('ember.towerasync.local');
    return raw ? JSON.parse(raw) : null;
  });
async function holdPull() {
  const btn = page.getByRole('button', { name: /Hold to pull|Let go to pull/ }).first();
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Wait for the hold to engage before timing it: on a loaded runner pointerdown+pointerup can dispatch
  // back-to-back in one task (< the 250 ms minimum hold) and the release becomes a free abort.
  // Require the hold to engage before timing the 600ms gesture; swallowing this
  // timeout let a loaded-run abort fall through into a bogus 'turn passes' failure.
  await page.locator('.tower-async .tower-wrap.struggling').waitFor({ state: 'attached', timeout: 12000 });
  await page.waitForTimeout(600); // KEPT ON PURPOSE: the hold duration IS the pull gesture input
  await page.mouse.up();
  await page.waitForFunction((n) => (JSON.parse(localStorage.getItem('ember.towerasync.local') || '{}').moves || []).length > n, 1, { timeout: 20000 });
}

// ---- boot to async veil -----------------------------------------------------
await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
await page.getByTestId('games-tower').click();
await page.getByTestId('tower-chooser-veil').waitFor({ state: 'visible', timeout: 3000 });
await page.getByTestId('tower-mode-async').click();
await page.getByTestId('tower-async-veil').waitFor({ state: 'visible', timeout: 5000 });
check('async veil opens empty', (await turnText()).includes('No tower yet'));

// ---- seat A starts the tower --------------------------------------------------
await page.getByRole('button', { name: /Start the tower/ }).click();
  await page.waitForFunction(() => document.querySelectorAll('.tower-async .block').length === 54, null, { timeout: 25000 }).catch(() => {});
check('after init: your move (seat A)', (await turnText()).includes('Your move'));
let blob = await readLog();
check('log persisted: init seq 0', blob?.moves?.length === 1 && blob.moves[0].seq === 0 && blob.moves[0].ev.type === 'init', JSON.stringify(blob?.moves?.length));
const totalBlocks = await page.locator('.tower-async .block').count();
check('async tower renders 54 blocks', totalBlocks === 54, totalBlocks);

// ---- select + face panel -------------------------------------------------------
await page.locator('.tower-async .block.legal').first().click();
  await page.waitForFunction(() => ((document.querySelector('.tower-async .face-text')?.textContent || '').trim().length > 20), null, { timeout: 12000 }).catch(() => {});
const faceText = await page.locator('.tower-async .face-text').textContent();
check('face panel shows prompt on select', !!faceText && faceText.trim().length > 20, faceText?.slice(0, 40));
await page.screenshot({ path: 'C:/tmp/tower-async-journey.png', fullPage: true });

// ---- hold-pull commits event with tremble --------------------------------------
await holdPull();
await waitTurn('Waiting for').catch(() => {});
blob = await readLog();
const pullEv = blob?.moves?.[1]?.ev;
check('pull event appended (seq 1, roll+tremble)', blob?.moves?.length === 2 && pullEv?.type === 'pull' && typeof pullEv.roll === 'number' && typeof pullEv.tremble === 'number', JSON.stringify(pullEv));
check('turn passes to partner (waiting)', (await turnText()).includes('Waiting for'));

// ---- demo seat B acts: steady appends, token spends ------------------------------
await page.getByRole('button', { name: /^B$/ }).click();
await waitTurn('Your move').catch(() => {});
check('seat switch: your move (B)', (await turnText()).includes('Your move'));
const steadyLabel = async () => ((await page.getByRole('button', { name: /Steady \(/ }).textContent()) || '').trim();
const steadyBefore = await steadyLabel();
await page.getByRole('button', { name: /Steady \(/ }).click();
  await page.waitForFunction((prev) => { const b = [...document.querySelectorAll('button')].find((x) => /Steady \(/.test(x.textContent || '')); return !!b && (b.textContent || '').trim() !== prev; }, steadyBefore, { timeout: 20000 }).catch(() => {});
blob = await readLog();
check('B steady appended (seq 2, by b)', blob?.moves?.length === 3 && blob.moves[2].ev.type === 'steady' && blob.moves[2].ev.by === 'b' && blob.moves[2].by === 'b', JSON.stringify(blob?.moves?.[2]));
check('steady token spent (label decrements)', (await steadyLabel()) !== steadyBefore, `${steadyBefore} -> ${await steadyLabel()}`);

// ---- refresh re-reads persisted log ---------------------------------------------
await page.getByRole('button', { name: /Refresh log/ }).click();
  await page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => /Refresh log/.test(x.textContent || '')); return !!b && !b.disabled; }, null, { timeout: 20000 }).catch(() => {});
blob = await readLog();
check('log intact after refresh', blob?.moves?.length === 3);

// ---- counters: the async surface must feed the same aggregate counters as solo ----
const counters = await page.evaluate(() => JSON.parse(localStorage.getItem('ember.counters') || '{}'));
check('tower pull counted in async', (counters.towerPulls || 0) >= 1, counters.towerPulls);
check('no collapse counted on a clean run', (counters.towerCollapses || 0) === 0, counters.towerCollapses);

// ---- global sanity ---------------------------------------------------------------
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
check('no horizontal overflow', overflow <= 0, overflow);
check('zero page errors', errors.length === 0, errors[0] || '');

await browser.close();
console.log(fail ? `\nTOWER ASYNC JOURNEY FAIL (${fail})` : '\nTOWER ASYNC JOURNEY PASS');
process.exit(fail ? 1 : 0);
