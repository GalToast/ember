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
  push,
  ACTS,
  GOAL_STREAK,
  MAX_SLIPS,
  BEAT_TOLERANCE_MS,
  PAIR_TOLERANCE_MS,
  PUSH_INTERVAL_MULT,
  PUSH_SLIP_COST,
  PUSH_STREAK_GAIN,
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
  check('the first four beats are act one', actForBeat(0).n === 1 && actForBeat(3).n === 1);
  check('beats 4-7 are act two', actForBeat(4).n === 2 && actForBeat(7).n === 2);
  check('beat 8 and beyond are act three (perfect 12 reaches it)', actForBeat(8).n === 3 && actForBeat(40).n === 3);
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
  s = tick(s, 40 + BEAT_TOLERANCE_MS);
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
  check('abstaining ends the run: skipped beats slip', s.phase === 'result' && s.won === false && s.slips >= MAX_SLIPS, { phase: s.phase, slips: s.slips });
  check('and it ends on the third skipped beat', s.beatIndex === 2, s.beatIndex);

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
  const advanced = tick({ ...s, t: click - 1, taps: { a: null, b: null } }, BEAT_TOLERANCE_MS + 3);
  check('a resolved click opens a new ring', phaseOf(advanced) < 0.2, phaseOf(advanced));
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

