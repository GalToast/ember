/**
 * Signal v3 — one of you MEANS something, the other reads it. The app is not the oracle.
 */
import {
  initSignal,
  beginSignal,
  setDial,
  commitPsychic,
  passVeil,
  commitGuess,
  nextRound,
  psychicFor,
  hintsForRound,
  hiddenForRound,
  currentPrompt,
  promptIndexFor,
  actForRound,
  scoreDial,
  run,
  goalPoints,
  won,
  closingLine,
  gapLine,
  readLabel,
  neutralReadings,
  DIALS,
  DIAL_ORDER,
  PROMPTS,
  ROUNDS,
  GOAL,
} from '../src/lib/minigames/signal.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const R = (heat, pace, closeness) => ({ heat, pace, closeness });

// ---- the app is not the oracle -------------------------------------------------------------
{
  const p = PROMPTS[0];
  check('prompts are plain strings again — no target shipped with them', typeof p === 'string', p);
  check('no prompt carries a hidden answer', PROMPTS.every((x) => typeof x === 'string'));
}

// ---- the psychic alternates, and the hints tighten -------------------------------------------
{
  check("round one is player one's meaning", psychicFor(0) === 'a');
  check("round two is player two's", psychicFor(1) === 'b');
  check('the role alternates every round', [0, 1, 2, 3].map(psychicFor).join('') === 'abab');
  check('warm-up tells two dials', hintsForRound(0).length === 2 && hintsForRound(1).length === 2, [hintsForRound(0), hintsForRound(1)]);
  check('the late rounds tell only one', hintsForRound(2).length === 1 && hintsForRound(3).length === 1, [hintsForRound(2), hintsForRound(3)]);
  check('the hidden dials are the ones not told', DIAL_ORDER.every((d) => !hintsForRound(0).includes(d) === hiddenForRound(0).includes(d)));
  check('fewer hints means more to infer', hiddenForRound(3).length > hiddenForRound(0).length, [hiddenForRound(0), hiddenForRound(3)]);
  check('the hints tighten between acts', hintsForRound(0).length > hintsForRound(3).length);
}

// ---- the machine -----------------------------------------------------------------------------
{
  let s = initSignal(0);
  check('a game starts on the intro', s.phase === 'intro');
  s = beginSignal(s, 4);
  check('begin opens the PSYCHIC turn, not a shared draft', s.phase === 'psychic');
  check('the psychic is shown a prompt', currentPrompt(s).length > 10);
  check('the draft starts neutral', JSON.stringify(s.draft) === JSON.stringify(neutralReadings()));

  s = setDial(s, 'heat', 99);
  check('dials clamp to their own range', s.draft.heat === DIALS.heat.max, s.draft.heat);
  s = setDial(s, 'heat', 8);
  s = setDial(s, 'pace', 2);
  s = setDial(s, 'closeness', 4);
  const meaning = { ...s.draft };
  s = commitPsychic(s);
  check('the psychic commits a MEANING and hands over', s.phase === 'veil' && JSON.stringify(s.rounds[0].target) === JSON.stringify(meaning));
  check('committing wipes the draft — the meaning is not sitting in plain state during the handover',
    JSON.stringify(s.draft) === JSON.stringify(neutralReadings()), s.draft);

  s = passVeil(s);
  check('the guesser starts neutral on the dials they must read', s.phase === 'guess' && hiddenForRound(0).every((d) => s.draft[d] === neutralReadings()[d]), s.draft);
  check('the told dials arrive pre-filled at the psychic values', hintsForRound(0).every((d) => s.draft[d] === meaning[d]), s.draft);
  check('the guesser cannot see the meaning until they commit', s.rounds[0].guess === null);
  const told = hintsForRound(0)[0];
  check('a told dial cannot be moved by the guesser', setDial(s, told, 1).draft[told] === meaning[told]);
}

// ---- scoring counts only the hidden dials ------------------------------------------------------
{
  let s = beginSignal(initSignal(0), 4);
  s = setDial(s, 'heat', 8);
  s = setDial(s, 'pace', 2);
  s = setDial(s, 'closeness', 5);
  s = commitPsychic(s);
  s = passVeil(s);
  // the told dials are already exact in the draft; the guesser misses the hidden one by one
  s = setDial(s, 'closeness', s.rounds[0].target.closeness + 1);
  s = commitGuess(s);
  check('the recorded guess is honest on the told dials too', hintsForRound(0).every((d) => s.rounds[0].guess[d] === s.rounds[0].target[d]), s.rounds[0].guess);
  check('committing the guess wipes the draft again', JSON.stringify(s.draft) === JSON.stringify(neutralReadings()), s.draft);
  check('the reveal scores only the hidden dials', Object.keys(s.rounds[0].score).join() === hiddenForRound(0).join(), Object.keys(s.rounds[0].score));
  check('a one-step miss scores 2, not 3', s.rounds[0].score[hiddenForRound(0)[0]] === 2, s.rounds[0].score);
  check('copying a hint earns nothing', !('heat' in s.rounds[0].score) && !('pace' in s.rounds[0].score));
}

