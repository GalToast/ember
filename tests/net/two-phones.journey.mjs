/**
 * Two phones, two browsers, one store. The test that proves the product rather than the parts.
 *
 * Two isolated browser contexts have separate localStorage, so they are genuinely two devices with two identities.
 * They share nothing except the room store — which is the whole architecture under test.
 *
 * Requires: the store on ROOM_URL (default 127.0.0.1:8891) and a build made with VITE_ROOMS_URL pointing at it.
 */
import { stepThroughSplash, passAgeGate } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
const A = await ctxA.newPage();
const B = await ctxB.newPage();
const errors = [];
for (const [name, p] of [['A', A], ['B', B]]) {
  p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(`${name}: ${m.text()}`);
  });
}

/**
 * Wait for a room surface, and SAY WHAT WAS THERE if it never mounts.
 *
 * A bare `waitFor({timeout:15000})` reports "locator not visible" and nothing else, which is why one rare failure
 * cost more time than the feature it tested. The three possible states are distinguishable, and the message should
 * tell them apart:
 *   room-pending  -> the room opened, but its game has no surface (wrong/absent game id)  — a DATA bug
 *   room-veil     -> the overlay is up but the component never mounted                  — a MOUNT bug
 *   neither       -> the click never opened anything at all                             — a CLICK bug
 */
const mountRoom = async (page, testid, label) => {
  try {
    await page.getByTestId(testid).waitFor({ timeout: 15000 });
  } catch (e) {
    const pending = await page.getByTestId('room-pending').count();
    const veil = await page.getByTestId('room-veil').count();
    const veilText = veil ? ((await page.getByTestId('room-veil').textContent()) || '').replace(/\s+/g, ' ').slice(0, 160) : '';
    const where = pending ? 'PENDING PANEL (room opened for a game with no surface — check the stored game id)' : veil ? `VEIL PRESENT, COMPONENT ABSENT (mount bug) veil="${veilText}"` : 'NOTHING OPENED (the click did not reach the overlay)';
    // the error elements carry the CAUSE when the app refused (seat taken, store down, no such room).
    // Another lane added exactly this to the rooms journey; without it a failure is a 15s timeout with no reason.
    const errText = await page.evaluate(() => {
      const pick = (id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '';
      return [pick('rooms-error'), pick('hub-room-error')].filter(Boolean).join(' | ');
    });
    throw new Error(`${label}: ${testid} did not mount in 15s -> ${where}${errText ? ` [${errText}]` : ''}`);
  }
};

const boot = async (page) => {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await stepThroughSplash(page); // splash-first boot (2026-12-11): CTA is now 'begin'; splash-cta died in that rework and these boots timed out on games-open
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
};

// ---- both phones open the hub -------------------------------------------------------------
await boot(A);
await boot(B);
check('both phones reach the hub', (await A.getByTestId('rooms').count()) === 1 && (await B.getByTestId('rooms').count()) === 1);

// ---- A opens a room ----------------------------------------------------------------------
await A.getByTestId('rooms-new').click();
  await A.getByTestId('rooms-new-signal').click();
await mountRoom(A, 'signal-room', 'phone A create');
const code = ((await A.getByTestId('signal-room-code').textContent()) || '').trim();
check('phone A opens a room and can read its code aloud', /^[A-Z2-9]{4}$/.test(code), code);
check('phone A is the psychic of round one', (await A.getByTestId('signal-room').getAttribute('data-phase')) === 'psychic');
check('phone A is told which dials it will hand over', /they will be told/.test((await A.getByTestId('signal-room-giving').textContent()) || ''));

// ---- B joins with the code ---------------------------------------------------------------
await B.getByTestId('rooms-code').fill(code);
await B.getByTestId('rooms-join').click();
await mountRoom(B, 'signal-room', 'phone B join');
check('phone B joins the same room', ((await B.getByTestId('signal-room-code').textContent()) || '').trim() === code);
check('phone B is waiting, and is not asked to act', (await B.getByTestId('signal-room').getAttribute('data-phase')) === 'waiting-on-them', await B.getByTestId('signal-room').getAttribute('data-phase'));

// ---- A sets a meaning --------------------------------------------------------------------
const setDial = async (page, dial, value) => {
  const input = page.locator(`[data-testid="signal-room-dial-${dial}"] input[type="range"]`);
  await input.fill(String(value));
};
await setDial(A, 'heat', 9);
await setDial(A, 'pace', 2);
await setDial(A, 'closeness', 4);
await A.getByTestId('signal-room-set').click();
await A.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'waiting-on-them', null, { timeout: 15000 });
// the stored turn is what the home screen reads between sessions: after A sets, it must say B's move
{
  // propagation is asynchronous (SSE), so poll rather than sample once: the claim is "eventually it says B's move"
  const readTurn = () => B.evaluate((code) => {
    const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
    const r = id?.rooms?.find((x) => x.code === code);
    return r ? r.turn : null;
  }, code);
  let storedB = null;
  for (let i = 0; i < 20; i++) {
    storedB = await readTurn();
    if (storedB === 'b') break;
    await B.waitForTimeout(250); // KEPT ON PURPOSE: polling cadence for store propagation, not a UI settle
  }
  check("B's stored room says it is B's move (the home screen can answer it)", storedB === 'b', storedB);
}

