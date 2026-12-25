/**
 * A room LINK has to work on the phone that has never seen the room.
 *
 * `?room=ABCD` used to say "that room is not on this phone any more" — on exactly the phone the link was meant for,
 * because the router only knew rooms this device had already stored. Found by opening such a link on a second real
 * phone; this is the same assertion in a browser, so it cannot regress.
 *
 * Two failures had to be fixed to make it pass, and both are asserted here:
 *   1. the router refused instead of joining;
 *   2. the join asked for seat 'a' first (held by the creator) and reported "that room is full".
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
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return page;
};

// A creates a Hot & Cold room through the UI, so the room and the identity both exist
const A = await boot();
await A.getByTestId('rooms-new').click();
await A.waitForTimeout(200);
await A.getByTestId('rooms-new-hot-cold').click();
await A.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
const code = (await A.getByTestId('hot-cold-room-code').textContent())?.trim() ?? '';
check('A opened a room through the hub', /^[A-Z2-9]{4}$/.test(code), code);

// B has NEVER seen this room. The link is all it gets.
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
const B = await ctxB.newPage();
await B.goto(`${BASE}/?nodemo&staticDev=1&room=${code}`, { waitUntil: 'domcontentloaded' });
// A room deep link is gated too: confirm 18+ before the room UI can mount.
await stepThroughSplash(B);
await B.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
check('THE LINK LANDS ON THE GAME, not on an error', (await B.getByTestId('hot-cold-room').count()) === 1);
check('and the phone that never joined is the HUNTER, not the hider',
  /hunting/i.test((await B.getByTestId('hot-cold-room-who').textContent()) ?? ''),
  (await B.getByTestId('hot-cold-room-who').textContent())?.trim());

const seats = await A.evaluate(async ({ store, code }) => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const token = id?.rooms?.find((r) => r.code === code)?.token;
  const j = await (await fetch(`${store}/room/${code}?seat=a&since=0`, { headers: token ? { 'x-room-token': token } : {} })).json();
  return Object.keys(j.seats ?? {});
}, { store: STORE, code });
check('the link consumed the FREE seat, not the creator\'s', seats.length === 2 && seats.includes('a') && seats.includes('b'), seats);

// and the store did not hand the newcomer the creator's seat
const held = await A.evaluate(async ({ store, code }) => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const token = id?.rooms?.find((r) => r.code === code)?.token;
  const j = await (await fetch(`${store}/room/${code}?seat=a&since=0`, { headers: token ? { 'x-room-token': token } : {} })).json();
  return { a: j.seats?.a?.slice(0, 6), b: j.seats?.b?.slice(0, 6) };
}, { store: STORE, code });
check('seat a stayed with the creator', held.a !== held.b && !!held.a && !!held.b, held);

// ---- a full room tells the stranger WHY, and names the one step that works today ----------------
{
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const C = await ctxC.newPage();
  await C.goto(`${BASE}/?nodemo&staticDev=1&room=${code}`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(C);
  await C.getByTestId('hub-room-error').waitFor({ timeout: 10000 }).catch(() => {});
  await C.waitForTimeout(300);
  const said = (await C.getByTestId('hub-room-error').textContent()) ?? '';
  check('a full room says it is full', /two other phones/.test(said), said.trim());
  check('and names the step that works (the link) rather than a dead end', /link/.test(said), said.trim());
  await ctxC.close();
}

await browser.close();
console.log(`\n${fail === 0 ? 'ROOM LINK JOIN PASS' : 'ROOM LINK JOIN FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
