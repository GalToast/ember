/**
 * Blind Draw reconnect / expiry UX — the friendly ended-room path + the return-to-life resync.
 *
 * Two isolated browser contexts (two devices, separate identities) play against a REAL room store and a
 * build made with VITE_ROOMS_URL pointing at it (`npm run build` with VITE_ROOMS_URL set).
 *
 *  1. A creates a Blind Draw room through the hub; B joins with the four letters.
 *  2. A draws a shape (round 0 is the drawer's). B is taken offline. The retry on focus must NOT claim "up to date" —
 *     the honest line says the store is unreachable and the last known state stays on screen.
 *  3. B comes back online; the focus refresh catches B up to A's move — and says so with a resync cue.
 *  4. The room is deleted on the store (a real DELETE). B — still in the room — resyncs on focus:
 *     the ended-room panel replaces the stale board, and the stale local entry can be removed honestly.
 *  5. A never-joined link/join to a dead or unknown code shows the friendly line, not a raw 404.
 *
 * The expected network-layer console errors while offline are filtered (browser noise, not app bugs);
 * anything else is a real failure. Requires the store on ROOMS_URL and a preview serving the env build.
 */
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { chromium } from 'playwright';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const ROOMS_URL = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';
// Precondition guard: this journey needs a REAL room store AND a build made with
// VITE_ROOMS_URL pointing at it. Without an explicit ROOMS_URL the runner is serving a
// plain preview (the bundle still contains the VITE_ROOMS_URL placeholder), so creating a
// room can never connect and the suite would hang for 20 s and report a false FAIL.
// Exit 3 is the runner's documented SKIP code (see the adult-art/card-art suites).
if (!process.env.ROOMS_URL) {
  console.log('SKIP blind-draw-reconnect - needs a real room store: set ROOMS_URL and build with VITE_ROOMS_URL (see header)');
  process.exit(3);
}
let pass = 0, fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });

const mkPage = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page); // splash-first boot
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return { ctx, page };
};

const A = await mkPage();
const B = await mkPage();
const errors = [];
for (const [n, p] of [['A', A.page], ['B', B.page]]) {
  p.on('pageerror', (e) => errors.push(`${n}: ${e}`));
  p.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // browser network-layer noise (the offline phase, deliberate 404s) — not an app error
    if (/Failed to load resource/i.test(t)) return;
    if (/net::ERR/i.test(t)) return;
    errors.push(`${n}: ${t}`);
  });
}
check('both phones reach the hub', (await A.page.getByTestId('games-hub').count()) === 1 && (await B.page.getByTestId('games-hub').count()) === 1);

// ---- A creates a Blind Draw room through the hub ───────────────────────────────────────────
await A.page.getByTestId('rooms-new').click();
await A.page.getByTestId('rooms-new-blind-draw').click();
await A.page.getByTestId('blind-draw-room').waitFor({ timeout: 20000 });
const code = ((await A.page.getByTestId('blind-draw-room-code').textContent()) || '').trim();
check('phone A opens a Blind Draw room', /^[A-Z2-9]{4}$/.test(code), code);

// ---- B joins with the four letters through the hub ──────────────────────────────────────────
await B.page.getByTestId('rooms-code').fill(code);
await B.page.getByTestId('rooms-join').click();
await B.page.getByTestId('blind-draw-room').waitFor({ timeout: 20000 });
check('phone B opens the same room', (await B.page.getByTestId('blind-draw-room').count()) === 1 && ((await B.page.getByTestId('blind-draw-room-code').textContent()) || '').trim() === code, await B.page.getByTestId('blind-draw-room-code').textContent());

// ---- A plays a move while B is effectively away: draw a shape and commit it ─────────────────
const draw = async (page, fx, fy) => {
  const box = await page.getByTestId('blind-draw-room-canvas').boundingBox();
  // Wave amplitude scales with the canvas: the straight diagonal this helper used
  // to draw fails the bend guard (MIN_STROKE_DEVIATION 0.045) added in fix300 #24,
  // so "That is my shape" stays disabled.
  const amp = box.height * 0.12;
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(box.x + box.width * (fx + i * 0.05), box.y + box.height * fy + Math.sin(i / 2) * amp);
  }
  await page.mouse.up();
  await page.waitForTimeout(150); // KEPT ON PURPOSE: pointer-gesture settle (stroke registration is not observable)
};
await draw(A.page, 0.15, 0.4);
await A.page.getByTestId('blind-draw-room-done').click();
await A.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room"]');
  return el && el.getAttribute('data-phase') === 'waiting';
}, null, { timeout: 20000 });
check('phone A draws a shape and the round advances past the draw phase', true);

// ---- B goes offline: a retry on focus must not claim success ───────────────────────────────
await B.ctx.setOffline(true);
await B.page.evaluate(() => window.dispatchEvent(new Event('focus')));
await B.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room-resync"]');
  return el && /couldn’t reach the room store/.test(el.textContent || '');
}, null, { timeout: 10000 });
check('an offline phone does not claim it is synced', true);
check('and it does not turn into an error page (room still shows)', (await B.page.getByTestId('blind-draw-room').count()) === 1);

