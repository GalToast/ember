/**
 * Cascade + Pulse rooms, on ONE phone, through the hub.
 *
 * The suites under tests/net/ prove the WIRE between two browsers. The gap this journey closes is the
 * user-visible path a single phone takes: hub -> "New room" -> pick the game -> the room's screen
 * MOUNTS (Cascade on its opening round, Pulse on its intro with an empty tally) -> "Back" returns to
 * the hub with the rooms still in the list. That is the journey nobody else in the flat set covers:
 * rooms.journey.mjs stops at Signal, and cascade.journey.mjs plays single-device Cascade.
 *
 * Run against a preview of THIS dist, which is bound to the room store at 127.0.0.1:8901 (QA store):
 *   node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4195 --strictPort
 *   BASE=http://127.0.0.1:4195 node tests/rooms-cascade-pulse.journey.mjs
 * A create/join failure surfaces through rooms-error / hub-room-error, which the mount helper names —
 * a "did not mount" here points at the store, not at the component.
 */
import { chromium } from 'playwright';
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const b = await chromium.launch({ args: ['--mute-audio', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};

const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

/** Wait for the room component; on timeout name WHY (pending panel / veil / store error). */
const mountRoom = async (testid, label) => {
  try {
    await page.getByTestId(testid).waitFor({ timeout: 15000 });
    return true;
  } catch {
    const pending = await page.getByTestId('room-pending').count();
    const veil = await page.getByTestId('room-veil').count();
    const where = pending ? 'PENDING PANEL' : veil ? 'VEIL PRESENT, COMPONENT ABSENT' : 'NOTHING OPENED';
    const errText = await page.evaluate(() =>
      ['rooms-error', 'hub-room-error']
        .map((id) => document.querySelector(`[data-testid="${id}"]`)?.textContent?.trim() ?? '')
        .filter(Boolean)
        .join(' | '),
    );
    console.log(`  mount ${label}: ${where}${errText ? ` [${errText}]` : ''}`);
    return false;
  }
};

// A create FAILURE leaves the game picker open (rooms-error under it), so the next section must
// not assume rooms-new is the way in — open the picker only when it is closed.
const openPicker = async () => {
  if ((await page.getByTestId('rooms-gamepick').count()) === 1) return;
  await page.getByTestId('rooms-new').click();
};

await page.goto(`${BASE}/?nodemo&staticDev=1`, { waitUntil: 'networkidle' });
await stepThroughSplash(page);
// Under load the first render can land after stepThroughSplash's 1.5s window: keep clicking the
// splash CTA whenever it shows up until the hub's Games button is really on screen.
{
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (await (await dockOpen(page, 'games-open')).isVisible().catch(() => false)) break;
    const begin = page.getByTestId('begin').first();
    if (await begin.isVisible().catch(() => false)) await begin.click({ timeout: 2000 }).catch(() => {});
    await page.waitForTimeout(200);
  }
}
await (await dockOpen(page, 'games-open')).click();
await page.getByTestId('games-hub').waitFor({ timeout: 15000 });
check('the hub has a rooms section', (await page.getByTestId('rooms').count()) === 1);

try {
  // ---- Cascade: created through the picker, the room mounts, and Back returns to the hub ----
  await openPicker();
  check('the picker offers Cascade as a two-phone game', (await page.getByTestId('rooms-new-cascade').count()) === 1);
  await page.getByTestId('rooms-new-cascade').click();
  const cascadeMounted = await mountRoom('cascade-room', 'Cascade');
  check('a Cascade room opens from the picker', cascadeMounted);
  if (cascadeMounted) {
    const code = ((await page.getByTestId('cascade-room-code').textContent()) || '').trim();
    check('the Cascade room shows its four-letter code', /^[A-Z2-9]{4}$/.test(code), code);
    // Cascade has no intro STAGE: a fresh room projects phase 'open' (the round is being opened
    // against the store) and auto-opens itself into 'run'. "Mounted at intro" is the 'open' stage.
    const firstPhase = (await page.getByTestId('cascade-room').getAttribute('data-phase')) ?? '';
    check('a fresh Cascade room starts on its opening stage', firstPhase === 'open' || firstPhase === 'run', firstPhase);
    // Both-seated gate: a lone creator must NOT burn the first round — the room
    // stays on 'open' with waiting copy until the partner joins (two-phone
    // auto-open is covered by the net suites).
    await page.getByTestId('cascade-room-waiting').waitFor({ timeout: 15000 }).catch(() => {});
    check('a lone Cascade room waits for the partner instead of auto-opening',
      (await page.getByTestId('cascade-room').getAttribute('data-phase')) === 'open' &&
      /waiting for them to join/.test((await page.getByTestId('cascade-room-waiting').textContent().catch(() => '')) || ''));
    check('a fresh Cascade tally reads empty (chain 0)',
      /chain 0/.test((await page.getByTestId('cascade-room-chain').textContent()) || '') &&
      /thread 3/.test((await page.getByTestId('cascade-room-thread').textContent()) || ''));
    await page.getByTestId('cascade-room-exit').click();
    await page.getByTestId('cascade-room').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    check('Cascade Back returns to the hub',
      (await page.getByTestId('cascade-room').count()) === 0 && (await page.getByTestId('games-hub').count()) === 1);
  }

  // ---- Pulse: created through the picker, the intro mounts with an empty tally, Back returns ----
  await openPicker();
  check('the picker offers Pulse as a two-phone game', (await page.getByTestId('rooms-new-pulse').count()) === 1);
  await page.getByTestId('rooms-new-pulse').click();
  const pulseMounted = await mountRoom('pulse-room', 'Pulse');
  check('a Pulse room opens from the picker', pulseMounted);
  if (pulseMounted) {
    check('Pulse mounts at its intro stage', (await page.getByTestId('pulse-room').getAttribute('data-phase')) === 'intro');
    check('the Pulse intro shows an empty tally (streak 0, slips 0)',
      /streak 0/.test((await page.getByTestId('pulse-room-streak').textContent()) || '') &&
      /slips 0/.test((await page.getByTestId('pulse-room-slips').textContent()) || ''));
    check('the intro offers the start, not a started run',
      (await page.getByTestId('pulse-room-start').count()) === 1 && (await page.getByTestId('pulse-room-tap').count()) === 0);
    await page.getByTestId('pulse-room-exit').click();
    await page.getByTestId('pulse-room').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => {});
    check('Pulse Back returns to the hub',
      (await page.getByTestId('pulse-room').count()) === 0 && (await page.getByTestId('games-hub').count()) === 1);
  }

  // leaving a room does not delete it: both rooms stay in the list (the list container is `rooms-list`,
  // the rows are `room-open-{code}` — one row per remembered room)
  check('both rooms stay in the list after their exits', (await page.locator('[data-testid^="room-open-"]').count()) === 2);

  check('no console or page errors', errors.length === 0, errors.slice(0, 3));
} catch (e) {
  // A crashed section still leaves a verdict on screen, not a silent 30 s timeout:
  // name the step, count it as a failure, and fall through to the summary.
  fail++;
  console.log(`  FAIL uncaught: ${String((e && e.message) ?? e)}`);
}

await b.close();
console.log(`\n${fail === 0 ? 'ROOMS CASCADE PULSE JOURNEY PASS' : 'ROOMS CASCADE PULSE JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
