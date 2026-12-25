/**
 * Cascade across TWO browsers and a real store.
 *
 * Both phones derive the same round origin, taps, and abandon moment from the store-stamped log. The journey
 * proves the shared clock: two phones match an answer, then one seat goes quiet for two rounds while the
 * other keeps tapping, and BOTH phones end the run with the right words.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const browser = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
const A = await ctxA.newPage();
const B = await ctxB.newPage();
const errors = [];
for (const [name, p] of [['A', A], ['B', B]]) {
  p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
}

const mountRoom = async (page, testid, label) => {
  try {
    await page.getByTestId(testid).waitFor({ timeout: 15000 });
  } catch {
    const pending = await page.getByTestId('room-pending').count();
    const veil = await page.getByTestId('room-veil').count();
    const where = pending ? 'PENDING PANEL' : veil ? 'VEIL PRESENT, COMPONENT ABSENT' : 'NOTHING OPENED';
    const errText = await page.evaluate(() => ['rooms-error', 'hub-room-error'].map((id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '').filter(Boolean).join(' | '));
    throw new Error(`${label}: ${testid} did not mount in 15s -> ${where}${errText ? ` [${errText}]` : ''}`);
  }
};

const boot = async (page) => {
  await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
  await stepThroughSplash(page);
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
};

const roomAttr = (page, name) => page.evaluate((n) => document.querySelector('[data-testid="cascade-room"]')?.getAttribute(n) ?? null, name);
const waitRun = (page, round, timeout = 30000) => page.waitForFunction((r) => {
  const el = document.querySelector('[data-testid="cascade-room"]');
  if (!el) return false;
  return el.getAttribute('data-phase') === 'run' && Number(el.getAttribute('data-round')) === r;
}, round, { timeout });
const waitOptReady = (page, timeout = 8000) => page.waitForFunction(() => {
  const b = document.querySelector('[data-testid="cascade-room-opt-0"]');
  return !!b && !b.disabled;
}, null, { timeout });
const waitFlag = (page, timeout = 20000) => page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="cascade-room"]');
  return !!el && el.getAttribute('data-phase') === 'result' && el.getAttribute('data-abandoned') === 'true';
}, null, { timeout });
const tally = (page) => page.evaluate(() => {
  const pick = (id) => (document.querySelector(`[data-testid="${id}"]`)?.textContent || '').trim();
  const chain = Number((pick('cascade-room-chain').match(/chain (\d+)/) || [])[1]);
  const thread = Number((pick('cascade-room-thread').match(/thread (\d+)/) || [])[1]);
  return { chain, thread };
});

await boot(A);
await boot(B);
check('both phones reach the hub', (await A.getByTestId('rooms').count()) === 1 && (await B.getByTestId('rooms').count()) === 1);

// ---- A opens a Cascade room; B joins with the code ---------------------------------------
await A.getByTestId('rooms-new').click();
await A.getByTestId('rooms-new-cascade').click();
await mountRoom(A, 'cascade-room', 'phone A create');
const code = ((await A.getByTestId('cascade-room-code').textContent()) || '').trim();
check('phone A opens a Cascade room and can read its code aloud', /^[A-Z2-9]{4}$/.test(code), code);
check('phone A starts with an empty chain and a full thread', /chain 0 \/ 8/.test((await A.getByTestId('cascade-room-chain').textContent()) || '') && /thread 3 \/ 3/.test((await A.getByTestId('cascade-room-thread').textContent()) || ''));

await B.getByTestId('rooms-code').fill(code);
await B.getByTestId('rooms-join').click();
await mountRoom(B, 'cascade-room', 'phone B join');
check('phone B joins the same Cascade room', ((await B.getByTestId('cascade-room-code').textContent()) || '').trim() === code);

// ---- both phones settle on one round, then play the next fresh round ---------------------
let round0 = null;
for (let i = 0; i < 120 && round0 === null; i++) {
  const [ra, rb] = await Promise.all([roomAttr(A, 'data-round'), roomAttr(B, 'data-round')]);
  if (ra !== null && ra === rb) round0 = Number(ra);
  else await A.waitForTimeout(50);
}
check('both phones show the same round', round0 !== null, round0);

const playRound = round0 + 1;
await Promise.all([waitRun(A, playRound), waitRun(B, playRound)]);
await Promise.all([waitOptReady(A), waitOptReady(B)]);
const [aEvent, bEvent] = await Promise.all([
  A.getByTestId('cascade-room-event').textContent().then((t) => (t || '').trim()),
  B.getByTestId('cascade-room-event').textContent().then((t) => (t || '').trim()),
]);
check('both phones deal the same prompt from the room code', aEvent.length > 0 && aEvent === bEvent, { aEvent, bEvent });
const before = await tally(A);

// tap the same option at the same time
await Promise.all([A.getByTestId('cascade-room-opt-0').click(), B.getByTestId('cascade-room-opt-0').click()]);
const beatText = async (page) => {
  const h = await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="cascade-room"]');
    if (!el || el.getAttribute('data-phase') !== 'beat') return null;
    return ((document.querySelector('[data-testid="cascade-room-beat"]')?.textContent || '').trim()) || null;
  }, null, { timeout: 10000 });
  return await h.jsonValue();
};
const [aBeat, bBeat] = await Promise.all([beatText(A), beatText(B)]);
check('the matched beat says "the same" on both phones', aBeat === 'the same' && bBeat === 'the same', { aBeat, bBeat });
const afterMatch = await tally(A);
check('the shared chain grows and the thread holds', afterMatch.chain > before.chain && afterMatch.thread >= before.thread, { before, afterMatch });

// ---- one seat goes quiet while the other keeps tapping -----------------------------------
const quietRound = playRound + 1;
const abandonRound = playRound + 2;
await Promise.all([waitRun(A, quietRound), waitRun(B, quietRound)]);
await waitOptReady(A);
await A.getByTestId('cascade-room-opt-0').click();
{
  const h = await B.waitForFunction(() => {
    const el = document.querySelector('[data-testid="cascade-room"]');
    if (!el || el.getAttribute('data-phase') !== 'run') return null;
    const t = (document.querySelector('[data-testid="cascade-room-partner"]')?.textContent || '').trim();
    return t === 'they tapped' ? t : null;
  }, null, { timeout: 8000 });
  const seen = await h.jsonValue();
  check('the quiet phone learns only that the other tapped', seen === 'they tapped', seen);
}
await A.waitForFunction(() => /you tapped/.test((document.querySelector('[data-testid="cascade-room-waiting"]')?.textContent || '').trim()), null, { timeout: 8000 });

await waitRun(A, abandonRound);
await waitOptReady(A);
await A.getByTestId('cascade-room-opt-0').click();
await Promise.all([waitFlag(A), waitFlag(B)]);
check('both phones flag the run as abandoned', (await roomAttr(A, 'data-abandoned')) === 'true' && (await roomAttr(B, 'data-abandoned')) === 'true');

const aCopy = ((await A.getByTestId('cascade-room-abandoned').textContent()) || '').trim();
const bCopy = ((await B.getByTestId('cascade-room-abandoned').textContent()) || '').trim();
check('the phone that kept tapping is told the other missed two beats', aCopy === 'they missed two beats — the round ended.', aCopy);
check('the quiet phone is told it missed two beats', bCopy === 'you missed two beats — the round ended.', bCopy);
check('the result screen stays usable after an abandon', (await A.getByTestId('cascade-room-result').count()) === 1 && (((await A.getByTestId('cascade-room-result').textContent()) || '').trim().length > 0) && (await A.getByTestId('cascade-room-again').count()) === 1);

check('no console or page errors', errors.length === 0, errors.slice(0, 3));
await browser.close();
console.log(`\n${fail === 0 ? 'CASCADE TWO PHONES PASS' : 'CASCADE TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
