/* eslint-env es2022 */

/**
 * Compliment Rally — partner-rated praise under a 90-second clock.
 *
 * Two people, one phone, passed back and forth. The writer adds one specific compliment (at least
 * RALLY_MIN_WORDS words — "x" is not a compliment) and CALLS the rating they think it will get
 * (warm / hot / scorching), hidden from the rater. The phone passes behind a veil — the line stays
 * hidden until the partner confirms they hold the phone — and the partner rates it; the writer never
 * rates their own line. Points are the partner's heat, +1 bonus when the writer read their partner
 * right and the call matches. Each rater holds ONE scorching token for the whole run: spend it on
 * this line or save it for a better one — that, plus the call, is the decision the old game lacked
 * (2026-12-30 redesign; before, "x" + scorching x4 won in seconds and honest play barely fit 60 s).
 * Reach RALLY_GOAL (14) before RALLY_DURATION_MS (90 s) to win; run out below it and it is lost.
 *
 * Three announced acts (Warm-up / Rally / Blitz) set the pace across the 90 seconds.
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
  /** the rating the writer called before the pass — hidden from the rater */
  call: Heat;
  /** true when the call matched the rating (+1 bonus point) */
  bonus: boolean;
  /** who wrote the line */
  by: Seat;
  /** who rated it — always the other player */
  ratedBy: Seat;
  atMs: number;
}

export interface PendingCompliment {
  text: string;
  by: Seat;
  /** the writer's hidden call on how the partner will rate this line */
  call: Heat;
  atMs: number;
}

export interface LastRating {
  text: string;
  by: Seat;
  ratedBy: Seat;
  heat: Heat;
  call: Heat;
  bonus: boolean;
  /** heat + (bonus ? 1 : 0) — what the line actually scored */
  points: number;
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

/** Partner-rated points (heat + call bonuses) needed to win the run. */
export const RALLY_GOAL = 14;

/** Total run time — 90 s, so an honest write/pass/rate pace fits. */
export const RALLY_DURATION_MS = 90_000;

/** A compliment needs a specific detail: at least this many words. */
export const RALLY_MIN_WORDS = 3;

/** Scorching ratings each partner may give in one run — spend or save. */
export const RALLY_SCORCHING_TOKENS = 1;

/** Three announced acts of 30 seconds each. */
export const RALLY_ACTS: readonly RallyAct[] = [
  { n: 1, label: 'Warm-up', startMs: 0, endMs: 30_000 },
  { n: 2, label: 'Rally', startMs: 30_000, endMs: 60_000 },
  { n: 3, label: 'Blitz', startMs: 60_000, endMs: RALLY_DURATION_MS },
] as const;

export interface RallyState {
  phase: RallyPhase;
  /** ms since the run started (0 during intro) */
  t: number;
  /** who writes the next line (and who wrote the pending line while mode is 'rate') */
  turn: Seat;
  /** 'write': typing + calling; 'pass': veil up, line hidden until the partner confirms; 'rate': partner rates */
  mode: 'write' | 'pass' | 'rate';
  /** the line waiting for the partner's rating; unscored until rated */
  pending: PendingCompliment | null;
  /** only rated lines — a pending line never counts toward the score or the best line */
  compliments: Compliment[];
  /** sum of partner-given heats + call bonuses */
  score: number;
  /** scorching ratings each seat may still give this run */
  scorchingLeft: { a: number; b: number };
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
    scorchingLeft: { a: RALLY_SCORCHING_TOKENS, b: RALLY_SCORCHING_TOKENS },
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
    scorchingLeft: { a: RALLY_SCORCHING_TOKENS, b: RALLY_SCORCHING_TOKENS },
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
 * The writer adds a line and calls the rating they expect (hidden from the rater).
 * Lines under RALLY_MIN_WORDS words are refused — a compliment needs a detail.
 * The phone then goes behind the pass veil; the line is not rateable yet.
 */
const STOPWORDS = new Set(['a', 'an', 'the', 'you', 'your', 'yours', 'me', 'my', 'mine', 'i', 'am', 'are', 'is', 'so', 'very', 'really', 'just', 'that', 'this', 'it', 'in', 'on', 'of', 'to', 'and', 'when', 'with', 'for']);

/**
 * Words in a line, in any script. The old tokenizer split on [^a-z0-9'],
 * which refused a Chinese compliment outright (zero "words") while waving
 * "123 456 789" through as three content words. Intl.Segmenter finds word
 * boundaries without spaces (Chinese/Japanese), and a token only counts if
 * it contains a LETTER — numbers are not a compliment.
 */
export function complimentWords(text: string): string[] {
  const lower = text.toLowerCase();
  let tokens: string[];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
    tokens = [...seg.segment(lower)].filter((s) => s.isWordLike).map((s) => s.segment);
  } else {
    tokens = lower.split(/[^\p{L}\p{M}']+/u).filter(Boolean);
  }
  return tokens.filter((w) => /\p{L}/u.test(w));
}

/** Distinct content words in a line — the words that carry the compliment. */
export function complimentContentWords(text: string): string[] {
  return [...new Set(complimentWords(text).filter((w) => !STOPWORDS.has(w)))];
}

/** Why a line would be refused, or null when it can be sent. The surface
 * shows this instead of silently erasing a refused line. */
export function complimentRefusal(text: string): string | null {
  const words = complimentWords(text.trim());
  if (new Set(words).size < RALLY_MIN_WORDS) return 'Three different words at least — a compliment needs a detail.';
  if (complimentContentWords(text).length < 2) return 'That is all filler — name two real things about them.';
  return null;
}

export function addCompliment(state: RallyState, text: string, call: Heat): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || state.mode !== 'write') return state;
  if (call !== 1 && call !== 2 && call !== 3) return state;
  const trimmed = text.trim();
  // A compliment needs a detail: at least RALLY_MIN_WORDS DISTINCT words —
  // "good good good" is one word wearing a trench coat — and at least two
  // CONTENT words. Stopword-only lines ("you are so", "you are very", ...)
  // used to farm full points with zero compliments: the echo check compares
  // content sets, and empty sets never echo.
  if (complimentRefusal(trimmed) !== null) return state;
  return {
    ...state,
    mode: 'pass',
    pending: { text: trimmed, by: state.turn, call, atMs: state.t },
  };
}

/**
 * The partner confirms they hold the phone: the veil lifts and the line can be rated.
 * Rating before this is refused, so the writer cannot rate their own line in one motion.
 */
export function confirmPass(state: RallyState): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || state.mode !== 'pass' || !state.pending) return state;
  return { ...state, mode: 'rate' };
}

