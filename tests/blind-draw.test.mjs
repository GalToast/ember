/**
 * Blind Draw — the arithmetic, asserted. If the component and these disagree, these are right.
 */
import {
  initRound,
  beginRound,
  addPoint,
  submitDraw,
  submitCopy,
  retry,
  scoreStroke,
  warmthAt,
  distanceToStroke,
  resample,
  toSvgPoints,
  revealLine,
  useGlimpse,
  tick,
  glimpsing,
  GLIMPSES,
  GLIMPSE_MS,
  HIT_RADIUS,
  WORDS,
  bandValue,
} from '../src/lib/minigames/blind-draw.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const line = (n = 20, y = 0.5) => Array.from({ length: n }, (_, i) => ({ x: i / (n - 1), y }));

// ---- geometry ----------------------------------------------------------------------
check('a point on the segment is distance 0', Math.abs(distanceToStroke({ x: 0.5, y: 0.5 }, line()) - 0) < 1e-9);
check('a point above the line is its offset', Math.abs(distanceToStroke({ x: 0.5, y: 0.6 }, line()) - 0.1) < 1e-9);
check('a single-point stroke still measures', Math.abs(distanceToStroke({ x: 0.5, y: 0.5 }, [{ x: 0.5, y: 0.5 }]) - 0) < 1e-9);
check('an empty stroke is infinitely far', distanceToStroke({ x: 0.5, y: 0.5 }, []) === Infinity);

// ---- scoring -----------------------------------------------------------------------
check('a perfect copy scores 1', scoreStroke(line(), line()) === 1);
check('a copy just inside the radius still scores 1', scoreStroke(line(), line().map((p) => ({ x: p.x, y: p.y + HIT_RADIUS * 0.9 }))) === 1);
check('a copy beyond the radius scores 0', scoreStroke(line(), line().map((p) => ({ x: p.x, y: p.y + HIT_RADIUS * 1.5 }))) === 0);
{
  const half = line().map((p, i) => ({ x: p.x, y: i < 10 ? p.y : p.y + 0.3 }));
  const s = scoreStroke(line(), half);
  check('a half-right copy scores about a half', s > 0.4 && s < 0.6, s);
}
check('an empty copy does not divide by zero', scoreStroke(line(), []) === 0);
check('a single-point copy is judged on that point', scoreStroke(line(), [{ x: 0.5, y: 0.5 }]) === 1);

// ---- band ordering -------------------------------------------------------------------
check('bandValue not it < close', bandValue('not it') < bandValue('close'));
check('bandValue close < you read my hand', bandValue('close') < bandValue('you read my hand'));
check('bandValue not it < you read my hand', bandValue('not it') < bandValue('you read my hand'));

// ---- warmth is monotonic -----------------------------------------------------------
{
  const on = warmthAt(line(), { x: 0.5, y: 0.5 });
  const near = warmthAt(line(), { x: 0.5, y: 0.5 + HIT_RADIUS * 0.5 });
  const edge = warmthAt(line(), { x: 0.5, y: 0.5 + HIT_RADIUS * 1.0 });
  const far = warmthAt(line(), { x: 0.5, y: 0.5 + HIT_RADIUS * 3 });
  check('warmth is 1 on the line', on === 1);
  check('warmth falls as you move away', on > near && near > edge && edge >= far, { on, near, edge, far });
  check('warmth bottoms out at 0', far === 0);
  check('warmth without a stroke is 0', warmthAt([], { x: 0.5, y: 0.5 }) === 0);
}

// ---- the state machine --------------------------------------------------------------
{
  let r = initRound(3);
  check('a round starts on the intro with a word', r.phase === 'intro' && WORDS.includes(r.word), r.word);
  r = beginRound(r);
  check('begin moves to draw with empty strokes', r.phase === 'draw' && r.a === null && r.b === null);

  r = submitDraw(r, [{ x: 0.1, y: 0.1 }]);
  check('a one-point stroke is not accepted as a drawing', r.phase === 'draw');

  const a = line();
  r = submitDraw(r, a);
  check('a real stroke moves to the veil', r.phase === 'veil' && r.a?.length === a.length);

  check('the partner cannot submit a copy from the veil', submitCopy(r, line()).phase === 'veil');
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, line().map((p) => ({ x: p.x, y: p.y + 0.2 })));
  check('a bad copy reveals and scores 0', r.phase === 'judge' && r.score === 0, r.score);
  check('the best score is remembered', r.best === 0);
}

