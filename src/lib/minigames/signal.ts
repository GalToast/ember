/**
 * Signal — read the evidence, not your partner's taste.
 *
 * v1 of this game asked both players to describe how a prompt FEELS and scored how closely their dials matched.
 * `docs/games-critique.md` called that what it was: a guess dressed as a game, because nothing in front of a
 * player let them infer a dial. There was no correct answer and therefore no skill.
 *
 * v2 keeps the veil and the three dials, and changes what they are FOR: every prompt has a hidden target
 * reading, and each player is told only PART of it. One of you is told heat and pace and must infer closeness;
 * the other is told pace and closeness and must infer heat. You each set all three, and the app scores against
 * the TARGET. Agreement between the two of you is now a consequence of both reading well, not the goal.
 *
 * Pure: no DOM, no clock, no storage.
 *
 * Scope note: the pool is PROMPTS, not cards. Whether a game may deal a card is decision D2; until it is
 * answered this game touches no deck and no consent surface.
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

export interface Prompt {
  text: string;
  /** the reading the prompt actually implies — the thing both players are trying to land on */
  target: Readings;
}

/**
 * Twelve moments, each with a target reading. The targets are authored, not derived: a hospital corridor at 2am
 * is not "hot", and a wedding drive home is. That is what makes the inference possible.
 */
export const PROMPTS: Prompt[] = [
  { text: 'The first night in a new flat, with nothing unpacked.', target: { heat: 4, pace: 2, closeness: 5 } },
  { text: 'A Sunday with no plans and no phones.', target: { heat: 3, pace: 1, closeness: 4 } },
  { text: 'Dinner with the people who raised you.', target: { heat: 2, pace: 2, closeness: 3 } },
  { text: 'The drive home after a good wedding.', target: { heat: 7, pace: 3, closeness: 5 } },
  { text: 'A week apart, for work.', target: { heat: 5, pace: 2, closeness: 4 } },
  { text: 'The morning after an argument neither of you finished.', target: { heat: 3, pace: 4, closeness: 2 } },
  { text: 'A cheap hotel with a bad view.', target: { heat: 6, pace: 3, closeness: 4 } },
  { text: 'The last day of a holiday.', target: { heat: 5, pace: 2, closeness: 4 } },
  { text: 'A hospital corridor at two in the morning.', target: { heat: 1, pace: 5, closeness: 5 } },
  { text: 'Money that is tighter than you said out loud.', target: { heat: 4, pace: 3, closeness: 3 } },
  { text: 'The first time you said it.', target: { heat: 6, pace: 2, closeness: 5 } },
  { text: 'A party where you only know each other.', target: { heat: 5, pace: 4, closeness: 3 } },
];

export const ROUNDS = 4;

/** Land this many of the 36 dial-readings and you have done what the game asked. INTERNAL, never rendered. */
export const GOAL_POINTS = 24;

/**
 * THE ACTS (docs/games-structure.md). Escalation is not a timer here — it is LESS EVIDENCE. In the warm-up you
 * are told two dials and infer one; from round three you are told ONE and infer two. The same prompt becomes
 * materially harder without changing the words.
 */
export interface Act {
  n: 1 | 2;
  label: string;
  told: Dial[];
}

export const ACTS: Act[] = [
  { n: 1, label: 'Warm-up', told: ['heat', 'pace'] },
  { n: 2, label: 'Thin air', told: ['pace'] },
];

export function actForRound(roundIndex: number): Act {
  return roundIndex >= 2 ? ACTS[1] : ACTS[0];
}

/**
 * Which dials each player is TOLD. The one they are not told is the one they must infer, and the two players
 * infer different dials — which is the conversation the game exists to start.
 */
/** Who is told what, inside an act: the two players are told DIFFERENT dials, always. */
export function toldFor(who: 'a' | 'b', act: Act): Dial[] {
  if (act.n === 1) return who === 'a' ? ['heat', 'pace'] : ['pace', 'closeness'];
  // thin air: one dial each, and still not the same one
  return who === 'a' ? ['pace'] : ['closeness'];
}

/** What each player must infer: everything they were not told. */
export function inferredFor(who: 'a' | 'b', act: Act): Dial[] {
  const told = toldFor(who, act);
  return DIAL_ORDER.filter((d) => !told.includes(d));
}

export type Phase = 'intro' | 'a' | 'veil' | 'b' | 'reveal' | 'end';

export interface SignalRound {
  promptIndex: number;
  a: Readings | null;
  b: Readings | null;
  /** per-dial points against the TARGET: exact 3, one step away 2, anything else 0 */
  score: Partial<Record<Dial, number>> | null;
  /** for the reveal: the dial the pair was furthest from the target on */
  missed: Dial | null;
}

export interface SignalState {
  phase: Phase;
  roundIndex: number;
  rounds: SignalRound[];
  /** what the CURRENT player has dialled so far */
  draft: Readings;
}

const clamp = (dial: Dial, value: number) => {
  const r = DIALS[dial];
  return Math.max(r.min, Math.min(r.max, Math.round(value)));
};

const mid = (dial: Dial) => Math.round((DIALS[dial].min + DIALS[dial].max) / 2);

/** A fresh draft starts at the mid-point of each dial — no evidence applied yet. */
export function neutralReadings(): Readings {
  return { heat: mid('heat'), pace: mid('pace'), closeness: mid('closeness') };
}

/** What a player is shown before they infer: the prompt, the dials they were told, and the one they were not. */
export function evidenceFor(
  prompt: Prompt,
  who: 'a' | 'b',
  roundIndex = 0,
): { told: Partial<Readings>; infer: Dial[]; act: Act } {
  const act = actForRound(roundIndex);
  const told: Partial<Readings> = {};
  for (const dial of toldFor(who, act)) told[dial] = prompt.target[dial];
  return { told, infer: inferredFor(who, act), act };
}

