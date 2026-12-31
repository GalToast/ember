/**
 * Blind Draw — the arithmetic, not the screen.
 *
 * Two people, one phone, one shape. A draws it privately; B has to reproduce it seeing only warmth —
 * proximity rendered as intensity, never as the stroke itself. The score weighs how much of B's line
 * landed near A's against how much of A's line B found at all (see scoreParts), framed as reading each
 * other's hand rather than as a grade. One stroke each, and lifting locks it — warmth cannot be scouted
 * with throwaway probe strokes, because the probe would be the copy.
 *
 * Coordinates are normalised 0..1 so the drawing survives any viewport. Pure: no DOM, no storage, no clock.
 */

export type Point = { x: number; y: number };
export type Stroke = Point[];

export type Phase = 'intro' | 'draw' | 'veil' | 'copy' | 'reveal' | 'judge' | 'end';

export interface Round {
  phase: Phase;
  /** the run's seed; each shape derives its word from this + roundIndex */
  seed: number;
  /** this shape's index inside the run (0..RUN_ROUNDS-1) */
  roundIndex: number;
  /** band points banked for the shapes judged so far (index = roundIndex) */
  scores: number[];
  /** set when the run ends: reached GOAL_READS or not */
  won: boolean | null;
  word: string;
  /** player A's stroke — never rendered while B is copying */
  a: Stroke | null;
  b: Stroke | null;
  /** 0 or 1: the game allows one retry, best of two */
  attempt: 0 | 1;
  /** best score so far, 0..1 */
  best: number | null;
  /** the score of this attempt, once revealed; 0..1 computed by scoreStroke */
  score: number | null;
  /** the drawer's band choice: 'not it', 'close', 'you read my hand' */
  band: string | null;
  /** the ordered value of the band, 0..1 */
  bandValue: number | null;
  /** true when the drawer's 'you read my hand' was capped to 'close' by the honesty gate */
  bandCapped: boolean;
  /** best band value the drawer has given this shape across its attempts (drawer-authoritative) */
  judgedBest: number;
  /**
   * GLIMPSES: the spendable resource. Three per round, each revealing A's stroke for a moment. They turn an
   * impossible copy into a decision — spend them and the copy is easier but says less; save them and the score
   * is honest. Fix 3 from docs/games-critique.md: without a cost, being wrong was free and this was a novelty.
   */
  glimpsesLeft: number;
  /** every shape A has submitted this run — a retry/next shape may not repeat one (fix300 #24) */
  priorShapes: Stroke[];
  /** ms of reveal left in the current glimpse; 0 when none is running */
  flashMs: number;
  /** how many glimpses this round actually used, for the reveal to report */
  glimpsesUsed: number;
}

/** How many glimpses a round allows, and how long each lasts. */
export const GLIMPSES = 3;
export const GLIMPSE_MS = 400;

/**
 * THE RUN (games-structure template): three shapes (acts) with a shrinking glimpse supply and a target the
 * pair can miss. The supply runs 3 → 2 → 1 across the three shapes, and it is one allowance per shape, shared
 * between that shape's two attempts — a retry keeps whatever is left (never a refund), so spending all of a
 * shape's glimpses leaves the next attempt a blind copy.
 */
export const RUN_ROUNDS = 3;
export const GLIMPSE_ACTS = [
  { n: 1, label: 'Warm-up', glimpses: 3 },
  { n: 2, label: 'Pressure', glimpses: 2 },
  { n: 3, label: 'Edge', glimpses: 1 },
] as const;
export function actForRound(roundIndex: number) {
  return GLIMPSE_ACTS[Math.max(0, Math.min(RUN_ROUNDS - 1, Math.floor(roundIndex)))] ?? GLIMPSE_ACTS[0];
}
export function glimpsesForRound(roundIndex: number): number {
  return actForRound(roundIndex).glimpses;
}

/** The drawer's band in points: not it 0, close 1, you read my hand 2. */
export function bandPoints(band: string | null): number {
  return Math.round(bandValue(band ?? '') * 2);
}

/** Combined band points needed to win the run. Max 6; one 'you read my hand' + two 'close' = 4. */
export const GOAL_READS = 4;

/** How far from A's line a point may sit and still count. 6% of the canvas. */
export const HIT_RADIUS = 0.06;

