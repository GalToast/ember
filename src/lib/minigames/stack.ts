/* eslint-env es2022 */

/**
 * Stack — alternating taps, shared tower, timing.
 *
 * Pure reducer: no DOM, no storage, no Date.now, no timers.
 * Spec: docs/stack-minigame-spec.md (corrected 2026-12-18).
 *
 * Rules: 3 acts x 30 s (90 s total). Each beat has a target time inside its act; a player's
 * tap is "in tolerance" when its offset from the target is within +/- tolerance for that act.
 * Both players in tolerance -> +3 (two taps + together bonus); exactly one -> +1; neither ->
 * -penalty for the act (once per beat). Tower is clamped to [0, 12] and reaching 0 loses
 * immediately. Surviving to 90 s with tower > 0 wins.
 */

export type StackPhase = 'intro' | 'run' | 'end';
export type Seat = 'a' | 'b';

export interface BeatResult {
  index: number;
  aIn: boolean;
  bIn: boolean;
  together: boolean;
  delta: number; // tower change actually applied (after clamping)
}

export interface StackState {
  phase: StackPhase;
  t: number; // ms since run start; 0 during intro; ends at STACK_GOAL_MS
  actIndex: 0 | 1 | 2;
  beatIndex: number; // next beat to resolve within the current act
  tower: number; // 0..STACK_MAX_TOWER
  maxTower: number;
  taps: { a: number | null; b: number | null }; // offsets (ms) from current beat's target
  togetherStreak: number;
  bestTogether: number;
  beats: BeatResult[];
  outcome: 'running' | 'won' | 'lost';
}

export const STACK_GOAL_MS = 90_000;
export const STACK_START_TOWER = 8;
export const STACK_MAX_TOWER = 12;

export const STACK_ACTS = [
  { startMs: 0, endMs: 30_000, intervalMs: 750, toleranceMs: 120, penalty: 1 },
  { startMs: 30_000, endMs: 60_000, intervalMs: 577, toleranceMs: 90, penalty: 2 },
  { startMs: 60_000, endMs: 90_000, intervalMs: 469, toleranceMs: 60, penalty: 3 },
] as const;

/** Number of beats whose target is strictly before the act end: 39 / 51 / 63. */
export const BEAT_COUNTS = [39, 51, 63] as const;

/** Target time (ms since run start) of beat `beatIndex` in act `actIndex`. */
export function stackBeatTarget(actIndex: number, beatIndex: number): number {
  const act = STACK_ACTS[actIndex];
  return act.startMs + (beatIndex + 1) * act.intervalMs;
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
    outcome: 'running',
  };
}

export function beginStack(_state: StackState): StackState {
  return {
    phase: 'run',
    t: 0,
    actIndex: 0,
    beatIndex: 0,
    tower: STACK_START_TOWER,
    maxTower: STACK_START_TOWER,
    taps: { a: null, b: null },
    togetherStreak: 0,
    bestTogether: 0,
    beats: [],
    outcome: 'running',
  };
}

/** Resolve the current beat using the recorded taps (seconds = state.taps) or miss. */
function resolveCurrentBeat(state: StackState): StackState {
  const act = STACK_ACTS[state.actIndex];
  const tol = act.toleranceMs;
  const aIn = state.taps.a !== null && Math.abs(state.taps.a) <= tol;
  const bIn = state.taps.b !== null && Math.abs(state.taps.b) <= tol;
  const together = aIn && bIn;
  const rawDelta = together ? 3 : aIn || bIn ? 1 : -act.penalty;
  const tower = Math.max(0, Math.min(STACK_MAX_TOWER, state.tower + rawDelta));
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
  const target = stackBeatTarget(state.actIndex, state.beatIndex);
  const offset = atMs - target;
  const next: StackState = { ...state, taps: { ...state.taps, [seat]: offset } };
  if (next.taps.a !== null && next.taps.b !== null) return resolveCurrentBeat(next);
  return next;
}

export function tick(state: StackState, dtMs: number): StackState {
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
  const beats = [...state.beats];
  let outcome: 'running' | 'won' | 'lost' = 'running';
  let phase: StackPhase = 'run';

  for (;;) {
    const act = STACK_ACTS[actIndex];
    const count = BEAT_COUNTS[actIndex];

    if (beatIndex < count) {
      const target = stackBeatTarget(actIndex, beatIndex);
      if (t < target + act.toleranceMs) break; // clock has not closed this beat yet

      const tol = act.toleranceMs;
      const aIn = taps.a !== null && Math.abs(taps.a) <= tol;
      const bIn = taps.b !== null && Math.abs(taps.b) <= tol;
      const together = aIn && bIn;
      const rawDelta = together ? 3 : aIn || bIn ? 1 : -act.penalty;
      const nextTower = Math.max(0, Math.min(STACK_MAX_TOWER, tower + rawDelta));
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
        actIndex += 1;
        beatIndex = 0;
        continue;
      }
      break;
    }
    // Act 3 exhausted: the run ends at 90 s.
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