// ---- scoring arithmetic ------------------------------------------------------------------------
{
  check('an exact read scores 3', scoreDial(7, 7) === 3);
  check('one step scores 2', scoreDial(7, 8) === 2 && scoreDial(7, 6) === 2);
  check('two steps or more scores 0', scoreDial(7, 9) === 0 && scoreDial(1, 10) === 0);
}

// ---- the run, the goal, and the counts -----------------------------------------------------------
{
  let s = beginSignal(initSignal(0), 7);
  // honest varied meanings, one per prompt — repeating one fixed reading on
  // every prompt is a priced convention now (see below)
  const meanings = [
    { heat: 7, pace: 3, closeness: 5 },
    { heat: 8, pace: 2, closeness: 2 },
    { heat: 9, pace: 4, closeness: 6 },
    { heat: 7, pace: 5, closeness: 3 },
  ];
  let guard = 0;
  while (s.phase !== 'end' && guard++ < 30) {
    if (s.phase === 'psychic') {
      for (const d of DIAL_ORDER) s = setDial(s, d, meanings[s.roundIndex][d]);
      s = commitPsychic(s);
    } else if (s.phase === 'veil') s = passVeil(s);
    else if (s.phase === 'guess') {
      for (const d of hiddenForRound(s.roundIndex)) s = setDial(s, d, s.rounds[s.roundIndex].target[d]);
      s = commitGuess(s);
    } else if (s.phase === 'reveal') s = nextRound(s, 7);
  }
  check('four rounds reach the end', s.phase === 'end', s.phase);
  check('a perfect run wins the goal', won(s) === true, goalPoints(s));
  check('the run counts every hidden dial', run(s).attempted === 6, run(s));
  check('a perfect run says you mean the same things', /same things|Every hidden reading landed/.test(closingLine(s)), closingLine(s));
  check('a perfect run has no gap line', gapLine(s) === null, gapLine(s));
}

{
  let s = beginSignal(initSignal(0), 9);
  let guard = 0;
  while (s.phase !== 'end' && guard++ < 30) {
    if (s.phase === 'psychic') {
      s = setDial(s, 'heat', 10);
      s = setDial(s, 'pace', 5);
      s = setDial(s, 'closeness', 5);
      s = commitPsychic(s);
    } else if (s.phase === 'veil') s = passVeil(s);
    else if (s.phase === 'guess') {
      // deliberately read the opposite
      s = setDial(s, 'heat', 1);
      s = setDial(s, 'pace', 1);
      s = setDial(s, 'closeness', 1);
      s = commitGuess(s);
    } else if (s.phase === 'reveal') s = nextRound(s, 9);
  }
  check('a terrible run does not win', won(s) === false, goalPoints(s));
  check('and names the widest gap with a face on it', /widest gap was/.test(gapLine(s) || ''), gapLine(s));
  check('the closing line carries its counts', /\d of \d/.test(closingLine(s)), closingLine(s));
}

// ---- rails --------------------------------------------------------------------------------------
{
  const lines = [closingLine(initSignal(0))];
  check('no closing line mentions a score out of a maximum', lines.every((l) => !/of\s+\d+\s*(pts|points)?\s*$/.test(l)), lines);
  check('the goal is a threshold a run can miss', GOAL > 0 && GOAL < 6 * 3, GOAL);
  check('four rounds of hidden dials is six readings', ROUNDS === 4 && [0, 1, 2, 3].reduce((n, i) => n + hiddenForRound(i).length, 0) === 6);
}

// ---- four distinct prompts, fewer hints later (fix300 #22: re-dealt prompts
// made recall alone worth 14 >= GOAL) ------------------------------------------------------------
{
  check('round 0 opens a dealt prompt', promptIndexFor(7, 0) >= 0 && promptIndexFor(7, 0) < PROMPTS.length, promptIndexFor(7, 0));
  check('round 1 opens a second prompt', promptIndexFor(7, 1) !== promptIndexFor(7, 0), promptIndexFor(7, 1));
  check('the deal is deterministic per seed', promptIndexFor(7, 1) === promptIndexFor(7, 1));
  check('round 2 deals a fresh prompt', promptIndexFor(7, 2) !== promptIndexFor(7, 0) && promptIndexFor(7, 2) !== promptIndexFor(7, 1), promptIndexFor(7, 2));
  check('round 3 deals a fresh prompt', ![0, 1, 2].some((r) => promptIndexFor(7, r) === promptIndexFor(7, 3)), promptIndexFor(7, 3));
  check('all four prompts differ', new Set([0, 1, 2, 3].map((r) => promptIndexFor(7, r))).size === 4);

  let s = beginSignal(initSignal(0), 7);
  s = setDial(s, 'heat', 8);
  s = commitPsychic(s);
  s = passVeil(s);
  s = commitGuess(s);
  s = nextRound(s, 7);
  s = setDial(s, 'heat', 8);
  s = commitPsychic(s);
  s = passVeil(s);
  s = commitGuess(s);
  s = nextRound(s, 7);
  check('round 2 shows a prompt not yet seen', ![s.rounds[0].promptIndex, s.rounds[1].promptIndex].includes(s.rounds[2].promptIndex), s.rounds.map((r) => r.promptIndex));
  check('round 2 has fewer hints than round 0', hintsForRound(2).length < hintsForRound(0).length);
  check('round 2 asks for more hidden dials than round 0', hiddenForRound(2).length > hiddenForRound(0).length);
  s = setDial(s, 'heat', 8);
  s = commitPsychic(s);
  s = passVeil(s);
  s = commitGuess(s);
  s = nextRound(s, 7);
  check('all four rounds are dealt on distinct prompts', new Set(s.rounds.map((r) => r.promptIndex)).size === 4);
  check('the current prompt follows the dealt index', currentPrompt(s) === PROMPTS[promptIndexFor(7, 3)], currentPrompt(s));

  check('act 1 is Warm-up and act 2 is Bare hints', actForRound(0).label === 'Warm-up' && actForRound(2).label === 'Bare hints');
}

