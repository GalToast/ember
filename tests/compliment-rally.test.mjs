/**
 * Compliment Rally — the rules, asserted.
 * Writer adds a line (3+ words) and calls the rating; veil pass; the PARTNER rates
 * warm/hot/scorching (1–3, one scorching token each) — never the writer.
 * Score = heats + call bonuses. Reach 14 in 90 s to win; the clock ending below loses.
 * 2026-12-30 redesign: the call + token are the decision; "x" + scorching x4 is dead.
 * Run: node --experimental-strip-types --no-warnings tests/compliment-rally.test.mjs
 */
import {
  initRally,
  beginRally,
  addCompliment,
  complimentRefusal,
  confirmPass,
  rateCompliment,
  tick,
  closingLine,
  totalRally,
  bestLine,
  bestHeat,
  complimentsBy,
  actFor,
  goalProgress,
  HEAT_LABELS,
  RALLY_GOAL,
  RALLY_DURATION_MS,
  RALLY_ACTS,
  RALLY_MIN_WORDS,
  RALLY_SCORCHING_TOKENS,
} from '../src/lib/minigames/compliment-rally.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

// ---- constants ---------------------------------------------------------------------------------
check('the goal is 14 points', RALLY_GOAL === 14, RALLY_GOAL);
check('the run is 90 seconds (honest pace fits)', RALLY_DURATION_MS === 90_000, RALLY_DURATION_MS);
check('a compliment needs 3+ words', RALLY_MIN_WORDS === 3);
check('one scorching token per rater', RALLY_SCORCHING_TOKENS === 1);
check('three acts are announced', RALLY_ACTS.length === 3 && RALLY_ACTS.every((a) => a.label.length > 0), RALLY_ACTS);
check('the acts cover the whole 90 s', RALLY_ACTS[0].startMs === 0 && RALLY_ACTS[2].endMs === RALLY_DURATION_MS);
check('heat labels are warm/hot/scorching', HEAT_LABELS[1] === 'warm' && HEAT_LABELS[2] === 'hot' && HEAT_LABELS[3] === 'scorching');

// ---- init / begin ------------------------------------------------------------------------------
{
  const s = initRally(0);
  check('init starts in intro phase', s.phase === 'intro');
  check('init has zero score', s.score === 0);
  check('init has no compliments', s.compliments.length === 0);
  check('init has no pending line', s.pending === null);
  check('init turn is a', s.turn === 'a');
  check('init mode is write', s.mode === 'write');
  check('init t is 0', s.t === 0);
  check('init outcome is running', s.outcome === 'running' && s.won === null);
}

{
  const s = beginRally(initRally(4));
  check('begin opens run phase', s.phase === 'run');
  check('begin resets t to 0', s.t === 0);
  check('begin clears score and lines', s.score === 0 && s.compliments.length === 0 && s.pending === null);
  check('begin starts writing, turn a', s.mode === 'write' && s.turn === 'a');
  check('begin clears lastRating', s.lastRating === null);
}

// ---- the write step: no self-rating, no score yet ------------------------------------------------
{
  let s = beginRally(initRally(1));
  s = addCompliment(s, '   ', 2);
  check('an empty line is refused', s.mode === 'write' && s.pending === null);
  s = addCompliment(s, 'x', 3);
  check('a one-word line is refused (the old farm)', s.mode === 'write' && s.pending === null);
  s = addCompliment(s, 'two words', 3);
  check('a two-word line is refused', s.mode === 'write' && s.pending === null);
  s = addCompliment(s, '  You always notice when I am running on empty.  ', 1);
  check('a written line becomes pending, not scored', s.pending !== null && s.score === 0 && s.compliments.length === 0);
  check('the pending text is trimmed', s.pending.text === 'You always notice when I am running on empty.', s.pending);
  check('the pending line remembers its writer', s.pending.by === 'a');
  check('the mode switches to the pass veil, not straight to rate', s.mode === 'pass');
  check('the call is stored hidden on the pending line', s.pending.call === 1);
  check('rating behind the veil is refused (writer cannot self-rate)', JSON.stringify(rateCompliment(s, 3)) === JSON.stringify(s));
  s = confirmPass(s);
  check('confirming the pass lifts the veil to rate', s.mode === 'rate');
  check('the turn stays with the writer while the partner rates', s.turn === 'a');

  // a second write cannot slip in while a line is waiting for its rating
  const before = s;
  s = addCompliment(s, 'Another line here', 2);
  check('a second write is refused while a line awaits rating', s === before || JSON.stringify(s) === JSON.stringify(before));

  // rating is the only way forward
  s = rateCompliment(s, 2);
  check('the rating lands the line in the book', s.compliments.length === 1);
  check('the partner is the rater — never the writer', s.compliments[0].ratedBy === 'b' && s.compliments[0].by === 'a');
  check('the heat is the points — 2 gives 2 when the call missed', s.score === 2 && s.compliments[0].bonus === false, s.score);
  check('the rater becomes the next writer', s.turn === 'b');
  check('rating returns to write mode', s.mode === 'write' && s.pending === null);
  check('the last rating is available for the feedback beat', s.lastRating && s.lastRating.heat === 2 && s.lastRating.text.includes('running on empty'));
}

