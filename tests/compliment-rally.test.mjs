/**
 * Compliment Rally — build a rally of specific praise, reveal the best line.
 */
import {
  initRally,
  beginRally,
  addCompliment,
  tick,
  closingLine,
  totalRally,
  bestLine,
  bestHeat,
  HEAT_LABELS,
  RALLY_DURATION_MS,
} from '../src/lib/minigames/compliment-rally.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

// ---- init / begin ------------------------------------------------------------------------------
{
  const s = initRally(0);
  check('init starts in intro phase', s.phase === 'intro');
  check('init has zero rally', s.rally === 0);
  check('init has no best', s.best === null);
  check('init turn is a', s.turn === 'a');
  check('init t is 0', s.t === 0);
  check('init outcome is running', s.outcome === 'running');
}

{
  const s = beginRally(initRally(4));
  check('begin opens run phase', s.phase === 'run');
  check('begin resets t to 0', s.t === 0);
  check('begin clears compliments', s.compliments.length === 0);
  check('begin resets rally to 0', s.rally === 0);
  check('begin clears best', s.best === null);
  check('begin turn is a', s.turn === 'a');
  check('begin outcome is running', s.outcome === 'running');
}

// ---- addCompliment -----------------------------------------------------------------------------
{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'You have kind eyes.', 1);
  check('first compliment increments rally', s.rally === 1);
  check('first compliment becomes best', s.best?.text === 'You have kind eyes.' && s.best?.heat === 1);
  check('turn alternates to b', s.turn === 'b');
  check('compliment stored with correct author', s.compliments[0].by === 'a');
  check('compliment stored with heat', s.compliments[0].heat === 1);
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'First.', 1);
  s = addCompliment(s, 'Second with more detail.', 2);
  s = addCompliment(s, 'Third is the most detailed and specific compliment of all.', 3);
  check('rally counts all three', s.rally === 3);
  check('best is the highest heat (3)', s.best?.heat === 3 && s.best?.text === 'Third is the most detailed and specific compliment of all.');
  check('turn alternates correctly (a->b->a->b)', s.turn === 'b');
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'Same heat, first.', 2);
  s = addCompliment(s, 'Same heat, second (more recent).', 2);
  check('tie goes to most recent', s.best?.text === 'Same heat, second (more recent).');
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, '  trimmed  ', 1);
  check('text is trimmed', s.compliments[0].text === 'trimmed');
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, '', 1);
  check('empty text is rejected', s.rally === 0 && s.compliments.length === 0);
}

{
  let s = beginRally(initRally(0));
  s = { ...s, phase: 'end', outcome: 'done' };
  const before = s.rally;
  s = addCompliment(s, 'Too late.', 1);
  check('cannot add after end', s.rally === before);
}

{
  let s = beginRally(initRally(0));
  s = { ...s, outcome: 'done' };
  const before = s.rally;
  s = addCompliment(s, 'Outcome done.', 1);
  check('cannot add when outcome is done', s.rally === before);
}

// ---- tick / timing -----------------------------------------------------------------------------
{
  let s = beginRally(initRally(0));
  s = tick(s, 30_000);
  check('tick advances time', s.t === 30_000);
  check('still running at 30s', s.phase === 'run' && s.outcome === 'running');
}

{
  let s = beginRally(initRally(0));
  s = tick(s, 60_000);
  check('tick caps at duration', s.t === RALLY_DURATION_MS);
  check('phase becomes end at duration', s.phase === 'end');
  check('outcome becomes done at duration', s.outcome === 'done');
}

{
  let s = beginRally(initRally(0));
  s = tick(s, 61_000);
  check('tick does not exceed duration', s.t === RALLY_DURATION_MS);
}

{
  let s = beginRally(initRally(0));
  s = tick(s, 0);
  check('zero dt does nothing', s.t === 0);
}

{
  let s = beginRally(initRally(0));
  s = tick(s, -100);
  check('negative dt does nothing', s.t === 0);
}

// ---- closingLine / bestLine / bestHeat ---------------------------------------------------------
{
  let s = beginRally(initRally(0));
  check('no compliments -> fallback line', closingLine(s) === 'No compliments were given.');
  check('no compliments -> bestLine null', bestLine(s) === null);
  check('no compliments -> bestHeat null', bestHeat(s) === null);
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'The one.', 3);
  s = tick(s, RALLY_DURATION_MS);
  check('closingLine shows best line', closingLine(s) === 'The one you\'ll keep: "The one." — 1 compliments');
  check('bestLine returns the text', bestLine(s) === 'The one.');
  check('bestHeat returns the heat', bestHeat(s) === 3);
}

{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'Warm.', 1);
  s = addCompliment(s, 'Hotter.', 2);
  s = addCompliment(s, 'Scorching!', 3);
  s = tick(s, RALLY_DURATION_MS);
  check('totalRally counts all', totalRally(s) === 3);
  check('closingLine mentions rally count', /3 compliments/.test(closingLine(s)));
}

// ---- HEAT_LABELS -------------------------------------------------------------------------------
{
  check('HEAT_LABELS has all three levels', HEAT_LABELS[1] === 'warm' && HEAT_LABELS[2] === 'hot' && HEAT_LABELS[3] === 'scorching');
}

// ---- complimentsBy -----------------------------------------------------------------------------
{
  let s = beginRally(initRally(0));
  s = addCompliment(s, 'A1', 1); // a
  s = addCompliment(s, 'B1', 2); // b
  s = addCompliment(s, 'A2', 2); // a
  check('complimentsBy a returns 2', s.compliments.length === 3);
  // Note: complimentsBy is not exported from the module, so we test via the state
  const aCompliments = s.compliments.filter(c => c.by === 'a');
  const bCompliments = s.compliments.filter(c => c.by === 'b');
  check('player a has 2 compliments', aCompliments.length === 2);
  check('player b has 1 compliment', bCompliments.length === 1);
}

// ---- determinism -------------------------------------------------------------------------------
{
  const s1 = initRally(42);
  const s2 = initRally(42);
  check('same seed gives same initial state', JSON.stringify(s1) === JSON.stringify(s2));
}

{
  let s1 = beginRally(initRally(7));
  let s2 = beginRally(initRally(7));
  s1 = addCompliment(s1, 'test', 1);
  s2 = addCompliment(s2, 'test', 1);
  s1 = tick(s1, 1000);
  s2 = tick(s2, 1000);
  check('same operations give same state', JSON.stringify(s1) === JSON.stringify(s2));
}

// ---- rails -------------------------------------------------------------------------------------
{
  check('RALLY_DURATION_MS is 60 seconds', RALLY_DURATION_MS === 60_000);
  check('heat values are 1, 2, 3', [1, 2, 3].every(h => h in HEAT_LABELS));
}

console.log(`
${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);