export function currentPrompt(state: SignalState): Prompt {
  const r = state.rounds[state.roundIndex];
  return PROMPTS[r?.promptIndex ?? 0];
}

export function initSignal(seed = 0): SignalState {
  return { phase: 'intro', roundIndex: 0, rounds: [], draft: neutralReadings() };
}

export function beginSignal(state: SignalState, seed = 0): SignalState {
  const promptIndex = Math.abs(Math.floor(seed)) % PROMPTS.length;
  return {
    ...state,
    phase: 'a',
    roundIndex: 0,
    rounds: [{ promptIndex, a: null, b: null, score: null, missed: null }],
    draft: neutralReadings(),
  };
}

export function setDial(state: SignalState, dial: Dial, value: number): SignalState {
  if (state.phase !== 'a' && state.phase !== 'b') return state;
  return { ...state, draft: { ...state.draft, [dial]: clamp(dial, value) } };
}

/** Commit the active player's readings. A hands over; B reveals. */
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
  round.score = scoreRound(PROMPTS[round.promptIndex].target, state.draft);
  round.missed = worstDial(PROMPTS[round.promptIndex].target, state.draft);
  rounds[i] = round;
  return { ...state, phase: 'reveal', rounds };
}

export function passVeil(state: SignalState): SignalState {
  if (state.phase !== 'veil') return state;
  return { ...state, phase: 'b', draft: neutralReadings() };
}

/** The run's verdict: did the pair land enough readings to have done what was asked. */
export function won(state: SignalState): boolean {
  return total(state) >= GOAL_POINTS;
}

export function nextRound(state: SignalState, seed = 0): SignalState {
  if (state.phase !== 'reveal') return state;
  const next = state.roundIndex + 1;
  if (next >= ROUNDS) return { ...state, phase: 'end' };
  const promptIndex = PROMPTS.length - 1 - ((Math.abs(Math.floor(seed)) + next * 5) % PROMPTS.length);
  return {
    ...state,
    phase: 'a',
    roundIndex: next,
    rounds: [...state.rounds, { promptIndex, a: null, b: null, score: null, missed: null }],
    draft: neutralReadings(),
  };
}

/**
 * Per-dial scoring AGAINST THE TARGET: exact = 3, one step = 2, anything else = 0. A dial that is far off is
 * worth nothing rather than negative — the game measures how well you read, it does not punish.
 */
export function scoreRound(target: Readings, given: Readings): Record<Dial, number> {
  const out = {} as Record<Dial, number>;
  for (const d of DIAL_ORDER) {
    const delta = Math.abs(target[d] - given[d]);
    out[d] = delta === 0 ? 3 : delta === 1 ? 2 : 0;
  }
  return out;
}

export function worstDial(target: Readings, given: Readings): Dial {
  let worst: Dial = DIAL_ORDER[0];
  let biggest = -1;
  for (const d of DIAL_ORDER) {
    const delta = Math.abs(target[d] - given[d]);
    if (delta > biggest) {
      biggest = delta;
      worst = d;
    }
  }
  return worst;
}

export const ROUND_MAX = 9;
export const GAME_MAX = ROUND_MAX * ROUNDS;

/** INTERNAL: the aggregate exists for the reducer's invariants and must never be rendered to the couple. */
export function total(state: SignalState): number {
  let sum = 0;
  for (const r of state.rounds) {
    if (!r.score) continue;
    for (const d of DIAL_ORDER) sum += r.score[d] ?? 0;
  }
  return sum;
}

export interface Agreement {
  exact: number;
  near: number;
  played: number;
}

/** Counts, not an index: how many dial readings landed on the target, out of how many were played. */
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

/** How close the two players were to EACH OTHER — a consequence of both reading well, shown for interest only. */
export function betweenThem(state: SignalState): { dial: Dial; gap: number } | null {
  const played = state.rounds.filter((r) => r.a && r.b);
  if (!played.length) return null;
  const last = played[played.length - 1];
  const gap = {} as Record<Dial, number>;
  for (const d of DIAL_ORDER) gap[d] = Math.abs((last.a as Readings)[d] - (last.b as Readings)[d]);
  let worst: Dial = DIAL_ORDER[0];
  for (const d of DIAL_ORDER) if (gap[d] > gap[worst]) worst = d;
  return { dial: worst, gap: gap[worst] };
}

/** The closing line: a count of readings that landed, and a question. Never a verdict, never an index. */
export function closingLine(state: SignalState): string {
  const { exact, played } = agreement(state);
  if (played === 0) return 'Nothing was played: 0 readings landed.';
  if (exact === played) return `Every reading landed — ${exact} of ${played}. The interesting part is what you both assumed it meant.`;
  if (exact >= played / 2) return `${exact} of ${played} readings landed on the target. The rest is where you two read the moment differently.`;
  return `${exact} of ${played} readings landed. You are both describing a different evening from the one the prompt named.`;
}

/** The dial to talk about: the one furthest from what the prompt implied. */
export function missedLine(state: SignalState): string | null {
  const last = state.rounds[state.rounds.length - 1];
  if (!last || !last.score || !last.missed || !last.b) return null;
  const prompt = PROMPTS[last.promptIndex];
  const d = last.missed;
  const delta = Math.abs(prompt.target[d] - last.b[d]);
  if (delta === 0) return null;
  return `On ${d} the moment reads ${prompt.target[d]}; you both went ${last.b[d]} apart from it by ${delta}.`;
}