/**
 * The partner rates the pending line 1–3. Points are the heat, +1 when the writer's
 * hidden call matched. A scorching rating spends the rater's one token; with none
 * left it is refused — save it or spend it is the rater's decision. The rater
 * becomes the next writer. Reaching RALLY_GOAL ends the run as a win immediately.
 */
export function rateCompliment(state: RallyState, heat: Heat): RallyState {
  if (state.phase !== 'run' || state.outcome !== 'running' || state.mode !== 'rate' || !state.pending) return state;
  if (heat !== 1 && heat !== 2 && heat !== 3) return state;
  const pending = state.pending;
  const ratedBy = otherSeat(pending.by);
  if (heat === 3 && state.scorchingLeft[ratedBy] <= 0) return state;
  // ANTI-CONVENTION: a line that repeats — or nearly repeats — an earlier rated
  // line is priced as an echo: 1 point, no call bonus, whatever heat it is
  // given. Copy-pasting the same three gibberish words used to farm 3 a line,
  // and varying one token per line ('aaa bbb c1', 'aaa bbb c2', ...) farmed
  // the same way past an exact-match check. Near-duplicate is a Jaccard
  // overlap of at least half the COMBINED content (shared / union >= 0.5):
  // the old overlap-coefficient test (shared >= half the SMALLER line)
  // echo-priced honest lines that merely returned to a theme — two lines
  // sharing 'laugh' and 'morning' among four content words each scored 1.
  // Vary-one-token farming (2 shared of 3+3, Jaccard 0.5) still echoes.
  // Wholly fresh wording every line is indistinguishable from honest
  // variety; the partner's rating gates that.
  const wordsOf = (t: string) => new Set(complimentWords(t));
  const contentOf = (t: string) => new Set(complimentContentWords(t));
  const pendingWords = wordsOf(pending.text);
  const pendingContent = contentOf(pending.text);
  const echo = state.compliments.some((c) => {
    const priorWords = wordsOf(c.text);
    if (priorWords.size === pendingWords.size && [...pendingWords].every((w) => priorWords.has(w))) return true;
    const priorContent = contentOf(c.text);
    const shared = [...pendingContent].filter((w) => priorContent.has(w)).length;
    const union = pendingContent.size + priorContent.size - shared;
    return shared >= 2 && union > 0 && shared / union >= 0.5;
  });
  const bonus = !echo && pending.call === heat;
  const points = echo ? 1 : heat + (bonus ? 1 : 0);
  const compliment: Compliment = { ...pending, heat, bonus, ratedBy };
  const compliments = [...state.compliments, compliment];
  const score = state.score + points;
  const lastRating: LastRating = { text: pending.text, by: pending.by, ratedBy, heat, call: pending.call, bonus, points };
  const reached = score >= RALLY_GOAL;
  return {
    ...state,
    compliments,
    score,
    // an echo-priced line does not burn the rater's scorching token: the
    // rater spent it in good faith on a line the pricing then flattened to
    // 1 point — the token is for a line that actually lands scorching
    scorchingLeft: heat === 3 && !echo ? { ...state.scorchingLeft, [ratedBy]: state.scorchingLeft[ratedBy] - 1 } : state.scorchingLeft,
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
