/* eslint-env es2022 */

/**
 * Stack — alternating taps, shared tower, timing, and act stakes.
 *
 * Pure reducer: no DOM, no storage, no Date.now, no timers.
 * Spec: docs/stack-minigame-spec.md (corrected 2026-12-18); act-stakes addendum 2026-12-23.
 *
 * Rules: 3 acts x 30 s of run clock (90 s total), with a hidden simultaneous
 * stake pick between the partners before EACH act (including act 1). Phase
 * machine: intro -> stake -> run -> stake -> run -> stake -> run -> end.
 *
 * Stake resolution for the act:
 *   - both steady  -> multiplier 1 on that act's gains and penalties.
 *   - both bold    -> multiplier 2 on together gains and full-miss penalties
 *                     (a one-in beat still costs 1: one thumb showed up).
 *   - mismatch     -> multiplier 1 AND the tower takes -1 immediately (the
 *                     overreach costs). If that brings the tower to 0 the
 *                     run is lost at the boundary.
 * The run clock is frozen during 'stake'; t only advances inside 'run', so the
 * total run clock is 90 s of run time, excluding stake pauses. Tower,
 * together streak and beat records carry across acts.
 *
 * Bold used to be strictly dominated: doubling every delta with the cap at
 * 16 truncated the gains while the losses landed in full (sim, 4,000 runs
 * per skill: steady beat bold at every per-thumb hit rate). The rebalance —
 * cap 18 and the one-in cost exempt from the multiplier — makes bold the
 * catch-up stake: it wins for struggling pairs (hit rate <= ~0.70) and
 * steady wins for pairs already landing beats (>= ~0.75). Neither stake is
 * the convention; the right pick depends on how the pair is actually doing.
 *
 * Each beat: target time inside the act; taps within +/- tolerance count.
 * BOTH players are required on every beat (2026-12-30 redesign): both in ->
 * +3 (x multiplier); exactly one in -> -1 (never multiplied) — one thumb
 * alone drops the tower, so a solo tapper falls inside act 1; neither ->
 * -penalty for the act (x multiplier). Tower clamps to [0, 12] steady, but
 * a both-bold act raises the cap to 18: bold early banks height above 12 as a buffer for
 * later acts, bold at the cap just doubles the losses — that is the stake
 * decision. Reaching 0 loses immediately. Surviving to 90 s with tower > 0 wins.
 */

export type StackPhase = 'intro' | 'stake' | 'run' | 'end';
export type Seat = 'a' | 'b';
export type Stake = 'steady' | 'bold';
export type StakeWord = 'both-steady' | 'both-bold' | 'mismatch';

export interface StakeResult {
  a: Stake;
  b: Stake;
  word: StakeWord;
  multiplier: number;
}

export interface BeatResult {
  index: number;
  aIn: boolean;
  bIn: boolean;
  together: boolean;
  delta: number; // tower change actually applied (after clamping)
}

export interface StackState {
  phase: StackPhase;
  t: number; // ms of run clock; 0 during intro; frozen during stake; ends at STACK_GOAL_MS
  actIndex: 0 | 1 | 2;
  beatIndex: number; // next beat to resolve within the current act
  tower: number; // 0..STACK_MAX_TOWER
  maxTower: number;
  taps: { a: number | null; b: number | null }; // offsets (ms) from current beat's target
  togetherStreak: number;
  bestTogether: number;
  beats: BeatResult[];
  stakePick: { a: Stake | null; b: Stake | null }; // hidden picks for the pending act
  multiplier: number; // active multiplier for the current/pending act (1 or 2)
  lastStakeResult: StakeResult | null; // reveal beat after the second pick resolves
  outcome: 'running' | 'won' | 'lost';
}

export const STACK_GOAL_MS = 90_000;
export const STACK_START_TOWER = 8;
export const STACK_MAX_TOWER = 12;
/** Cap during a both-bold act: bold banks buffer height above the steady cap. */
export const STACK_BOLD_MAX_TOWER = 18;
/** Cost of a beat only one partner lands (before multiplier). */
export const STACK_ONE_IN_COST = 1;
/** Immediate tower cost when the partners' stakes mismatch. */
export const STACK_MISMATCH_COST = 1;

