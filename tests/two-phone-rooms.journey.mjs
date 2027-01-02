/**
 * Two phones, one store, end to end — the CI journey that proves the wire, not the parts.
 *
 * Two genuinely isolated browser contexts (two devices, two identities, separate localStorage) play a full
 * Trade run against a REAL room store and a build made with VITE_ROOMS_URL pointing at it:
 *
 *   create the Trade room through the hub (phone A), join it with the four letters (phone B),
 *   play all three rounds to the end state on BOTH phones, read the verdict both phones agree on,
 *   click **Again** and assert the SAME room code resets to a fresh round for BOTH phones (the R2 reset
 *   protocol), then click **Back** and assert both phones return to the hub cleanly.
 *
 * The net/ duplicates of this journey (tests/net/*two-phones.journey.mjs) run under `npm run qa:rooms`
 * with an explicit hand-passed list; this file is DISCOVERED by `npm run test:journeys` — it lands in a
 * CI shard and cannot silently vanish when a suite is deleted. It is the only suite that plays a game to
 * its end state and then resets on purpose, which is the R2 protocol's whole reason to exist.
 *
 * Requires: the store on ROOMS_URL (default 127.0.0.1:8891) and a preview serving a build made with
 * VITE_ROOMS_URL pointing at it (`npm run build` with VITE_ROOMS_URL set).
 */
import { stepThroughSplash } from './lib/splash.mjs';
import { dockOpen } from './lib/dock.mjs';
import { chromium } from 'playwright';

import { assertBase } from './lib/base-guard.mjs';
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
await assertBase(BASE); // N4: never silently test a foreign/stale dist
const ROOMS_URL = process.env.ROOMS_URL ?? 'http://127.0.0.1:8891';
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
  await stepThroughSplash(page); // splash-first boot: CTA is 'begin'
  await (await dockOpen(page, 'games-open')).click();
  await page.getByTestId('games-hub').waitFor({ timeout: 20000 });
  return page;
};

