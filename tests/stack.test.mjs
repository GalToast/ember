/**
 * Stack — the rules, asserted. Spec: docs/stack-minigame-spec.md.
 * Run: node --experimental-strip-types --no-warnings tests/stack.test.mjs
 */
import {
  initStack,
  beginStack,
  tap,
  tick,
  outcome,
  closingLine,
  stackBeatTarget,
  STACK_ACTS,
  BEAT_COUNTS,
  STACK_GOAL_MS,
  STACK_START_TOWER,
  STACK_MAX_TOWER,
} from '../src/lib/minigames/stack.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

/** Advance by ticking straight to the next beat target and tap both players in tolerance. */
const perfectBeat = (g) => {
  const target = stackBeatTarget(g.actIndex, g.beatIndex);
  if (target > g.t) g = tick(g, target - g.t);
  g = tap(g, 'a', target);
  g = tap(g, 'b', target);
  return g;
};

/** Advance to the first beat of act `n` (0/1/2) by perfect play. */
const toAct = (g, n) => {
  while (g.actIndex < n && g.phase === 'run') {
    if (g.beatIndex < BEAT_COUNTS[g.actIndex]) {
      g = perfectBeat(g);
    } else {
      const need = STACK_ACTS[g.actIndex].endMs - g.t;
      g = tick(g, need > 0 ? need : 1);
    }
  }
  return g;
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
  check('init streaks 0 and outcome running', g.togetherStreak === 0 && g.bestTogether === 0 && outcome(g) === 'running');
  check('init ignores seed (deterministic)', JSON.stringify(initStack(99)) === JSON.stringify(g));
}

// ---- 2. intro guards ----------------------------------------------------------
{
  const g = initStack();
  check('tap on intro is a no-op', JSON.stringify(tap(g, 'a', 500)) === JSON.stringify(g));
  check('tick on intro is a no-op', JSON.stringify(tick(g, 500)) === JSON.stringify(g));
}
{
  const g = beginStack(initStack());
  check('beginStack -> run', g.phase === 'run');
  check('beginStack resets t/act/beat/tower', g.t === 0 && g.actIndex === 0 && g.beatIndex === 0 && g.tower === STACK_START_TOWER);
  check('beginStack outcome running', outcome(g) === 'running');
}

// ---- 3. beat counts & targets -------------------------------------------------
{
  check('BEAT_COUNTS is [39,51,63]', BEAT_COUNTS[0] === 39 && BEAT_COUNTS[1] === 51 && BEAT_COUNTS[2] === 63, BEAT_COUNTS);
  check('act 1 last beat target < 30000 and next >= 30000', stackBeatTarget(0, 38) < 30_000 && stackBeatTarget(0, 39) >= 30_000);
  check('act 2 last beat target < 60000 and next >= 60000', stackBeatTarget(1, 50) < 60_000 && stackBeatTarget(1, 51) >= 60_000);
  check('act 3 last beat target < 90000 and next >= 90000', stackBeatTarget(2, 62) < 90_000 && stackBeatTarget(2, 63) >= 90_000);
  check('beat 0 target of each act', stackBeatTarget(0, 0) === 750 && stackBeatTarget(1, 0) === 30_577 && stackBeatTarget(2, 0) === 60_469);
}

// ---- 4. tap recording / double tap / early tap --------------------------------
{
  let g = beginStack(initStack());
  g = tap(g, 'a', 750);
  check('tap(a, 750) stores offset 0 on beat 0', g.taps.a === 0 && g.beats.length === 0 && g.beatIndex === 0, g.taps);
  const before = JSON.stringify(g);
  g = tap(g, 'a', 760);
  check('second tap by same player in one beat ignored', JSON.stringify(g) === before);
  g = tap(g, 'a', 800);
  check('double tap still ignored after time passes (offset unchanged)', g.taps.a === 0, g.taps.a);
}
{
  let g = beginStack(initStack());
  g = tap(g, 'a', 750);
  g = tap(g, 'b', 750);
  check('both taps resolve beat 0 immediately', g.beats.length === 1 && g.beatIndex === 1, { beats: g.beats.length, beatIndex: g.beatIndex });
  check('beat 0 taps in tolerance: +3', g.beats[0].together === true && g.beats[0].delta === 3 && g.tower === 11, g.beats[0]);
  check('taps cleared after resolution', g.taps.a === null && g.taps.b === null);
  g = tap(g, 'a', 1500);
  check('a tap at the next beat target maps to offset 0 for the pending beat', g.beats.length === 1 && g.beatIndex === 1 && g.taps.a === 0, g.taps);
  g = tap(g, 'b', 1500);
  check('beat 1 together resolves too (+3 clamped: 11 -> 12, delta 1)', g.beats.length === 2 && g.beats[1].together === true && g.beats[1].delta === 1 && g.tower === 12, g.beats[1]);
}