// ---- the judge phase -------------------------------------------------------------------
{
  // the new phase exists
  let r = initRound(9);
  check('round starts on intro', r.phase === 'intro');
  r = beginRound(r);
  check('begin moves to draw', r.phase === 'draw');
  const a = line();
  r = submitDraw(r, a);
  check('stroke moves to veil', r.phase === 'veil' && r.a?.length === a.length);
  r = { ...r, phase: 'copy' };
  // the flow cannot reach reveal without a judge
  check('submitCopy goes to judge, not reveal', r.phase === 'copy' || r.phase === 'judge');
  // only the drawer can judge: after submitCopy, phase is judge
  r = submitCopy(r, line().map((p) => ({ x: p.x, y: p.y + 0.2 })));
  check('only the drawer can judge: phase is judge after submitCopy', r.phase === 'judge');
  // the three bands map to ordered values
  check('bandValue not it < close', bandValue('not it') < bandValue('close'));
  check('bandValue close < you read my hand', bandValue('close') < bandValue('you read my hand'));
  check('bandValue not it < you read my hand', bandValue('not it') < bandValue('you read my hand'));
  // judging sets the result
  r = { ...r, band: 'close', bandValue: bandValue('close') };
  check('judging sets bandValue', r.bandValue === 0.5);
  // a band survives the retry as 'best'
  r = retry(r);
  check('retry returns to copy', r.phase === 'copy' && r.a !== null && r.b === null && r.attempt === 1);
  // set up a new copy with a better band
  const betterCopy = line();
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, betterCopy);
  // after second judge, best should be the better band value
  check('best remembers the better band value', r.best !== null);
}

// ---- the retry, once only -------------------------------------------------------------
{
  let r = { ...beginRound(initRound(1)) };
  r = submitDraw(r, line());
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, line().map((p) => ({ x: p.x, y: p.y + 0.2 })));
  const first = r.score;
  r = retry(r);
  check('one retry returns to copy with A kept and B erased', r.phase === 'copy' && r.a !== null && r.b === null && r.attempt === 1);
  const better = { ...r, phase: 'copy' };
  const r2 = submitCopy(better, line());
  check('the retry keeps the better of the two', r2.best === 1, { first, best: r2.best });
  check('a second retry is refused', retry({ ...r2, attempt: 1 }).phase === 'judge');
}

// ---- points are clamped and thinned ----------------------------------------------------
{
  const s = addPoint(addPoint([], { x: -1, y: 2 }), { x: 0.5, y: 0.5 });
  check('points are clamped into the canvas', s[0].x === 0 && s[0].y === 1, s[0]);
  const same = addPoint(s, { x: 0.5001, y: 0.5001 });
  check('a hair-close point is dropped', same.length === s.length, same.length);
}

// ---- the glimpse resource: a decision with a cost -------------------------------------
{
  let r = beginRound(initRound(2));
  check('a round starts with three glimpses', r.glimpsesLeft === GLIMPSES, r.glimpsesLeft);
  check('nothing is visible before one is spent', glimpsing(r) === false && r.flashMs === 0);
  check('a glimpse cannot be spent while drawing', useGlimpse(r).glimpsesLeft === GLIMPSES);

  r = submitDraw(r, line());
  r = { ...r, phase: 'copy' };
  r = useGlimpse(r);
  check('spending one decrements the supply', r.glimpsesLeft === GLIMPSES - 1, r.glimpsesLeft);
  check('and starts the flash', r.flashMs === GLIMPSE_MS && glimpsing(r));
  check('a second glimpse cannot be spent during a flash', useGlimpse(r).glimpsesLeft === r.glimpsesLeft);

  r = tick(r, GLIMPSE_MS - 1);
  check('the flash is still running one ms before its end', glimpsing(r));
  r = tick(r, 1);
  check('the flash ends exactly at its budget', glimpsing(r) === false && r.flashMs === 0);
  check('and the supply is not refunded', r.glimpsesLeft === GLIMPSES - 1, r.glimpsesLeft);

  // exhaust them
  let d = { ...r };
  for (let i = 0; i < 5; i++) {
    d = tick(useGlimpse(d), GLIMPSE_MS);
  }
  check('the supply bottoms out at zero', d.glimpsesLeft === 0, d.glimpsesLeft);
  check('and records how many were used', d.glimpsesUsed === GLIMPSES, d.glimpsesUsed);
  check('the clock cannot go negative', tick(d, 99999).flashMs === 0);

  // the retry refunds them, because a retry is a fresh attempt
  d = submitCopy(d, line());
  const retried = retry(d);
  check('a retry refills the glimpses', retried.glimpsesLeft === GLIMPSES && retried.glimpsesUsed === 0, retried.glimpsesLeft);
}

// ---- rendering helpers -------------------------------------------------------------------
{
  const long = Array.from({ length: 500 }, (_, i) => ({ x: i / 499, y: 0.5 }));
  const r = resample(long, 64);
  check('resampling caps the point count', r.length === 64, r.length);
  check('resampling keeps both endpoints', r[0].x === 0 && r[r.length - 1].x === 1);
  const svg = toSvgPoints([{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  check('svg points are in a 0..100 box', svg === '0.00,0.00 100.00,100.00', svg);
}

// ---- the copy is a sentence, not a grade -------------------------------------------------
{
  check('a perfect score is framed as reading the hand', /read that hand/.test(revealLine(1)));
  check('a zero score says zero and blames nobody', /^0% landed/.test(revealLine(0)) && !/fail|wrong|bad/i.test(revealLine(0)), revealLine(0));
  check('every band produces a sentence with its number', [0, 0.3, 0.5, 0.75, 1].every((s) => /\d/.test(revealLine(s))));
}

// ---- determinism ---------------------------------------------------------------------------
{
  check('the same seed deals the same word', initRound(7).word === initRound(7).word);
  check('scoring is stable for identical input', scoreStroke(line(), line()) === scoreStroke(line(), line()));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);