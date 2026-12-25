/**
 * Hot & Cold across TWO browsers and a real store.
 *
 * The assertion the whole design exists for: the seeker's phone never receives the spot. Temperature is a function
 * of a secret, so either the app holds it (one device) or the other player does (two) — this proves the second
 * arrangement, over the wire, with two isolated browser contexts.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';
// The store port is a run-time choice (rooms-qa spawns it on ROOM_PORT); the app learns it
// from the build, this file must learn it from the env or it pins itself to a port
// that may belong to another process on this machine (see board …597193).
const STORE = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
const A = await ctxA.newPage();
const B = await ctxB.newPage();
const errors = [];
for (const [n, p] of [['A', A], ['B', B]]) {
  p.on('pageerror', (e) => errors.push(`${n}: ${e}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${n}: ${m.text()}`); });
}
const boot = async (page) => {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
};
await boot(A);
await boot(B);
await A.evaluate((s) => { window.__STORE = s; }, STORE);
await B.evaluate((s) => { window.__STORE = s; }, STORE);
check('both phones reach the hub', (await A.getByTestId('rooms').count()) === 1 && (await B.getByTestId('rooms').count()) === 1);

// ---- a room now carries its GAME, so a joiner knows what they are joining ------------------
const created = await A.evaluate(async () => {
  const r = await fetch(`${window.__STORE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game: 'hot-cold' }) });
  return (await r.json()).code;
});
check('a room can be created with its game', /^[A-Z2-9]{4}$/.test(created || ''), created);

// both phones get an identity the app itself owns, then join the room as their own seat
for (const [page, seat] of [[A, 'a'], [B, 'b']]) {
  // the app only persists an identity once it creates or joins something, so make it do that from the UI
  await page.getByTestId('rooms-new').click();
  await page.getByTestId('rooms-new-signal').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('rooms-new-signal').click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('ember.identity.v1') || 'null')?.id, null, { timeout: 8000 });
  await page.evaluate(async ({ code, seat }) => {
    const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
    if (!id?.id) throw new Error('no identity after creating a room');
    const joined = await (await fetch(`${window.__STORE}/room/${code}/join`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seat, senderId: id.id }),
    })).json();
    id.rooms = [...(id.rooms || []).filter((x) => x.code !== code), { code, seat, cursor: 0, turn: null, game: 'hot-cold', lastAt: Date.now(), joinedAt: Date.now(), token: joined.token }];
    localStorage.setItem('ember.identity.v1', JSON.stringify(id));
  }, { code: created, seat });
}

await A.goto(`${BASE}/?nodemo&staticDev=1&room=${created}`, { waitUntil: 'domcontentloaded' });
await A.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
check('phone A opens the Hot & Cold room from a link', (await A.getByTestId('hot-cold-room').count()) === 1);
check('phone A is asked to hide', (await A.getByTestId('hot-cold-room').getAttribute('data-phase')) === 'hide', await A.getByTestId('hot-cold-room').getAttribute('data-phase'));
check('phone A can choose a rung', (await A.getByTestId('hot-cold-room-rungs').count()) === 1);

await B.goto(`${BASE}/?nodemo&staticDev=1&room=${created}`, { waitUntil: 'domcontentloaded' });
await B.getByTestId('hot-cold-room').waitFor({ timeout: 20000 });
check('phone B opens the same room', (await B.getByTestId('hot-cold-room').count()) === 1);
check('phone B is not asked to hide', (await B.getByTestId('hot-cold-room').getAttribute('data-phase')) !== 'hide', await B.getByTestId('hot-cold-room').getAttribute('data-phase'));

// ---- A hides ---------------------------------------------------------------------------
await A.getByTestId('hot-cold-room-rung-close').click();
const box = await A.getByTestId('hot-cold-room-field').boundingBox();
await A.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.7);
await A.waitForTimeout(150); // KEPT ON PURPOSE: pointer-gesture settle; the click has no observable post-state before hide
await A.getByTestId('hot-cold-room-hide').click();
await A.waitForFunction(() => document.querySelector('[data-testid="hot-cold-room"]')?.getAttribute('data-phase') !== 'hide', null, { timeout: 15000 });
check('phone A waits after hiding', (await A.getByTestId('hot-cold-room').getAttribute('data-phase')) !== 'hide');

// ---- B seeks, and never sees the spot ---------------------------------------------------
await B.waitForFunction(() => document.querySelector('[data-testid="hot-cold-room"]')?.getAttribute('data-phase') === 'seek', null, { timeout: 15000 });
const bPhase = await B.getByTestId('hot-cold-room').getAttribute('data-phase');
check('phone B is offered the search', bPhase === 'seek', bPhase);
const bText = (await B.getByTestId('hot-cold-room').textContent()) || '';
check('phone B is told the rung', /close/.test(bText), bText.slice(0, 120));
check("B'S SCREEN HOLDS NO SPOT MARKER BEFORE A GUESS", (await B.getByTestId('hot-cold-room-guess-0').count()) === 0);

const bbox = await B.getByTestId('hot-cold-room-field').boundingBox();
await B.mouse.click(bbox.x + bbox.width * 0.85, bbox.y + bbox.height * 0.15);
await B.waitForFunction(() => document.querySelector('[data-testid="hot-cold-room-guess-0"]') !== null, null, { timeout: 15000 });
check('the guess appears on B as a marker', (await B.getByTestId('hot-cold-room-guess-0').count()) === 1);

// ---- A answers -------------------------------------------------------------------------
await A.waitForFunction(() => document.querySelector('[data-testid="hot-cold-room"]')?.getAttribute('data-phase') === 'adjudicate', null, { timeout: 15000 });
check('phone A is asked to answer the tap', (await A.getByTestId('hot-cold-room').getAttribute('data-phase')) === 'adjudicate', await A.getByTestId('hot-cold-room').getAttribute('data-phase'));
await A.getByTestId('hot-cold-room-answer').click();
await B.waitForFunction(() => {
  const el = document.querySelector('[data-testid="hot-cold-room-band"]');
  const t = (el?.textContent || '').trim();
  return t.length > 0 && /cold|freezing|warm|hot|found/i.test(t);
}, null, { timeout: 15000 });
const band = await B.getByTestId('hot-cold-room-band').textContent();
check('phone B receives a band, not a bearing', /cold|freezing|warm|hot|found/i.test(band || ''), band);

check('no console or page errors', errors.length === 0, errors.slice(0, 3));

await browser.close();
console.log(`\n${fail === 0 ? 'HOT & COLD TWO PHONES PASS' : 'HOT & COLD TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
