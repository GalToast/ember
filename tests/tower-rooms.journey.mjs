/**
 * Tower Pull async — two phones, one room store (rooms mode).
 *
 * Phone A creates a 'tower-async' room from the picker, starts the tower and
 * pulls a block. Phone B joins by entering the four-letter code (the Join
 * button path — regression: cursor used to start at pull.head, skipping the
 * room's existing events), sees the same log, and pulls back. Store-assigned
 * seq + catchUp pulls are the wire; the UI only ever replays. Needs a
 * room-bound build (VITE_ROOMS_URL) + live store:
 *   VITE_ROOMS_URL=http://127.0.0.1:8891 node node_modules/vite/bin/vite.js build
 *   BASE=http://127.0.0.1:4173 node tests/tower-rooms.journey.mjs
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

const BASE = process.env.BASE || 'http://127.0.0.1:4173';
const browser = await chromium.launch({ args: ['--mute-audio', '--no-sandbox', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });

let pass = 0, fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++; else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

async function openPhone(label) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  // Constant HIGH client roll (2026-12-31): the rooms STORE stamps the authoritative
  // collapse roll (validate.ts store authority — it never takes the client's roll), so
  // this only keeps the optimistic local append from flashing a collapse while the
  // send/refresh round trip is in flight. The real outcome is handled by safePull().
  await page.addInitScript(() => {
    Math.random = () => 0.97;
  });
  await page.addInitScript((who) => {
    // Distinct QA identity per phone (a shared random source would otherwise
    // make both contexts generate the same room identity and B's join 409s).
    localStorage.setItem('ember.identity.v1', JSON.stringify({ id: 'qa-tower-' + who, name: who, rooms: [] }));
  }, label);
  page.on('pageerror', (e) => console.log('  pageerror:', e.message)); page.on('console', (m) => { if (m.type()==='error') console.log('  console:', m.text().slice(0,160)); });
  return { ctx, page };
}

async function bootToHub(page) {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
}

async function holdPull(page) {
  const btn = page.getByRole('button', { name: /Hold to pull|Let go to pull/ }).first();
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // Wait for the hold to engage before timing it: on a loaded runner pointerdown+pointerup can dispatch
  // back-to-back in one task (< the 250 ms minimum hold) and the release becomes a free abort.
  // Require engagement; on loaded CI a swallowed 4s abort produced state-divergence failures.
  await page.locator('.tower-async .tower-wrap.struggling').waitFor({ state: 'attached', timeout: 12000 });
  const turnBefore = await turnOf(page);
  await page.waitForTimeout(600); // KEPT ON PURPOSE: the hold-pull gesture - its DURATION is the interaction the app requires
  await page.mouse.up();
  // In rooms mode a successful pull flips the turn ('Waiting for'), so there is no
  // 'Hold to pull' button to return to. Accept either a reset button or a turn change.
  await page.waitForFunction(
    (before) => [...document.querySelectorAll('.tower-async button')].some((b) => /Hold to pull/i.test(b.textContent || ''))
      || (document.querySelector('.tower-async .turn-line')?.textContent || '').trim() !== before,
    turnBefore,
    { timeout: 20000 },
  );
}

const turnOf = async (page) => ((await page.locator('.tower-async .turn-line').textContent()) || '').trim();
// CI store latency varies: poll for turn text instead of fixed sleeps (the
// ef1b CI fail was catchUp lag, not a turn-logic regression - local passes).
async function waitTurn(page, substr) {
  await page.waitForFunction(
    (t) => document.querySelector('.tower-async .turn-line')?.textContent?.includes(t),
    substr,
    // Loaded CI shards can lag catchUp past 10s; poll up to 30s.
    { timeout: 30000 },
  );
}

// Pick the safest pullable block: the highest legal layer (lowest depth risk), low heat first.
async function selectForPull(page, faceCheckLabel) {
  const low = page.locator('.tower-async .block.legal.h-low');
  const pool = (await low.count()) > 0 ? low : page.locator('.tower-async .block.legal');
  await pool.last().click();
  await page.locator('.tower-async .face-text').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (faceCheckLabel) check(faceCheckLabel, ((await page.locator('.tower-async .face-text').textContent()) || '').trim().length > 20);
}

// The ROOM STORE stamps the collapse roll (validate.ts store authority — Math.random on the
// store process, never the phone's), so no client-side PRNG can pin the outcome (this was the
// #479 flake: the old seeded PRNG only pinned the phone roll and ~15% of pulls collapsed).
// A collapse is a legal outcome here: press "Back to the tower" (restacks every block) and
// pull again — the turn stays with the puller after a collapse (pull() does not flip turn).
async function safePull(page) {
  for (let attempt = 0; attempt < 4; attempt++) {
    await holdPull(page);
    await page.waitForTimeout(600); // KEPT ON PURPOSE: let the room send + refresh (store-stamped outcome) land
    const fell = (await page.locator('.tower-async .fall-pile').count()) > 0 || /It fell/.test(await turnOf(page));
    if (!fell) return true;
    await page.getByRole('button', { name: /Back to the tower/ }).click();
    await page.waitForFunction(() => {
      const t = document.querySelector('.tower-async .turn-line')?.textContent || '';
      return !/It fell/.test(t) && !document.querySelector('.tower-async .fall-pile');
    }, null, { timeout: 20000 });
    await selectForPull(page);
  }
  return false;
}

// ---- phone A: create tower-async room, start tower, pull -------------------
const A = await openPhone('A');
await bootToHub(A.page);
await A.page.getByTestId('rooms-new').click();
await A.page.getByTestId('rooms-new-tower-async').waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
await A.page.getByTestId('rooms-new-tower-async').click();
await A.page.locator('.tower-async').waitFor({ state: 'visible', timeout: 20000 });
check('creator seat A lands in async tower', ((await turnOf(A.page)).includes('No tower yet')));

// leave to read the code from the hub list (the readable-aloud path)
await A.page.getByRole('button', { name: /^Close$/ }).click();
await A.page.locator('[data-testid^="room-open-"] .code').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
const codeText = ((await A.page.locator('[data-testid^="room-open-"] .code').first().textContent()) || '').trim();
check('room code readable from hub list', /^[A-Z2-9]{4}$/.test(codeText), codeText);
const code = codeText;

// reopen, start, pull
await A.page.locator(`[data-testid="room-open-${code}"]`).click();
await A.page.locator('.tower-async').waitFor({ state: 'visible', timeout: 20000 });
await A.page.getByRole('button', { name: /Start the tower/ }).click();
await A.page.locator('.tower-async .block.legal').first().waitFor({ state: 'visible', timeout: 25000 }).catch(() => {});
check('A: init sent, your move', (await turnOf(A.page)).includes('Your move'), await turnOf(A.page));
await selectForPull(A.page, 'A: face panel shows prompt');
await safePull(A.page);
await waitTurn(A.page, 'Waiting for').catch(() => {});
const aAfter = await turnOf(A.page);
check('A: pull sent, now waiting on B', aAfter.includes('Waiting for'), aAfter);

// ---- phone B: Join-by-code path (the Rooms Join button), sees A's log, pulls back ----
// This is the path a partner uses on a phone that does not have the deep link: enter the
// four-letter code and tap Join. It must replay the room's existing history (cursor 0),
// not start at the current head and show an empty tower.
const B = await openPhone('B');
await B.page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(B.page);
await (await dockOpen(B.page, 'games-open')).click().catch(() => {});
await B.page.getByTestId('games-hub').waitFor({ timeout: 20000 });
await B.page.getByTestId('rooms-code').fill(code);
await B.page.getByTestId('rooms-join').click();
await B.page.locator('.tower-async').waitFor({ state: 'visible', timeout: 60000 }).catch(() => {});
check('B: landed in the tower', (await B.page.locator('.tower-async').count()) > 0);
check('B: joins and sees the tower (54 blocks)', (await B.page.locator('.tower-async .block').count()) === 54);
await waitTurn(B.page, 'Your move').catch(() => {});
const bTurn = await turnOf(B.page);
check('B: replay shows A already pulled — your move', bTurn.includes('Your move'), bTurn);
await selectForPull(B.page);
await safePull(B.page);
await waitTurn(B.page, 'Waiting for').catch(() => {});
const bAfter = await turnOf(B.page);
check('B: pull sent back, waiting on A', bAfter.includes('Waiting for'), bAfter);

// ---- phone A reopens: B's move arrived --------------------------------------
await A.page.getByRole('button', { name: /Refresh log/ }).click();
await waitTurn(A.page, 'Your move').catch(() => {});
const aAgain = await turnOf(A.page);
check('A: sees B move — your move again', aAgain.includes('Your move'), aAgain);

// cleanup: leave the room (best effort; store is a dev/QA instance)
await A.page.getByRole('button', { name: /^Close$/ }).click().catch(() => {});
await A.page.locator('[data-testid^="room-leave-"]').first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
await A.page.locator(`[data-testid^="room-leave-"]`).first().click().catch(() => {});
await A.page.locator(`[data-testid^="room-leave-confirm-"]`).first().click().catch(() => {});

await browser.close();
console.log(fail ? `\nTOWER ROOMS JOURNEY FAIL (${fail})` : '\nTOWER ROOMS JOURNEY PASS');
process.exit(fail ? 1 : 0);
