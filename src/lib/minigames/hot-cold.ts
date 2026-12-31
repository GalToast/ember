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

/**
 * THE HIDER'S DECISION (the fix for "the hider is furniture").
 *
 * The field is read in STEP-sized units, and the classic found radius is TWO steps — so `close` is exactly the
 * radius this game always had, and the other two rungs are multiples of it. Before each hide the hider picks a
 * rung: how big a spot the seeker has to hit. The rung is a bet against the pair's SHARED TAP POCKET (TAP_POOL,
 * 24 taps for the whole run), not a free lunch for either side:
 * - a TIGHT rung (`close`, radius 0.07) is the smallest spot — the hardest for the seeker to land in — and it
 *   pays the hider the most: `close` = 4, `wide` = 3.5, `far` = 3. A loose rung is easy to find and pays less.
 * - the cost lands on the PAIR, not the hider: when the hider picks a tight rung and the seeker hunts long, the
 *   taps burn the shared pocket and the pair can miss the find-all-three goal.
 *
 * Both sides wager the same stake: survive it and the hider banks it, get found and the seeker does.
 *
 * PRICING (2026-12-30): the stake used to be the exact inverse of the radius
 * (6/4/3), which prices a RANDOM search (area ~ radius^2). But the band
 * feedback triangulates: a posterior-centroid seeker sim (2,000 hides/rung)
 * finds 100% on every rung in 4.65 / 4.05 / 3.70 mean taps — the tight rung
 * costs ~26% more taps, not double. Paying double for it made `close` a
 * seeker windfall. Stakes now track the measured tap cost (4 / 3.5 / 3,
 * close:far = 1.33 against a 1.26 tap ratio), so no rung is the free pick.
 */
export const STEP = FOUND_RADIUS / 2;

export const DIFFICULTIES = [
  { id: 'close', steps: 2, reward: 4 },
  { id: 'wide', steps: 3, reward: 3.5 },
  { id: 'far', steps: 4, reward: 3 },
] as const;

export type Difficulty = (typeof DIFFICULTIES)[number]['id'];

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
  /** the hider's rung for this round; null until they pick one. Locked once the spot exists. */
  difficulty: Difficulty | null;
}

/** What a finished round paid, and to whom. The stake is the same number of points either way. */
export interface RoundPayout {
  status: 'survived' | 'found';
  reward: number;
  to: 'hider' | 'seeker';
}

export interface GameState {
  phase: Phase;
  roundIndex: number;
  rounds: Round[];
  /** whose turn to hide: 0 = player one, 1 = player two */
  hider: 0 | 1;
  /** taps left in the run's shared pocket */
  tapsLeft: number;
  /** how the last guess changed things — the feedback that teaches */
  lastDelta: Delta | null;
  /** did the pair find every spot before the pocket ran out */
  won: boolean;
}

/** Four rounds: each player hides twice. Three handed player one two hides to player two's one. */
export const ROUNDS = 4;
/** A round gives up after this many taps, so nobody is stuck hunting forever. */
export const MAX_TAPS = 12;

/**
 * THE RUN (docs/games-structure.md). The taps are ONE shared pool across the whole run, not a per-round
 * allowance: every round spends from the same pocket, so an inefficient round costs you the next one — and the
 * goal is to find all three spots before the pocket is empty.
 */
export const TAP_POOL = 24;

/** How much a guess moved you: a teaching signal, not just a temperature. */
export type Delta = 'closer' | 'farther' | 'first' | 'found';

export function initGame(): GameState {
  return { phase: 'intro', roundIndex: 0, rounds: [], hider: 0, tapsLeft: TAP_POOL, lastDelta: null, won: false };
}

export function beginGame(state: GameState): GameState {
  return {
    ...state,
    phase: 'hide',
    roundIndex: 0,
    rounds: [{ hidden: null, guesses: [], foundIn: null, difficulty: null }],
    hider: 0,
  };
}

const stepsFor = (difficulty: Difficulty | null | undefined): number =>
  (DIFFICULTIES.find((d) => d.id === difficulty) ?? DIFFICULTIES[0]).steps;

/** How big a spot this rung asks the seeker to hit. `close` is the radius this game always had. */
export function radiusFor(difficulty: Difficulty | null | undefined): number {
  return stepsFor(difficulty) * STEP;
}

/** What surviving this rung is worth — and what finding one is worth to the seeker.
 * Priced by measured triangulation cost (see header), not inverse radius. */
export function rewardFor(difficulty: Difficulty | null | undefined): number {
  return (DIFFICULTIES.find((d) => d.id === difficulty) ?? DIFFICULTIES[0]).reward;
}

/**
 * The hider's one real decision: how hard to make their own spot. Only before the spot is placed — once a point
 * exists the rung is locked, because a hide you can re-price after seeing where you put it is not a risk.
 */
