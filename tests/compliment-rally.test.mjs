/**
 * Compliment Rally — the rules, asserted.
 * Writer adds a line; the PARTNER rates it warm/hot/scorching (1–3) — never the writer.
 * Score = sum of partner ratings. Reach 12 in 60 s to win; the clock ending below 12 loses.
 * Run: node --experimental-strip-types --no-warnings tests/compliment-rally.test.mjs
 */
import {
  initRally,
  beginRally,
  addCompliment,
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
} from '../src/lib/minigames/compliment-rally.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

// ---- constants ---------------------------------------------------------------------------------
check('the goal is 12 partner-given points', RALLY_GOAL === 12, RALLY_GOAL);
check('the run is 60 seconds', RALLY_DURATION_MS === 60_000, RALLY_DURATION_MS);
check('three acts are announced', RALLY_ACTS.length === 3 && RALLY_ACTS.every((a) => a.label.length > 0), RALLY_ACTS);
check('the acts cover the whole 60 s', RALLY_ACTS[0].startMs === 0 && RALLY_ACTS[2].endMs === RALLY_DURATION_MS);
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
  s = addCompliment(s, '   ');
  check('an empty line is refused', s.mode === 'write' && s.pending === null);
  s = addCompliment(s, '  You always notice when I am running on empty.  ');
  check('a written line becomes pending, not scored', s.pending !== null && s.score === 0 && s.compliments.length === 0);
  check('the pending text is trimmed', s.pending.text === 'You always notice when I am running on empty.', s.pending);
  check('the pending line remembers its writer', s.pending.by === 'a');
  check('the mode switches to rate', s.mode === 'rate');
  check('the turn stays with the writer while the partner rates', s.turn === 'a');

  // a second write cannot slip in while a line is waiting for its rating
  const before = s;
  s = addCompliment(s, 'Another line');
  check('a second write is refused while a line awaits rating', s === before || JSON.stringify(s) === JSON.stringify(before));

  // rating is the only way forward
  s = rateCompliment(s, 2);
  check('the rating lands the line in the book', s.compliments.length === 1);
  check('the partner is the rater — never the writer', s.compliments[0].ratedBy === 'b' && s.compliments[0].by === 'a');
  check('the heat is the points — 2 gives 2', s.score === 2, s.score);
  check('the rater becomes the next writer', s.turn === 'b');
  check('rating returns to write mode', s.mode === 'write' && s.pending === null);
  check('the last rating is available for the feedback beat', s.lastRating && s.lastRating.heat === 2 && s.lastRating.text.includes('running on empty'));
}

// ---- each rating: heat 1..3 is the score; turn alternates ----------------------------------------
{
  let s = beginRally(initRally(2));
  check('rating with nothing pending is refused', JSON.stringify(rateCompliment(s, 2)) === JSON.stringify(s));
  s = addCompliment(s, 'one');
  s = rateCompliment(s, 1);
  check('warm gives 1', s.score === 1);
  s = addCompliment(s, 'two');
  check('the second writer is b', s.pending.by === 'b');
  s = rateCompliment(s, 2);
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
  s = addCompliment(s, 'first hot');
  s = rateCompliment(s, 2);
  s = tick(s, 2000);
  s = addCompliment(s, 'scorching');
  s = rateCompliment(s, 3);
  s = tick(s, 2000);
  s = addCompliment(s, 'second hot');
  s = rateCompliment(s, 2);
  check('the best line is the highest rated', bestLine(s) === 'scorching', bestLine(s));
  check('the best heat is 3', bestHeat(s) === 3);
  s = tick(s, 2000);
  s = addCompliment(s, 'scorching later');
  s = rateCompliment(s, 3);
  check('a tie goes to the most recent line', bestLine(s) === 'scorching later', bestLine(s));
  check('a pending line is never the best line', (() => {
    const p = addCompliment(s, 'never rated yet');
    return bestLine(p) === 'scorching later';
  })());
  check('score sums the partner heats', s.score === 2 + 3 + 2 + 3, s.score);
}

// ---- reaching the goal wins immediately ----------------------------------------------------------
{
  let s = beginRally(initRally(5));
  for (let i = 0; i < 4; i++) {
    s = addCompliment(s, `line ${i + 1}`);
    s = rateCompliment(s, 3);
  }
  check('four scorching ratings reach 12', s.score === 12);
  check('reaching the goal ends the run as a win', s.phase === 'end' && s.outcome === 'won' && s.won === true, { phase: s.phase, outcome: s.outcome });
  check('the win line names the score and goal', closingLine(s) === 'You got it — 12 of 12.', closingLine(s));
  check('goalProgress is hit', goalProgress(s).hit === true && goalProgress(s).remaining === 0);
  // no further play after the end
  const ended = s;
  check('a write after the end is refused', JSON.stringify(addCompliment(s, 'late')) === JSON.stringify(ended));
  check('a tick after the end is refused', JSON.stringify(tick(s, 500)) === JSON.stringify(ended));
}

// ---- the clock: below goal at 60 s loses; a pending line is unscored ----------------------------
{
  let s = beginRally(initRally(6));
  s = tick(s, 5000);
  s = addCompliment(s, 'warm one');
  s = rateCompliment(s, 1);
  s = tick(s, 5000);
  s = addCompliment(s, 'mid');
  s = rateCompliment(s, 2);
  // leave a third line pending when the clock runs out
  s = tick(s, 1000);
  s = addCompliment(s, 'buzzer line');
  check('the pending line has not scored', s.score === 3 && s.compliments.length === 2);
  s = tick(s, 50_000);
  check('the clock ends the run at 60 s', s.phase === 'end' && s.t === RALLY_DURATION_MS && s.outcome === 'lost' && s.won === false, { t: s.t, phase: s.phase, outcome: s.outcome });
  check('a pending line at the deadline is unscored', s.score === 3 && s.compliments.length === 2, { score: s.score, n: s.compliments.length });
  check('totalRally counts rated lines only', totalRally(s) === 2);
  check('the loss line is warm and names the best line', closingLine(s) === 'You got 3 of 12. "mid" stays.', closingLine(s));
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
  check('19 999 ms is still Warm-up', actFor(19_999).label === 'Warm-up');
  check('20 000 ms enters Rally', actFor(20_000).label === 'Rally');
  check('39 999 ms is still Rally', actFor(39_999).label === 'Rally');
  check('40 000 ms enters Blitz', actFor(40_000).label === 'Blitz');
  check('60 000 ms stays Blitz', actFor(60_000).label === 'Blitz');
  const s = tick(beginRally(initRally(8)), 25_000);
  check('the run clock is time-based, not turn-based', s.t === 25_000 && s.score === 0);
}

// ---- determinism -------------------------------------------------------------------------------
{
  const run = () => {
    let s = beginRally(initRally(9));
    s = addCompliment(s, 'same');
    s = tick(s, 100);
    s = rateCompliment(s, 3);
    s = tick(s, 40_000);
    return s;
  };
  check('same inputs produce identical state', JSON.stringify(run()) === JSON.stringify(run()));
}

// ---- reducer purity: the heat must be passed in; there is no hidden default --------------------
{
  let s = beginRally(initRally(10));
  s = addCompliment(s, 'no rating yet');
  const before = s;
  check('rateCompliment without a valid heat (undefined) is refused', JSON.stringify(rateCompliment(s, undefined)) === JSON.stringify(before));
  check('rateCompliment with heat 0 is refused', JSON.stringify(rateCompliment(s, 0)) === JSON.stringify(before));
  check('rateCompliment with heat 4 is refused', JSON.stringify(rateCompliment(s, 4)) === JSON.stringify(before));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
