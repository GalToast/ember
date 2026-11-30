/**
 * Signal — the first game played on hidden dials.
 *
 * One screen, two people, one prompt. Each sets three dials to describe how the prompt FEELS: its heat, its
 * pace, its closeness. Neither sees the other's dials until both are in. Then the app scores how closely the
 * two readings landed and names the dial they disagreed on most — which is the conversation.
 *
 * Pure: no DOM, no clock, no storage. The component feeds commits; this module decides everything else.
 *
 * Scope note (2026-11-30): v1 scores PROMPTS, not cards. Whether a game also deals a card as its prize is
 * decision D2 in docs/BLUEPRINT.md; until that is decided this game touches no deck and no consent gate.
 */

export type Dial = 'heat' | 'pace' | 'closeness';

export interface DialRange {
  min: number;
  max: number;
  low: string;
  high: string;
}

export const DIALS: Record<Dial, DialRange> = {
  heat: { min: 1, max: 10, low: 'cool', high: 'scorching' },
  pace: { min: 1, max: 5, low: 'slow', high: 'urgent' },
  closeness: { min: 1, max: 5, low: 'playful', high: 'intimate' },
};

export const DIAL_ORDER: Dial[] = ['heat', 'pace', 'closeness'];

export type Readings = Record<Dial, number>;

export type Phase = 'intro' | 'a' | 'veil' | 'b' | 'reveal' | 'end';

export interface SignalRound {
  prompt: string;
  a: Readings | null;
  b: Readings | null;
  /** per-dial points: exact 3, one step away 2, anything else 0 */
  score: Partial<Record<Dial, number>> | null;
  /** the dial they landed furthest apart on, once revealed */
  worst: Dial | null;
}

export interface SignalState {
  phase: Phase;
  roundIndex: number;
  rounds: SignalRound[];
  /** what the CURRENT player has dialled so far */
  draft: Readings;
  total: number;
}

/** Prompts are situations, not cards: they describe a moment both partners can picture. */
export const PROMPTS: string[] = [
  'The first night in a new flat, with nothing unpacked.',
  'A Sunday with no plans and no phones.',
  'Dinner with the people who raised you.',
  'The drive home after a good wedding.',
  'A week apart, for work.',
  'The morning after an argument neither of you finished.',
  'A cheap hotel with a bad view.',
  'The last day of a holiday.',
  'A hospital corridor at 2am.',
  'Money that is tighter than you said out loud.',
  'The first time you said it.',
  'A party where you only know each other.',
];

export const ROUNDS = 3;

const clamp = (dial: Dial, value: number) => {
  const r = DIALS[dial];
  return Math.max(r.min, Math.min(r.max, Math.round(value)));
};

const mid = (dial: Dial) => Math.round((DIALS[dial].min + DIALS[dial].max) / 2);

export function neutralReadings(): Readings {
  return { heat: mid('heat'), pace: mid('pace'), closeness: mid('closeness') };
}

export function initSignal(seed = 0): SignalState {
  return {
    phase: 'intro',
    roundIndex: 0,
    rounds: [],
    draft: neutralReadings(),
    total: 0,
  };
}

export function beginSignal(state: SignalState, seed = 0): SignalState {
  const prompt = PROMPTS[Math.abs(Math.floor(seed)) % PROMPTS.length];
  return {
    ...state,
    phase: 'a',
    roundIndex: 0,
    rounds: [{ prompt, a: null, b: null, score: null, worst: null }],
    draft: neutralReadings(),
    total: 0,
  };
}

/** Only the active player's turn accepts dial input. */
export function setDial(state: SignalState, dial: Dial, value: number): SignalState {
  if (state.phase !== 'a' && state.phase !== 'b') return state;
  return { ...state, draft: { ...state.draft, [dial]: clamp(dial, value) } };
}

/** Commit the active player's readings. A commits into the veil; B commits into the reveal. */
export function commit(state: SignalState): SignalState {
  if (state.phase !== 'a' && state.phase !== 'b') return state;
  const i = state.roundIndex;
  const rounds = state.rounds.slice();
  const round = { ...rounds[i] };

  if (state.phase === 'a') {
    round.a = state.draft;
    rounds[i] = round;
    return { ...state, phase: 'veil', rounds };
  }

  round.b = state.draft;
  const score = scoreRound(round.a!, state.draft);
  round.score = score;
  round.worst = worstDial(round.a!, state.draft);
  rounds[i] = round;
  const gained = DIAL_ORDER.reduce((n, d) => n + (score[d] ?? 0), 0);
  return { ...state, phase: 'reveal', rounds, total: state.total + gained };
}

