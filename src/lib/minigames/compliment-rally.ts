/* eslint-env es2022 */

/**
 * Compliment Rally — partner-rated praise under a 60-second clock.
 *
 * Two people, one phone, passed back and forth. The writer adds one specific compliment; the phone passes to
 * the other player, who rates it warm / hot / scorching (1–3) — the writer never rates their own line. The
 * rater becomes the next writer. The pair's score is the sum of the partner-given heats: reach RALLY_GOAL (12)
 * before RALLY_DURATION_MS (60 s) and the run is won; run out of time below it and it is lost.
 *
 * Three announced acts (Warm-up / Rally / Blitz) set the pace across the 60 seconds.
 *
 * Pure reducer: no DOM, no storage, no Date.now, no timers, no randomness.
 */

export type RallyPhase = 'intro' | 'run' | 'end';
export type Seat = 'a' | 'b';
export type Heat = 1 | 2 | 3;

export interface Compliment {
  text: string;
  /** the partner's rating: 1 warm, 2 hot, 3 scorching */
  heat: Heat;
  /** who wrote the line */
  by: Seat;
  /** who rated it — always the other player */
  ratedBy: Seat;
  atMs: number;
}

export interface PendingCompliment {
  text: string;
  by: Seat;
  atMs: number;
}

export interface LastRating {
  text: string;
  by: Seat;
  ratedBy: Seat;
  heat: Heat;
}

export interface RallyAct {
  n: 1 | 2 | 3;
  label: string;
  startMs: number;
  endMs: number;
}

export const HEAT_LABELS: Record<Heat, string> = {
  1: 'warm',
  2: 'hot',
  3: 'scorching',
};

/** Partner-rated points needed to win the run. */
export const RALLY_GOAL = 12;

/** Total run time. */
export const RALLY_DURATION_MS = 60_000;

/** Three announced acts of 20 seconds each. */
export const RALLY_ACTS: readonly RallyAct[] = [
  { n: 1, label: 'Warm-up', startMs: 0, endMs: 20_000 },
  { n: 2, label: 'Rally', startMs: 20_000, endMs: 40_000 },
  { n: 3, label: 'Blitz', startMs: 40_000, endMs: RALLY_DURATION_MS },
] as const;

export interface RallyState {
  phase: RallyPhase;
  /** ms since the run started (0 during intro) */
  t: number;
  /** who writes the next line (and who wrote the pending line while mode is 'rate') */
  turn: Seat;
  /** 'write': the writer is typing; 'rate': the phone has passed to the partner to rate the pending line */
  mode: 'write' | 'rate';
  /** the line waiting for the partner's rating; unscored until rated */
  pending: PendingCompliment | null;
  /** only rated lines — a pending line never counts toward the score or the best line */
  compliments: Compliment[];
  /** sum of partner-given heats */
  score: number;
  /** the most recent rating, for the "they said: hot (+2)" beat */
  lastRating: LastRating | null;
  outcome: 'running' | 'won' | 'lost';
  won: boolean | null;
}

export function initRally(_seed = 0): RallyState {
  return {
    phase: 'intro',
    t: 0,
    turn: 'a',
    mode: 'write',
    pending: null,
    compliments: [],
    score: 0,
    lastRating: null,
    outcome: 'running',
    won: null,
  };
}

export function beginRally(_state: RallyState): RallyState {
  return {
    phase: 'run',
    t: 0,
    turn: 'a',
    mode: 'write',
    pending: null,
    compliments: [],
    score: 0,
    lastRating: null,
    outcome: 'running',
    won: null,
  };
}

export function otherSeat(seat: Seat): Seat {
  return seat === 'a' ? 'b' : 'a';
}

/** The act for a time inside the run. */
export function actFor(tMs: number): RallyAct {
  const t = Math.max(0, tMs);
  for (const act of RALLY_ACTS) {
    if (t < act.endMs) return act;
  }
  return RALLY_ACTS[RALLY_ACTS.length - 1];
}