// Tolerances widened 2026-12-30 (120/90/60 -> 150/115/85): two thumbs on one
// phone is the honest input, and act 3 at +/-60 ms was brutal for real pairs
// while a solo tapper never felt it. Both-in is now required, so the window
// can afford to be human.
//
// DIFFICULTY CLIFF (overflow): interval and tolerance used to jump whole
// steps at each act boundary (750->577ms spacing, 150->115 tolerance in
// one beat). Both now RAMP linearly across each act, end of one act
// meeting start of the next (840->660->494->444 spacing, 175->125->105->65
// tolerance); intervalMs/toleranceMs remain the act AVERAGES, so beat
// counts, act boundaries and the last target of each act are unchanged.
export const STACK_ACTS = [
  { startMs: 0, endMs: 30_000, intervalMs: 750, toleranceMs: 150, penalty: 1, intervalStartMs: 840, intervalEndMs: 660, toleranceStartMs: 175, toleranceEndMs: 125 },
  { startMs: 30_000, endMs: 60_000, intervalMs: 577, toleranceMs: 115, penalty: 2, intervalStartMs: 660, intervalEndMs: 494, toleranceStartMs: 125, toleranceEndMs: 105 },
  { startMs: 60_000, endMs: 90_000, intervalMs: 469, toleranceMs: 85, penalty: 3, intervalStartMs: 494, intervalEndMs: 444, toleranceStartMs: 105, toleranceEndMs: 65 },
] as const;

/** Number of beats whose target is strictly before the act end: 39 / 51 / 63. */
export const BEAT_COUNTS = [39, 51, 63] as const;

const rampAt = (start: number, end: number, actIndex: number, beatIndex: number): number => {
  const count = BEAT_COUNTS[actIndex] ?? 1;
  const f = count <= 1 ? 0 : Math.max(0, Math.min(1, beatIndex / (count - 1)));
  return start + (end - start) * f;
};

/** Spacing before beat `beatIndex` of an act — ramps within the act (see STACK_ACTS). */
export function stackIntervalMs(actIndex: number, beatIndex: number): number {
  const act = STACK_ACTS[actIndex];
  return rampAt(act.intervalStartMs, act.intervalEndMs, actIndex, beatIndex);
}

/** Hit window of beat `beatIndex` of an act — ramps within the act. */
export function stackToleranceMs(actIndex: number, beatIndex: number): number {
  const act = STACK_ACTS[actIndex];
  return rampAt(act.toleranceStartMs, act.toleranceEndMs, actIndex, beatIndex);
}

/** Target time (ms since run start) of beat `beatIndex` in act `actIndex`:
 *  the cumulative ramped spacings. The last beat of each act lands where
 *  the flat interval put it (the ramp averages to intervalMs). */
export function stackBeatTarget(actIndex: number, beatIndex: number): number {
  const act = STACK_ACTS[actIndex];
  let t = act.startMs;
  for (let i = 0; i <= beatIndex; i++) t += stackIntervalMs(actIndex, i);
  return t;
}

export function initStack(_seed = 0): StackState {
  return {
    phase: 'intro',
    t: 0,
    actIndex: 0,
    beatIndex: 0,
    tower: STACK_START_TOWER,
    maxTower: STACK_START_TOWER,
    taps: { a: null, b: null },
    togetherStreak: 0,
    bestTogether: 0,
    beats: [],
    stakePick: { a: null, b: null },
    multiplier: 1,
    lastStakeResult: null,
    outcome: 'running',
  };
}

/**
 * A run opens on the act-1 stake screen (hidden simultaneous pick), not on the
 * run clock. beginStack resets everything for a fresh run.
 */
export function beginStack(_state: StackState): StackState {
  return {
    phase: 'stake',
    t: 0,
    actIndex: 0,
    beatIndex: 0,
    tower: STACK_START_TOWER,
    maxTower: STACK_START_TOWER,
    taps: { a: null, b: null },
    togetherStreak: 0,
    bestTogether: 0,
    beats: [],
    stakePick: { a: null, b: null },
    multiplier: 1,
    lastStakeResult: null,
    outcome: 'running',
  };
}

/**
 * Record one partner's hidden pick for the pending act. When both seats have
 * picked, the act resolves: both bold -> multiplier 2; both steady -> 1;
 * mismatch -> 1 plus STACK_MISMATCH_COST off the tower (0 loses the run right
 * at the boundary). The run clock stays frozen until this completes.
 */