/**
 * MINIMUM MEANINGFUL STROKE. Two points used to be a whole "shape": a
 * two-point dash at the centre, copied by the same dash, scored a perfect
 * 1.0 — precision and coverage both trivially full, honesty gate waved
 * through. A valid stroke must span real canvas: bounding-box diagonal at
 * least MIN_STROKE_EXTENT (a tight scribble with long arc but no span is
 * still a dot the hit radius swallows whole) AND arc length at least
 * MIN_STROKE_LENGTH (span alone can be faked by the bounding box of a
 * near-empty stroke; the line itself must also travel). 0.2 is a fifth of the
 * canvas — small for a heart/star/house, far beyond a dash, and a quarter
 * trace (0.25) still clears it unscaled.
 */
export const MIN_STROKE_EXTENT = 0.2;
export const MIN_STROKE_LENGTH = 0.2;

/**
 * A shape must also BEND (fix300 #24). Extent+length alone let an agreed
 * straight line at minimum extent score a perfect 1.0 three rounds running
 * — 6/6 band points for a line both players pre-agreed. The farthest point
 * from the endpoint chord must clear MIN_STROKE_DEVIATION: a heart, star,
 * house, wave, arrow or initial all bend well past it; a straight or
 * near-straight line (deviation ~0) is not a shape. Closed shapes have a
 * short chord and large deviation, so they pass easily.
 */
export const MIN_STROKE_DEVIATION = 0.045;

/** Farthest distance from any point of the stroke to its endpoint chord. */
export function strokeDeviation(stroke: Stroke): number {
  if (stroke.length < 3) return 0;
  const a = stroke[0];
  const b = stroke[stroke.length - 1];
  let best = 0;
  for (const p of stroke) best = Math.max(best, pointToSegment(p, a, b));
  return best;
}

/** Bounding-box diagonal of a stroke, 0..~1.41 in normalised canvas units. */
export function strokeExtent(stroke: Stroke): number {
  if (!stroke.length) return 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of stroke) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return Math.hypot(maxX - minX, maxY - minY);
}

/** Total arc length of a stroke in normalised canvas units. */
export function strokeLength(stroke: Stroke): number {
  let total = 0;
  for (let i = 1; i < stroke.length; i++) {
    total += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
  }
  return total;
}

/** A stroke big enough — and bent enough — to be a shape. */
export function isValidStroke(stroke: Stroke): boolean {
  return (
    stroke.length >= 3 &&
    strokeExtent(stroke) >= MIN_STROKE_EXTENT &&
    strokeLength(stroke) >= MIN_STROKE_LENGTH &&
    strokeDeviation(stroke) >= MIN_STROKE_DEVIATION
  );
}

/**
 * How much of a score a stroke is allowed to earn: 1 once it spans the
 * minimum, shrinking toward 0 as it degenerates to a dash/dot. Applied to
 * BOTH strokes in scoreParts so neither a degenerate shape nor a degenerate
 * copy can manufacture a perfect score; honest strokes are unscaled.
 */
function meaningfulScale(stroke: Stroke, includeDeviation = true): number {
  return Math.min(
    1,
    strokeExtent(stroke) / MIN_STROKE_EXTENT,
    strokeLength(stroke) / MIN_STROKE_LENGTH,
    ...(includeDeviation ? [strokeDeviation(stroke) / MIN_STROKE_DEVIATION] : []),
  );
}

/**
 * THE HONESTY GATE on the top band. The drawer judges the band, but a 'you read my hand' claim only banks
 * when the lines back it: the machine's score must reach this tier — the same 40% cut revealLine uses for
 * "you found the edges". Below it, the top claim is capped to 'close'; 'close' and 'not it' remain the
 * drawer's call entirely. One number, shared by the cap and the reveal line so they can never drift.
 */
export const TOP_BAND_MIN_SCORE = 0.4;

/** The shape words. Plain, drawable in one stroke, no artistic skill needed. */
export const WORDS = [
  'a heart',
  'a spiral',
  'a star',
  'a house',
  'the letter of your first initial',
  'a wave',
  'a flower',
  'a lightning bolt',
  'a cloud',
  'an arrow',
  'a key',
  'a crescent moon',
];