check('phone A now waits for B to read it', (await A.getByTestId('signal-room').getAttribute('data-phase')) === 'waiting-on-them', await A.getByTestId('signal-room').getAttribute('data-phase'));

// ---- B sees the handover, WITHOUT the target ---------------------------------------------
await B.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'guess', null, { timeout: 15000 });
const bPhase = await B.getByTestId('signal-room').getAttribute('data-phase');
check('phone B is offered the read', bPhase === 'guess', bPhase);
check('phone B is given two dials, marked as given', (await B.locator('[data-testid^="signal-room-given-"]').count()) === 2);
check('phone B has exactly one dial of its own to set', (await B.locator('[data-testid^="signal-room-dial-"] input[type="range"]').count()) === 1);
const bText = (await B.getByTestId('signal-room').textContent()) || '';
// The two TOLD dials are supposed to be visible — that IS the handover. What must never appear is the hidden
// dial's true value (closeness 4): if B could read it, the round would be a formality.
check('B sees the two dials that were handed over', /heat\s*9/.test(bText) && /pace\s*2/.test(bText), bText.slice(0, 200));
check('B does NOT get the hidden dial handed to it', (await B.getByTestId('signal-room-given-closeness').count()) === 0);
check("THE HIDDEN DIAL'S TRUE VALUE IS NOT ON B'S SCREEN", !/closeness\s*4/.test(bText), bText.slice(0, 240));
check('but the prompt is, so they know what is being read', bText.length > 40);

// ---- B reads it --------------------------------------------------------------------------
await setDial(B, 'closeness', 3);
await B.getByTestId('signal-room-guess').click();
await B.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'waiting-on-them', null, { timeout: 15000 });
check('phone B waits for the reveal', (await B.getByTestId('signal-room').getAttribute('data-phase')) === 'waiting-on-them', await B.getByTestId('signal-room').getAttribute('data-phase'));

// ---- A reveals ---------------------------------------------------------------------------
await A.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'reveal', null, { timeout: 15000 });
check('phone A is offered the reveal once B has read it', (await A.getByTestId('signal-room').getAttribute('data-phase')) === 'reveal', await A.getByTestId('signal-room').getAttribute('data-phase'));
await A.getByTestId('signal-room-reveal').click();
await Promise.all([
  A.waitForFunction(() => /round 1/.test(document.querySelector('[data-testid="signal-room-history"]')?.textContent || ''), null, { timeout: 15000 }),
  B.waitForFunction(() => /round 1/.test(document.querySelector('[data-testid="signal-room-history"]')?.textContent || ''), null, { timeout: 15000 }),
]);
// roles swap only after the reveal lands on both phones - wait for the phase flip, not a fixed sleep
await Promise.all([
  A.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'waiting-on-them', null, { timeout: 15000 }),
  B.waitForFunction(() => document.querySelector('[data-testid="signal-room"]')?.getAttribute('data-phase') === 'psychic', null, { timeout: 15000 }),
]);

// ---- both phones agree -------------------------------------------------------------------
const aHist = (await A.getByTestId('signal-room-history').textContent()) || '';
const bHist = (await B.getByTestId('signal-room-history').textContent()) || '';
check('both phones show the round in their history', /round 1/.test(aHist) && /round 1/.test(bHist), { aHist, bHist });
check('the round was scored on both', /9·2·4|9 · 2 · 4/.test(aHist.replace(/\s+/g, '')) || /924/.test(aHist.replace(/\s+/g, '')), aHist);
check('B finally sees the meaning after the reveal', /9/.test(bHist), bHist);

// ---- the roles swap: round two belongs to B ---------------------------------------------
const aNext = await A.getByTestId('signal-room').getAttribute('data-phase');
const bNext = await B.getByTestId('signal-room').getAttribute('data-phase');
check('round two hands the meaning to phone B', bNext === 'psychic', { bNext, aNext });
check('and phone A is waiting on it', aNext === 'waiting-on-them', aNext);

// ---- a room link opens straight into the room ---------------------------------------------
{
  const link = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
  await link.goto(`${BASE}/?nodemo&staticDev=1&room=${code}`, { waitUntil: 'networkidle' });
  await passAgeGate(link);
  await link.waitForFunction(() => document.querySelector('[data-testid="games-hub"]') || document.querySelector('[data-testid="hub-room-error"]'), null, { timeout: 15000 });
  // this third phone has never joined, so the honest outcome is the hub with a plain message — never a broken screen
  check('a room link lands on the hub, not the splash', (await link.getByTestId('games-hub').count()) === 1);
  // The error is set after the join attempt: wait for it instead of racing the hub render.
  await link.getByTestId('hub-room-error').waitFor({ timeout: 5000 }).catch(() => {});
  const told = await link.getByTestId('hub-room-error').count();
  check('and says plainly when the room is not on this phone', told === 1, told ? await link.getByTestId('hub-room-error').textContent() : 'no message');
}

check('no console or page errors', errors.length === 0, errors.slice(0, 3));

await browser.close();
console.log(`\n${fail === 0 ? 'TWO PHONES PASS' : 'TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