// ---- each rating: heat 1..3 is the score; turn alternates ----------------------------------------
{
  let s = beginRally(initRally(2));
  check('rating with nothing pending is refused', JSON.stringify(rateCompliment(s, 2)) === JSON.stringify(s));
  s = addCompliment(s, 'one fine thing', 2);
  s = rateCompliment(confirmPass(s), 1);
  check('warm gives 1', s.score === 1);
  s = addCompliment(s, 'two fine things', 1);
  check('the second writer is b', s.pending.by === 'b');
  s = rateCompliment(confirmPass(s), 2);
  check('hot gives 2 (score 3)', s.score === 3);
  check('a rates b\'s line', s.compliments[1].ratedBy === 'a' && s.compliments[1].by === 'b');
  check('the turn is back to a', s.turn === 'a');
  check('b got one written and one rated', complimentsBy(s, 'b').length === 1 && complimentsBy(s, 'a').length === 1);
  check('rated lines total 2', totalRally(s) === 2);
}

// ---- best line: highest rated, tie goes to the most recent ---------------------------------------
{
  let s = beginRally(initRally(3));
  s = tick(s, 1000);
  s = addCompliment(s, 'first warm glow', 1);
  s = rateCompliment(confirmPass(s), 2);
  s = tick(s, 2000);
  s = addCompliment(s, 'scorching line here', 2);
  s = rateCompliment(confirmPass(s), 3);
  s = tick(s, 2000);
  s = addCompliment(s, 'second bright laugh', 1);
  s = rateCompliment(confirmPass(s), 2);
  check('the best line is the highest rated', bestLine(s) === 'scorching line here', bestLine(s));
  check('the best heat is 3', bestHeat(s) === 3);
  s = tick(s, 2000);
  s = addCompliment(s, 'another gentle touch', 2);
  s = rateCompliment(confirmPass(s), 1);
  s = tick(s, 2000);
  s = addCompliment(s, 'blazing final words', 2);
  s = rateCompliment(confirmPass(s), 3); // other rater's token
  check('a tie goes to the most recent line', bestLine(s) === 'blazing final words', bestLine(s));
  check('a pending line is never the best line', (() => {
    const p = addCompliment(s, 'never rated yet', 2);
    return bestLine(p) === 'blazing final words';
  })());
  check('score sums the partner heats', s.score === 2 + 3 + 2 + 1 + 3, s.score);
}

// ---- reaching the goal wins immediately ----------------------------------------------------------
{
  let s = beginRally(initRally(5));
  // Two called scorching (4 each, both tokens spent) + two called hot (3 each) = 14.
  const lines = ['your laugh undoes me', 'hands always finding mine', 'that look across rooms', 'you remember every small thing'];
  for (const [i, heat] of [3, 3, 2, 2].entries()) {
    s = addCompliment(s, lines[i], heat);
    s = rateCompliment(confirmPass(s), heat);
  }
  check('called ratings reach 14 (4+4+3+3)', s.score === 14, s.score);
  check('reaching the goal ends the run as a win', s.phase === 'end' && s.outcome === 'won' && s.won === true, { phase: s.phase, outcome: s.outcome });
  check('the win line names the score and goal', closingLine(s) === 'You got it — 14 of 14.', closingLine(s));
  check('goalProgress is hit', goalProgress(s).hit === true && goalProgress(s).remaining === 0);
  // no further play after the end
  const ended = s;
  check('a write after the end is refused', JSON.stringify(addCompliment(s, 'late line here', 2)) === JSON.stringify(ended));
  check('a tick after the end is refused', JSON.stringify(tick(s, 500)) === JSON.stringify(ended));
}