// ---- the push: a double-or-nothing bet on the next beat ----------------------------------------
// land `count` togethers: tap both on each pending beat, then advance just past its click
const togethers = (s, count) => {
  let out = s;
  for (let i = 0; i < count; i++) {
    out = { ...out, t: out.beatAt };
    out = tap(out, 'a', out.beatAt);
    out = tap(out, 'b', out.beatAt);
    out = tick(out, BEAT_TOLERANCE_MS + 2);
  }
  return out;
};
// Resolve exactly the pending beat: advance just past its click.
const resolveBeat = (s) => tick(s, s.beatAt + BEAT_TOLERANCE_MS - s.t + 2);
{
  // The bet's numbers are exported, not hard-coded
  check('a pushed beat arrives PUSH_INTERVAL_MULT sooner', Math.abs(PUSH_INTERVAL_MULT - 0.7) < 1e-9, PUSH_INTERVAL_MULT);
  check('a pushed miss costs PUSH_SLIP_COST slips', PUSH_SLIP_COST === 2, PUSH_SLIP_COST);
  check('a pushed together adds PUSH_STREAK_GAIN', PUSH_STREAK_GAIN === 2, PUSH_STREAK_GAIN);

  // --- push refused with no window (streak < 3) ---
  {
    let s = beginPulse(initPulse());
    const fresh = push(s, 'a');
    check('push is refused on a fresh run (no window)', fresh === s, { changed: fresh !== s });
    s = togethers(s, 2); // streak 2: still no window
    const refused = push(s, 'a');
    check('push is refused below a 3-streak', refused === s && !refused.pushUsedThisRound && refused.nextIntervalMult === 1);
  }

  // --- the window opens at a 3-streak and the push never resets the streak ---
  let s = togethers(beginPulse(initPulse()), 3);
  check('the window opens at a 3-streak', s.pushWindow === true && s.streak === 3, { pushWindow: s.pushWindow, streak: s.streak });
  s = push(s, 'a');
  check('a push keeps the streak (it never resets it)', s.streak === 3, s.streak);
  check('a push arms the shortened interval', s.nextIntervalMult === PUSH_INTERVAL_MULT, s.nextIntervalMult);
  check('the window closes the moment the push is used', s.pushWindow === false && s.pushUsedThisRound === true);

  // --- exactly the NEXT beat is pushed: the pending beat scores normally, the next arrives 0.7 sooner ---
  const pendingClick = s.beatAt; // the pending (unpushed) beat's click
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s);
  check('the pending (unpushed) beat scores a normal +1', s.streak === 4, s.streak);
  check('the scheduled next beat is marked pushed (doubled gain armed)', s.nextTogetherMult === PUSH_STREAK_GAIN, s.nextTogetherMult);
  const pushedInterval = s.beatAt - pendingClick; // interval INTO the pushed beat
  check('the pushed beat arrives PUSH_INTERVAL_MULT sooner', Math.abs(pushedInterval - beatMs(actForBeat(s.beatIndex).bpm) * PUSH_INTERVAL_MULT) < 1, { pushedInterval, expected: beatMs(actForBeat(s.beatIndex).bpm) * PUSH_INTERVAL_MULT });
  // now resolve the pushed beat: both tap on it
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s);
  check('a pushed together adds PUSH_STREAK_GAIN (+2, not +1)', s.streak === 4 + PUSH_STREAK_GAIN, s.streak);
  check('the multipliers reset after the pushed beat', s.nextIntervalMult === 1 && s.nextTogetherMult === 1, { i: s.nextIntervalMult, g: s.nextTogetherMult });
}
{
  // --- the interval AFTER the pushed beat is normal again ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = push(s, 'a');
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // pending beat resolves normal; the pushed beat is now scheduled 0.7 sooner
  const pushedClick = s.beatAt;
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // the pushed beat resolves
  const normalInterval = s.beatAt - pushedClick;
  check('the beat AFTER the pushed one runs at normal tempo', Math.abs(normalInterval - beatMs(actForBeat(s.beatIndex - 1).bpm)) < 1, { normalInterval, expected: beatMs(actForBeat(s.beatIndex - 1).bpm) });
}
{
  // --- a pushed SLIP costs PUSH_SLIP_COST slips ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = push(s, 'a');
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // pending beat resolves normal (streak 4)
  s = tap(s, 'a', s.beatAt); // only one taps the pushed beat: a slip
  s = resolveBeat(s); // resolve the pushed beat
  check('a pushed slip costs PUSH_SLIP_COST slips', s.slips === PUSH_SLIP_COST, s.slips);
  check('a pushed slip resets the streak', s.streak === 0, s.streak);
  check('a pushed slip is recorded as a slip', s.history[s.history.length - 1].verdict === 'slip', s.history[s.history.length - 1].verdict);
}
{
  // --- a skipped PUSHED beat pays the double's cost: +2 slips and a reset ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = push(s, 'a');
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // pending beat: together (streak 4)
  s = resolveBeat(s); // nobody taps the pushed beat: skipped
  check('a skipped pushed beat costs PUSH_SLIP_COST slips', s.slips === PUSH_SLIP_COST, s.slips);
  check('a skipped pushed beat resets the streak', s.streak === 0, s.streak);
  check('the skipped pushed beat is recorded as skipped', s.history[s.history.length - 1].verdict === 'skipped', s.history[s.history.length - 1].verdict);
}
{
  // --- an UNPUSHED skipped beat slips like any other miss (abstain is not free) ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s);
  s = resolveBeat(s); // skipped, unpushed
  check('an unpushed skipped beat costs one slip', s.slips === 1, s.slips);
  check('an unpushed slip still costs exactly one', (() => {
    let r = togethers(beginPulse(initPulse()), 1);
    r = tap(r, 'a', r.beatAt);
    r = resolveBeat(r); // slip (only a taps)
    return r.slips === 1 && r.streak === 0;
  })());
}
{
  // --- one push per run: a second push is refused ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = push(s, 'a');
  const twice = push(s, 'b');
  check('a second push in the same run is refused', twice === s, { changed: twice !== s });
  check('the refusal leaves the armed push in place', s.nextIntervalMult === PUSH_INTERVAL_MULT && s.pushUsedThisRound === true);
  const inResult = { ...s, phase: 'result' };
  check('outside the run phase a push is refused', push(inResult, 'a') === inResult);
}
{
  // --- a miss on the pushed beat still ends the run on the normal 3 slips ---
  let s = togethers(beginPulse(initPulse()), 3);
  s = push(s, 'a');
  s = tap(s, 'a', s.beatAt);
  s = resolveBeat(s); // pending beat: slip (only a) — unpushed, +1 slip
  s = tap(s, 'a', s.beatAt);
  s = resolveBeat(s); // pushed beat: slip — +2 slips -> 3 -> lost
  check('pushed-miss slips end the run at MAX_SLIPS', s.phase === 'result' && s.won === false && s.slips === MAX_SLIPS, { phase: s.phase, won: s.won, slips: s.slips });
}
{
  // --- the doubled gain counts toward GOAL_STREAK ---
  let s = togethers(beginPulse(initPulse()), 10);
  check('the window is open at a 10-streak', s.pushWindow === true, s.pushWindow);
  s = push(s, 'a');
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // pending beat: +1 -> 11
  check('the pending beat still scores +1 at an 11-streak', s.streak === 11 && s.phase === 'run', { streak: s.streak, phase: s.phase });
  s = tap(s, 'a', s.beatAt);
  s = tap(s, 'b', s.beatAt);
  s = resolveBeat(s); // pushed beat: +2 -> 13 >= 12 = win
  check('a pushed together carries the run to the goal', s.phase === 'result' && s.won === true && s.streak === 13, { phase: s.phase, won: s.won, streak: s.streak });
  check('a win resets the push multipliers', s.nextIntervalMult === 1 && s.nextTogetherMult === 1);
}
// ---- regression: push cannot be armed after the outcome is known (#82) ----
{
  let s = togethers(beginPulse(initPulse()), 3);
  check('push window open at a 3-streak', s.pushWindow === true);
  const tapped = tap(tap(s, 'a', s.beatAt), 'b', s.beatAt);
  const late = push(tapped, 'a');
  check('push after both thumbs are in is refused', late === tapped && !late.pushUsedThisRound);
  const oneTapped = tap(s, 'a', s.beatAt);
  check('push after one thumb is in is refused', push(oneTapped, 'b') === oneTapped);
  check('push before any tap still arms', push(s, 'a').pushUsedThisRound === true);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);