export function chooseDifficulty(state: GameState, difficulty: Difficulty): GameState {
  if (state.phase !== 'hide') return state;
  if (!DIFFICULTIES.some((d) => d.id === difficulty)) return state;
  const round = state.rounds[state.roundIndex];
  if (!round) return state;
  if (round.hidden) return state;
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = { ...round, difficulty };
  return { ...state, rounds };
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Place or REPLACE the hidden spot. Stays in the hide stage on purpose: a tap that immediately handed the
 * phone over meant the hider could not correct a mis-tap, and it left the confirm button dead.
 *
 * Refused until the hider has picked a rung: the brief is that the hider DECIDES, and a hide with no stated
 * risk could not be paid for honestly. Placing a second point keeps the first rung.
 */
export function hide(state: GameState, point: Point): GameState {
  if (state.phase !== 'hide') return state;
  const round = state.rounds[state.roundIndex];
  if (!round || !round.difficulty) return state;
  const p = { x: clamp01(point.x), y: clamp01(point.y) };
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = { ...round, hidden: p };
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

/** Band for a distance, rung-aware: a tap inside the rung's radius is
 * 'found' on every rung — on wide/far the absolute ladder alone called a
 * found tap 'hot' (heat 4, never 5), so the surface contradicted the result. */
export function bandFor(distance: number, difficulty?: Difficulty | null): Band {
  if (distance <= radiusFor(difficulty)) return 'found';
  for (const b of BANDS) if (distance <= b.max) return b.word;
  return 'freezing';
}

export function heatFor(distance: number, difficulty?: Difficulty | null): number {
  if (distance <= radiusFor(difficulty)) return 5;
  for (const b of BANDS) if (distance <= b.max) return b.heat;
  return 0;
}

/**
 * Distance in FIELD-WIDTH units. Points are normalised per axis, so on a
 * non-square field a plain hypot() measures an ellipse: 0.07 of the width
 * and 0.07 of a taller height are different physical lengths, and the
 * "circle" the seeker must land in stretched with the viewport. `aspect`
 * is height/width of the rendered field; dy is scaled by it so the found
 * radius is a physical circle at any aspect. Square fields (aspect 1,
 * the default) measure exactly as before.
 */
export function distance(a: Point, b: Point, aspect = 1): number {
  const k = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  return Math.hypot(a.x - b.x, (a.y - b.y) * k);
}

/**
 * Keyboard cursor movement (overflow: local keyboard could only ever pick
 * the centre). Arrows move the cursor a twentieth of the field (Shift =
 * a hundredth, for the final approach); Home recentres. Any other key
 * returns the point unchanged. Pure, so the surface is a thin shell.
 */
export function keyboardCursor(point: Point, key: string, fine = false): Point {
  const step = fine ? 0.01 : 0.05;
  switch (key) {
    case 'ArrowLeft': return { x: clamp01(point.x - step), y: point.y };
    case 'ArrowRight': return { x: clamp01(point.x + step), y: point.y };
    case 'ArrowUp': return { x: point.x, y: clamp01(point.y - step) };
    case 'ArrowDown': return { x: point.x, y: clamp01(point.y + step) };
    case 'Home': return { x: 0.5, y: 0.5 };
    default: return point;
  }
}

/**
 * A seeker's tap. Records the guess and its band; marks the round found when the tap lands inside the radius,
 * or when the tap budget is spent (foundIn stays null, which the reveal reports honestly).
 */
export function seek(state: GameState, point: Point, aspect = 1): GameState {
  if (state.phase !== 'seek') return state;
  const round = state.rounds[state.roundIndex];
  if (!round.hidden) return state;
  if (state.tapsLeft <= 0) return state;

  const p = { x: clamp01(point.x), y: clamp01(point.y) };
  const d = distance(round.hidden, p, aspect);
  const prev = round.guesses[round.guesses.length - 1];
  // the rung widens or narrows what counts as a hit; every radius is >= FOUND_RADIUS, so a tap the ladder calls
  // 'found' can never be a miss — only the other way round: a looser rung finds taps the ladder still calls warm.
  const radius = radiusFor(round.difficulty);
  const found = d <= radius;
  const guess: Guess = { point: p, distance: d, band: bandFor(d, round.difficulty) };
  const guesses = [...round.guesses, guess];
  const spent = guesses.length >= MAX_TAPS;
  const tapsLeft = state.tapsLeft - 1;

  const nextRounds = state.rounds.slice();
  nextRounds[state.roundIndex] = {
    ...round,
    guesses,
    foundIn: found ? guesses.length : spent ? null : round.foundIn,
  };

  // the delta is the teaching signal: closer/farther than your last guess, in words
  const lastDelta: Delta = found
    ? 'found'
    : !prev
      ? 'first'
      : d < prev.distance
        ? 'closer'
        : 'farther';

  const outOfPocket = tapsLeft <= 0;
  const phase: Phase = found || spent ? 'reveal' : outOfPocket ? 'end' : 'seek';
  return { ...state, phase, rounds: nextRounds, tapsLeft, lastDelta };
}

export function nextRound(state: GameState): GameState {
  if (state.phase !== 'reveal') return state;
  const foundSoFar = state.rounds.filter((r) => r.foundIn !== null).length;
  const next = state.roundIndex + 1;
  const done = next >= ROUNDS;
  // the goal is every spot found; running out of taps is a loss even if rounds remain
  const won = done && foundSoFar >= ROUNDS;
  const lost = state.tapsLeft <= 0 && foundSoFar < ROUNDS;
  if (done || lost) return { ...state, phase: 'end', won };
  return {
    ...state,
    phase: 'hide',
    roundIndex: next,
    hider: state.hider === 0 ? 1 : 0,
    lastDelta: null,
    rounds: [...state.rounds, { hidden: null, guesses: [], foundIn: null, difficulty: null }],
  };
}

/** A round is over once it was found, once it burned MAX_TAPS, or once the run has moved past it. */
const roundOver = (state: GameState, index: number): boolean => {
  const r = state.rounds[index];
  if (!r || !r.hidden) return false;
  if (r.foundIn !== null) return true;
  if (r.guesses.length >= MAX_TAPS) return true;
  return index < state.roundIndex || state.phase === 'end';
};

/** What one round paid, or null while it can still be played. */
export function roundPayout(state: GameState, index = state.roundIndex): RoundPayout | null {
  const round = state.rounds[index];
  if (!round || !round.difficulty || !roundOver(state, index)) return null;
  const reward = rewardFor(round.difficulty);
  return round.foundIn !== null
    ? { status: 'found', reward, to: 'seeker' }
    : { status: 'survived', reward, to: 'hider' };
}

/** Per-PERSON tallies: round r's hider is player r%2 (player one hides first), so a survived
 * hide pays that person and a found one pays the other. Role totals hid who actually banked. */
export function personPayout(state: GameState): { a: number; b: number } {
  const out = { a: 0, b: 0 };
  for (let i = 0; i < state.rounds.length; i++) {
    const p = roundPayout(state, i);
    if (!p) continue;
    const hiderIsA = i % 2 === 0;
    const toA = p.to === 'hider' ? hiderIsA : !hiderIsA;
    if (toA) out.a += p.reward; else out.b += p.reward;
  }
  return out;
}

/** The run's two tallies. A hider's points are the hides that survived; a seeker's are the ones they cracked. */
export function totalPayout(state: GameState): { hider: number; seeker: number } {
  let hider = 0;
  let seeker = 0;
  for (let i = 0; i < state.rounds.length; i++) {
    const p = roundPayout(state, i);
    if (!p) continue;
    if (p.to === 'hider') hider += p.reward;
    else seeker += p.reward;
  }
  return { hider, seeker };
}

/**
 * The reveal line: which rung was played, what it paid, and who banked it — the hider's stake made visible.
 * Role words, not names: the hider alternates every round, so the surface decides how to say who. Null while
 * the round can still be played (the reveal only shows a finished round; the end panel uses totalPayout).
 */
export function payoutLine(state: GameState, index = state.roundIndex): string | null {
  const p = roundPayout(state, index);
  if (!p) return null;
  const rung = state.rounds[index]?.difficulty ?? 'close';
  return `${rung} rung · ${p.reward} to the ${p.to} — ${p.status === 'found' ? 'the spot was found' : 'the hide survived'}`;
}

/** Total taps across round(s) that were found; rounds not found cost the tap budget. */
export function score(state: GameState): { taps: number; found: number; played: number; left: number } {
  let taps = 0;
  let found = 0;
  let played = 0;
  for (const r of state.rounds) {
    if (!r.guesses.length && r.hidden === null) continue;
    played++;
    taps += r.guesses.length;
    if (r.foundIn !== null) found++;
  }
  return { taps, found, played, left: state.tapsLeft };
}

/** Counts and a question, never a verdict. */
export function closingLine(state: GameState): string {
  const { taps, found, played } = score(state);
  if (!played) return 'No rounds were played.';
  if (state.won) return `You found all ${ROUNDS} in ${taps} taps and still had ${state.tapsLeft} left.`;
  if (found === 0) return `None of the ${ROUNDS} were found in ${taps} taps. The hiders know something you do not.`;
  return `You found ${found} of ${ROUNDS} before the pocket ran out, in ${taps} taps. Which one beat you?`;
}