// ---- the clock: below goal at 60 s loses; a pending line is unscored ----------------------------
{
  let s = beginRally(initRally(6));
  s = tick(s, 5000);
  s = addCompliment(s, 'warm one here', 2);
  s = rateCompliment(confirmPass(s), 1);
  s = tick(s, 5000);
  s = addCompliment(s, 'mid line here', 1);
  s = rateCompliment(confirmPass(s), 2);
  // leave a third line pending when the clock runs out
  s = tick(s, 1000);
  s = addCompliment(s, 'buzzer line here', 2);
  check('the pending line has not scored', s.score === 3 && s.compliments.length === 2);
  s = tick(s, 80_000);
  check('the clock ends the run at 90 s', s.phase === 'end' && s.t === RALLY_DURATION_MS && s.outcome === 'lost' && s.won === false, { t: s.t, phase: s.phase, outcome: s.outcome });
  check('a pending line at the deadline is unscored', s.score === 3 && s.compliments.length === 2, { score: s.score, n: s.compliments.length });
  check('totalRally counts rated lines only', totalRally(s) === 2);
  check('the loss line is warm and names the best line', closingLine(s) === 'You got 3 of 14. "mid line here" stays.', closingLine(s));
  check('tick after the end is a no-op', JSON.stringify(tick(s, 1000)) === JSON.stringify(s));
}

{
  const s = beginRally(initRally(7));
  const lost = tick(s, RALLY_DURATION_MS);
  check('a run with no lines loses at the buzzer', lost.outcome === 'lost' && closingLine(lost).includes('No lines landed'), closingLine(lost));
  check('tick with dt<=0 is refused', JSON.stringify(tick(s, 0)) === JSON.stringify(s) && JSON.stringify(tick(s, -5)) === JSON.stringify(s));
}

// ---- acts --------------------------------------------------------------------------------------
{
  check('0 s is Warm-up', actFor(0).label === 'Warm-up');
  check('29 999 ms is still Warm-up', actFor(29_999).label === 'Warm-up');
  check('30 000 ms enters Rally', actFor(30_000).label === 'Rally');
  check('59 999 ms is still Rally', actFor(59_999).label === 'Rally');
  check('60 000 ms enters Blitz', actFor(60_000).label === 'Blitz');
  check('90 000 ms stays Blitz', actFor(90_000).label === 'Blitz');
  const s = tick(beginRally(initRally(8)), 25_000);
  check('the run clock is time-based, not turn-based', s.t === 25_000 && s.score === 0);
}

// ---- determinism -------------------------------------------------------------------------------
{
  const run = () => {
    let s = beginRally(initRally(9));
    s = addCompliment(s, 'same line here', 3);
    s = tick(s, 100);
    s = rateCompliment(confirmPass(s), 3);
    s = tick(s, 40_000);
    return s;
  };
  check('same inputs produce identical state', JSON.stringify(run()) === JSON.stringify(run()));
}

// ---- reducer purity: the heat must be passed in; there is no hidden default --------------------
{
  let s = beginRally(initRally(10));
  check('addCompliment without a valid call is refused', JSON.stringify(addCompliment(s, 'a fine line', undefined)) === JSON.stringify(s));
  s = addCompliment(s, 'no rating yet', 2);
  s = confirmPass(s);
  const before = s;
  check('rateCompliment without a valid heat (undefined) is refused', JSON.stringify(rateCompliment(s, undefined)) === JSON.stringify(before));
  check('rateCompliment with heat 0 is refused', JSON.stringify(rateCompliment(s, 0)) === JSON.stringify(before));
  check('rateCompliment with heat 4 is refused', JSON.stringify(rateCompliment(s, 4)) === JSON.stringify(before));
}