/** The best-rated line: highest heat, ties go to the most recent. Rated lines only. */
function bestOf(compliments: Compliment[]): Compliment | null {
  if (compliments.length === 0) return null;
  let best = compliments[0];
  for (let i = 1; i < compliments.length; i++) {
    const c = compliments[i];
    if (c.heat > best.heat) best = c;
    else if (c.heat === best.heat && c.atMs >= best.atMs) best = c;
  }
  return best;
}

/**
 * The writer adds a line. No heat is chosen here — the partner's rating is the score.
 * Empty / whitespace-only lines are refused. Only the writer's turn ('write' mode) is accepted.
 */
export function addCompliment(state: RallyState, text: string): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || state.mode !== 'write') return state;
  const trimmed = text.trim();
  if (trimmed.length === 0) return state;
  return {
    ...state,
    mode: 'rate',
    pending: { text: trimmed, by: state.turn, atMs: state.t },
  };
}

/**
 * The partner rates the pending line 1–3. That heat is the line's points; the rater becomes the next writer.
 * Reaching RALLY_GOAL ends the run as a win immediately.
 */
export function rateCompliment(state: RallyState, heat: Heat): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || state.mode !== 'rate' || !state.pending) return state;
  if (heat !== 1 && heat !== 2 && heat !== 3) return state;
  const pending = state.pending;
  const ratedBy = otherSeat(pending.by);
  const compliment: Compliment = { ...pending, heat, ratedBy };
  const compliments = [...state.compliments, compliment];
  const score = state.score + heat;
  const lastRating: LastRating = { text: pending.text, by: pending.by, ratedBy, heat };
  const reached = score >= RALLY_GOAL;
  return {
    ...state,
    compliments,
    score,
    lastRating,
    pending: null,
    mode: 'write',
    turn: ratedBy,
    ...(reached ? { phase: 'end' as const, outcome: 'won' as const, won: true } : {}),
  };
}

/**
 * Advance the clock. At RALLY_DURATION_MS the run ends: won if the score reached the goal, lost otherwise.
 * A line still waiting for its rating at the deadline is unscored (documented: the buzzer beats the partner).
 */
export function tick(state: RallyState, dtMs: number): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || !(dtMs > 0)) return state;
  const t = Math.min(RALLY_DURATION_MS, state.t + dtMs);
  if (t < RALLY_DURATION_MS) return { ...state, t };
  const won = state.score >= RALLY_GOAL;
  return {
    ...state,
    t,
    phase: 'end',
    outcome: won ? 'won' : 'lost',
    won,
  };
}

/** The named payoff. A loss is short and warm — never a judgement of the pair. */
export function closingLine(state: RallyState): string {
  if (state.outcome === 'won') return `You got it — ${state.score} of ${RALLY_GOAL}.`;
  const best = bestOf(state.compliments);
  if (!best) return `You got ${state.score} of ${RALLY_GOAL}. No lines landed this time.`;
  const clean = best.text.replace(/[.!?]+$/, '');
  return `You got ${state.score} of ${RALLY_GOAL}. "${clean}" stays.`;
}

export function bestCompliment(state: RallyState): Compliment | null {
  return bestOf(state.compliments);
}

export function bestLine(state: RallyState): string | null {
  return bestOf(state.compliments)?.text ?? null;
}

export function bestHeat(state: RallyState): Heat | null {
  return bestOf(state.compliments)?.heat ?? null;
}

/** Rated lines written so far (pending lines do not count). */
export function totalRally(state: RallyState): number {
  return state.compliments.length;
}

export function complimentsBy(state: RallyState, player: Seat): Compliment[] {
  return state.compliments.filter((c) => c.by === player);
}

export function goalProgress(state: RallyState): { score: number; goal: number; remaining: number; hit: boolean } {
  return {
    score: state.score,
    goal: RALLY_GOAL,
    remaining: Math.max(0, RALLY_GOAL - state.score),
    hit: state.score >= RALLY_GOAL,
  };
}