export function chooseStake(state: StackState, seat: Seat, stake: Stake): StackState {
  if (state.phase !== 'stake' || state.outcome !== 'running') return state;
  if (stake !== 'steady' && stake !== 'bold') return state;
  if (state.stakePick[seat] !== null) return state; // one pick per seat; the second seat's pick resolves
  const picks: { a: Stake | null; b: Stake | null } = { ...state.stakePick, [seat]: stake };
  if (picks.a === null || picks.b === null) return { ...state, stakePick: picks };

  const word: StakeWord = picks.a === picks.b ? (picks.a === 'bold' ? 'both-bold' : 'both-steady') : 'mismatch';
  const multiplier = word === 'both-bold' ? 2 : 1;
  const rawDelta = word === 'mismatch' ? -STACK_MISMATCH_COST : 0;
  const tower = Math.max(0, state.tower + rawDelta);
  const lost = tower <= 0;
  return {
    ...state,
    phase: lost ? 'end' : 'run',
    outcome: lost ? 'lost' : state.outcome,
    stakePick: picks,
    multiplier,
    tower,
    lastStakeResult: { a: picks.a, b: picks.b, word, multiplier },
    taps: { a: null, b: null },
  };
}

/** Resolve the current beat using the recorded taps (offsets = state.taps) or a miss. */
function resolveCurrentBeat(state: StackState): StackState {
  const act = STACK_ACTS[state.actIndex];
  const m = state.multiplier;
  const tol = stackToleranceMs(state.actIndex, state.beatIndex);
  const aIn = state.taps.a !== null && Math.abs(state.taps.a) <= tol;
  const bIn = state.taps.b !== null && Math.abs(state.taps.b) <= tol;
  const together = aIn && bIn;
  const rawDelta = together ? 3 * m : aIn || bIn ? -STACK_ONE_IN_COST : -act.penalty * m;
  const cap = Math.max(m > 1 ? STACK_BOLD_MAX_TOWER : STACK_MAX_TOWER, state.tower);
  const tower = Math.max(0, Math.min(cap, state.tower + rawDelta));
  const togetherStreak = together ? state.togetherStreak + 1 : 0;
  const beat: BeatResult = {
    index: state.beatIndex,
    aIn,
    bIn,
    together,
    delta: tower - state.tower,
  };
  const lost = tower <= 0;
  return {
    ...state,
    tower,
    maxTower: Math.max(state.maxTower, tower),
    togetherStreak,
    bestTogether: Math.max(state.bestTogether, togetherStreak),
    beats: [...state.beats, beat],
    beatIndex: state.beatIndex + 1,
    taps: { a: null, b: null },
    outcome: lost ? 'lost' : state.outcome,
    phase: lost ? 'end' : state.phase,
  };
}

export function tap(state: StackState, seat: Seat, atMs: number): StackState {
  if (state.phase !== 'run' || state.outcome !== 'running') return state;
  if (state.taps[seat] !== null) return state;
  if (!Number.isFinite(atMs)) return state;
  const target = stackBeatTarget(state.actIndex, state.beatIndex);
  const tol = stackToleranceMs(state.actIndex, state.beatIndex);
  // EARLY DOUBLE-TAP BURN (overflow): a tap far before its beat used to be
  // recorded as a huge miss, and the partner's matching early tap resolved
  // the beat on the spot — five double-taps at t=0 burned five beats and
  // 5 tower before the first click. A tap only belongs to this beat once
  // the previous beat's window has closed (target - spacing + tolerance);
  // earlier than that it is not this beat's tap at all. A tap after the
  // window closed is the tick's to resolve, not a late lock-in.
  const windowOpens = target - stackIntervalMs(state.actIndex, state.beatIndex) + tol;
  if (atMs < windowOpens || atMs > target + tol) return state;
  const offset = atMs - target;
  const next: StackState = { ...state, taps: { ...state.taps, [seat]: offset } };
  // Both in resolves now ONLY when both landed: a beat somebody missed
  // resolves when its window closes (tick), so an early pair of misses
  // cannot fast-forward the run beat by beat.
  if (next.taps.a !== null && next.taps.b !== null
      && Math.abs(next.taps.a) <= tol && Math.abs(next.taps.b) <= tol) {
    return resolveCurrentBeat(next);
  }
  return next;
}

