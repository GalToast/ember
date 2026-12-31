/**
 * Stack — the rules, asserted. Spec: docs/stack-minigame-spec.md + act-stakes addendum 2026-12-23.
 * Run: node --experimental-strip-types --no-warnings tests/stack.test.mjs
 *
 * Every run opens on a 'stake' phase: both partners privately pick steady/bold
 * before each act (including act 1).
 *
 * 2026-12-30 both-player redesign: a beat only ONE partner lands costs -1
 * (x multiplier) instead of +1, so one thumb alone falls in act 1; both-bold
 * raises the tower cap to 18 so bold banks buffer height (the stake decision);
 * tolerances widened to 150/115/85 ms for two thumbs on one phone.
 */
import {
  initStack,
  beginStack,
  tap,
  tick,
  chooseStake,
  outcome,
  closingLine,
  stackBeatTarget,
  stackToleranceMs,
  STACK_ACTS,
  BEAT_COUNTS,
  STACK_GOAL_MS,
  STACK_START_TOWER,
  STACK_MAX_TOWER,
  STACK_MISMATCH_COST,
  STACK_BOLD_MAX_TOWER,
  STACK_ONE_IN_COST,
} from '../src/lib/minigames/stack.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

/** Resolve the pending act's stake so the run clock opens. */
const resolveStake = (g, a, b) => chooseStake(chooseStake(g, 'a', a), 'b', b);
const steadyRun = (g) => resolveStake(g, 'steady', 'steady');
const boldRun = (g) => resolveStake(g, 'steady', 'bold'); // mismatch helper kept separate below

/** Advance by ticking straight to the next beat target and tap both players in tolerance. */
const perfectBeat = (g) => {
  const target = stackBeatTarget(g.actIndex, g.beatIndex);
  if (target > g.t) g = tick(g, target - g.t);
  g = tap(g, 'a', target);
  g = tap(g, 'b', target);
  return g;
};

/** Close the current beat with no taps (a miss) via the clock. */
const missBeat = (g) => {
  const target = stackBeatTarget(g.actIndex, g.beatIndex);
  return tick(g, target + stackToleranceMs(g.actIndex, g.beatIndex) - g.t);
};

/** Close the current beat with exactly one tap in tolerance (-1 before multiplier: both are required). */
const oneInBeat = (g) => {
  let s = g;
  const target = stackBeatTarget(s.actIndex, s.beatIndex);
  if (target > s.t) s = tick(s, target - s.t);
  s = tap(s, 'a', target);
  s = tap(s, 'b', target - 400); // early: out of every act's tolerance
  return tick(s, target + stackToleranceMs(s.actIndex, s.beatIndex) - s.t);
};

const boldRun2 = (g) => resolveStake(g, 'bold', 'bold');

/** Advance to the first beat of act `n` (0/1/2) by perfect play, resolving steady stakes at each boundary. */
const toAct = (g, n) => {
  let s = g;
  let guard = 0;
  while (guard++ < 500) {
    if (s.phase === 'stake') { s = steadyRun(s); continue; }
    if (s.phase !== 'run') return s;
    if (s.actIndex >= n) return s;
    if (s.beatIndex < BEAT_COUNTS[s.actIndex]) s = perfectBeat(s);
    else {
      const need = STACK_ACTS[s.actIndex].endMs - s.t;
      s = tick(s, need > 0 ? need : 1);
    }
  }
  return s;
};