// ---- 5. tolerance boundaries (inclusive at ±tol) ------------------------------
for (const [label, off, expected] of [
  ['exact +tol is in', 120, true],
  ['exact -tol is in', -120, true],
  ['+tol+1 is out', 121, false],
  ['-tol-1 is out', -121, false],
]) {
  let g = beginStack(initStack());
  g = tap(g, 'a', 750 + off);
  g = tap(g, 'b', 750 + 0);
  check(`act1 ${label} for A (offset ${off})`, g.beats[0].aIn === expected && g.beats[0].bIn === true, g.beats[0]);
}

// ---- 6. scoring: one-in, both-out, misses, cap, streak ------------------------
{
  let g = beginStack(initStack());
  g = tap(g, 'a', 750);
  g = tap(g, 'b', 750 + 300); // out of tolerance
  check('one in + one out -> +1, together false', g.beats[0].aIn === true && g.beats[0].bIn === false && g.beats[0].together === false && g.beats[0].delta === 1 && g.tower === 9, g.beats[0]);
  check('one-in beat resets together streak', g.togetherStreak === 0 && g.bestTogether === 0);
}
{
  let g = beginStack(initStack());
  g = tap(g, 'a', 750 + 300);
  g = tap(g, 'b', 750 - 300);
  check('both out of tolerance -> -penalty(1), together false', g.beats[0].aIn === false && g.beats[0].bIn === false && g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
}
{
  let g = beginStack(initStack());
  g = tick(g, 870); // target 750 + tol 120 = 870 -> resolved as a miss
  check('timeout with no taps resolves as -1 miss (act 1)', g.beats.length === 1 && g.beats[0].delta === -1 && g.tower === 7 && g.beatIndex === 1, g.beats[0]);
  g = tick(g, 870 - 870 + (1620 - g.t)); // to beat 1 target+tol (1620)
  check('second no-tap beat also -1 -> tower 6', g.beats.length === 2 && g.tower === 6, { beats: g.beats.length, tower: g.tower });
}
{
  // tick resolving multiple beats in one call (inclusive boundary: 3rd beat at 2370)
  let g = beginStack(initStack());
  g = tick(g, 2370);
  check('tick(2370) resolves exactly 3 beats (beats 0,1,2)', g.beats.length === 3 && g.beatIndex === 3, g.beats.length);
  check('3 misses in act 1 -> tower 5', g.tower === 5 && g.beats.every((b) => b.delta === -1), g.tower);
}
{
  // together cap: 8 -> 11 -> 12 -> 12 (deltas 3, 2, 0), maxTower 12
  let g = beginStack(initStack());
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
  let g = beginStack(initStack());
  g = perfectBeat(g);
  g = perfectBeat(g);
  g = tap(tap(g, 'a', stackBeatTarget(0, g.beatIndex) + 500), 'b', stackBeatTarget(0, g.beatIndex) + 500);
  check('failed beat resets togetherStreak to 0, bestTogether stays 2', g.togetherStreak === 0 && g.bestTogether === 2, { s: g.togetherStreak, b: g.bestTogether });
}

// ---- 7. clock / tick edge cases ----------------------------------------------
{
  const g = beginStack(initStack());
  check('tick dt=0 is a no-op', JSON.stringify(tick(g, 0)) === JSON.stringify(g));
  check('tick negative dt is a no-op', JSON.stringify(tick(g, -50)) === JSON.stringify(g));
  const t1 = tick(g, 100);
  check('tick advances t', t1.t === 100);
  const t2 = tick(t1, 0);
  check('tick 0 mid-run keeps t', t2.t === 100 && t2.beats.length === 0);
}

// ---- 8. early tap stored, not resolved until other player/tick ---------------
{
  let g = beginStack(initStack());
  g = tap(g, 'a', 750 - 300); // offset -300 (early)
  check('early single tap is stored, beat stays pending', g.taps.a === -300 && g.beats.length === 0 && g.beatIndex === 0);
  g = tick(g, 870 - g.t); // close beat by time
  check('timeout resolves early tap as miss for A -> -1', g.beats[0].aIn === false && g.beats[0].bIn === false && g.beats[0].delta === -1 && g.tower === 7, g.beats[0]);
}

// ---- 9. act rollover & per-act penalties --------------------------------------
{
  let g = beginStack(initStack());
  g = toAct(g, 1);
  check('toAct(1): actIndex 1 after act 1 rolls at 30000', g.actIndex === 1 && g.beatIndex === 0 && g.t >= 30_000, { actIndex: g.actIndex, t: g.t, beatIndex: g.beatIndex });
  check('toAct(1) resolved all 39 act-1 beats', g.beats.length === 39, g.beats.length);
  // first act-2 beat missed -> -2
  const before = g.tower;
  g = tick(g, stackBeatTarget(1, 0) + STACK_ACTS[1].toleranceMs - g.t);
  check('act 2 miss costs penalty 2', g.beats.length === 40 && g.beats.at(-1).delta === -2 && g.tower === before - 2, g.beats.at(-1));
  const g2 = toAct(beginStack(initStack()), 2);
  const before3 = g2.tower;
  const g3 = tick(g2, stackBeatTarget(2, 0) + STACK_ACTS[2].toleranceMs - g2.t);
  check('act 3 miss costs penalty 3', g3.beats.at(-1).delta === -3 && g3.tower === before3 - 3, g3.beats.at(-1));
}

// ---- 10. tower floor 0 / lose / freeze ---------------------------------------
{
  let g = beginStack(initStack());
  g = tick(g, 20_000); // enough to miss 8 beats in act 1 (8 * 1 = 8)
  check('8 misses drop tower to 0 and lose', g.tower === 0 && outcome(g) === 'lost' && g.phase === 'end', { tower: g.tower, outcome: outcome(g), phase: g.phase });
  check('lose ends at the 8th beat (no beats after tower hits 0)', g.beats.length === 8 && g.beats.at(-1).delta === -1, g.beats.length);
  const frozen = tick(g, 5000);
  check('ended state ignores further ticks', JSON.stringify(frozen) === JSON.stringify(g));
  check('tap after end is a no-op', JSON.stringify(tap(g, 'a', g.t)) === JSON.stringify(g));
  check('closingLine lost names act and streak', /The tower fell in act 1/.test(closingLine(g)) && /best together streak 0/.test(closingLine(g)), closingLine(g));
}

// ---- 11. full perfect run -> win ----------------------------------------------
let fullPerfect;
{
  let g = beginStack(initStack());
  for (;;) {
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
  check('perfect run at cap 12, maxTogether 153', g.tower === 12 && g.maxTower === 12 && g.bestTogether === 153, { tower: g.tower, best: g.bestTogether });
  check('closingLine won names tower and streak', /The tower stood 12 high/.test(closingLine(g)) && /best together streak 153/.test(closingLine(g)), closingLine(g));
  const frozen = tick(g, 500);
  check('won state ignores further ticks', JSON.stringify(frozen) === JSON.stringify(g));
}

// ---- 12. beginStack after end resets cleanly ---------------------------------
{
  const reset = beginStack(fullPerfect);
  check('beginStack(end) resets to fresh run', reset.phase === 'run' && reset.t === 0 && reset.tower === 8 && reset.beats.length === 0 && reset.bestTogether === 0 && reset.actIndex === 0 && reset.beatIndex === 0);
}

// ---- 13. determinism ----------------------------------------------------------
{
  const run = () => {
    let g = beginStack(initStack(123));
    g = tick(g, 900);
    g = tap(g, 'a', 750);
    g = tap(g, 'b', 760);
    g = tick(g, 2000);
    return g;
  };
  check('same inputs produce identical state', JSON.stringify(run()) === JSON.stringify(run()));
}

// ---- 14. running closing line -------------------------------------------------
{
  const g = tick(beginStack(initStack()), 100);
  check('running closingLine is neutral', /The tower stands 8 high/.test(closingLine(g)), closingLine(g));
  check('outcome helper returns running mid-run', outcome(g) === 'running');
}

console.log(`\n${fail === 0 ? 'STACK TESTS PASS' : 'STACK TESTS FAIL'} (${pass} ok, ${fail} fail)`);
process.exit(fail ? 1 : 0);