// ---- the decision: call bonus + scorching token -----------------------------------
{
  let s = beginRally(initRally(11));
  s = addCompliment(s, 'you remembered the small thing', 2);
  s = rateCompliment(confirmPass(s), 2);
  check('a matched call earns +1 bonus (hot 2 + 1 = 3)', s.score === 3 && s.lastRating.bonus === true && s.lastRating.points === 3, s.lastRating);
  // b writes, a rates scorching (a spends their token), call missed
  s = addCompliment(s, 'your laugh in the kitchen', 2);
  s = rateCompliment(confirmPass(s), 3);
  check('scorching spends the rater token', s.scorchingLeft.a === 0 && s.scorchingLeft.b === 1, s.scorchingLeft);
  // b writes again after a writes: get a rating a second time
  s = addCompliment(s, 'the way you drive home', 1);
  s = rateCompliment(confirmPass(s), 2); // b rates hot
  s = addCompliment(s, 'hands always finding mine', 3);
  s = confirmPass(s);
  const before = JSON.stringify(s);
  s = rateCompliment(s, 3);
  check('a second scorching from the same rater is refused (token spent)', JSON.stringify(s) === before && s.mode === 'rate');
  s = rateCompliment(s, 2);
  check('the rater can still rate hot after saving is no longer possible', s.compliments.at(-1).heat === 2);
  // the old farm is dead end-to-end: junk lines + always scorching cannot win
  let f = beginRally(initRally(12));
  for (let i = 0; i < 8 && f.phase === 'run'; i++) {
    f = addCompliment(f, 'x', 3);
    f = rateCompliment(confirmPass(f), 3);
  }
  check('the "x" + scorching farm scores nothing', f.score === 0 && f.compliments.length === 0, { score: f.score });
}


// ---- anti-convention: the same line repeated is priced as an echo -------------------------
{
  let s = beginRally(initRally());
  for (let i = 0; i < 5; i++) {
    s = addCompliment(s, 'aaa bbb ccc', 2);
    s = rateCompliment(confirmPass(s), 2);
  }
  check('repeated gibberish line farms only echo points', s.score === 3 + 1 + 1 + 1 + 1 && s.outcome !== 'won', s.score);
  check('one word repeated is not a compliment', addCompliment(beginRally(initRally()), 'good good good', 2).pending === null);
}

// ---- anti-convention: varying one token per line is still an echo -------------------------
// 'aaa bbb c1', 'aaa bbb c2', ... used to farm 3 a line past the exact-match
// check and reach 15 >= RALLY_GOAL. Near-duplicate content is echo-priced.
{
  let s = beginRally(initRally());
  for (let i = 0; i < 6; i++) {
    s = addCompliment(s, `aaa bbb c${i}`, 2);
    s = rateCompliment(confirmPass(s), 2);
  }
  check('vary-one-token lines farm only echo points', s.score === 3 + 1 + 1 + 1 + 1 + 1 && s.outcome !== 'won', s.score);
  // honest varied lines sharing only stopwords still pay full and win
  let h = beginRally(initRally());
  const lines = ['your laugh undoes me', 'hands always finding mine', 'that look across rooms', 'you remember every small thing'];
  for (const [i, heat] of [3, 3, 2, 2].entries()) {
    h = addCompliment(h, lines[i], heat);
    h = rateCompliment(confirmPass(h), heat);
  }
  check('honest varied lines still reach the goal', h.score === RALLY_GOAL && h.outcome === 'won', h.score);
}

// ---- regression: stopword-only lines farm nothing (#41) ----
{
  let s = beginRally(initRally());
  for (const line of ['you are so', 'you are very', 'you are really', 'you are just', 'you are so very']) {
    const next = addCompliment(s, line, 2);
    check(`stopword-only line refused: "${line}"`, next === s && complimentRefusal(line) !== null);
    s = next;
  }
  check('stopword farming scores zero', s.score === 0 && s.compliments.length === 0, s.score);
  check('a refused line names its reason (#84)', /filler|detail/.test(complimentRefusal('good good good') ?? ''));
  const honest = addCompliment(s, 'your laugh undoes my worst days', 2);
  check('an honest line with real content is accepted', honest !== s && honest.mode === 'pass');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