// ---- 1. initStack ------------------------------------------------------------
{
  const g = initStack();
  check('init phase is intro', g.phase === 'intro', g.phase);
  check('init tower is 8', g.tower === STACK_START_TOWER && g.tower === 8, g.tower);
  check('init maxTower is 8', g.maxTower === STACK_START_TOWER, g.maxTower);
  check('init t is 0', g.t === 0, g.t);
  check('init actIndex 0 and beatIndex 0', g.actIndex === 0 && g.beatIndex === 0);
  check('init beats empty and taps null', g.beats.length === 0 && g.taps.a === null && g.taps.b === null);
  check('init stakes unchosen, multiplier 1, no reveal', g.stakePick.a === null && g.stakePick.b === null && g.multiplier === 1 && g.lastStakeResult === null);
  check('init streaks 0 and outcome running', g.togetherStreak === 0 && g.bestTogether === 0 && outcome(g) === 'running');
  check('init ignores seed (deterministic)', JSON.stringify(initStack(99)) === JSON.stringify(g));
}

// ---- 2. intro guards / begin --------------------------------------------------
{
  const g = initStack();
  check('tap on intro is a no-op', JSON.stringify(tap(g, 'a', 500)) === JSON.stringify(g));
  check('tick on intro is a no-op', JSON.stringify(tick(g, 500)) === JSON.stringify(g));
  check('chooseStake on intro is a no-op', JSON.stringify(chooseStake(g, 'a', 'steady')) === JSON.stringify(g));
}
{
  const g = beginStack(initStack());
  check('beginStack -> stake (act-1 pick, not the run clock)', g.phase === 'stake', g.phase);
  check('beginStack resets t/act/beat/tower', g.t === 0 && g.actIndex === 0 && g.beatIndex === 0 && g.tower === STACK_START_TOWER);
  check('beginStack resets stakes to unchosen, multiplier 1', g.stakePick.a === null && g.stakePick.b === null && g.multiplier === 1 && g.lastStakeResult === null);
  check('beginStack outcome running', outcome(g) === 'running');
}

// ---- 3. beat counts & targets -------------------------------------------------
{
  check('BEAT_COUNTS is [39,51,63]', BEAT_COUNTS[0] === 39 && BEAT_COUNTS[1] === 51 && BEAT_COUNTS[2] === 63, BEAT_COUNTS);
  // ramped spacing averages to the flat interval: last targets unchanged
  check('act 1 last beat target is 39 average spacings in', Math.abs(stackBeatTarget(0, 38) - 39 * 750) < 1e-6, stackBeatTarget(0, 38));
  check('act 2 last beat target is 51 average spacings in', Math.abs(stackBeatTarget(1, 50) - (30_000 + 51 * 577)) < 1e-6, stackBeatTarget(1, 50));
  check('act 3 last beat target is 63 average spacings in', Math.abs(stackBeatTarget(2, 62) - (60_000 + 63 * 469)) < 1e-6, stackBeatTarget(2, 62));
  check('beat 0 target of each act (ramp start spacing)', stackBeatTarget(0, 0) === 840 && stackBeatTarget(1, 0) === 30_660 && stackBeatTarget(2, 0) === 60_494);
}

// ---- 4. tap recording / double tap / early tap --------------------------------
{
  let g = steadyRun(beginStack(initStack()));
  g = tap(g, 'a', stackBeatTarget(0, 0));
  check('tap at beat-0 target stores offset 0 on beat 0', g.taps.a === 0 && g.beats.length === 0 && g.beatIndex === 0, g.taps);
  const before = JSON.stringify(g);
  g = tap(g, 'a', stackBeatTarget(0, 0) + 10);
  check('second tap by same player in one beat ignored', JSON.stringify(g) === before);
  g = tap(g, 'a', stackBeatTarget(0, 0) + 50);
  check('double tap still ignored after time passes (offset unchanged)', g.taps.a === 0, g.taps.a);
}
{
  let g = steadyRun(beginStack(initStack()));
  g = tap(g, 'a', stackBeatTarget(0, 0));
  g = tap(g, 'b', stackBeatTarget(0, 0));
  check('both taps resolve beat 0 immediately', g.beats.length === 1 && g.beatIndex === 1, { beats: g.beats.length, beatIndex: g.beatIndex });
  check('beat 0 taps in tolerance: +3 (steady x1)', g.beats[0].together === true && g.beats[0].delta === 3 && g.tower === 11, g.beats[0]);
  check('taps cleared after resolution', g.taps.a === null && g.taps.b === null);
  g = tap(g, 'a', stackBeatTarget(0, 1));
  check('a tap at the next beat target maps to offset 0 for the pending beat', g.beats.length === 1 && g.beatIndex === 1 && g.taps.a === 0, g.taps);
  g = tap(g, 'b', stackBeatTarget(0, 1));
  check('beat 1 together resolves too (+3 clamped: 11 -> 12, delta 1)', g.beats.length === 2 && g.beats[1].together === true && g.beats[1].delta === 1 && g.tower === 12, g.beats[1]);
}

