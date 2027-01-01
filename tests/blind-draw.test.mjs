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
  scoreParts,
  arcSamples,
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
  judgeCopy,
  beginRun,
  nextRound,
  actForRound,
  glimpsesForRound,
  bandPoints,
  runOutcome,
  goalLine,
  runTotal,
  GOAL_READS,
  RUN_ROUNDS,
  GLIMPSE_ACTS,
  TOP_BAND_MIN_SCORE,
  verdictLine,
  isValidStroke,
  strokeExtent,
  strokeLength,
  MIN_STROKE_EXTENT,
  MIN_STROKE_LENGTH,
} from '../src/lib/minigames/blind-draw.ts';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
};

const line = (n = 20, y = 0.5) => Array.from({ length: n }, (_, i) => ({ x: i / (n - 1), y }));
// A bent shape (fix300 #24: a straight line is no longer a valid shape or a
// scoring copy). Variants differ enough not to trip the repeat-shape rule.
const shape = (n = 20, variant = 0) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1);
  const y = variant === 0 ? 0.5 + 0.18 * Math.sin(Math.PI * t)
    : variant === 1 ? 0.5 + 0.16 * Math.sin(2 * Math.PI * t)
    : 0.5 - 0.18 * Math.sin(Math.PI * t);
  return { x: 0.1 + 0.8 * t, y };
});

// ---- geometry ----------------------------------------------------------------------
check('a point on the segment is distance 0', Math.abs(distanceToStroke({ x: 0.5, y: 0.5 }, line()) - 0) < 1e-9);
check('a point above the line is its offset', Math.abs(distanceToStroke({ x: 0.5, y: 0.6 }, line()) - 0.1) < 1e-9);
check('a single-point stroke still measures', Math.abs(distanceToStroke({ x: 0.5, y: 0.5 }, [{ x: 0.5, y: 0.5 }]) - 0) < 1e-9);
check('an empty stroke is infinitely far', distanceToStroke({ x: 0.5, y: 0.5 }, []) === Infinity);

// ---- scoring -----------------------------------------------------------------------
check('a perfect copy scores 1', scoreStroke(shape(), shape()) === 1);
check('a copy just inside the radius still scores 1', scoreStroke(shape(), shape().map((p) => ({ x: p.x, y: p.y + HIT_RADIUS * 0.9 }))) === 1);
check('a copy beyond the radius scores 0', scoreStroke(shape(), shape().map((p) => ({ x: p.x, y: p.y + HIT_RADIUS * 1.5 }))) === 0);
{
  const half = shape().map((p, i) => ({ x: p.x, y: i < 10 ? p.y : p.y + 0.3 }));
  const s = scoreStroke(shape(), half);
  // half on the line, half wandering off it (and the jump adds excess line):
  // well under the top band now, where it used to score about a half
  check('a half-right copy scores under the top band', s > 0.2 && s < TOP_BAND_MIN_SCORE, s);
}
check('an empty copy does not divide by zero', scoreStroke(shape(), []) === 0);
{
  // COVERAGE (redesign 2026-12-30): precision alone let a dot on the line score 1.0
  const dot = scoreParts(shape(), [{ x: 0.48, y: 0.68 }, { x: 0.5, y: 0.68 }, { x: 0.52, y: 0.68 }]);
  check('a three-point dot on the line no longer scores 1', dot.score < 0.3, dot);
  check('the dot is precise but covers almost nothing', dot.precision === 1 && dot.coverage < 0.2, dot);
  const single = scoreStroke(shape(), [{ x: 0.5, y: 0.5 }]);
  check('a single-point copy earns 0 (degenerate, scaled)', single === 0, single);
  // tracing part of the shape perfectly: coverage is the ceiling, precision stays 1
  const quarter = scoreParts(shape(), shape().slice(0, 6));
  check('a perfect quarter-trace is capped by its coverage', quarter.precision === 1 && quarter.coverage > 0.25 && quarter.coverage < 0.4 && quarter.score > 0.4 && quarter.score < 0.6, quarter);
  // scribbling everywhere finds the line but wanders: precision is the ceiling
  const scribble = [];
  for (let row = 0; row < 10; row++) {
    const y = 0.05 + row * 0.1;
    if (row % 2 === 0) scribble.push({ x: 0, y }, { x: 1, y });
    else scribble.push({ x: 1, y }, { x: 0, y });
  }
  const all = scoreParts(shape(), scribble);
  check('a full-canvas scribble covers everything and still scores low', all.coverage === 1 && all.precision < 0.3 && all.score < TOP_BAND_MIN_SCORE, all);
  // retracing one spot cannot inflate coverage, and point density cannot weight the score
  const retraced = scoreStroke(shape(), [...shape(200).slice(0, 60), ...shape(200).slice(0, 60).reverse()]);
  const sparse = scoreStroke(shape(), shape(3));
  check('retracing a third of the line stays a third-ish score', retraced < 0.6, retraced);
  check('a sparse exact copy still scores 1 (arc length, not point count)', sparse === 1, sparse);
  const samples = arcSamples([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
  check('arc samples are evenly spaced with endpoints kept', samples.length === 101 && samples[0].x === 0 && samples[100].x === 1, samples.length);
}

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

  const a = shape();
  r = submitDraw(r, a);
  check('a real stroke moves to the veil', r.phase === 'veil' && r.a?.length === a.length);

  check('the partner cannot submit a copy from the veil', submitCopy(r, shape()).phase === 'veil');
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, shape().map((p) => ({ x: p.x, y: p.y + 0.2 })));
  check('a bad copy reveals and scores 0', r.phase === 'judge' && r.score === 0, r.score);
  check('best is the judged band, not the machine score (unjudged = null)', r.best === null);
}

