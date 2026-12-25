/**
 * Blind Draw across TWO browsers and a real store.
 *
 * The assertion this game exists for: the drawer's stroke reaches the copier as a TOMBSTONE — B draws from the word
 * alone — and the verdict that follows is the DRAWER's band, with no machine score anywhere in the history.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const STORE = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const mk = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return page;
};
const A = await mk();
const B = await mk();

const code = await A.evaluate(async (store) => {
  const r = await fetch(`${store}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game: 'blind-draw' }) });
  return (await r.json()).code;
}, STORE);
check('a blind-draw room can be created', /^[A-Z2-9]{4}$/.test(code || ''), code);

for (const [page, seat] of [[A, 'a'], [B, 'b']]) {
  // the app only persists an identity when it creates something, so make it do that from the UI first
  await page.getByTestId('rooms-new').click();
  await page.getByTestId('rooms-new-signal').waitFor({ state: 'visible', timeout: 8000 });
  await page.getByTestId('rooms-new-signal').click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('ember.identity.v1') || 'null')?.id, null, { timeout: 8000 });
  await page.evaluate(async ({ code, seat, store }) => {
    const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
    if (!id?.id) throw new Error('no identity');
    const joined = await (await fetch(`${store}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat, senderId: id.id }) })).json();
    id.rooms = [{ code, seat, cursor: 0, turn: null, game: 'blind-draw', lastAt: Date.now(), joinedAt: Date.now(), token: joined.token }];
    localStorage.setItem('ember.identity.v1', JSON.stringify(id));
  }, { code, seat, store: STORE });
  // a page holding a room stream is never network-idle
  await page.goto(`${BASE}/?nodemo&staticDev=1&room=${code}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('blind-draw-room').waitFor({ timeout: 20000 });
}

const draw = async (page, fx, fy) => {
  const box = await page.getByTestId('blind-draw-room-canvas').boundingBox();
  await page.mouse.move(box.x + box.width * fx, box.y + box.height * fy);
  await page.mouse.down();
  for (let i = 0; i < 8; i++) await page.mouse.move(box.x + box.width * (fx + i * 0.04), box.y + box.height * (fy + i * 0.03));
  await page.mouse.up();
  await page.waitForTimeout(150); // KEPT ON PURPOSE: pointer-gesture settle (stroke registration is not observable); the gesture's duration IS the interaction
};

check('the drawer is asked to draw', (await A.getByTestId('blind-draw-room').getAttribute('data-phase')) === 'draw');
check('the copier is not asked to act yet', (await B.getByTestId('blind-draw-room').getAttribute('data-phase')) === 'waiting');
const wordA = ((await A.getByTestId('blind-draw-room-word').textContent()) || '').trim();
const wordB = ((await B.getByTestId('blind-draw-room-word').textContent()) || '').trim();
check('both phones show the SAME word', wordA === wordB && wordA.length > 3, { wordA, wordB });

await draw(A, 0.3, 0.3);
await A.getByTestId('blind-draw-room-done').click();
await B.waitForFunction(() => document.querySelector('[data-testid="blind-draw-room"]')?.getAttribute('data-phase') === 'copy', null, { timeout: 15000 });
check('the copier is offered the copy', (await B.getByTestId('blind-draw-room').getAttribute('data-phase')) === 'copy', await B.getByTestId('blind-draw-room').getAttribute('data-phase'));
check("THE COPIER'S SCREEN HAS NO TRACE OF THE SHAPE", (await B.locator('[data-testid="blind-draw-room-compare"]').count()) === 0);
const leaked = await B.evaluate(async ({ code, store }) => {
  const j = await (await fetch(`${store}/room/${code}?seat=b&since=0`)).json();
  return (j.events || []).filter((e) => e.type === 'secret' && e.seat === 'a' && e.payload && typeof e.payload === 'object').length;
}, { code, store: STORE });
check('THE STROKE ARRIVES AS A TOMBSTONE, NOT A PAYLOAD', leaked === 0, leaked);

await draw(B, 0.32, 0.32);
await B.getByTestId('blind-draw-room-done').click();
await A.waitForFunction(() => document.querySelector('[data-testid="blind-draw-room"]')?.getAttribute('data-phase') === 'judge', null, { timeout: 15000 });
check('the drawer is asked to judge', (await A.getByTestId('blind-draw-room').getAttribute('data-phase')) === 'judge', await A.getByTestId('blind-draw-room').getAttribute('data-phase'));
check('the drawer sees both lines', (await A.locator('[data-testid="blind-draw-room-compare"] polyline').count()) === 2);
check('all three bands are offered', (await A.locator('[data-testid^="blind-draw-room-band-"]').count()) === 3);
await A.getByTestId('blind-draw-room-band-close').click();
await B.waitForFunction(() => /close/.test(document.querySelector('[data-testid="blind-draw-room-history"]')?.textContent || ''), null, { timeout: 15000 });
const histB = (await B.getByTestId('blind-draw-room-history').textContent()) || '';
check('the verdict reaches the copier with no machine score', /close/.test(histB) && !/%/.test(histB), histB.replace(/\s+/g, ' ').slice(0, 90));
check('the round is in both histories', (await A.locator('[data-testid="blind-draw-room-history"] .hrow').count()) >= 1);

await browser.close();
console.log(`\n${fail === 0 ? 'BLIND DRAW TWO PHONES PASS' : 'BLIND DRAW TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
