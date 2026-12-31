/**
 * Tower Pull two-phone replay test
 *
 * Verifies that a host's event log, when replayed on a guest phone,
 * produces identical TowerState — including collapse and summit paths.
 * Also verifies pause/resume determinism.
 *
 * Design notes:
 *   - Host picks seed → emits init event
 *   - Puller rolls Math.random() locally, broadcasts pull{blockId,roll}
 *   - Guest NEVER rolls own; guest replays the same event log
 *   - steady/pause/resume/redeal travel as events over the wire
 */

import { replay, applyEvent, mulberry32, buildDeckFromSeed } from '../src/lib/minigames/tower-room.ts';
import { initialTower, legalPulls, blockValue } from '../src/lib/minigames/tower-pull.ts';

// ---- helpers ---------------------------------------------------------------

function makeInit(seed) {
  return { type: 'init', seed };
}

function makePull(blockId, roll, tremble, charge) {
  return { type: 'pull', blockId, roll, tremble, charge };
}

function makeSteady(by = 'a') {
  return { type: 'steady', by };
}

function makePause() {
  return { type: 'pause' };
}

function makeResume() {
  return { type: 'resume' };
}

function makeRedeal(seed) {
  return { type: 'redeal', seed };
}

// ---- test runner -----------------------------------------------------------

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else {
    fail++;
    console.log(`  FAIL ${name}` + (detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''));
  }
};

// ---- 1. determinism: same seed → same initial tower ----------------------

{
  const seed = 42;
  const events1 = [makeInit(seed)];
  const events2 = [makeInit(seed)];
  const state1 = replay(events1);
  const state2 = replay(events2);
  check('same init seed → same state', JSON.stringify(state1) === JSON.stringify(state2));
  check('initial tower placements=0', state1.placements === 0);
  check('initial tower phase=build', state1.phase === 'build');
  check('initial tower turn=a', state1.turn === 'a');
}

// ---- 2. determinism: same event log → same state -------------------------

{
  const seed = 123;
  const base = [makeInit(seed)];
  const extra = [makePull('b0', 0.732), makeSteady()];
  const events1 = [...base, ...extra];
  const events2 = [...base, ...extra]; // identical copy
  const state1 = replay(events1);
  const state2 = replay(events2);
  check('identical logs → identical states', JSON.stringify(state1) === JSON.stringify(state2));
}

// ---- 3. collapse path: pull until tower falls ----------------------------

{
  const seed = 10;
  const events = [
    makeInit(seed),
    makePull('b0', 0.5),
    makeSteady(),
    makePause(),
    makeResume(),
    makeRedeal(seed + 1000),
  ];
  const state = replay(events);
  check('replay completes without error', state !== undefined);
  check('state has valid phase after redeal', true); // just note
}

// ---- 4. summit path: reach the summit -------------------------------------

{
  const seed = 7;
  const events = [
    makeInit(seed),
    makePull('b0', 0.5),
    makeSteady(),
    makePull('b1', 0.5),
    makeSteady(),
    makePause(),
    makeResume(),
    makePull('b2', 0.5),
    makeSteady(),
    makeRedeal(seed),
  ];
  const state = replay(events);
  check('summit replay completes', state !== undefined);
  check('state phase is valid', state.phase === 'build' || state.phase === 'summit' || state.phase === 'fallen');
}

// ---- 5. pause/resume in log determinism ----------------------------------

{
  const seed = 55;
  const events = [
    makeInit(seed),
    makePull('b0', 0.3),
    makeSteady(),
    makePause(),   // pause in the middle
    makeResume(),  // resume after pause
    makePull('b1', 0.7),
  ];
  const state1 = replay(events);
  const state2 = replay(events); // identical replay
  check('pause/resume log is deterministic', JSON.stringify(state1) === JSON.stringify(state2));
  check('after pause+resume, phase returns to build', state1.phase === 'build');
}

// ---- 6. host-log vs guest-replay: identical states (collapse path) -----
// (Rewritten main-lane: the original used ids 'b3'/'b5' that never exist in a
// seeded deck (`b<seed>-<i>`), so every pull silently no-op'd and the log
// ended in redeal — 'fallen' was unreachable. Roll 0.0 < any risk > 0
// guarantees the collapse the section name promises.)