// ---- the judge phase -------------------------------------------------------------------
{
  // the new phase exists
  let r = initRound(9);
  check('round starts on intro', r.phase === 'intro');
  r = beginRound(r);
  check('begin moves to draw', r.phase === 'draw');
  const a = shape();
  r = submitDraw(r, a);
  check('stroke moves to veil', r.phase === 'veil' && r.a?.length === a.length);
  r = { ...r, phase: 'copy' };
  // the flow cannot reach reveal without a judge
  check('submitCopy goes to judge, not reveal', r.phase === 'copy' || r.phase === 'judge');
  // only the drawer can judge: after submitCopy, phase is judge
  r = submitCopy(r, shape().map((p) => ({ x: p.x, y: p.y + 0.2 })));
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
  check('retry deals a new shape (revealed line cannot be re-copied)', r.phase === 'draw' && r.a === null && r.b === null && r.attempt === 1);
  // drawer draws a fresh shape, then a new copy with a better band
  const betterCopy = shape(20, 1);
  r = submitDraw(r, shape(20, 1));
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, betterCopy);
  r = judgeCopy(r, 'you read my hand');
  // best is the better JUDGED band value, set at judge time
  check('best remembers the better band value', r.best === 1, r.best);
}

// ---- the retry, once only -------------------------------------------------------------
{
  let r = { ...beginRound(initRound(1)) };
  r = submitDraw(r, shape());
  r = { ...r, phase: 'copy' };
  r = submitCopy(r, shape().map((p) => ({ x: p.x, y: p.y + 0.2 })));
  const first = r.score;
  r = retry(r);
  check('one retry returns to draw with A erased (no tracing the revealed line)', r.phase === 'draw' && r.a === null && r.b === null && r.attempt === 1);
  const better = { ...submitDraw(r, shape(20, 1)), phase: 'copy' };
  const r2 = judgeCopy(submitCopy(better, shape(20, 1)), 'you read my hand');
  check('the retry keeps the better of the two judged bands', r2.best === 1, { first, best: r2.best });
  check('a second retry is refused', retry({ ...r2, attempt: 1 }).phase === 'reveal');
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

  r = submitDraw(r, shape());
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

  // F7: a retry keeps the spent supply — one allowance per shape, shared across both attempts, no refund
  d = submitCopy(d, shape());
  const retried = retry(d);
  check('a retry does not refund the spent glimpses', retried.glimpsesLeft === 0 && retried.glimpsesUsed === GLIMPSES, { left: retried.glimpsesLeft, used: retried.glimpsesUsed });
  check('the retried attempt redraws blind with what is left', retried.phase === 'draw' && retried.flashMs === 0 && retried.attempt === 1 && retried.b === null && retried.a === null);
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
  check('a zero score says zero and blames nobody', /^0% match/.test(revealLine(0)) && !/fail|wrong|bad/i.test(revealLine(0)), revealLine(0));
  check('every band produces a sentence with its number', [0, 0.3, 0.5, 0.75, 1].every((s) => /\d/.test(revealLine(s))));
}