/** Leave the veil: hand the phone over. */
export function passVeil(state: SignalState): SignalState {
  if (state.phase !== 'veil') return state;
  return { ...state, phase: 'b', draft: neutralReadings() };
}

/** Next round, or the end. */
export function nextRound(state: SignalState, seed = 0): SignalState {
  if (state.phase !== 'reveal') return state;
  const next = state.roundIndex + 1;
  if (next >= ROUNDS) return { ...state, phase: 'end' };
  const prompt = PROMPTS[Math.abs(Math.floor(seed) + next * 5) % PROMPTS.length];
  return {
    ...state,
    phase: 'a',
    roundIndex: next,
    rounds: [...state.rounds, { prompt, a: null, b: null, score: null, worst: null }],
    draft: neutralReadings(),
  };
}

/**
 * Per-dial scoring: exact = 3, one step = 2, anything else = 0. A dial that is far off is worth nothing
 * rather than negative — the game measures agreement, it does not punish.
 */
export function scoreRound(a: Readings, b: Readings): Record<Dial, number> {
  const out = {} as Record<Dial, number>;
  for (const d of DIAL_ORDER) {
    const delta = Math.abs(a[d] - b[d]);
    out[d] = delta === 0 ? 3 : delta === 1 ? 2 : 0;
  }
  return out;
}

export function worstDial(a: Readings, b: Readings): Dial {
  let worst: Dial = DIAL_ORDER[0];
  let biggest = -1;
  for (const d of DIAL_ORDER) {
    const delta = Math.abs(a[d] - b[d]);
    if (delta > biggest) {
      biggest = delta;
      worst = d;
    }
  }
  return worst;
}

/** A round is worth at most 9; the game at most 27. INTERNAL — never rendered to the couple. */
export const ROUND_MAX = 9;
export const GAME_MAX = ROUND_MAX * ROUNDS;

/**
 * The aggregate exists for the reducer's own invariants and for nothing else.
 *
 * `docs/BLUEPRINT.md` §2 forbids anything that scores the couple: the product reports counts and questions,
 * never an index. This number must not reach a surface — `closingLine` proves it by never mentioning it, and
 * `tests/signal.test.mjs` fails if that ever changes.
 */
export function total(state: SignalState): number {
  let sum = 0;
  for (const r of state.rounds) {
    if (!r.score) continue;
    for (const d of DIAL_ORDER) sum += r.score[d] ?? 0;
  }
  return sum;
}

export interface Agreement {
  /** readings that landed on the same number */
  exact: number;
  /** readings within one step */
  near: number;
  /** readings that were played at all (a round that never closed counts for nothing) */
  played: number;
}

/** Counts, not an index: how many readings matched out of how many were actually played. */
export function agreement(state: SignalState): Agreement {
  let exact = 0;
  let near = 0;
  let played = 0;
  for (const r of state.rounds) {
    if (!r.score) continue;
    for (const d of DIAL_ORDER) {
      played++;
      if (r.score[d] === 3) exact++;
      else if (r.score[d] === 2) near++;
    }
  }
  return { exact, near, played };
}

/**
 * The closing line: a count and the thing to talk about, never a verdict.
 *
 * v1 said "You read each other on 15 of 27. The gaps are the interesting part." — a compatibility index with a
 * diagnosis attached, which is the one thing §2 of the blueprint forbids. The ladder is gone; what is left is
 * what they did (how many readings matched) and what is worth saying out loud (the dial furthest apart).
 */
export function closingLine(state: SignalState): string {
  const { exact, played } = agreement(state);
  if (played === 0) return 'Nothing was played, so there is nothing to count.';
  if (exact === played) return `Every reading matched — ${exact} of ${played}. The interesting part is what you both assumed it meant.`;
  return `You matched ${exact} of ${played} readings. The one you were furthest apart on is the conversation.`;
}

/** The dial to talk about, named with what each of you said. */
export function worstLine(state: SignalState): string | null {
  const last = state.rounds[state.rounds.length - 1];
  if (!last || !last.score || !last.worst || !last.a || !last.b) return null;
  const d = last.worst;
  const delta = Math.abs(last.a[d] - last.b[d]);
  if (delta === 0) return null;
  return `You were ${delta} apart on ${d}: ${last.a[d]} and ${last.b[d]}.`;
}