// ---- B comes back online: the room catches up, with a cue ──────────────────────────────────
await B.ctx.setOffline(false);
await B.page.evaluate(() => window.dispatchEvent(new Event('focus')));
// the resync cue appears AFTER the whole refresh completes, so it is the honest ordering
await B.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room-resync"]');
  return el && /up to date/.test(el.textContent || '');
}, null, { timeout: 10000 });
// ... and B's view actually absorbed A's move: the presence line now carries the partner's move
await B.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room-presence"]');
  return el && /partner last active/i.test(el.textContent || '');
}, null, { timeout: 10000 });
// ... and B was left holding the copier's seat: A's drawn shape reached B's copy stage
await B.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room"]');
  return el && el.getAttribute('data-phase') === 'copy';
}, null, { timeout: 10000 });
check('phone B catches up after the reconnect — the partner’s move is known', true);
check('phone B shows a resync cue', true);

// ---- the room is deleted on the store: B — still in the room — sees the ended panel ──────────
const identity = await A.page.evaluate(() => JSON.parse(localStorage.getItem('ember.identity.v1') || 'null'));
const seatToken = identity?.rooms?.find((r) => r.code === code)?.token;
const deletedStatus = await fetch(`${ROOMS_URL}/room/${code}?seat=a`, {
  method: 'DELETE',
  headers: { 'x-room-token': seatToken },
}).then((r) => r.status);
check('phone A deletes the room on the store', deletedStatus === 200, deletedStatus);

await B.page.evaluate(() => window.dispatchEvent(new Event('focus')));
await B.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="blind-draw-room-gone"]');
  return el && /This room ended/i.test(el.textContent || '');
}, null, { timeout: 10000 });
check('phone B sees the ended-room panel instead of a stale board', true);
check('the stale board is gone, not just obscured', (await B.page.getByTestId('blind-draw-room-canvas').count()) === 0);

// ---- leaving the room: the list shows the ended room honestly, with a remove action ────────
await B.page.getByTestId('blind-draw-room-gone-back').click();
await B.page.waitForFunction(() => !document.querySelector('[data-testid="blind-draw-room"]'), null, { timeout: 10000 });
await B.page.waitForFunction(({ code }) => {
  const el = document.querySelector('[data-testid="room-gone-' + code + '"]');
  return el && /this room ended/i.test(el.textContent || '');
}, { code }, { timeout: 10000 });
check('phone B’s list shows the ended room honestly, not a stale line', true);
check('with a remove action', (await B.page.getByTestId(`room-remove-${code}`).count()) === 1);

await B.page.getByTestId(`room-remove-${code}`).click();
await B.page.waitForFunction(({ code }) => !document.querySelector('[data-testid="room-gone-' + code + '"]'), { code }, { timeout: 10000 });
check('the stale local entry can be removed honestly', true);

// ---- a never-joined link / join to a dead or unknown code: friendly copy, no raw 404 ────────
const C = await mkPage();
await C.page.goto(`${BASE}/?nodemo&staticDev=1&room=ZZZZ`, { waitUntil: 'domcontentloaded' });
await stepThroughSplash(C.page);
// the deep link opens a join attempt; the store says 404 -> friendly copy in the hub, never a raw error
await C.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="hub-room-error"]');
  return el && /This room ended/i.test(el.textContent || '');
}, null, { timeout: 20000 });
check('a link to a dead/unknown room says "This room ended…", not a raw 404', true);
const linkSaid = ((await C.page.getByTestId('hub-room-error').textContent()) || '').trim();
check('and does not echo a raw error code', !/HTTP\s?404|no such room/i.test(linkSaid), linkSaid);
check('the hub is still there underneath — the new-room flow is reachable', (await C.page.getByTestId('rooms-new').count()) === 1 && (await C.page.getByTestId('games-hub').count()) === 1);

// the same copy through the hub join flow
await C.page.getByTestId('rooms-code').fill('ZZZZ');
await C.page.getByTestId('rooms-join').click();
await C.page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="rooms-error"]');
  return el && /This room ended/i.test(el.textContent || '');
}, null, { timeout: 10000 });
check('the hub join path says the same friendly thing', true);
const joinSaid = ((await C.page.getByTestId('rooms-error').textContent()) || '').trim();
check('and does not echo a raw error code', !/HTTP\s?404|no such room/i.test(joinSaid), joinSaid);
check('and offers an action back to a new room', (await C.page.getByTestId('rooms-error-new-room').count()) === 1);

// ---- no errors surfaced anywhere ───────────────────────────────────────────────────────────
check('no errors surfaced in any phone', errors.length === 0, errors.slice(0, 3));

await browser.close();
console.log(`\n${fail === 0 ? 'BLIND DRAW RECONNECT JOURNEY PASS' : 'BLIND DRAW RECONNECT JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