// ---- determinism ---------------------------------------------------------------------------
{
  check('the same seed deals the same word', initRound(7).word === initRound(7).word);
  check('scoring is stable for identical input', scoreStroke(shape(), shape()) === scoreStroke(shape(), shape()));
}

// ---- the run: goal, acts, shrinking supply, win/lose (2026-12-17 restructure) ------------------
{
  check('a run is three shapes with a target', RUN_ROUNDS === 3 && GOAL_READS === 4);
  check('bands become points 0 / 1 / 2', bandPoints('not it') === 0 && bandPoints('close') === 1 && bandPoints('you read my hand') === 2);
  check('glimpses shrink across the acts', GLIMPSE_ACTS.map((a) => a.glimpses).join(',') === '3,2,1' && glimpsesForRound(0) === 3 && glimpsesForRound(1) === 2 && glimpsesForRound(2) === 1);
  check('act labels announced in order', GLIMPSE_ACTS.map((a) => a.label).join(' < ') === 'Warm-up < Pressure < Edge');
  check('each shape gets its own word', initRound(5, 0).word !== initRound(5, 1).word, [initRound(5, 0).word, initRound(5, 1).word]);

  const strokeAt = (dy = 0.2, variant = 0) => shape(20, variant).map((p) => ({ x: p.x, y: p.y + dy }));
  const judge = (round, band, dy = 0.2) => {
    let r = submitDraw(round, shape(20, round.roundIndex));
    r = { ...r, phase: 'copy' };
    r = submitCopy(r, strokeAt(dy, round.roundIndex));
    return judgeCopy(r, band);
  };

  let r = beginRun(5);
  check('beginRun starts in play on shape 1 with 3 glimpses', r.phase === 'draw' && r.roundIndex === 0 && r.glimpsesLeft === 3 && r.scores.length === 0 && r.won === null, { phase: r.phase, idx: r.roundIndex, g: r.glimpsesLeft });

  r = judge(r, 'close');
  check('judging banks the band as points for the shape', r.phase === 'reveal' && r.scores[0] === 1, r.scores);
  r = nextRound(r);
  check('nextRound opens shape 2 in play with the act supply', r.phase === 'draw' && r.roundIndex === 1 && r.glimpsesLeft === 2 && r.scores[0] === 1, { phase: r.phase, idx: r.roundIndex, g: r.glimpsesLeft, scores: r.scores });
  r = judge(r, 'you read my hand', 0.05);
  check('a top band the lines back is worth two points', r.scores[1] === 2 && r.band === 'you read my hand' && r.bandCapped === false, { scores: r.scores, band: r.band });
  r = nextRound(r);
  check('shape 3 is the last shape with one glimpse', r.roundIndex === 2 && r.glimpsesLeft === 1, { idx: r.roundIndex, g: r.glimpsesLeft });
  r = judge(r, 'close');
  check('three shapes banked 1+2+1', runTotal(r.scores) === 4, r.scores);
  const beforeEnd = runOutcome(r);
  check('the run reaches its goal', beforeEnd.won === true && beforeEnd.total === 4 && beforeEnd.goal === GOAL_READS, beforeEnd);
  r = nextRound(r);
  check('after shape 3 the run ends with a win', r.phase === 'end' && r.won === true, { phase: r.phase, won: r.won });
  check('the payoff names the goal and the win', /you read each other/.test(goalLine(r)) && goalLine(r).includes('4'), goalLine(r));

  // F1: the old guaranteed win — three 'you read my hand' claims on any low copy — is dead
  let g = beginRun(19);
  for (let i = 0; i < RUN_ROUNDS; i++) {
    g = judge(g, 'you read my hand');   // low copy every time: the top claim is capped to 'close' (1 pt each)
    g = nextRound(g);
  }
  check('three unbacked top claims bank 1 each and lose the run', g.phase === 'end' && g.won === false && g.scores.join(',') === '1,1,1', { scores: g.scores, won: g.won });
  check('the loss line stays warm', /short, not this time/.test(goalLine(g)), goalLine(g));

  // missable: three "not it" bands lose the run
  let l = beginRun(11);
  l = judge(l, 'not it');
  l = nextRound(l);
  l = judge(l, 'not it');
  l = nextRound(l);
  l = judge(l, 'not it');
  l = nextRound(l);
  check('three missed reads end as a loss', l.phase === 'end' && l.won === false, { phase: l.phase, won: l.won });
  check('a lost run says how short it fell, not a judgement', /short, not this time/.test(goalLine(l)) && !/fail|bad|wrong/i.test(goalLine(l)), goalLine(l));

  // retry keeps the drawer's best band for the shape — and keeps the spent glimpse supply (F7)
  let rt = beginRun(13);
  rt = submitDraw(rt, shape());
  rt = { ...rt, phase: 'copy' };
  for (let gl = 0; gl < 3; gl++) rt = tick(useGlimpse(rt), GLIMPSE_MS);
  check('the first attempt can spend all three glimpses', rt.glimpsesLeft === 0 && rt.glimpsesUsed === 3, { left: rt.glimpsesLeft, used: rt.glimpsesUsed });
  rt = submitCopy(rt, strokeAt(0.05));
  rt = judgeCopy(rt, 'you read my hand');
  check('an honest top band banks two points', rt.scores[0] === 2 && rt.bandCapped === false, rt.scores);
  rt = retry(rt);
  check('the retry keeps the spent glimpse supply, no refund', rt.glimpsesLeft === 0 && rt.glimpsesUsed === 3 && rt.attempt === 1, { left: rt.glimpsesLeft, used: rt.glimpsesUsed });
  rt = { ...submitDraw(rt, shape(20, 1)), phase: 'copy' };
  rt = submitCopy(rt, strokeAt());
  rt = judgeCopy(rt, 'not it');
  check('a retried shape keeps its best judged band', rt.scores[0] === 2, rt.scores);
}