// ---- determinism ---------------------------------------------------------------------------------
{
  check('the same seed opens the same prompt', beginSignal(initSignal(0), 5).rounds[0].promptIndex === beginSignal(initSignal(0), 5).rounds[0].promptIndex);
  check('the same roles for the same round', psychicFor(2) === psychicFor(2));
}


// ---- anti-convention: touching nothing scores under the goal -----------------------------
{
  let s = beginSignal(initSignal(0), 0);
  for (let r = 0; r < ROUNDS; r++) {
    s = commitGuess(passVeil(commitPsychic(s))); // both drafts left at neutral
    s = nextRound(s, 0);
  }
  check('all-neutral play scores 6, under GOAL', goalPoints(s) === 6 && !won(s), goalPoints(s));
}

// ---- anti-convention: all-rail and fixed-meaning play score under the goal ----------------
// Slamming every dial to max (or min) on both sides used to score 18/18, as
// did repeating one fixed interior reading on every prompt.
{
  const runWith = (readings) => {
    let s = beginSignal(initSignal(0), 0);
    for (let r = 0; r < ROUNDS; r++) {
      const t = readings(r);
      for (const d of DIAL_ORDER) s = setDial(s, d, t[d]);
      s = commitPsychic(s);
      s = passVeil(s);
      for (const d of DIAL_ORDER) s = setDial(s, d, t[d]);
      s = commitGuess(s);
      s = nextRound(s, 0);
    }
    return s;
  };
  const allMax = runWith(() => ({ heat: DIALS.heat.max, pace: DIALS.pace.max, closeness: DIALS.closeness.max }));
  check('all-max rails score 6, under GOAL', goalPoints(allMax) === 6 && !won(allMax), goalPoints(allMax));
  const allMin = runWith(() => ({ heat: DIALS.heat.min, pace: DIALS.pace.min, closeness: DIALS.closeness.min }));
  check('all-min rails score 6, under GOAL', goalPoints(allMin) === 6 && !won(allMin), goalPoints(allMin));
  const fixed = runWith(() => ({ heat: 7, pace: 3, closeness: 4 }));
  check('one fixed meaning repeated scores under GOAL', goalPoints(fixed) < GOAL && !won(fixed), goalPoints(fixed));
  const honest = runWith((r) => [
    { heat: 7, pace: 3, closeness: 5 },
    { heat: 8, pace: 2, closeness: 2 },
    { heat: 9, pace: 4, closeness: 6 },
    { heat: 7, pace: 5, closeness: 3 },
  ][r]);
  check('honest varied meanings read exactly still win', goalPoints(honest) === 18 && won(honest), goalPoints(honest));
}

// ---- regression: pace-dial evasion + untouched guesser (#36), exact label (#83) ----
{
  const runPair = (targets, guesses) => {
    let s = beginSignal(initSignal(0), 0);
    for (let r = 0; r < ROUNDS; r++) {
      for (const d of DIAL_ORDER) s = setDial(s, d, targets[r][d]);
      s = passVeil(commitPsychic(s));
      for (const d of DIAL_ORDER) s = setDial(s, d, guesses[r][d]);
      s = commitGuess(s);
      if (r < ROUNDS - 1) s = nextRound(s, 0);
    }
    return s;
  };
  const altPace = [2, 4, 2, 4].map((pace) => ({ heat: 7, pace, closeness: 4 }));
  const evaded = runPair(altPace, altPace);
  check('constant hidden dials + alternating pace scores under GOAL', goalPoints(evaded) < GOAL && !won(evaded), goalPoints(evaded));
  const nearNeutral = Array(ROUNDS).fill({ heat: 7, pace: 3, closeness: 4 });
  const untouched = runPair(nearNeutral, Array(ROUNDS).fill(neutralReadings()));
  check('untouched guesser scores under GOAL', goalPoints(untouched) < GOAL && !won(untouched), goalPoints(untouched));
  check('an exact read is labelled exact even when priced as a convention', readLabel(6, 6) === 'exact' && readLabel(3, 4) === 'one step' && readLabel(3, 5) === 'far');
}

console.log(`
${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
