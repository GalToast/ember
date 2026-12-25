/**
 * Double-submit pin (support #6): rapid double-clicks on Create and Join must
 * produce exactly ONE room / ONE seat consumption.
 *
 * The client guards are synchronous (`working` set before the first await in
 * both create() and join(), Rooms.svelte) — this journey fires real double
 * clicks at the UI and asserts the outcome on persisted identity + server
 * seats, so a future refactor that moves the guard after an await fails here.
 *
 * Needs: preview server at BASE (env-baked VITE_ROOMS_URL) + room store at
 * ROOMS_URL. Pattern follows room-link-join.journey.mjs.
 * PORT DISCIPLINE: use an isolation preview port (scripts/ports.mjs) — :4173
 * may be owned by another lane's preview serving a build WITHOUT the baked
 * rooms URL (loopback transport, silently). Verify the served chunk name
 * matches your build before trusting a run.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const STORE = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });

const boot = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page);
  // Slow first mount (swiftshader) can outrun the helper's 1.5s splash probe:
  // if games-open is not there yet, click the splash CTA directly.
  const open = (await dockOpen(page, 'games-open'));
  const ready = await open.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false);
  if (!ready) {
    await page.getByTestId('begin').first().click({ timeout: 10000 });
  }
  await open.click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return page;
};

const identityRooms = (page) => page.evaluate(() => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  return id?.rooms ?? [];
});

// --- CREATE double-submit: two rapid clicks on the game-pick must open ONE room.
const A = await boot();
const before = (await identityRooms(A)).length;
await A.getByTestId('rooms-new').click();
await A.waitForTimeout(200);
const pick = A.getByTestId('rooms-new-hot-cold');
await pick.click(); // first click starts create (working=true, button disables / UI swaps)
await pick.click({ force: true }).catch(() => { /* element may be gone/disabled — that IS the guard */ });
await A.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
await A.waitForTimeout(800);
const afterCreate = await identityRooms(A);
const code = (await A.getByTestId('hot-cold-room-code').textContent())?.trim() ?? '';
check('A opened a room', /^[A-Z2-9]{4}$/.test(code), code);
check('double-click create persisted exactly ONE new room', afterCreate.length === before + 1, { before, after: afterCreate.length });

// --- JOIN double-submit: B fills the code and double-clicks Join.
const B = await boot();
const bBefore = (await identityRooms(B)).length;
await B.getByTestId('rooms-code').fill(code);
const joinBtn = B.getByTestId('rooms-join');
await joinBtn.click();
await joinBtn.click({ force: true }).catch(() => { /* disabled after first click */ });
await B.waitForTimeout(2500);
const bAfter = await identityRooms(B);
check('double-click join persisted exactly ONE room on B', bAfter.length === bBefore + 1, { before: bBefore, after: bAfter.length });

// Server-side: exactly seats a+b, and B's stored token reads the room.
const probe = await A.evaluate(async ({ store, code }) => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const token = id?.rooms?.find((r) => r.code === code)?.token;
  const r = await fetch(`${store}/room/${code}?seat=a&since=0`, { headers: token ? { 'x-room-token': token } : {} });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, seats: Object.keys(j.seats ?? {}).sort() };
}, { store: STORE, code });
check('server holds exactly seats a+b (no double-consume)', probe.status === 200 && probe.seats.join(',') === 'a,b', probe);

const bTokenOk = await B.evaluate(async ({ store, code }) => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const mine = id?.rooms?.find((r) => r.code === code);
  if (!mine?.token) return { has: false };
  const r = await fetch(`${store}/room/${code}?seat=${mine.seat}&since=0`, { headers: { 'x-room-token': mine.token } });
  return { has: true, status: r.status, seat: mine.seat };
}, { store: STORE, code });
check('B stored token reads back its seat', bTokenOk.has && bTokenOk.status === 200, bTokenOk);

await browser.close();
console.log(`rooms-double-submit: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