// ---- 5. tolerance boundaries (inclusive at ±tol) ------------------------------
for (const [label, off, expected] of [
  ['exact +tol is in', 175, true],
  ['exact -tol is in', -175, true],
  ['+tol+1 is out', 176, false],
  ['-tol-1 is out', -176, false],
]) {
  let g = steadyRun(beginStack(initStack()));
  const target = stackBeatTarget(0, 0);
  g = tap(g, 'a', target + off);
  g = tap(g, 'b', target);
  if (!g.beats.length) g = tick(g, target + stackToleranceMs(0, 0) - g.t + 1);
  check(`act1 ${label} for A (offset ${off})`, g.beats[0].aIn === expected && g.beats[0].bIn === true, g.beats[0]);
}

// ---- 6. scoring: one-in, both-out, misses, cap, streak (steady, x1) -----------
{
  let g = steadyRun(beginStack(initStack()));
  g = tap(g, 'a', stackBeatTarget(0, 0));
  g = tap(g, 'b', stackBeatTarget(0, 0) - 300); // early, out of tolerance
  g = tick(g, stackBeatTarget(0, 0) + stackToleranceMs(0, 0) - g.t);
  check('one in + one out -> -1, together false (both are required)', g.beats[0].aIn === true && g.beats[0].bIn === false && g.beats[0].together === false && g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
  check('one-in beat resets together streak', g.togetherStreak === 0 && g.bestTogether === 0);
}
{
  let g = steadyRun(beginStack(initStack()));
  g = tap(g, 'a', stackBeatTarget(0, 0) - 300);
  g = tap(g, 'b', stackBeatTarget(0, 0) - 320);
  g = tick(g, stackBeatTarget(0, 0) + stackToleranceMs(0, 0) - g.t);
  check('both out of tolerance -> -penalty(1), together false', g.beats[0].aIn === false && g.beats[0].bIn === false && g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
}
{
  let g = steadyRun(beginStack(initStack()));
  g = tick(g, stackBeatTarget(0, 0) + stackToleranceMs(0, 0)); // window closes -> miss
  check('timeout with no taps resolves as -1 miss (act 1)', g.beats.length === 1 && g.beats[0].delta === -1 && g.tower === 7 && g.beatIndex === 1, g.beats[0]);
  g = tick(g, stackBeatTarget(0, 1) + stackToleranceMs(0, 1) - g.t); // beat 1 window closes
  check('second no-tap beat also -1 -> tower 6', g.beats.length === 2 && g.tower === 6, { beats: g.beats.length, tower: g.tower });
}
{
  // tick resolving multiple beats in one call (3rd beat window closes ~2678)
  let g = steadyRun(beginStack(initStack()));
  g = tick(g, 2700);
  check('tick(2700) resolves exactly 3 beats (beats 0,1,2)', g.beats.length === 3 && g.beatIndex === 3, g.beats.length);
  check('3 misses in act 1 -> tower 5', g.tower === 5 && g.beats.every((b) => b.delta === -1), g.tower);
}
{
  // together cap: 8 -> 11 -> 12 -> 12 (deltas 3, 2, 0), maxTower 12
  let g = steadyRun(beginStack(initStack()));
  g = perfectBeat(g);
  g = perfectBeat(g);
  g = perfectBeat(g);
  check('together deltas clamped at 12: [3,1,0]', g.beats[0].delta === 3 && g.beats[1].delta === 1 && g.beats[2].delta === 0, g.beats.map((b) => b.delta));
  check('tower/maxTower at cap 12', g.tower === 12 && g.maxTower === 12 && g.tower <= STACK_MAX_TOWER);
  check('together streak grows 1,2,3 and best 3', g.togetherStreak === 3 && g.bestTogether === 3, { s: g.togetherStreak, b: g.bestTogether });
  check('maxTower recorded', g.maxTower === STACK_MAX_TOWER);
}
{
  // streak resets after a miss; best keeps max
  let g = steadyRun(beginStack(initStack()));
  g = perfectBeat(g);
  g = perfectBeat(g);
  const missTarget = stackBeatTarget(0, g.beatIndex);
  g = tap(tap(g, 'a', missTarget - 400), 'b', missTarget - 400);
  g = tick(g, missTarget + stackToleranceMs(0, g.beatIndex) - g.t);
  check('failed beat resets togetherStreak to 0, bestTogether stays 2', g.togetherStreak === 0 && g.bestTogether === 2, { s: g.togetherStreak, b: g.bestTogether });
}

// ---- 7. clock / tick edge cases ------------------------------------------------
{
  const g = steadyRun(beginStack(initStack()));
  check('tick dt=0 is a no-op', JSON.stringify(tick(g, 0)) === JSON.stringify(g));
  check('tick negative dt is a no-op', JSON.stringify(tick(g, -50)) === JSON.stringify(g));
  const t1 = tick(g, 100);
  check('tick advances t', t1.t === 100);
  const t2 = tick(t1, 0);
  check('tick 0 mid-run keeps t', t2.t === 100 && t2.beats.length === 0);
}

// ---- 8. early tap stored, not resolved until other player/tick ----------------
{
  let g = steadyRun(beginStack(initStack()));
  g = tap(g, 'a', stackBeatTarget(0, 0) - 300); // offset -300 (early)
  check('early single tap is stored, beat stays pending', g.taps.a === -300 && g.beats.length === 0 && g.beatIndex === 0);
  g = tick(g, stackBeatTarget(0, 0) + stackToleranceMs(0, 0) - g.t); // close beat by time
  check('timeout resolves early tap as miss for A -> -1', g.beats[0].aIn === false && g.beats[0].bIn === false && g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
}

// ---- 9. act rollover now pauses at the stake, then per-act penalties -----------
{
  let g = steadyRun(beginStack(initStack()));
  g = toAct(g, 1);
  check('toAct(1): actIndex 1, beatIndex 0, t at the 30000 boundary, steady run open', g.actIndex === 1 && g.beatIndex === 0 && g.t >= 30_000 && g.phase === 'run', { actIndex: g.actIndex, t: g.t, beatIndex: g.beatIndex, phase: g.phase });
  check('toAct(1) resolved all 39 act-1 beats', g.beats.length === 39, g.beats.length);
  const before = g.tower;
  g = tick(g, stackBeatTarget(1, 0) + stackToleranceMs(1, 0) - g.t);
  check('act 2 miss costs penalty 2 (steady x1)', g.beats.length === 40 && g.beats.at(-1).delta === -2 && g.tower === before - 2, g.beats.at(-1));
  const g2 = toAct(steadyRun(beginStack(initStack())), 2);
  const before3 = g2.tower;
  const g3 = tick(g2, stackBeatTarget(2, 0) + stackToleranceMs(2, 0) - g2.t);
  check('act 3 miss costs penalty 3 (steady x1)', g3.beats.at(-1).delta === -3 && g3.tower === before3 - 3, g3.beats.at(-1));
}

// ---- 10. tower floor 0 / lose / freeze -----------------------------------------
{
  let g = steadyRun(beginStack(initStack()));
  g = tick(g, 20_000); // enough to miss 8 beats in act 1 (8 * 1 = 8)
  check('8 misses drop tower to 0 and lose', g.tower === 0 && outcome(g) === 'lost' && g.phase === 'end', { tower: g.tower, outcome: outcome(g), phase: g.phase });
  check('lose ends at the 8th beat (no beats after tower hits 0)', g.beats.length === 8 && g.beats.at(-1).delta === -1, g.beats.length);
  const frozen = tick(g, 5000);
  check('ended state ignores further ticks', JSON.stringify(frozen) === JSON.stringify(g));
  check('tap after end is a no-op', JSON.stringify(tap(g, 'a', g.t)) === JSON.stringify(g));
  check('chooseStake after end is a no-op', JSON.stringify(chooseStake(g, 'a', 'steady')) === JSON.stringify(g));
  check('closingLine lost names act and streak', /The tower fell in act 1/.test(closingLine(g)) && /best together streak 0/.test(closingLine(g)), closingLine(g));
}

// ---- 11. full perfect run (steady stakes) -> win --------------------------------
let fullPerfect;
{
  let g = steadyRun(beginStack(initStack()));
  for (;;) {
    if (g.phase === 'stake') { g = steadyRun(g); continue; }
    if (g.phase !== 'run') break;
    if (g.beatIndex < BEAT_COUNTS[g.actIndex]) {
      g = perfectBeat(g);
    } else {
      const need = STACK_ACTS[g.actIndex].endMs - g.t;
      g = tick(g, need > 0 ? need : 1);
    }
  }
  fullPerfect = g;
  check('perfect run ends won at t=90000', g.phase === 'end' && outcome(g) === 'won' && g.t === 90_000, { t: g.t, outcome: outcome(g), phase: g.phase });
  check('perfect run resolved all 153 beats', g.beats.length === 39 + 51 + 63, g.beats.length);
  check('perfect run at cap 12, maxTogether 153 (streak carries across acts)', g.tower === 12 && g.maxTower === 12 && g.bestTogether === 153, { tower: g.tower, best: g.bestTogether });
  check('closingLine won names tower and streak', /The tower stood 12 high/.test(closingLine(g)) && /best together streak 153/.test(closingLine(g)), closingLine(g));
  const frozen = tick(g, 500);
  check('won state ignores further ticks', JSON.stringify(frozen) === JSON.stringify(g));
}

// ---- 12. beginStack after end resets cleanly -----------------------------------
{
  const reset = beginStack(fullPerfect);
  check('beginStack(end) resets to a fresh stake pick', reset.phase === 'stake' && reset.t === 0 && reset.tower === 8 && reset.beats.length === 0 && reset.bestTogether === 0 && reset.actIndex === 0 && reset.beatIndex === 0);
  check('reset clears the stale stake/reveal', reset.stakePick.a === null && reset.stakePick.b === null && reset.lastStakeResult === null && reset.multiplier === 1);
}

// ---- 13. determinism -------------------------------------------------------------
{
  const run = () => {
    let g = resolveStake(beginStack(initStack(123)), 'steady', 'bold');
    g = tick(g, 900);
    g = tap(g, 'a', stackBeatTarget(0, 0));
    g = tap(g, 'b', 760);
    g = tick(g, 2000);
    return g;
  };
  check('same inputs (including stakes) produce identical state', JSON.stringify(run()) === JSON.stringify(run()));
}

// ---- 14. running closing line ------------------------------------------------------
{
  const g = tick(steadyRun(beginStack(initStack())), 100);
  check('running closingLine is neutral', /The tower stands 8 high/.test(closingLine(g)), closingLine(g));
  check('outcome helper returns running mid-run', outcome(g) === 'running');
}

// ---- 15. stake picks: guards + both-steady ------------------------------------------
{
  const g = steadyRun(beginStack(initStack()));
  check('both steady -> run with multiplier 1', g.phase === 'run' && g.multiplier === 1, { phase: g.phase, m: g.multiplier });
  check('both steady reveals the word and keeps the tower', g.lastStakeResult?.word === 'both-steady' && g.tower === STACK_START_TOWER, g.lastStakeResult);
  check('first pick only: phase stays stake, clock untouched, no reveal yet', (() => {
    const p = chooseStake(beginStack(initStack()), 'a', 'steady');
    return p.phase === 'stake' && p.stakePick.a === 'steady' && p.stakePick.b === null && p.t === 0 && p.lastStakeResult === null;
  })());
  check('second pick by the same seat is ignored (one pick each)', (() => {
    const p = chooseStake(chooseStake(beginStack(initStack()), 'a', 'steady'), 'a', 'bold');
    return p.stakePick.a === 'steady' && p.stakePick.b === null && p.phase === 'stake';
  })());
  check('tap during stake is a no-op (clock frozen, no beats)', (() => {
    const p = beginStack(initStack());
    const q = tick(tap(p, 'a', stackBeatTarget(0, 0)), 5000);
    return JSON.stringify(q) === JSON.stringify(p) && q.phase === 'stake' && q.beats.length === 0;
  })());
}

// ---- 16. both-bold x2: gains AND penalties ----------------------------------------
{
  let g = resolveStake(beginStack(initStack()), 'bold', 'bold');
  check('both bold -> multiplier 2, no immediate cost', g.phase === 'run' && g.multiplier === 2 && g.tower === STACK_START_TOWER && g.lastStakeResult?.word === 'both-bold', g.lastStakeResult);
  g = oneInBeat(g);
  check('bold one-in beat: -1, never doubled (one thumb showed up)', g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
  g = missBeat(g);
  check('bold miss beat: -penalty(1) x2 = -2', g.beats.at(-1).delta === -2 && g.tower === 5, g.beats.at(-1));
  g = perfectBeat(g);
  check('bold together beat: +3 x2 = +6 (5 -> 11)', g.beats.at(-1).delta === 6 && g.tower === 11, g.beats.at(-1));
}
{
  // bold act 3 miss: -3 x2 = -6
  let g = toAct(resolveStake(beginStack(initStack()), 'steady', 'steady'), 1);
  for (let i = 0; i < 51; i++) g = perfectBeat(g); // finish act 2 together (tower clamps at 12, no loss)
  g = tick(g, 60_000 - g.t); // act-2 boundary -> act-3 stake
  check('act 3 opens on the stake pick at the 60000 boundary', g.phase === 'stake' && g.actIndex === 2 && g.t === 60_000, { phase: g.phase, act: g.actIndex, t: g.t });
  g = resolveStake(g, 'bold', 'bold');
  check('bold act 3 multiplier applies to the third act', g.multiplier === 2 && g.actIndex === 2, { m: g.multiplier, act: g.actIndex });
  const before = g.tower;
  g = tick(g, stackBeatTarget(2, 0) + stackToleranceMs(2, 0) - g.t);
  check('act 3 bold miss costs penalty 3 x2 = -6', g.beats.at(-1).delta === -6 && g.tower === before - 6, g.beats.at(-1));
}

// ---- 17. mismatch: x1 and the tower takes -1 ---------------------------------------
{
  let g = resolveStake(beginStack(initStack()), 'steady', 'bold');
  check('mismatch -> multiplier 1 and tower -1', g.phase === 'run' && g.multiplier === 1 && g.tower === STACK_START_TOWER - 1, { m: g.multiplier, tower: g.tower });
  check('mismatch reveal word', g.lastStakeResult?.word === 'mismatch' && g.lastStakeResult.multiplier === 1, g.lastStakeResult);
  check('mismatch cost is the exported STACK_MISMATCH_COST', STACK_MISMATCH_COST === 1);
}

// ---- 18. act boundary pauses to the stake -------------------------------------------
{
  let g = steadyRun(beginStack(initStack()));
  for (let i = 0; i < 39; i++) g = perfectBeat(g); // together: tower clamps at 12, no loss
  check('act 1 beats all resolved, tower clamped at 12', g.beatIndex === 39 && g.tower === 12, { beat: g.beatIndex, tower: g.tower });
  g = tick(g, 30_000 - g.t);
  check('act 1 exhausted at the 30000 boundary pauses to stake', g.phase === 'stake' && g.actIndex === 1 && g.beatIndex === 0 && g.t === 30_000, { phase: g.phase, act: g.actIndex, t: g.t });
  check('boundary resets the per-act pick and reveal', g.stakePick.a === null && g.stakePick.b === null && g.lastStakeResult === null && g.taps.a === null && g.taps.b === null);
  const frozen = tick(g, 5000);
  check('tick is frozen while the stake is pending', JSON.stringify(frozen) === JSON.stringify(g));
  g = boldRun2(g);
  check('resolving the boundary stake reopens the run on act 2 with the pick applied', g.phase === 'run' && g.actIndex === 1 && g.multiplier === 2 && g.t === 30_000, { m: g.multiplier, t: g.t });
}

// ---- 19. mismatch can lose a 1-tower run at the boundary -----------------------------
{
  let g = steadyRun(beginStack(initStack()));
  // Act 1: 8 net-zero cycles (perfect +3, one-in -1, miss -1, miss -1) keep
  // the tower at 8 for 32 beats, then 7 one-ins -> 1.
  for (let i = 0; i < 8; i++) {
    g = perfectBeat(g);
    g = oneInBeat(g);
    g = missBeat(g);
    g = missBeat(g);
  }
  check('after 8 net-zero cycles the tower is back to 8 with 7 beats left', g.tower === 8 && g.beatIndex === 32, { tower: g.tower, beat: g.beatIndex });
  for (let i = 0; i < 7; i++) g = oneInBeat(g);
  check('act 1 ends at tower 1', g.tower === 1 && g.beatIndex === 39, { tower: g.tower, beat: g.beatIndex });
  g = tick(g, 30_000 - g.t);
  check('tower 1 carries the boundary into the act-2 stake', g.phase === 'stake' && g.tower === 1, { phase: g.phase, tower: g.tower });
  g = resolveStake(g, 'steady', 'bold'); // mismatch
  check('mismatch at tower 1 loses the run immediately at the boundary', g.outcome === 'lost' && g.phase === 'end' && g.tower === 0 && g.actIndex === 1, { outcome: g.outcome, phase: g.phase, tower: g.tower });
  check('closingLine lost names act 2', /The tower fell in act 2/.test(closingLine(g)), closingLine(g));
}

// ---- 20. stakes carry across acts: tower and streak, no reset -------------------------
{
  let g = steadyRun(beginStack(initStack()));
  // 9 net-zero cycles (perfect/one-in/miss/miss) = 36 beats at tower 8, then
  // perfect/miss/miss nets +1 -> tower 9 at the act-1 end (never clamps).
  for (let i = 0; i < 9; i++) {
    g = perfectBeat(g);
    g = oneInBeat(g);
    g = missBeat(g);
    g = missBeat(g);
  }
  g = perfectBeat(g);
  g = missBeat(g);
  g = missBeat(g);
  check('act 1 ends at tower 9', g.tower === 9 && g.beatIndex === 39, { tower: g.tower, beat: g.beatIndex });
  g = tick(g, 30_000 - g.t);
  check('boundary tower is 9, not reset to the start value', g.phase === 'stake' && g.tower === 9, { tower: g.tower });
  g = steadyRun(g);
  g = perfectBeat(g);
  check('act 2 first beat starts from the carried tower (9 -> 12)', g.tower === 12 && g.beats.at(-1).delta === 3, { tower: g.tower, delta: g.beats.at(-1).delta });
}

// ---- 21. both-player redesign: solo falls, bold banks buffer -------------------
{
  check('one-in cost and bold cap are the exported constants', STACK_ONE_IN_COST === 1 && STACK_BOLD_MAX_TOWER === 18);
  // A solo tapper landing every beat alone: -1 per beat, falls on beat 8 of act 1.
  let g = steadyRun(beginStack(initStack()));
  for (let i = 0; i < 20 && g.phase === 'run'; i++) g = oneInBeat(g);
  check('solo perfect tapping loses in act 1 (both players required)', g.outcome === 'lost' && g.actIndex === 0 && g.beats.length === 8 && g.bestTogether === 0, { outcome: g.outcome, beats: g.beats.length });
  // Bold banks above the steady cap; steady cannot.
  let b = resolveStake(beginStack(initStack()), 'bold', 'bold');
  b = perfectBeat(b); // 8 + 6 = 14
  check('both-bold together banks past the steady cap (8 -> 14)', b.tower === 14 && b.maxTower === 14, b.tower);
  b = perfectBeat(b); // 14 + 6 clamped to 18
  check('bold cap is 18', b.tower === STACK_BOLD_MAX_TOWER, b.tower);
  // Banked height survives into a steady act (no clamp-down at the boundary).
  let c = resolveStake(beginStack(initStack()), 'bold', 'bold');
  for (let i = 0; i < 39; i++) c = perfectBeat(c);
  c = tick(c, 30_000 - c.t);
  check('bold act 1 ends banked at 18 into the stake', c.phase === 'stake' && c.tower === 18, { phase: c.phase, tower: c.tower });
  c = steadyRun(c);
  c = missBeat(c);
  check('steady act spends the bank, not clamped away (18 -> 16, act-2 penalty)', c.tower === 16, c.tower);
  c = perfectBeat(c);
  check('steady gains do not re-bank above the carried height', c.tower === 16 && c.beats.at(-1).delta === 0, { tower: c.tower, delta: c.beats.at(-1).delta });
}

// ---- regression: bold is not strictly dominated (#39) ----
// Sim: per-thumb hit rate p. Bold is the catch-up stake (wins at p=0.65),
// steady protects a pair already landing beats (wins at p=0.80).
{
  const mulberry32 = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const play = (stake, p, seed) => {
    const rng = mulberry32(seed * 31 + 7);
    let s = beginStack(initStack());
    let guard = 0;
    while (s.phase !== 'end' && guard++ < 500) {
      if (s.phase === 'stake') { s = resolveStake(s, stake, stake); continue; }
      const target = stackBeatTarget(s.actIndex, s.beatIndex);
      const tol = stackToleranceMs(s.actIndex, s.beatIndex);
      const off = () => (rng() < p ? (rng() * 2 - 1) * tol * 0.8 : tol + 100 + rng() * 200);
      s = tap(s, 'a', target + off());
      if (s.phase === 'run') s = tap(s, 'b', target + off());
      if (s.phase === 'run' && s.t < target + tol + 1) s = tick(s, target + tol + 1 - s.t);
    }
    return s.outcome === 'won';
  };
  const wins = (stake, p, n = 600) => { let w = 0; for (let seed = 0; seed < n; seed++) if (play(stake, p, seed)) w++; return w; };
  const bold65 = wins('bold', 0.65);
  const steady65 = wins('steady', 0.65);
  const bold80 = wins('bold', 0.8);
  const steady80 = wins('steady', 0.8);
  check('bold beats steady for a struggling pair (p=0.65)', bold65 > steady65, { bold65, steady65 });
  check('steady beats bold for a pair landing beats (p=0.80)', steady80 > bold80, { steady80, bold80 });
}

console.log(`\n${fail === 0 ? 'STACK TESTS PASS' : 'STACK TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
