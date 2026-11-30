/**
 * Pulse — the rules, asserted. A beat, two thumbs, and nothing to read.
 */
import {
  initPulse,
  beginPulse,
  tap,
  tick,
  judgeBeat,
  actForBeat,
  beatMs,
  phaseOf,
  closingLine,
  ACTS,
  GOAL_STREAK,
  MAX_SLIPS,
  BEAT_TOLERANCE_MS,
  PAIR_TOLERANCE_MS,
} from '../src/lib/minigames/pulse.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

// ---- the act ladder is real time, not a label -------------------------------------------
{
  check('three acts', ACTS.length === 3);
  check('the tempo CLIMBS between acts', ACTS[0].bpm < ACTS[1].bpm && ACTS[1].bpm < ACTS[2].bpm, ACTS.map((a) => a.bpm));
  check('a beat gets shorter as the act climbs', beatMs(ACTS[0].bpm) > beatMs(ACTS[2].bpm), [beatMs(ACTS[0].bpm), beatMs(ACTS[2].bpm)]);
  check('the first eight beats are act one', actForBeat(0).n === 1 && actForBeat(7).n === 1);
  check('beats 8-15 are act two', actForBeat(8).n === 2 && actForBeat(15).n === 2);
  check('beat 16 and beyond are act three', actForBeat(16).n === 3 && actForBeat(40).n === 3);
}

// ---- judging one beat ---------------------------------------------------------------------
{
  const click = 1000;
  check('both on the click is a together', judgeBeat(click, click - 10, click + 10) === 'together');
  // both ON the click but 180ms apart is a slip, not a together — the pair window is tighter than the beat window
check('both inside the beat window but wide apart is a slip', judgeBeat(click, click - BEAT_TOLERANCE_MS, click + BEAT_TOLERANCE_MS) === 'slip');
check('both inside tolerance and close together is a together', judgeBeat(click, click - 30, click + 30) === 'together');
  check('a tap outside tolerance does not count', judgeBeat(click, click + BEAT_TOLERANCE_MS + 1, click) === 'slip');
  check('one of you and not the other is a slip', judgeBeat(click, click, null) === 'slip');
  check('nobody is a skipped beat, not a slip', judgeBeat(click, null, null) === 'skipped');
  check(`two taps ${PAIR_TOLERANCE_MS + 1}ms apart are not together`, judgeBeat(click, click - 60, click + 11) === 'slip', { gap: 71 });
  check('a wide but both-on-beat pair is a slip, not a skip', judgeBeat(click, click - 80, click + 80) === 'slip');
}

// ---- the run: streak, slips, and the two endings -------------------------------------------
{
  check('the goal is twelve togethers', GOAL_STREAK === 12);
  check('three slips end it', MAX_SLIPS === 3);

  let s = beginPulse(initPulse());
  check('the run opens on the first beat', s.phase === 'run' && s.beatIndex === 0);
  check('the first click is one beat away', Math.abs(s.beatAt - beatMs(ACTS[0].bpm)) < 1);

  // land one together: tap near the click, THEN let the clock pass it
  const before = s.beatIndex;
  s = { ...s, t: s.beatAt - 20 };
  s = tap(s, 'a', s.beatAt - 10);
  s = tap(s, 'b', s.beatAt + 5);
  s = tick(s, 40);
  check('one beat resolves per click', s.beatIndex === before + 1, s.beatIndex);
  check('a together builds the streak', s.streak === 1, s.streak);
  check('and records the beat', s.history.length === 1 && s.history[0].verdict === 'together', s.history);
  check('the taps are cleared for the next beat', s.taps.a === null && s.taps.b === null);
}

// ---- three slips lose; twelve togethers win -----------------------------------------------
{
  let s = beginPulse(initPulse());
  let guard = 0;
  while (s.phase === 'run' && guard++ < 40) {
    // tap nobody: skipped, so nothing changes but the clock
    s = tick(s, beatMs(actForBeat(s.beatIndex).bpm));
  }
  check('skipped beats do not end the run', s.phase === 'run' && s.slips === 0, { phase: s.phase, slips: s.slips });
  check('but the clock keeps going', s.beatIndex >= 10, s.beatIndex);

  let l = beginPulse(initPulse());
  guard = 0;
  while (l.phase === 'run' && guard++ < 40) {
    // only one of them taps: a slip every beat
    l = tap(l, 'a', l.beatAt);
    l = tick(l, beatMs(actForBeat(l.beatIndex).bpm));
  }
  check('three one-sided beats end the run', l.phase === 'result' && l.won === false, { phase: l.phase, slips: l.slips });
  check('and the losses are counted', l.slips >= MAX_SLIPS, l.slips);

  let w = beginPulse(initPulse());
  guard = 0;
  while (w.phase === 'run' && guard++ < 40) {
    w = tap(w, 'a', w.beatAt);
    w = tap(w, 'b', w.beatAt);
    w = tick(w, beatMs(actForBeat(w.beatIndex).bpm));
  }
  check('twelve togethers win the run', w.phase === 'result' && w.won === true, { phase: w.phase, streak: w.streak });
  check('the win keeps the best streak', w.best >= GOAL_STREAK, w.best);
}

// ---- the ring: 0 just after a click, 1 at the next ---------------------------------------
{
  let s = beginPulse(initPulse());
  const click = s.beatAt;
  s = { ...s, t: click - 1 };
  check('just before the click the ring is nearly closed', phaseOf(s) > 0.95, phaseOf(s));
  // after the click is resolved the beatAt moves on, so "just after" means just after the NEXT click
  const advanced = tick({ ...s, t: click - 1, taps: { a: null, b: null } }, 3);
  check('a resolved click opens a new ring', phaseOf(advanced) < 0.05, phaseOf(advanced));
}

// ---- the lines -----------------------------------------------------------------------------
{
  check('a win line names the tempo and the pair', /Twelve togethers.*bpm/i.test(closingLine({ ...initPulse(), phase: 'result', won: true, best: 12, beatIndex: 12 })));
  const none = closingLine({ ...initPulse(), phase: 'result', won: false, best: 0 });
  check('a run that never landed says so without shaming', /never landed one together/i.test(none), none);
  const some = closingLine({ ...initPulse(), phase: 'result', won: false, best: 5 });
  check('a partial run names the best and asks a question', /best run was 5/.test(some) && some.trim().endsWith('?'), some);
}

// ---- determinism: no randomness at all ------------------------------------------------------
{
  const a = beginPulse(initPulse());
  const b = beginPulse(initPulse());
  check('the same start produces the same beat clock', a.beatAt === b.beatAt);
  check('judging is stable', judgeBeat(1000, 950, 1050) === judgeBeat(1000, 950, 1050));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