export function initRound(seed = 0, roundIndex = 0): Round {
  const index = Math.max(0, Math.min(RUN_ROUNDS - 1, Math.floor(roundIndex)));
  return {
    phase: 'intro',
    seed: Math.floor(seed),
    roundIndex: index,
    scores: [],
    won: null,
    word: WORDS[(Math.abs(Math.floor(seed)) + index * 5) % WORDS.length],
    a: null,
    b: null,
    attempt: 0,
    best: null,
    score: null,
    band: null,
    bandValue: null,
    bandCapped: false,
    judgedBest: 0,
    priorShapes: [],
    glimpsesLeft: glimpsesForRound(index),
    flashMs: 0,
    glimpsesUsed: 0,
  };
}

/** Start (or restart) a run IN PLAY: shape 1 of RUN_ROUNDS, draw phase, fresh supply. */
export function beginRun(seed = 0): Round {
  return beginRound(initRound(seed, 0));
}

export function bandValue(band: string): number {
  switch (band) {
    case 'not it': return 0;
    case 'close': return 0.5;
    case 'you read my hand': return 1;
    default: return 0;
  }
}

export function beginRound(round: Round): Round {
  return { ...round, phase: 'draw', a: null, b: null, score: null };
}

export function addPoint(stroke: Stroke, point: Point): Stroke {
  const x = Math.max(0, Math.min(1, point.x));
  const y = Math.max(0, Math.min(1, point.y));
  // Drop points that are a hair from the last one: they add weight without adding shape.
  const last = stroke[stroke.length - 1];
  if (last && Math.hypot(last.x - x, last.y - y) < 0.002) return stroke;
  return [...stroke, { x, y }];
}

/** Hand A's stroke over and move to the veil. Fewer than two points is not a stroke. */
/**
 * Spend a glimpse: reveal A's stroke for GLIMPSE_MS. Only during the copy, only while any are left, and never
 * two at once — a glimpse that could be re-rolled would be free information.
 */
export function useGlimpse(round: Round): Round {
  if (round.phase !== 'copy' || round.glimpsesLeft <= 0 || round.flashMs > 0) return round;
  return {
    ...round,
    glimpsesLeft: round.glimpsesLeft - 1,
    glimpsesUsed: round.glimpsesUsed + 1,
    flashMs: GLIMPSE_MS,
  };
}

/** Advance the glimpse clock; the component feeds this the way Cascade feeds its event window. */
export function tick(round: Round, dtMs: number): Round {
  if (round.flashMs <= 0) return round;
  return { ...round, flashMs: Math.max(0, round.flashMs - dtMs) };
}

/** Is A's stroke visible right now? Only inside a spent glimpse, and only during the copy. */
export function glimpsing(round: Round): boolean {
  return round.phase === 'copy' && round.flashMs > 0;
}

/**
 * Is this shape a repeat of one A already submitted this run? Judge/reveal
 * show A's exact line, so a retry (or next round) that redraws the same
 * shape is tracing from memory — the copyist has seen it. Similarity is the
 * game's own score: over REPEAT_SHAPE_MAX_SCORE against any prior shape is
 * the same shape wearing a wobble.
 */
export const REPEAT_SHAPE_MAX_SCORE = 0.75;
export function isRepeatShape(round: Round, stroke: Stroke): boolean {
  return (round.priorShapes ?? []).some((prior) => scoreStroke(prior, stroke) > REPEAT_SHAPE_MAX_SCORE);
}

export function submitDraw(round: Round, stroke: Stroke): Round {
  // The shape must span meaningful extent and bend (isValidStroke): a centre
  // dash or an agreed straight line is not a shape, and copying either was
  // a free perfect score. It also may not repeat a shape already shown this
  // run (isRepeatShape). The drawer sees their own line, so rejecting here
  // costs nothing — they just draw a different shape.
  if (round.phase !== 'draw' || !isValidStroke(stroke) || isRepeatShape(round, stroke)) return round;
  return { ...round, phase: 'veil', a: stroke, priorShapes: [...(round.priorShapes ?? []), stroke] };
}

