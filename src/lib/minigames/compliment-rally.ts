/* eslint-env es2022 */

/**
 * Compliment Rally — build a rally of specific praise, reveal the best line.
 *
 * Pure reducer: no DOM, no storage, no Date.now, no timers.
 * 60 seconds total. Players alternate adding compliments. Each compliment
 * earns heat (1-3) based on specificity. The rally ends when time runs out.
 * The "best line" is the highest-heat compliment; ties broken by recency.
 */

export type RallyPhase = 'intro' | 'run' | 'end';

export interface Compliment {
  text: string;
  heat: 1 | 2 | 3;
  by: 'a' | 'b';
  atMs: number;
}

export interface RallyState {
  phase: RallyPhase;
  t: number; // ms since run start; 0 during intro; ends at RALLY_DURATION_MS
  turn: 'a' | 'b';
  compliments: Compliment[];
  rally: number; // total compliments given
  best: Compliment | null; // highest heat, most recent on tie
  outcome: 'running' | 'done';
}

export const RALLY_DURATION_MS = 60_000;

/** Heat descriptors for UI. */
export const HEAT_LABELS: Record<1 | 2 | 3, string> = {
  1: 'warm',
  2: 'hot',
  3: 'scorching',
};

export function initRally(_seed = 0): RallyState {
  return {
    phase: 'intro',
    t: 0,
    turn: 'a',
    compliments: [],
    rally: 0,
    best: null,
    outcome: 'running',
  };
}

export function beginRally(_state: RallyState): RallyState {
  return {
    phase: 'run',
    t: 0,
    turn: 'a',
    compliments: [],
    rally: 0,
    best: null,
    outcome: 'running',
  };
}

function updateBest(compliments: Compliment[]): Compliment | null {
  if (compliments.length === 0) return null;
  let best = compliments[0];
  for (let i = 1; i < compliments.length; i++) {
    const current = compliments[i];
    if (current.heat > best.heat) { best = current; continue; }
    if (current.heat === best.heat && current.atMs > best.atMs) { best = current; continue; }
    if (current.heat === best.heat && current.atMs === best.atMs) { best = current; continue; } // later index wins
  }
  return best;
}

export function addCompliment(state: RallyState, text: string, heat: 1 | 2 | 3): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running') return state;
  if (text.trim().length === 0) return state;
  const compliment: Compliment = {
    text: text.trim(),
    heat,
    by: state.turn,
    atMs: state.t,
  };
  const compliments = [...state.compliments, compliment];
  const best = updateBest(compliments);
  return {
    ...state,
    turn: state.turn === 'a' ? 'b' : 'a',
    compliments,
    rally: state.rally + 1,
    best,
  };
}

export function tick(state: RallyState, dtMs: number): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || !(dtMs > 0)) return state;

  let t = state.t + dtMs;
  if (t >= RALLY_DURATION_MS) {
    t = RALLY_DURATION_MS;
    return {
      ...state,
      t,
      phase: 'end',
      outcome: 'done',
    };
  }
  return { ...state, t };
}

export function closingLine(state: RallyState): string {
  if (!state.best) return 'No compliments were given.';
  return `The one you'll keep: "${state.best.text}" — ${state.rally} compliments`;
}

export function bestLine(state: RallyState): string | null {
  return state.best?.text ?? null;
}

export function bestHeat(state: RallyState): 1 | 2 | 3 | null {
  return state.best?.heat ?? null;
}

export function totalRally(state: RallyState): number {
  return state.rally;
}

export function complimentsBy(state: RallyState, player: 'a' | 'b'): Compliment[] {
  return state.compliments.filter((c) => c.by === player);
}