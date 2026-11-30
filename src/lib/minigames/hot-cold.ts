/**
 * Hot & Cold — one hides, the other searches, and the only feedback is how warm it is.
 *
 * Three rounds, alternating who hides. The hider taps a point on a blank field (private, behind a veil); the
 * seeker taps around the field and is told how close they are — in words AND in distance bands, never colour
 * alone. The score is how few taps it took to land inside the radius.
 *
 * Pure: no DOM, no storage, no clock.
 */

export type Point = { x: number; y: number };
export type Phase = 'intro' | 'hide' | 'veil' | 'seek' | 'reveal' | 'end';

/** How close a tap must land to count as found. 7% of the field. */
export const FOUND_RADIUS = 0.07;

/** Bands are named, so the signal never depends on colour: each has a word and a number. */
export const BANDS = [
  { max: FOUND_RADIUS, word: 'found', heat: 5 },
  { max: 0.14, word: 'hot', heat: 4 },
  { max: 0.24, word: 'warm', heat: 3 },
  { max: 0.36, word: 'cool', heat: 2 },
  { max: 0.55, word: 'cold', heat: 1 },
  { max: Infinity, word: 'freezing', heat: 0 },
] as const;

export type Band = (typeof BANDS)[number]['word'];

export interface Guess {
  point: Point;
  distance: number;
  band: Band;
}

export interface Round {
  hidden: Point | null;
  guesses: Guess[];
  /** taps it took to find it; null until found or the round is given up */
  foundIn: number | null;
}

export interface GameState {
  phase: Phase;
  roundIndex: number;
  rounds: Round[];
  /** whose turn to hide: 0 = player one, 1 = player two */
  hider: 0 | 1;
}

export const ROUNDS = 3;
/** A round gives up after this many taps, so nobody is stuck hunting forever. */
export const MAX_TAPS = 12;

export function initGame(): GameState {
  return { phase: 'intro', roundIndex: 0, rounds: [], hider: 0 };
}

export function beginGame(state: GameState): GameState {
  return { ...state, phase: 'hide', roundIndex: 0, rounds: [{ hidden: null, guesses: [], foundIn: null }], hider: 0 };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Place or REPLACE the hidden spot. Stays in the hide stage on purpose: a tap that immediately handed the
 * phone over meant the hider could not correct a mis-tap, and it left the confirm button dead.
 */
export function hide(state: GameState, point: Point): GameState {
  if (state.phase !== 'hide') return state;
  const p = { x: clamp01(point.x), y: clamp01(point.y) };
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = { ...rounds[state.roundIndex], hidden: p };
  return { ...state, rounds };
}

/** The hider is done: hand over. Refused until a spot exists. */
export function confirmHide(state: GameState): GameState {
  if (state.phase !== 'hide') return state;
  if (!state.rounds[state.roundIndex]?.hidden) return state;
  return { ...state, phase: 'veil' };
}

/** Hand the phone over: the hider's point must not be reachable from the next screen's props. */
export function passVeil(state: GameState): GameState {
  if (state.phase !== 'veil') return state;
  return { ...state, phase: 'seek' };
}

export function bandFor(distance: number): Band {
  for (const b of BANDS) if (distance <= b.max) return b.word;
  return 'freezing';
}

export function heatFor(distance: number): number {
  for (const b of BANDS) if (distance <= b.max) return b.heat;
  return 0;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * A seeker's tap. Records the guess and its band; marks the round found when the tap lands inside the radius,
 * or when the tap budget is spent (foundIn stays null, which the reveal reports honestly).
 */
export function seek(state: GameState, point: Point): GameState {
  if (state.phase !== 'seek') return state;
  const round = state.rounds[state.roundIndex];
  if (!round.hidden) return state;
  const p = { x: clamp01(point.x), y: clamp01(point.y) };
  const d = distance(round.hidden, p);
  const guess: Guess = { point: p, distance: d, band: bandFor(d) };
  const guesses = [...round.guesses, guess];
  const found = d <= FOUND_RADIUS;
  const spent = guesses.length >= MAX_TAPS;
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = {
    ...round,
    guesses,
    foundIn: found ? guesses.length : spent ? null : round.foundIn,
  };
  const phase: Phase = found || spent ? 'reveal' : 'seek';
  return { ...state, phase, rounds };
}

export function nextRound(state: GameState): GameState {
  if (state.phase !== 'reveal') return state;
  const next = state.roundIndex + 1;
  if (next >= ROUNDS) return { ...state, phase: 'end' };
  return {
    ...state,
    phase: 'hide',
    roundIndex: next,
    hider: state.hider === 0 ? 1 : 0,
    rounds: [...state.rounds, { hidden: null, guesses: [], foundIn: null }],
  };
}

/** Total taps across round(s) that were found; rounds not found cost the tap budget. */
export function score(state: GameState): { taps: number; found: number; played: number } {
  let taps = 0;
  let found = 0;
  let played = 0;
  for (const r of state.rounds) {
    if (!r.guesses.length && r.hidden === null) continue;
    played++;
    if (r.foundIn !== null) {
      found++;
      taps += r.foundIn;
    } else {
      taps += MAX_TAPS;
    }
  }
  return { taps, found, played };
}

/** Counts and a question, never a verdict. */
export function closingLine(state: GameState): string {
  const { taps, found, played } = score(state);
  if (!played) return 'No rounds were played.';
  if (found === played) return `Found every time, in ${taps} taps across ${played} round${played === 1 ? '' : 's'}.`;
  if (found === 0) return `Never found it in ${taps} taps. The hider knows something you do not.`;
  return `Found ${found} of ${played}, in ${taps} taps. Which one surprised you?`;
}