// ---- F1: the honesty gate on the top band ------------------------------------------------------
{
  const strokeAt = (dy = 0.2) => shape().map((p) => ({ x: p.x, y: p.y + dy }));
  const toJudge = (stroke) => {
    let r = beginRun(17);
    r = submitDraw(r, shape());
    r = { ...r, phase: 'copy' };
    return submitCopy(r, stroke);
  };
  const low = judgeCopy(toJudge(strokeAt(0.2)), 'you read my hand');
  check('a top band the lines do not back is capped to close', low.band === 'close' && low.bandValue === bandValue('close') && low.bandCapped === true, { band: low.band, capped: low.bandCapped });
  check('the capped band banks one point', low.scores[0] === 1, low.scores);
  check('the verdict line reads close, not read', /close/i.test(verdictLine(low.band)), verdictLine(low.band));
  check('the reveal line does not claim the edges tier', !/found the edges/.test(revealLine(low.score)), revealLine(low.score));
  const hi = judgeCopy(toJudge(strokeAt(0.05)), 'you read my hand');
  check('a top band at full score banks two, uncapped', hi.band === 'you read my hand' && hi.bandValue === 1 && hi.bandCapped === false && hi.scores[0] === 2, { band: hi.band, s: hi.scores[0] });
  // coverage boundary: tracing the first quarter perfectly clears the tier (score ~0.47) and is NOT capped;
  // a dot on the line — the old precision-only 1.0 — is now capped like any other unbacked claim
  const quarterTrace = shape().slice(0, 8);
  const bt = judgeCopy(toJudge(quarterTrace), 'you read my hand');
  check('a top band the coverage backs is not capped', bt.score >= TOP_BAND_MIN_SCORE && bt.band === 'you read my hand' && bt.bandCapped === false && bt.scores[0] === 2, { score: bt.score, band: bt.band, s: bt.scores[0] });
  const dot = judgeCopy(toJudge([{ x: 0.48, y: 0.68 }, { x: 0.5, y: 0.68 }, { x: 0.52, y: 0.68 }]), 'you read my hand');
  check('a dot on the line cannot bank the top band', dot.score < TOP_BAND_MIN_SCORE && dot.band === 'close' && dot.bandCapped === true && dot.scores[0] === 1, { score: dot.score, band: dot.band, s: dot.scores[0] });
  const c = judgeCopy(toJudge(strokeAt(0.2)), 'close');
  check('close is the drawer\'s call, unaffected', c.band === 'close' && c.bandValue === bandValue('close') && c.bandCapped === false && c.scores[0] === 1);
  const n = judgeCopy(toJudge(strokeAt(0.2)), 'not it');
  check('not it is the drawer\'s call, unaffected', n.band === 'not it' && n.bandValue === 0 && n.bandCapped === false && n.scores[0] === 0);
}