const A = await mkPage();
const B = await mkPage();
const errors = [];
for (const [n, p] of [['A', A], ['B', B]]) {
  p.on('pageerror', (e) => errors.push(`${n}: ${e}`));
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${n}: ${m.text()}`); });
}
check('both phones reach the hub', (await A.getByTestId('games-hub').count()) === 1 && (await B.getByTestId('games-hub').count()) === 1);

/** Fresh-room phases are the whole game: wait for a phase + round, never a sleep. */
const waitPhase = (page, phase, round, timeout = 20000) => page.waitForFunction(
  ({ phase, round }) => {
    const el = document.querySelector('[data-testid="trade-room"]');
    if (!el) return false;
    if (el.getAttribute('data-phase') !== phase) return false;
    return round === null || el.getAttribute('data-round') === String(round);
  },
  { phase, round },
  { timeout },
);

// ---- A creates a Trade room through the hub ------------------------------------------------
await A.getByTestId('rooms-new').click();
await A.getByTestId('rooms-new-trade').click();
await A.getByTestId('trade-room').waitFor({ timeout: 20000 });
const code = ((await A.getByTestId('trade-room-code').textContent()) || '').trim();
check('phone A opens a Trade room', /^[A-Z2-9]{4}$/.test(code), code);
check('the room says it is Trade', /Trade/.test(((await A.getByTestId('trade-room').textContent()) || '')), code);
check('phone A is in Round 1, ranking, before anybody else moves',
  (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'rank' && (await A.getByTestId('trade-room').getAttribute('data-round')) === '0',
  { phase: await A.getByTestId('trade-room').getAttribute('data-phase'), round: await A.getByTestId('trade-room').getAttribute('data-round') });

// ---- B joins with the four letters, through the hub ----------------------------------------
await B.getByTestId('rooms-code').fill(code);
await B.getByTestId('rooms-join').click();
await B.getByTestId('trade-room').waitFor({ timeout: 20000 });
check('phone B opens the same room', (await B.getByTestId('trade-room').count()) === 1 && ((await B.getByTestId('trade-room-code').textContent()) || '').trim() === code, await B.getByTestId('trade-room-code').textContent());
check('phone B is in the same Round 1, ranking',
  (await B.getByTestId('trade-room').getAttribute('data-phase')) === 'rank' && (await B.getByTestId('trade-room').getAttribute('data-round')) === '0', { phase: await B.getByTestId('trade-room').getAttribute('data-phase') });

// ---- play three rounds to the end state -----------------------------------------------------
// Both phones rank the same dealt eight prompts in the same order (the deal is room-seed
// derived, promptsFor — every room differs), pick the same top prompt, and both publish — which
// is an agreed round. The end-state pins are ROOM-SEED INDEPENDENT: the two-phone trade game keeps
// the echo discount (pointsFor minus 3 for rankings within an inversion of the dealt order), and
// the dealt order changes per room — so a scripted "same top chip every round" run banks different
// totals per room. The invariants that hold on EVERY seed: both phones read the same verdict, both
// banks are identical (same dealt order + same taps), and the verdict/goal-line is consistent with
// each side's total against TRADE_GOAL (16). Pin those, never a specific total.
for (let round = 0; round < 3; round++) {
  // A ranks; B is expected to rank independently. The two rank-done clicks are parallel in the
  // protocol - they never gate each other's screens, so there is no hand-off to wait for.
  const top = ((await A.locator('[data-testid^="trade-room-up-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid').replace('trade-room-up-', '')))) || [])[0];
  check(`round ${round + 1}: A has an order to rank (${top})`, Boolean(top), top);
  await A.getByTestId('trade-room-rank-done').click();
  await waitPhase(A, 'pick', round);
  await B.getByTestId('trade-room-rank-done').click();
  await waitPhase(B, 'pick', round);

  // Both pick the same top prompt (agreed round). The two picks do not sequence through
  // each other's screens - the protocol allows either seat to act first - so neither phone
  // is awaited here beyond the click itself.
  await A.getByTestId(`trade-room-pick-${top}`).click();
  await B.getByTestId(`trade-room-pick-${top}`).click();

  // The first revealer (round 0/2 -> A, round 1 -> B) publishes first; the second phone is then offered theirs.
  const first = round % 2 === 0 ? 'a' : 'b';
  const second = first === 'a' ? 'b' : 'a';
  const [firstPage, secondPage] = first === 'a' ? [A, B] : [B, A];
  await waitPhase(firstPage, 'reveal', round);
  await firstPage.getByTestId('trade-room-publish').click();
  await waitPhase(secondPage, 'reveal', round);
  await secondPage.getByTestId('trade-room-publish').click();
  await Promise.all([
    waitPhase(A, 'resolved', round),
    waitPhase(B, 'resolved', round),
  ]);
  check(`round ${round + 1}: both phones settle the round`, (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'resolved' && (await B.getByTestId('trade-room').getAttribute('data-phase')) === 'resolved');

  // Each phone turns its own page (fix300 #93); both turning advances.
  await B.getByTestId('trade-room-next').click();
  await A.getByTestId('trade-room-next').click();
  if (round < 2) await Promise.all([waitPhase(A, 'rank', round + 1), waitPhase(B, 'rank', round + 1)]);
  else await Promise.all([waitPhase(A, 'end', null), waitPhase(B, 'end', null)]);
}

// ---- the end state: the verdict, on both phones ---------------------------------------------
check('phone A reaches the end panel', (await A.getByTestId('trade-room-end').count()) === 1, { phase: await A.getByTestId('trade-room').getAttribute('data-phase'), round: await A.getByTestId('trade-room').getAttribute('data-round') });
check('phone B reaches the same end panel', (await B.getByTestId('trade-room-end').count()) === 1);
const aEnd = ((await A.getByTestId('trade-room-end-outcome').textContent()) || '').trim();
const bEnd = ((await B.getByTestId('trade-room-end-outcome').textContent()) || '').trim();
const aGoal = ((await A.getByTestId('trade-room-end-goal-line').textContent()) || '').trim();
const bGoal = ((await B.getByTestId('trade-room-end-goal-line').textContent()) || '').trim();
const aTotal = Number((aGoal.match(/banked (\d+) of 16/) || [])[1]);
const bTotal = Number((bGoal.match(/banked (\d+) of 16/) || [])[1]);
check('both phones read the same verdict', aEnd === bEnd, { aEnd, bEnd });
check('both phones banked the same total (identical dealt order + identical taps)',
  Number.isFinite(aTotal) && Number.isFinite(bTotal) && aTotal === bTotal, { aGoal, bGoal });
check('each verdict is consistent with the banked total (won ↔ ≥16 else lost)',
  Number.isFinite(aTotal) && (/You did it/.test(aEnd) === (aTotal >= 16)) && (/Not this time/.test(aEnd) === (aTotal < 16)), { aEnd, aGoal });
check('phone A goal-line arithmetic is exact ("you did it" ≥16 else "16-n short")',
  Number.isFinite(aTotal) &&
    (aTotal >= 16 ? /you did it/.test(aGoal) : new RegExp(`${16 - aTotal} short`).test(aGoal)), aGoal);
check('phone B goal-line arithmetic is exact ("you did it" ≥16 else "16-n short")',
  Number.isFinite(bTotal) &&
    (bTotal >= 16 ? /you did it/.test(bGoal) : new RegExp(`${16 - bTotal} short`).test(bGoal)), bGoal);
check('both phones show the same room code', ((await A.getByTestId('trade-room-code').textContent()) || '').trim() === code && ((await B.getByTestId('trade-room-code').textContent()) || '').trim() === code);
const aHistory = ((await A.getByTestId('trade-room-history').textContent()) || '').replace(/\s+/g, ' ');
const bHistory = ((await B.getByTestId('trade-room-history').textContent()) || '').replace(/\s+/g, ' ');
check('both phones show all three rounds as agreed', [1, 2, 3].every((r) => new RegExp(`r${r}\\s*agreed`).test(aHistory) && new RegExp(`r${r}\\s*agreed`).test(bHistory)), { aHistory, bHistory });

// ---- the R2 reset protocol: Again, on ONE phone, resets the SAME room for BOTH --------------
await A.getByTestId('trade-room-again').click();
await waitPhase(A, 'rank', 0);
await waitPhase(B, 'rank', 0);
check('phone A resets to a fresh round on the SAME room code', ((await A.getByTestId('trade-room-code').textContent()) || '').trim() === code && (await A.getByTestId('trade-room').getAttribute('data-phase')) === 'rank' && (await A.getByTestId('trade-room').getAttribute('data-round')) === '0', await A.getByTestId('trade-room').getAttribute('data-phase'));
check('phone B resets to the same fresh round', ((await B.getByTestId('trade-room-code').textContent()) || '').trim() === code && (await B.getByTestId('trade-room').getAttribute('data-phase')) === 'rank' && (await B.getByTestId('trade-room').getAttribute('data-round')) === '0', { code: await B.getByTestId('trade-room-code').textContent(), phase: await B.getByTestId('trade-room').getAttribute('data-phase') });
check('the end panel is gone on both phones', (await A.getByTestId('trade-room-end').count()) === 0 && (await B.getByTestId('trade-room-end').count()) === 0);
const aFresh = ((await A.getByTestId('trade-room-history').textContent()) || '').replace(/\s+/g, ' ');
const bFresh = ((await B.getByTestId('trade-room-history').textContent()) || '').replace(/\s+/g, ' ');
check('the fresh rounds carry no agreed rows (no history from before the reset leaks in)', !/agreed/.test(aFresh) && !/agreed/.test(bFresh), { aFresh, bFresh });

// ---- Back returns both phones to the hub cleanly --------------------------------------------
await A.getByTestId('trade-room-exit').click();
await B.getByTestId('trade-room-exit').click();
await A.waitForFunction(() => !document.querySelector('[data-testid="trade-room"]'), null, { timeout: 10000 });
await B.waitForFunction(() => !document.querySelector('[data-testid="trade-room"]'), null, { timeout: 10000 });
check('phone A is back at the hub', (await A.getByTestId('games-hub').count()) === 1);
check('phone B is back at the hub', (await B.getByTestId('games-hub').count()) === 1);
check('no errors surfaced in either phone', errors.length === 0, errors.slice(0, 3));

await browser.close();
console.log(`\n${fail === 0 ? 'TWO PHONE ROOMS JOURNEY PASS' : 'TWO PHONE ROOMS JOURNEY FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
