/**
 * Pulse across TWO browsers and a real store.
 *
 * The store-stamped start fixes the click schedule, so both phones count and resolve the same beats. This
 * journey taps one beat together on both phones (the streak goes up), then one phone goes quiet for two
 * consecutive beats while the other keeps tapping, and BOTH phones end the run and say so.
 */
import { stepThroughSplash } from '../lib/splash.mjs';
import { dockOpen } from '../lib/dock.mjs';
import { chromium } from 'playwright';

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
for (const [name, p] of [['A', A], ['B', B]]) {
  p.on('pageerror', (e) => errors.push(`${name}: ${e}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`); });
  p.on('response', (r) => { if (r.status() >= 400) errors.push(`${name}: HTTP ${r.status()} ${r.request().method()} ${r.url()}`); });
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

const pulseEvents = (page, code) => page.evaluate(async ({ code, store }) => {
  const id = JSON.parse(localStorage.getItem('ember.identity.v1') || 'null');
  const token = id?.rooms?.find((r) => r.code === code)?.token;
  const r = await fetch(`${store}/room/${code}?seat=a&since=0`, { headers: token ? { 'x-room-token': token } : {} });
  const body = await r.json();
  return body.events || [];
}, { code, store: STORE });

const waitFlag = (page, timeout = 20000) => page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="pulse-room"]');
  return !!el && el.getAttribute('data-phase') === 'result' && el.getAttribute('data-abandoned') === 'true';
}, null, { timeout });

await boot(A);
await boot(B);
check('both phones reach the hub', (await A.getByTestId('rooms').count()) === 1 && (await B.getByTestId('rooms').count()) === 1);

// ---- A opens a Pulse room; B joins with the code -----------------------------------------
await A.getByTestId('rooms-new').click();
await A.getByTestId('rooms-new-pulse').click();
await mountRoom(A, 'pulse-room', 'phone A create');
const code = ((await A.getByTestId('pulse-room-code').textContent()) || '').trim();
check('phone A opens a Pulse room and can read its code aloud', /^[A-Z2-9]{4}$/.test(code), code);
check('phone A starts on the intro', (await A.getByTestId('pulse-room').getAttribute('data-phase')) === 'intro');
check('phone A shows an empty tally before the start', /streak 0/.test((await A.getByTestId('pulse-room-streak').textContent()) || '') && /slips 0/.test((await A.getByTestId('pulse-room-slips').textContent()) || ''));

await B.getByTestId('rooms-code').fill(code);
await B.getByTestId('rooms-join').click();
await mountRoom(B, 'pulse-room', 'phone B join');
check('phone B joins the same Pulse room', ((await B.getByTestId('pulse-room-code').textContent()) || '').trim() === code);
check('phone B also starts on the intro', (await B.getByTestId('pulse-room').getAttribute('data-phase')) === 'intro');

// ---- A starts the pulse; both phones enter the run ---------------------------------------
await A.getByTestId('pulse-room-start').click();
await Promise.all([
  A.waitForFunction(() => document.querySelector('[data-testid="pulse-room"]')?.getAttribute('data-phase') === 'run', null, { timeout: 10000 }),
  B.waitForFunction(() => document.querySelector('[data-testid="pulse-room"]')?.getAttribute('data-phase') === 'run', null, { timeout: 10000 }),
]);
check('both phones enter the run when A starts', (await B.getByTestId('pulse-room').getAttribute('data-phase')) === 'run');

// learn the store-stamped origin from the public log
let origin = null;
for (let i = 0; i < 40 && origin === null; i++) {
  const events = await pulseEvents(A, code);
  const start = events.find((e) => e.type === 'move' && e.payload && e.payload.kind === 'start');
  if (start && Number.isFinite(start.at)) origin = start.at;
  else await A.waitForTimeout(50);
}
check('the store stamped the start moment', origin !== null && origin <= Date.now(), origin);

// ---- both phones tap the SAME beat on the click -------------------------------------------
const beatMs = 750; // 80 bpm in act one
const beatOf = (n) => origin + beatMs * (n + 1); // beat 0 clicks at origin + 750
let togetherBeat = 0;
while (togetherBeat < 4 && beatOf(togetherBeat) < Date.now() + 200) togetherBeat++;
const target = beatOf(togetherBeat);
const scheduleTap = (page, due) => page.evaluate((t) => new Promise((resolve) => {
  const fire = () => {
    const el = document.querySelector('[data-testid="pulse-room-tap"]');
    if (!el || el.disabled) { setTimeout(fire, 5); return; }
    el.click();
    resolve(true);
  };
  setTimeout(fire, Math.max(0, t - Date.now()));
}), due);
await Promise.all([scheduleTap(A, target), scheduleTap(B, target)]);
const afterTogetherBeat = togetherBeat + 1;
const waitBeat = (page, beat, timeout = 10000) => page.waitForFunction((b) => {
  const el = document.querySelector('[data-testid="pulse-room"]');
  return !!el && el.getAttribute('data-phase') === 'run' && Number(el.getAttribute('data-beat')) === b;
}, beat, { timeout });
await Promise.all([waitBeat(A, afterTogetherBeat), waitBeat(B, afterTogetherBeat)]);
const aStreak = ((await A.getByTestId('pulse-room-streak').textContent()) || '').trim();
const bStreak = ((await B.getByTestId('pulse-room-streak').textContent()) || '').trim();
check('tapping together on the click raises the streak on both phones', aStreak === 'streak 1' && bStreak === 'streak 1', { aStreak, bStreak, togetherBeat });

// ---- one phone goes quiet; the other keeps tapping ---------------------------------------
// The beat after the together beat passes untouched on both phones (skipped). On the next
// beat A taps and B stays quiet: that is B's second consecutive missed beat while A tapped,
// so BOTH phones end the run on the same beat.
const quietBeat = afterTogetherBeat + 1;
const quietClick = beatOf(quietBeat);
await Promise.all([waitBeat(A, quietBeat), waitBeat(B, quietBeat)]);
await scheduleTap(A, quietClick - 200);
{
  const h = await B.waitForFunction(() => {
    const el = document.querySelector('[data-testid="pulse-room"]');
    if (!el || el.getAttribute('data-phase') !== 'run') return null;
    const t = (document.querySelector('[data-testid="pulse-room-partner"]')?.textContent || '').trim();
    return t === 'they tapped' ? t : null;
  }, null, { timeout: 8000 });
  const seen = await h.jsonValue();
  check('the quiet phone sees that the other tapped', seen === 'they tapped', seen);
}
await Promise.all([waitFlag(A), waitFlag(B)]);
const aCopy = ((await A.getByTestId('pulse-room-abandoned').textContent()) || '').trim();
const bCopy = ((await B.getByTestId('pulse-room-abandoned').textContent()) || '').trim();
check('the phone that kept tapping is told the other missed two beats', aCopy === 'they missed two beats — the round ended.', aCopy);
check('the quiet phone is told it missed two beats', bCopy === 'you missed two beats — the round ended.', bCopy);
check('the result screen stays usable after an abandon', (await A.getByTestId('pulse-room-result').count()) === 1 && (((await A.getByTestId('pulse-room-result').textContent()) || '').trim().length > 0) && (await A.getByTestId('pulse-room-again').count()) === 1);

check('no console or page errors', errors.length === 0, errors.slice(0, 3));
await browser.close();
console.log(`\n${fail === 0 ? 'PULSE TWO PHONES PASS' : 'PULSE TWO PHONES FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