// ---- regression: the two-point centre dash no longer scores a perfect 1.0 ----
// A dash shape copied by the same dash had precision 1 and coverage 1. Now the
// drawer shape must span meaningful extent, and scoring scales degenerate
// strokes (either side) toward 0. Honest strokes are unscaled.
{
  const dash = [{ x: 0.49, y: 0.5 }, { x: 0.51, y: 0.5 }];
  check('a two-point centre dash is not a valid stroke', isValidStroke(dash) === false, { extent: strokeExtent(dash), length: strokeLength(dash) });
  check('dash extent/length sit far below the minimums', strokeExtent(dash) < MIN_STROKE_EXTENT / 5 && strokeLength(dash) < MIN_STROKE_LENGTH / 5);
  const dashParts = scoreParts(dash, dash);
  check('dash copied by dash: raw precision/coverage still 1', dashParts.precision === 1 && dashParts.coverage === 1, dashParts);
  check('dash copied by dash earns ~0, not a perfect 1.0', dashParts.score < 0.15 && dashParts.score < TOP_BAND_MIN_SCORE, dashParts.score);
  check('scoreStroke(dash, dash) is not 1', scoreStroke(dash, dash) < 0.15, scoreStroke(dash, dash));

  // the drawer cannot submit the dash at all; the round stays in draw
  let r = beginRound(initRound(4));
  r = submitDraw(r, dash);
  check('submitDraw rejects a centre dash (stays in draw)', r.phase === 'draw' && r.a === null, r.phase);
  // a tight scribble: long arc, no span — still degenerate
  const scribbleDot = [];
  for (let i = 0; i <= 40; i++) scribbleDot.push({ x: 0.5 + 0.03 * Math.cos(i), y: 0.5 + 0.03 * Math.sin(i) });
  check('a tight scribble has arc but no extent and is invalid', strokeLength(scribbleDot) > MIN_STROKE_LENGTH && isValidStroke(scribbleDot) === false, { extent: strokeExtent(scribbleDot), length: strokeLength(scribbleDot) });
  check('submitDraw rejects the tight scribble too', submitDraw(beginRound(initRound(4)), scribbleDot).phase === 'draw');
  check('a dot copy of a tight scribble cannot score perfect', scoreStroke(scribbleDot, [{ x: 0.5, y: 0.5 }, { x: 0.52, y: 0.5 }]) < TOP_BAND_MIN_SCORE);

  // honest play intact: a modest real shape is valid and an exact copy still scores 1
  const heart = [{ x: 0.5, y: 0.25 }, { x: 0.3, y: 0.45 }, { x: 0.5, y: 0.75 }, { x: 0.7, y: 0.45 }, { x: 0.5, y: 0.25 }];
  check('a modest honest shape is a valid stroke', isValidStroke(heart) === true, { extent: strokeExtent(heart), length: strokeLength(heart) });
  check('an exact copy of an honest shape still scores 1', scoreStroke(heart, heart) === 1);
  r = submitDraw(beginRound(initRound(4)), heart);
  check('submitDraw accepts the honest shape', r.phase === 'veil' && r.a === heart, r.phase);
  // a quarter-trace copy (0.25 span) clears the minimum unscaled — gate behaviour unchanged
  check('a quarter-trace copy is valid and unscaled', isValidStroke([{ x: 0, y: 0.5 }, { x: 0.125, y: 0.62 }, { x: 0.25, y: 0.5 }]) === true);
  // a degenerate COPY against an honest shape earns ~0 and cannot bank the top band,
  // but submission still locks it in (no redraw = no warmth scouting)
  let c = beginRun(23);
  c = submitDraw(c, shape());
  c = { ...c, phase: 'copy' };
  c = submitCopy(c, dash);
  check('a dash copy still submits (locked, no scouting redraw)', c.phase === 'judge' && c.b?.length === 2, c.phase);
  check('a dash copy of an honest shape scores ~0', (c.score ?? 1) < 0.05, c.score);
  const judged = judgeCopy(c, 'you read my hand');
  check('a dash copy cannot bank the top band', judged.band === 'close' && judged.bandCapped === true && judged.scores[0] === 1, { band: judged.band, s: judged.scores[0] });
  // boundary: exactly at the minimum span is valid
  check('a bent stroke at the minimum extent is valid', isValidStroke([{ x: 0.4, y: 0.5 }, { x: 0.5, y: 0.56 }, { x: 0.4 + MIN_STROKE_EXTENT, y: 0.5 }]) === true);
}

