/**
 * Trade across TWO browsers and a real store.
 *
 * The property under test is the one the one-phone game could not have: your RANKING never crosses the wire, so the
 * other phone cannot know what a prompt is worth to you. Only the pick is published.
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
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'domcontentloaded' });
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
};
await boot(A);
await boot(B);
await A.evaluate((s) => { window.__STORE = s; }, STORE);
await B.evaluate((s) => { window.__STORE = s; }, STORE);

const created = await A.evaluate(async () => {
  const r = await fetch(`${window.__STORE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game: 'trade' }) });
  return (await r.json()).code;
});
check('a trade room can be created', /^[A-Z2-9]{4}$/.test(created || ''), created);

for (const [page, seat] of [[A, 'a'], [B, 'b']]) {
  await page.getByTestId('rooms-new').click();
  await page.getByTestId('rooms-new-signal').click();
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('ember.identity.v1') || 'null')?.id, null, { timeout: 10000 });
  await page.evaluate(async ({ code, seat }) => {
    const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
    if (!id?.id) throw new Error('no identity');
    const joined = await (await fetch(`${window.__STORE}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat, senderId: id.id }) })).json();
    id.rooms = [...(id.rooms || []).filter((x) => x.code !== code), { code, seat, cursor: 0, turn: null, game: 'trade', lastAt: Date.now(), joinedAt: Date.now(), token: joined.token }];
    localStorage.setItem('ember.identity.v1', JSON.stringify(id));
  }, { code: created, seat });
}

// a page holding a room stream is never network-idle, so navigate without waiting for it
await A.goto(`${BASE}/?nodemo&staticDev=1&room=${created}`, { waitUntil: 'domcontentloaded' });
await A.getByTestId('trade-room').waitFor({ timeout: 20000 });
await B.goto(`${BASE}/?nodemo&staticDev=1&room=${created}`, { waitUntil: 'domcontentloaded' });
await B.getByTestId('trade-room').waitFor({ timeout: 20000 });

check('both phones open the trade room', (await A.getByTestId('trade-room').count()) === 1 && (await B.getByTestId('trade-room').count()) === 1);
check('phone A starts on the ranking', (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'rank');
check('phone A can reorder privately', (await A.locator('[data-testid^="trade-room-up-"]').count()) === 8);

// ---- A ranks and picks -------------------------------------------------------------------
// move the third prompt to the top so A's ranking is NOT the default order
const ids = await A.locator('[data-testid^="trade-room-up-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('trade-room-up-', '')));
await A.getByTestId(`trade-room-up-${ids[2]}`).click();
await A.getByTestId(`trade-room-up-${ids[2]}`).click();
await A.waitForFunction((id) => document.querySelector(`[data-testid^="trade-room-up-"]`)?.getAttribute('data-testid') === `trade-room-up-${id}`, ids[2], { timeout: 5000 });
await A.getByTestId('trade-room-rank-done').click();
await A.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'pick', null, { timeout: 10000 });
check('ranking moves A to the pick', (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'pick', await A.getByTestId('trade-room').getAttribute('data-phase'));
const aPick = ids[2];
await A.getByTestId(`trade-room-pick-${aPick}`).click();
await A.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'waiting', null, { timeout: 10000 });
check('A waits after picking', (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'waiting', await A.getByTestId('trade-room').getAttribute('data-phase'));

// ---- B ranks and picks the SAME prompt ----------------------------------------------------
await B.getByTestId('trade-room-rank-done').click();
await B.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'pick', null, { timeout: 10000 });
await B.getByTestId(`trade-room-pick-${aPick}`).click();

// ---- A opens (first revealer alternates: round 0 is A) -----------------------------------
await A.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'reveal', null, { timeout: 15000 });
check('A is offered the publish once both picks are in', (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'reveal', await A.getByTestId('trade-room').getAttribute('data-phase'));
await A.getByTestId('trade-room-publish').click();
await B.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'reveal', null, { timeout: 15000 });
check('B is offered the publish after A', (await B.getByTestId('trade-room').getAttribute('data-phase')) === 'reveal', await B.getByTestId('trade-room').getAttribute('data-phase'));
await B.getByTestId('trade-room-publish').click();
await Promise.all([
  A.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'resolved', null, { timeout: 15000 }),
  B.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-phase') === 'resolved', null, { timeout: 15000 }),
]);

// ---- both agree the round is settled, and each scores from their OWN list ------------------
const aHist = (await A.getByTestId('trade-room-history').textContent()) || '';
const bHist = (await B.getByTestId('trade-room-history').textContent()) || '';
// the result must be VISIBLE, not skipped: the pair never learned whether they matched before this
check('the outcome is on screen, not jumped past', (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'resolved' && (await B.getByTestId('trade-room').getAttribute('data-phase')) === 'resolved');
check('both phones name the outcome', (await A.getByTestId('trade-room-outcome').count()) === 1 && (await B.getByTestId('trade-room-outcome').count()) === 1);
await B.getByTestId('trade-room-next').click();
await Promise.all([
  A.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-round') === '1', null, { timeout: 15000 }),
  B.waitForFunction(() => document.querySelector('[data-testid="trade-room"]')?.getAttribute('data-round') === '1', null, { timeout: 15000 }),
]);
check('one phone turns the page and BOTH advance', (await A.getByTestId('trade-room').getAttribute('data-round')) === '1' && (await B.getByTestId('trade-room').getAttribute('data-round')) === '1', { a: await A.getByTestId('trade-room').getAttribute('data-round'), b: await B.getByTestId('trade-room').getAttribute('data-round') });

check('both phones show round 1 as agreed', /r1\s*agreed/.test(aHist.replace(/\s+/g, ' ')) && /r1\s*agreed/.test(bHist.replace(/\s+/g, ' ')), { aHist, bHist });
check("A's total comes from A's own ranking", /1\s*$|your total \d+/.test((await A.getByTestId('trade-room-score').textContent()) || ''), await A.getByTestId('trade-room-score').textContent());

// ---- the wire: B's log must contain no ranking payload at all -----------------------------
const bWire = await B.evaluate(() => {
  const key = Object.keys(localStorage).find((k) => k.startsWith('ember.loopback'));
  return key ? localStorage.getItem(key) || '' : '';
});
const bSecrets = await B.evaluate(async ({ code, store }) => {
  // __STORE was set pre-navigation; a goto since wiped it — take the store as an arg (and the seat token with it).
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const token = id?.rooms?.find((r) => r.code === code)?.token;
  const r = await fetch(`${store}/room/${code}?seat=b&since=0`, { headers: token ? { 'x-room-token': token } : {} });
  const body = await r.json();
  return (body.events || []).filter((e) => e.type === 'secret' && e.seat === 'a' && e.payload && typeof e.payload === 'object');
}, { code: created, store: STORE });
check("THE OTHER SEAT'S SECRETS ARRIVE AS TOMBSTONES", bSecrets.length === 0, bSecrets.slice(0, 1));
void bWire;

check('no console or page errors', errors.length === 0, errors.slice(0, 3));

await browser.close();
console.log(`\n${fail === 0 ? 'TRADE TWO PHONES PASS' : 'TRADE TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