export function tick(state: StackState, dtMs: number): StackState {
  // The run clock is frozen outside 'run' — including the stake pauses between acts.
  if (state.phase !== 'run' || state.outcome !== 'running' || !(dtMs > 0)) return state;

  let t = state.t + dtMs;
  if (t > STACK_GOAL_MS) t = STACK_GOAL_MS;
  let actIndex = state.actIndex as number;
  let beatIndex = state.beatIndex;
  let tower = state.tower;
  let maxTower = state.maxTower;
  let togetherStreak = state.togetherStreak;
  let bestTogether = state.bestTogether;
  let taps = { ...state.taps };
  let stakePick = { ...state.stakePick };
  let lastStakeResult = state.lastStakeResult;
  const beats = [...state.beats];
  let outcome: 'running' | 'won' | 'lost' = 'running';
  let phase: StackPhase = 'run';
  const multiplier = state.multiplier;

  for (;;) {
    const act = STACK_ACTS[actIndex];
    const count = BEAT_COUNTS[actIndex];

    if (beatIndex < count) {
      const target = stackBeatTarget(actIndex, beatIndex);
      const tol = stackToleranceMs(actIndex, beatIndex);
      if (t < target + tol) break; // clock has not closed this beat yet

      const aIn = taps.a !== null && Math.abs(taps.a) <= tol;
      const bIn = taps.b !== null && Math.abs(taps.b) <= tol;
      const together = aIn && bIn;
      const rawDelta = together ? 3 * multiplier : aIn || bIn ? -STACK_ONE_IN_COST : -act.penalty * multiplier;
      const cap = Math.max(multiplier > 1 ? STACK_BOLD_MAX_TOWER : STACK_MAX_TOWER, tower);
      const nextTower = Math.max(0, Math.min(cap, tower + rawDelta));
      beats.push({ index: beatIndex, aIn, bIn, together, delta: nextTower - tower });
      togetherStreak = together ? togetherStreak + 1 : 0;
      bestTogether = Math.max(bestTogether, togetherStreak);
      tower = nextTower;
      maxTower = Math.max(maxTower, tower);
      beatIndex += 1;
      taps = { a: null, b: null };
      if (tower <= 0) {
        outcome = 'lost';
        phase = 'end';
        break;
      }
      continue;
    }

    // Current act's beats are exhausted.
    if (actIndex < 2) {
      if (t >= act.endMs) {
        // Act boundary: stop the run clock and open the next act's stake pick.
        // Clamp t to the boundary: a frame that overshoots the act end (up
        // to ~250ms) used to carry the overshoot into the next act, eating
        // its first beat's window — the stake pause freezes the clock, so
        // time past the boundary is not the next act's to lose.
        t = act.endMs;
        actIndex += 1;
        beatIndex = 0;
        taps = { a: null, b: null };
        stakePick = { a: null, b: null };
        lastStakeResult = null;
        phase = 'stake';
        break;
      }
      break;
    }
    // Act 3 exhausted: the run ends at 90 s of run time.
    if (t >= STACK_GOAL_MS) {
      outcome = tower > 0 ? 'won' : 'lost';
      phase = 'end';
    }
    break;
  }

  return {
    ...state,
    phase,
    outcome,
    t,
    actIndex: Math.min(actIndex, 2) as 0 | 1 | 2,
    beatIndex,
    tower,
    maxTower,
    togetherStreak,
    bestTogether,
    taps,
    beats,
    stakePick,
    lastStakeResult,
  };
}

export function outcome(state: StackState): 'running' | 'won' | 'lost' {
  if (state.phase === 'end' && state.outcome === 'running') {
    return state.tower > 0 ? 'won' : 'lost';
  }
  return state.outcome;
}

export function closingLine(state: StackState): string {
  const o = outcome(state);
  if (o === 'won') {
    return `The tower stood ${state.tower} high — best together streak ${state.bestTogether}.`;
  }
  if (o === 'lost') {
    return `The tower fell in act ${state.actIndex + 1} — best together streak ${state.bestTogether}.`;
  }
  return `The tower stands ${state.tower} high.`;
}