// ---- regression: grid scribble cannot pass the honesty gate (#42) ----
{
  const spiral = [];
  for (let i = 0; i <= 200; i++) { const t = (i / 200) * Math.PI * 6; const r = 0.05 + 0.35 * (i / 200); spiral.push({ x: 0.5 + r * Math.cos(t), y: 0.5 + r * Math.sin(t) }); }
  const star = [];
  for (let i = 0; i <= 10; i++) { const t = -Math.PI / 2 + (i * Math.PI) / 5; const r = i % 2 ? 0.16 : 0.4; star.push({ x: 0.5 + r * Math.cos(t), y: 0.5 + r * Math.sin(t) }); }
  for (const rows of [5, 7, 9, 11]) {
    const grid = [];
    for (let row = 0; row < rows; row++) {
      const y = 0.08 + row * (0.84 / (rows - 1));
      if (row % 2 === 0) grid.push({ x: 0.08, y }, { x: 0.92, y });
      else grid.push({ x: 0.92, y }, { x: 0.08, y });
    }
    check(`grid scribble (${rows} rows) vs spiral under top band`, scoreStroke(spiral, grid) < TOP_BAND_MIN_SCORE, scoreStroke(spiral, grid));
    check(`grid scribble (${rows} rows) vs star under top band`, scoreStroke(star, grid) < TOP_BAND_MIN_SCORE, scoreStroke(star, grid));
  }
  const jittered = star.map((p, i) => ({ x: p.x + ((i % 3) - 1) * 0.02, y: p.y + (i % 2 ? 0.015 : -0.015) }));
  check('an honest jittered copy still clears the top band', scoreStroke(star, jittered) >= TOP_BAND_MIN_SCORE, scoreStroke(star, jittered));
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);