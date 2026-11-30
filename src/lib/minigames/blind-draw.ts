/**
 * Blind Draw — the arithmetic, not the screen.
 *
 * Two people, one phone, one shape. A draws it privately; B has to reproduce it seeing only warmth —
 * proximity rendered as intensity, never as the stroke itself. The score is how much of B's line landed
 * near A's, framed as reading each other's hand rather than as a grade.
 *
 * Coordinates are normalised 0..1 so the drawing survives any viewport. Pure: no DOM, no storage, no clock.
 */

export type Point = { x: number; y: number };
export type Stroke = Point[];

export type Phase = 'intro' | 'draw' | 'veil' | 'copy' | 'reveal' | 'judge';

export interface Round {
  phase: Phase;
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
  /**
   * GLIMPSES: the spendable resource. Three per round, each revealing A's stroke for a moment. They turn an
   * impossible copy into a decision — spend them and the copy is easier but says less; save them and the score
   * is honest. Fix 3 from docs/games-critique.md: without a cost, being wrong was free and this was a novelty.
   */
  glimpsesLeft: number;
  /** ms of reveal left in the current glimpse; 0 when none is running */
  flashMs: number;
  /** how many glimpses this round actually used, for the reveal to report */
  glimpsesUsed: number;
}

/** How many glimpses a round allows, and how long each lasts. */
export const GLIMPSES = 3;
export const GLIMPSE_MS = 400;

/** How far from A's line a point may sit and still count. 6% of the canvas. */
export const HIT_RADIUS = 0.06;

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

export function initRound(seed = 0): Round {
  return {
    phase: 'intro',
    word: WORDS[Math.abs(Math.floor(seed)) % WORDS.length],
    a: null,
    b: null,
    attempt: 0,
    best: null,
    score: null,
    band: null,
    bandValue: null,
  glimpsesLeft: GLIMPSES,
  flashMs: 0,
  glimpsesUsed: 0,
  };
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

export function submitDraw(round: Round, stroke: Stroke): Round {
  if (round.phase !== 'draw' || stroke.length < 2) return round;
  return { ...round, phase: 'veil', a: stroke };
}

export function submitCopy(round: Round, stroke: Stroke): Round {
  if (round.phase !== 'copy' || !round.a || stroke.length < 2) return round;
  const score = scoreStroke(round.a, stroke);
  return {
    ...round,
    phase: 'judge',
    b: stroke,
    score,
    band: null,
    bandValue: null,
    best: Math.max(round.best ?? 0, score),
  };
}

  /**
   * The drawer's verdict is the RESULT. An outside critic's sharpest line about this game was "a shared activity
   * with an automatic grader" — the machine was scoring a thing two people were doing together, so the moment the
   * percentage appeared the couple stopped looking at each other. The bands are ordered, the drawer's word wins,
   * and `best` now means "the best band you were given", not "the best fraction you hit".
   */
  export function judgeCopy(round: Round, band: string): Round {
    if (round.phase !== 'judge') return round;
    const value = bandValue(band);
    return {
      ...round,
      phase: 'reveal',
      band,
      bandValue: value,
      best: Math.max(round.best ?? 0, value),
    };
  }

  /** The one retry: back to copy with A's stroke kept, B's erased. */
  export function retry(round: Round): Round {
    if (round.phase !== 'judge' && round.phase !== 'reveal' || round.attempt >= 1) return round;
  // a retry is a fresh attempt, so the glimpses come back: the point of a retry is "try again properly"
  return { ...round, phase: 'copy', b: null, score: null, attempt: 1, glimpsesLeft: GLIMPSES, glimpsesUsed: 0, flashMs: 0 };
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

/** Fraction of B's points within HIT_RADIUS of A's line. 0..1. */
export function scoreStroke(a: Stroke, b: Stroke): number {
  if (!a.length || !b.length) return 0;
  let hits = 0;
  for (const p of b) if (distanceToStroke(p, a) <= HIT_RADIUS) hits++;
  return hits / b.length;
}

/**
 * The warmth field: 1 when B's finger is on A's line, 0 beyond twice the hit radius. Monotonic by
 * construction — closer is always warmer — which is what makes it teachable rather than random.
 */
export function warmthAt(a: Stroke, p: Point): number {
  if (!a.length) return 0;
  const d = distanceToStroke(p, a);
  const span = HIT_RADIUS * 2;
  return Math.max(0, Math.min(1, 1 - d / span));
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

/** The line the reveal shows. Counts, never a grade. */
export function revealLine(score: number): string {
  const pct = Math.round(score * 100);
  if (pct >= 90) return `${pct}% of your line landed on theirs. You read that hand.`;
  if (pct >= 70) return `${pct}% landed. Close enough that the shape survived.`;
  if (pct >= 40) return `${pct}% landed. You found the edges, not the middle.`;
  if (pct > 0) return `${pct}% landed. You were drawing two different things.`;
  return `${pct}% landed. Nothing of yours touched theirs.`;
}