export function submitCopy(round: Round, stroke: Stroke): Round {
  // A copy is NOT extent-gated at submission: lifting already locked it, and
  // letting a too-small copy be redrawn would reopen warmth scouting with
  // throwaway probe dashes. Instead scoreParts scales a degenerate copy's
  // score toward 0 — the probe is still the copy, it just earns nothing.
  if (round.phase !== 'copy' || !round.a || stroke.length < 2) return round;
  const score = scoreStroke(round.a, stroke);
  return {
    ...round,
    phase: 'judge',
    b: stroke,
    score,
    band: null,
    bandValue: null,
    bandCapped: false,
    // `best` is NOT updated here: it is the best JUDGED band (judgeCopy),
    // and mixing the machine score in meant a perfect-scoring copy the
    // drawer judged 'not it' still showed "best of two: 100%".
  };
}

  /**
   * The drawer's verdict is the RESULT. An outside critic's sharpest line about this game was "a shared activity
   * with an automatic grader" — the machine was scoring a thing two people were doing together, so the moment the
   * percentage appeared the couple stopped looking at each other. The bands are ordered, the drawer's word wins,
   * and `best` now means "the best band you were given", not "the best fraction you hit".
   *
   * One honesty gate keeps the verdict costed: the drawer judges the band, EXCEPT the top claim needs visible
   * truth behind it — if the machine scored this copy below TOP_BAND_MIN_SCORE, 'you read my hand' is capped to
   * 'close'. Without it the drawer could bank 2+2+2 on any copy and the run was a guaranteed win.
   */
export function judgeCopy(round: Round, band: string): Round {
  if (round.phase !== 'judge') return round;
  const capped = band === 'you read my hand' && (round.score ?? 0) < TOP_BAND_MIN_SCORE;
  const awarded = capped ? 'close' : band;
  const value = bandValue(awarded);
  const judgedBest = Math.max(round.judgedBest ?? 0, value);
  // the drawer's word banks this shape's points (the capped band when the gate fired); a retried shape keeps its best judged band
  const scores = round.scores.slice(0, round.roundIndex);
  scores[round.roundIndex] = Math.round(judgedBest * 2);
  return {
    ...round,
    phase: 'reveal',
    band: awarded,
    bandValue: value,
    bandCapped: capped,
    judgedBest,
    scores,
    best: Math.max(round.best ?? 0, value),
  };
}

  /**
   * The one retry: a NEW shape, drawn fresh. Judge/reveal both show A's exact line, so
   * re-copying the same stroke was tracing from memory — the top band was bankable by
   * anyone who looked. The drawer draws again (B has never seen the new line); the
   * glimpse supply is NOT refunded and the best judged band so far is kept, so the
   * retry is a second honest attempt, not a free pass.
   */
export function retry(round: Round): Round {
  if ((round.phase !== 'judge' && round.phase !== 'reveal') || round.attempt >= 1) return round;
  // keep glimpsesLeft/glimpsesUsed/judgedBest: the retry keeps its spent supply and its best judged band
  return {
    ...round,
    phase: 'draw',
    a: null,
    b: null,
    score: null,
    band: null,
    bandValue: null,
    bandCapped: false,
    attempt: 1,
    flashMs: 0,
  };
}

/** Distance from a point to a segment, the primitive everything here is built on. */
export function pointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Minimum distance from a point to a whole stroke. Single-point strokes are handled. */
export function distanceToStroke(p: Point, stroke: Stroke): number {
  if (stroke.length === 0) return Infinity;
  if (stroke.length === 1) return Math.hypot(p.x - stroke[0].x, p.y - stroke[0].y);
  let best = Infinity;
  for (let i = 0; i < stroke.length - 1; i++) {
    best = Math.min(best, pointToSegment(p, stroke[i], stroke[i + 1]));
  }
  return best;
}

/**
 * COVERAGE SCORING (redesign 2026-12-30). The old score was precision only — the fraction of B's points
 * near A's line — so a three-point dot sitting on the line scored 1.0 and the honesty gate waved it
 * through. A copy now has to do both halves of the job:
 *
 *   precision — how much of B's line landed near A's (wandering costs)
 *   coverage  — how much of A's line B actually found (a dot finds almost none of it)
 *
 * Both are measured over arc-length samples, not raw points, so drawing slowly (dense points) or fast
 * (sparse points) cannot weight the score, and retracing one spot cannot inflate coverage. The score is
 * their harmonic mean (F1): either half near zero drags the whole thing down, an exact copy is still 1,
 * and tracing half the shape perfectly lands near two-thirds, not a free pass.
 */
export const SCORE_SAMPLE_STEP = 0.01;