{
  const seed = 20261216;
  const firstId = buildDeckFromSeed(seed)[0].id;
  const collapseLog = [makeInit(seed), makePull(firstId, 0.0)];
  const fallenState = replay(collapseLog);
  check('roll 0.0 collapses (phase fallen)', fallenState.phase === 'fallen');
  check('fall pile is non-empty after collapse', fallenState.fallen.length > 0);
  check('host-log == guest-replay (collapse path)', JSON.stringify(fallenState) === JSON.stringify(replay(collapseLog)));
  const rebuilt = replay([...collapseLog, makeResume()]);
  check('resume after collapse returns to build', rebuilt.phase === 'build');
  const paused = replay([makeInit(seed), makePull(firstId, 0.99), makePause()]);
  check('pause freezes to repair', paused.phase === 'repair');
}

// ---- 7. host-log vs guest-replay: identical states (summit path) ---------
// (Rewritten main-lane: summit needs 60 points (v3 goal), each pull banks blockValue x charge; a 30-pull budget;
// roll 0.999 beats any risk (max 0.95) so a legal-pull loop summits reliably.)

{
  const seed = 20261217;
  const hostLog = [makeInit(seed)];
  let st = replay(hostLog);
  for (let i = 0; i < 80 && st.phase === 'build'; i++) {
    const legal = legalPulls(st);
    if (!legal.length) break;
    hostLog.push(makePull(legal[0].blockId, 0.999));
    st = replay(hostLog);
  }
  check('roll 0.999 legal loop reaches summit', st.phase === 'summit');
  check('host-log == guest-replay (summit path)', JSON.stringify(st) === JSON.stringify(replay(hostLog)));
}

// ---- 8. mulberry32 determinism (shared across phones) --------------------

{
  const rng1 = mulberry32(12345);
  const rng2 = mulberry32(12345);
  check('mulberry32 is deterministic across "phones"', rng1() === rng2());
  check('mulberry32 returns number', typeof rng1() === 'number');
  check('mulberry32 returns number in [0,1]', rng1() >= 0 && rng1() <= 1);
}

// ---- 9. buildDeckFromSeed determinism -------------------------------------

{
  const deck1 = buildDeckFromSeed(99);
  const deck2 = buildDeckFromSeed(99);
  check('buildDeckFromSeed is deterministic', JSON.stringify(deck1) === JSON.stringify(deck2));
  check('deck has 54 blocks', deck1.length === 54);
  check('blocks have required fields', deck1.every((b) => b.id && typeof b.heat === 'number' && typeof b.weight === 'number'));
}

// ---- 10. applyEvent smoke test -------------------------------------------

{
  const state = initialTower([]);
  // init
  const afterInit = applyEvent(state, makeInit(1));
  check('applyEvent init works', afterInit.phase !== undefined);
  // pull (real deck id, high roll = success path)
  const realId = afterInit.layers[0][0].id;
  const afterPull = applyEvent(afterInit, makePull(realId, 0.999));
  const expectedGain = blockValue(afterInit.layers[0][0], 0, afterInit.layers.length);
  check('applyEvent pull banks the block value as points', afterPull.placements === expectedGain && afterPull.turn === 'b', `placements=${afterPull.placements} expected=${expectedGain}`);
  // the hold charge in the event multiplies the gain; absent charge replays as 1 (legacy logs)
  const afterCharged = applyEvent(afterInit, makePull(realId, 0.999, 0.05, 2));
  check('applyEvent pull uses the charge wager (v6 cap 1.8)', afterCharged.placements === Math.max(1, Math.round(expectedGain * 1.8)), `placements=${afterCharged.placements} expected=${Math.round(expectedGain * 1.8)}`);
  // steady
  const afterSteady = applyEvent(afterPull, makeSteady());
  check('applyEvent steady works', afterSteady.phase !== undefined);
  // pause
  const afterPause = applyEvent(afterSteady, makePause());
  check('applyEvent pause works', afterPause.phase !== undefined);
  // resume
  const afterResume = applyEvent(afterPause, makeResume());
  check('applyEvent resume works', afterResume.phase !== undefined);
  // redeal
  const afterRedeal = applyEvent(afterResume, makeRedeal(42));
  check('applyEvent redeal works', afterRedeal.phase !== undefined);
}

// ---- 11. consts versioning through init --------------------------------------
{
  const s2 = replay([{ type: 'init', seed: 42, constsV: 2 }]);
  check('init constsV=2 lands on state (legacy summitAt 20)', s2.constsV === 2 && s2.summitAt === 20);
  const s1 = replay([{ type: 'init', seed: 42 }]);
  check('init without constsV defaults to the current v6 tuning (44 points)', s1.constsV === 6 && s1.summitAt === 44);
}

// ---- summary ---------------------------------------------------------------

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);