/** Points spaced SCORE_SAMPLE_STEP apart along the stroke's arc length, endpoints kept. */
export function arcSamples(stroke: Stroke, step = SCORE_SAMPLE_STEP): Stroke {
  if (stroke.length <= 1) return stroke.slice();
  const out: Stroke = [stroke[0]];
  let carry = 0;
  for (let i = 1; i < stroke.length; i++) {
    const from = stroke[i - 1];
    const to = stroke[i];
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    let walked = step - carry;
    while (walked <= len) {
      const t = len === 0 ? 0 : walked / len;
      out.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      walked += step;
    }
    carry = len - (walked - step);
  }
  const last = stroke[stroke.length - 1];
  const tail = out[out.length - 1];
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 1e-9) out.push(last);
  return out;
}

export interface ScoreParts {
  /** fraction of B's arc length within HIT_RADIUS of A's line */
  precision: number;
  /** fraction of A's arc length within HIT_RADIUS of B's line */
  coverage: number;
  /** harmonic mean of the two — the score the honesty gate reads */
  score: number;
}

/**
 * Scoring work is BOUNDED (overflow: a 500-point zigzag froze scoring for
 * ~9s, 1000 points ~45s — arc samples grew with arc length and each was
 * measured against every raw segment, O(length^2)). Both the samples and
 * the target polyline are capped: the sampling step grows once a stroke
 * is longer than SCORE_MAX_SAMPLES steps, and the target is measured as
 * its own capped arc-sample polyline instead of the raw points. Honest
 * strokes (arc length under ~4 canvas widths) sample at the original
 * 0.01 step and score exactly as before; a canvas-filling scribble is
 * measured coarsely, which is all its excess-line penalty needs.
 */
export const SCORE_MAX_SAMPLES = 400;
function boundedSamples(stroke: Stroke): Stroke {
  const len = strokeLength(stroke);
  const step = Math.max(SCORE_SAMPLE_STEP, len / SCORE_MAX_SAMPLES);
  return arcSamples(stroke, step);
}

export function scoreParts(a: Stroke, b: Stroke): ScoreParts {
  if (!a.length || !b.length) return { precision: 0, coverage: 0, score: 0 };
  const aSamples = boundedSamples(a);
  const bSamples = boundedSamples(b);
  const near = (samples: Stroke, target: Stroke) =>
    samples.filter((p) => distanceToStroke(p, target) <= HIT_RADIUS).length / samples.length;
  // measured against the capped sample polylines, not the raw strokes:
  // 400x400 segment checks worst case, whatever was drawn or imported
  const precision = near(bSamples, aSamples);
  const coverage = near(aSamples, bSamples);
  const f1 = precision + coverage === 0 ? 0 : (2 * precision * coverage) / (precision + coverage);
  // EXCESS-LINE penalty: a serpentine grid scribbled over the whole canvas
  // covers any shape (coverage 1) with enough of its line near the shape to
  // clear the honesty gate (0.65 vs a spiral, 0.42 vs a star) without reading
  // anything. What gives it away is how much MORE line it draws than the
  // shape has. A copy longer than the original is scaled by the squared
  // length ratio — twice the line, a quarter of the score — while honest
  // copies (same length, or shorter/partial) are unscaled. Simulated: grid
  // vs spiral 0.74 -> 0.19, vs star 0.52 -> 0.06; a jittered honest copy
  // (1.3x the line) still scores ~0.6, an exact copy still 1.
  const lenA = strokeLength(a);
  const lenB = strokeLength(b);
  const excessScale = lenB > lenA && lenB > 0 ? (lenA / lenB) ** 2 : 1;
  // Degenerate-stroke scaling: precision/coverage stay raw (they describe
  // where the lines sat), but the SCORE either stroke can earn shrinks with
  // the smaller stroke's span — a dash copied by a dash is 1.0 raw and ~0
  // earned. Strokes at/above the minimum span are unscaled, so honest play
  // (including a quarter trace) scores exactly as before.
  // Deviation prices the SHAPE (a), not the copy: a partial trace of a bent
  // shape is nearly straight itself and must keep its coverage score.
  const score = f1 * excessScale * Math.min(meaningfulScale(a), meaningfulScale(b, false));
  return { precision, coverage, score };
}

/** Coverage-and-precision score of B's copy against A's line. 0..1. */
export function scoreStroke(a: Stroke, b: Stroke): number {
  return scoreParts(a, b).score;
}

/**
 * The warmth field: 1 when B's finger is on A's line, 0 beyond twice the hit radius. Monotonic by
 * construction — closer is always warmer — which is what makes it teachable rather than random.
 */
export function warmthAt(a: Stroke, p: Point): number {
  if (!a.length) return 0;
  // bounded like scoring: warmth runs per pointermove, so a very long
  // stroke is strided down to ~SCORE_MAX_SAMPLES points before measuring
  const stride = Math.max(1, Math.ceil(a.length / SCORE_MAX_SAMPLES));
  const measured = stride === 1 ? a : a.filter((_, i) => i % stride === 0 || i === a.length - 1);
  const d = distanceToStroke(p, measured);
  const span = HIT_RADIUS * 2;
  return Math.max(0, Math.min(1, 1 - d / span));
}

/** Total band points banked across the run's judged shapes. */
export function runTotal(scores: number[]): number {
  return scores.reduce((sum, points) => sum + (Number.isFinite(points) ? points : 0), 0);
}

export interface RunOutcome {
  won: boolean;
  total: number;
  goal: number;
  remaining: number;
  /** the shape that banked the most points (null when nothing scored) */
  decidedBy: number | null;
}

/** Where the run stands against its target. */
export function runOutcome(round: Round): RunOutcome {
  const total = runTotal(round.scores);
  let decidedBy: number | null = null;
  let best = 0;
  round.scores.forEach((points, i) => {
    if (points > best) {
      best = points;
      decidedBy = i;
    }
  });
  return { won: total >= GOAL_READS, total, goal: GOAL_READS, remaining: Math.max(0, GOAL_READS - total), decidedBy };
}

/**
 * Move the run on after a judged shape: the next shape in play (draw phase, its act's glimpse supply), or
 * the end state with the verdict when the last shape of the run has been judged.
 */
export function nextRound(round: Round): Round {
  if (round.phase !== 'reveal') return round;
  const nextIndex = round.roundIndex + 1;
  if (nextIndex >= RUN_ROUNDS) {
    return { ...round, phase: 'end', won: runOutcome(round).won };
  }
  const next = beginRound(initRound(round.seed, nextIndex));
  return { ...next, scores: round.scores.slice(), won: round.won, priorShapes: (round.priorShapes ?? []).slice() };
}

/** The payoff, named: what you banked together and whether it reached the target. */
export function goalLine(round: Round): string {
  const outcome = runOutcome(round);
  if (outcome.won) return `You banked ${outcome.total} of ${outcome.goal} reads — you read each other.`;
  return `You banked ${outcome.total} of ${outcome.goal} reads — ${outcome.remaining} short, not this time.`;
}

/** The verdict as a sentence, from the drawer's band. No percentage in the headline. */
export function verdictLine(band: string | null): string {
  switch (band) {
    case 'you read my hand': return 'They read your hand.';
    case 'close': return 'Close. The line went where you meant, mostly.';
    case 'not it': return 'Not it. You drew one thing and they drew another.';
    default: return 'The drawer has not said yet.';
  }
}

/** Evenly resampled copy of a stroke, for rendering long paths cheaply. Endpoints are preserved. */
export function resample(stroke: Stroke, maxPoints = 64): Stroke {
  if (stroke.length <= maxPoints) return stroke.slice();
  const out: Stroke = [stroke[0]];
  const step = (stroke.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) out.push(stroke[Math.round(i * step)]);
  out.push(stroke[stroke.length - 1]);
  return out;
}

/** SVG points attribute for a stroke in a 0..100 box. */
export function toSvgPoints(stroke: Stroke): string {
  return resample(stroke)
    .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
    .join(' ');
}

/** The line the reveal shows. Counts, never a grade. The % is the coverage score: found, without wandering. */
export function revealLine(score: number): string {
  const pct = Math.round(score * 100);
  if (pct >= 90) return `${pct}% match. You found their whole line. You read that hand.`;
  if (pct >= 70) return `${pct}% match. Close enough that the shape survived.`;
  if (score >= TOP_BAND_MIN_SCORE) return `${pct}% match. You found the edges, not the middle.`;
  if (pct > 0) return `${pct}% match. You were drawing two different things.`;
  return `${pct}% match. Nothing of yours touched theirs.`;
}
