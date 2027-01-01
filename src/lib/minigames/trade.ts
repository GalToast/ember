/**
 * Trade — the only game in the roster where the two of you have to talk to reach a decision.
 *
 * Each partner is dealt three prompts and ranks them privately, in the order they would actually want to live
 * them. Then both orderings are revealed and the pair get sixty seconds to agree on ONE. What they agree on is
 * the round; how they got there is the game.
 *
 * Pure: no DOM, no storage, no clock. The component feeds elapsed time and picks; this module decides.
 * Scoring is honest by construction: rankings are the values, both players must clear the bar, the clock
 * starts when talking starts, and settling takes both seats.
 *
 * Scope note: the pool is PROMPTS, not cards. Whether a game may deal a card is decision D2; until it is
 * answered this game touches no deck and no consent surface.
 */

export type PromptId = string;

export interface Prompt {
  id: PromptId;
  text: string;
}

/** Twenty-four prompts, so a deal of three rarely repeats across rounds. Situations, not instructions. */
export const PROMPTS: Prompt[] = [
  { id: 'p01', text: 'A weekend with no phones and no plans.' },
  { id: 'p02', text: 'Dinner at the place you cannot afford.' },
  { id: 'p03', text: 'A long drive with nothing to listen to but each other.' },
  { id: 'p04', text: 'The first night in a city neither of you knows.' },
  { id: 'p05', text: 'A rainy Sunday indoors with the curtains shut.' },
  { id: 'p06', text: 'A party where you only know each other.' },
  { id: 'p07', text: 'Breakfast at six, before anyone else is awake.' },
  { id: 'p08', text: 'A walk that turns into four hours.' },
  { id: 'p09', text: 'The cinema, back row, film nobody wants to see.' },
  { id: 'p10', text: 'A cheap hotel with a balcony and a bad view.' },
  { id: 'p11', text: 'Cooking something that takes all afternoon.' },
  { id: 'p12', text: 'A beach in winter, coats on.' },
  { id: 'p13', text: 'The same bar you went to on your first night.' },
  { id: 'p14', text: 'A train journey with a picnic.' },
  { id: 'p15', text: 'Staying in and finally watching the thing.' },
  { id: 'p16', text: 'A market at eight in the morning.' },
  { id: 'p17', text: 'The drive home after a good wedding.' },
  { id: 'p18', text: 'A hotel room with terrible wallpaper.' },
  { id: 'p19', text: 'A gig you both feel too old for.' },
  { id: 'p20', text: 'Nothing at all, for a whole afternoon.' },
  { id: 'p21', text: 'A museum you have both walked past for years.' },
  { id: 'p22', text: 'The last table in a restaurant about to close.' },
  { id: 'p23', text: 'A swim in water that is too cold.' },
  { id: 'p24', text: 'A late-night walk with no destination.' },
];

export const PROMPTS_BY_ID: Record<PromptId, Prompt> = Object.fromEntries(PROMPTS.map((p) => [p.id, p]));

export type Phase = 'intro' | 'rank' | 'veil' | 'negotiate' | 'play' | 'end';

/** How long the pair get to agree, once both orderings are open. */
export const NEGOTIATE_MS = 60_000;
export const ROUNDS = 3;
export const DEAL_SIZE = 3;

/**
 * THE RUN'S TARGET. Your ranking IS your value list: 1st is worth 3, 2nd 2, 3rd 1 — no dealt number table
 * to disclose and maximise. EACH of you must bank EACH_GOAL of a possible 9 (fix300 #23).
 *
 * The old echo discount (identical/near-identical rankings paid one less)
 * inverted the game: a couple who honestly wanted the same things banked
 * 6/6 and were GUARANTEED to lose to the goal of 7, while fabricated
 * distance-2 rankings alternating the beneficiary banked 8/7 and won every
 * seed. Agreement is the best outcome this game can produce, so it pays
 * full (3+3); the manufactured version is priced at the presentation layer
 * instead — each seat is shown the deal in a different order
 * (presentationFor), so doing nothing no longer produces identical
 * rankings. The goal sits between the two lines: identical honest rankings
 * bank 9/9 and win, the fabricated alternation banks 8/7 and loses on the
 * weaker side, and simulated honest play (best compromise; rankings
 * correlated 40% of rounds, as partners' tastes are) wins ~76% — random
 * uncorrelated rankings ~37%, so the talk still matters.
 */
export const EACH_GOAL = 8;

export interface TradeAct {
  n: 1 | 2 | 3;
  label: string;
  /** how long the negotiation clock runs in this act */
  clockMs: number;
}

/** Three announced acts with rising pressure: the negotiation clock shrinks every round. */
export const CLOCK_BY_ROUND = [NEGOTIATE_MS, 45_000, 30_000] as const;
export const ACTS: TradeAct[] = [
  { n: 1, label: 'Warm-up', clockMs: CLOCK_BY_ROUND[0] },
  { n: 2, label: 'Pressure', clockMs: CLOCK_BY_ROUND[1] },
  { n: 3, label: 'Edge', clockMs: CLOCK_BY_ROUND[2] },
];
export function actForRound(roundIndex: number): TradeAct {
  return ACTS[Math.max(0, Math.min(ROUNDS - 1, Math.floor(roundIndex)))] ?? ACTS[0];
}
export function clockForRound(roundIndex: number): number {
  return actForRound(roundIndex).clockMs;
}

export type Outcome = 'free' | 'agreed' | 'expired';

/** What a prompt is worth to a player: where they ranked it. 1st = 3, 2nd = 2, 3rd = 1. */
export function rankPoints(order: PromptId[] | null, promptId: PromptId): number {
  const i = order?.indexOf(promptId) ?? -1;
  return i < 0 ? 0 : DEAL_SIZE - i;
}

/**
 * What a settled prompt pays each side: exactly where each of you ranked it.
 * No echo discount (fix300 #23) — identical rankings are agreement, not a
 * convention, and discounting them made honest agreement a guaranteed loss
 * while fabricated disagreement won. The do-nothing route to identical
 * rankings is closed by per-seat presentation order (presentationFor), not
 * by taxing the couple who actually agree.
 */
export function settledPoints(round: Round, promptId: PromptId): { a: number; b: number } {
  return {
    a: Math.max(1, rankPoints(round.a, promptId)),
    b: Math.max(1, rankPoints(round.b, promptId)),
  };
}

export interface Round {
  deal: PromptId[];
  /** player one's order, most wanted first */
  a: PromptId[] | null;
  b: PromptId[] | null;
  /** the prompt the round settled on; null while the clock is still running */
  pick: PromptId | null;
  outcome: Outcome | null;
  /** ms left on the negotiation clock, once it starts */
  msLeft: number;
  /** the clock runs from the reveal (second lock); talking is set then */
  talking: boolean;
  /** a proposed settlement awaiting the OTHER seat's confirmation */
  proposal: { id: PromptId; by: 0 | 1 } | null;
  /** what each player took from the settled prompt; null until the round settles */
  scored: { a: number; b: number } | null;
}

export interface TradeState {
  phase: Phase;
  /** the seed this run was dealt from — every round derives its deal + values from it */
  seed: number;
  roundIndex: number;
  rounds: Round[];
  /** the order the active player is building, most wanted first */
  draft: PromptId[];
  /** which player is ranking: 0 = one, 1 = two */
  ranker: 0 | 1;
  /** what EACH player must bank over the run */
  goal: number;
  /** set when the run ends: reached the goal or not */
  won: boolean | null;
  /** the round that contributed most to the final total (null when nothing scored) */
  decidedBy: number | null;
}

const shuffle = (ids: PromptId[], seed: number): PromptId[] => {
  const out = ids.slice();
  let s = Math.abs(Math.floor(seed)) || 1;
  for (let i = out.length - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** A deal: DEAL_SIZE distinct prompts, deterministic per seed + round. */
export function deal(seed: number, roundIndex: number): PromptId[] {
  // WITHOUT REPLACEMENT across the run (overflow): each round used to
  // shuffle the full 24 independently, so 87% of runs repeated a prompt
  // across rounds. One shuffle per run, rounds take consecutive slices —
  // nine distinct prompts, every run.
  const all = PROMPTS.map((p) => p.id);
  const mixed = shuffle(all, seed);
  const r = Math.max(0, Math.min(ROUNDS - 1, Math.floor(roundIndex)));
  return mixed.slice(r * DEAL_SIZE, r * DEAL_SIZE + DEAL_SIZE);
}

/**
 * The order one seat is SHOWN the deal (fix300 #23). Each seat gets a
 * different shuffle, so accepting the presented order untouched produces
 * two different rankings — identical rankings now mean both players
 * actually ranked the same way, which is agreement and pays full.
 * Deterministic per seed + round + seat; the two seats never share an order.
 */
export function presentationFor(seed: number, roundIndex: number, seat: 0 | 1): PromptId[] {
  const dealt = deal(seed, roundIndex);
  const shown = shuffle(dealt, seed + roundIndex * 977 + seat * 131 + 17);
  if (seat === 1) {
    const other = shuffle(dealt, seed + roundIndex * 977 + 17);
    if (shown.every((id, i) => id === other[i])) shown.push(shown.shift()!);
  }
  return shown;
}

export function initTrade(): TradeState {
  return { phase: 'intro', seed: 0, roundIndex: 0, rounds: [], draft: [], ranker: 0, goal: EACH_GOAL, won: null, decidedBy: null };
}

function freshRound(seed: number, roundIndex: number): Round {
  const dealIds = deal(seed, roundIndex);
  return {
    deal: dealIds,
    a: null,
    b: null,
    pick: null,
    outcome: null,
    msLeft: clockForRound(roundIndex),
    talking: false,
    proposal: null,
    scored: null,
  };
}

export function beginTrade(state: TradeState, seed: number): TradeState {
  return {
    ...state,
    phase: 'rank',
    seed,
    roundIndex: 0,
    ranker: 0,
    draft: [],
    goal: EACH_GOAL,
    won: null,
    decidedBy: null,
    rounds: [freshRound(seed, 0)],
  };
}

/**
 * Rank a prompt by moving it to a position. The draft must end up holding each dealt prompt exactly once, so
 * this is a reorder of a complete list, never a partial one: a half-built order is not a decision.
 */
export function rank(state: TradeState, promptId: PromptId, position: number): TradeState {
  if (state.phase !== 'rank') return state;
  const round = state.rounds[state.roundIndex];
  if (!round.deal.includes(promptId)) return state;
  const without = state.draft.filter((id) => id !== promptId);
  const at = Math.max(0, Math.min(without.length, Math.round(position)));
  without.splice(at, 0, promptId);
  return { ...state, draft: without };
}

/** Fill the draft with the remaining prompts in THIS SEAT's presentation
 *  order, so "I do not care" is still an answer — but a different one for
 *  each seat (fix300 #23): untouched drafts no longer agree by construction. */
export function completeDraft(state: TradeState): TradeState {
  if (state.phase !== 'rank') return state;
  const shown = presentationFor(state.seed, state.roundIndex, state.ranker);
  const missing = shown.filter((id) => !state.draft.includes(id));
  return { ...state, draft: [...state.draft, ...missing] };
}

/** Commit the active player's order. Player one hands over; player two opens the negotiation. */
export function commitRank(state: TradeState): TradeState {
  if (state.phase !== 'rank') return state;
  const complete = completeDraft(state);
  const round = complete.rounds[complete.roundIndex];
  if (complete.draft.length !== DEAL_SIZE) return complete;
  const rounds = complete.rounds.slice();
  if (complete.ranker === 0) {
    rounds[complete.roundIndex] = { ...round, a: complete.draft };
    return { ...complete, phase: 'veil', rounds, draft: [] };
  }
  const committed = { ...round, b: complete.draft };
  // The clock starts AT THE REVEAL. Rankings used to be shown with the clock
  // stopped until someone pressed "Start talking", so the pair negotiated
  // untimed and settled in a second — expiry never bit. Now the second lock
  // opens the negotiation already talking; a shared top settles free on the
  // spot, before any order is shown.
  if (committed.a?.length && committed.a[0] === committed.b[0]) {
    const pick = committed.a[0];
    rounds[complete.roundIndex] = { ...committed, pick, outcome: 'free', scored: settledPoints(committed, pick) };
    return { ...complete, phase: 'play', rounds, draft: [] };
  }
  rounds[complete.roundIndex] = { ...committed, talking: true };
  return { ...complete, phase: 'negotiate', rounds, draft: [] };
}

export function passVeil(state: TradeState): TradeState {
  if (state.phase !== 'veil') return state;
  return { ...state, phase: 'rank', ranker: 1, draft: [] };
}

/** If both top picks are the same, the round is settled before the clock starts. */
export function sameTop(state: TradeState): boolean {
  const r = state.rounds[state.roundIndex];
  return !!r?.a?.length && !!r?.b?.length && r.a[0] === r.b[0];
}

/** Legacy entry: negotiation now opens (clock running, or free-settled) inside
 * commitRank. Kept idempotent for callers that still tap through. */
export function openNegotiation(state: TradeState): TradeState {
  if (state.phase !== 'negotiate') return state;
  if (sameTop(state)) {
    const rounds = state.rounds.slice();
    const r = rounds[state.roundIndex];
    const pick = r.a![0];
    rounds[state.roundIndex] = { ...r, pick, outcome: 'free', scored: settledPoints(r, pick) };
    return { ...state, phase: 'play', rounds };
  }
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = { ...rounds[state.roundIndex], talking: true };
  return { ...state, rounds };
}

/** Advance the negotiation clock, which starts at the reveal. At zero the round expires and the fallback prompt plays. */
export function tick(state: TradeState, dtMs: number): TradeState {
  if (state.phase !== 'negotiate') return state;
  const round = state.rounds[state.roundIndex];
  if (!round.talking) return state;
  const msLeft = Math.max(0, round.msLeft - dtMs);
  if (msLeft > 0) {
    const rounds = state.rounds.slice();
    rounds[state.roundIndex] = { ...round, msLeft };
    return { ...state, rounds };
  }
  const rounds = state.rounds.slice();
  const pick = fallbackPick(round);
  // EXPIRY COSTS. It used to play the fallback AND score both sides, so failing to agree cost nothing — the clock
  // was decoration, and three of five outside critics named it as the biggest structural weakness in the set.
  // The round still plays (the night never dead-ends), but neither of you takes its value.
  rounds[state.roundIndex] = { ...round, msLeft: 0, pick, outcome: 'expired', scored: null };
  return { ...state, phase: 'play', rounds };
}

/**
 * An expired round still plays something: the prompt that BOTH put highest in their own order. That is stated
 * up front on the clock, so expiry is an outcome the pair can see coming, not a punishment.
 */
export function fallbackPick(round: Round): PromptId {
  const a = round.a ?? [];
  const b = round.b ?? [];
  // The prompt highest in BOTH orders, measured as the smallest combined rank. My first version returned the
  // top of B's list if it appeared in A at all, which is not "highest in both" — it let one player's first
  // choice win on a tie of shared indifference.
  let best: PromptId | null = null;
  let bestScore = Infinity;
  for (const id of round.deal) {
    const ia = a.indexOf(id);
    const ib = b.indexOf(id);
    if (ia === -1 && ib === -1) continue;
    const score = (ia === -1 ? 99 : ia) + (ib === -1 ? 99 : ib);
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best ?? round.deal[0];
}

/** Propose a settlement, or confirm the other seat's proposal by naming the same prompt. One seat alone
 * cannot settle: a proposal only lands when the OTHER seat agrees to it. Naming a different prompt is a
 * counter-proposal and replaces the pending one. */
export function settle(state: TradeState, promptId: PromptId, seat: 0 | 1 = 0): TradeState {
  if (state.phase !== 'negotiate') return state;
  const round = state.rounds[state.roundIndex];
  if (!round.talking || !round.deal.includes(promptId)) return state;
  const rounds = state.rounds.slice();
  if (round.proposal?.id === promptId && round.proposal.by !== seat) {
    rounds[state.roundIndex] = {
      ...round,
      pick: promptId,
      outcome: 'agreed',
      proposal: null,
      scored: settledPoints(round, promptId),
    };
    return { ...state, phase: 'play', rounds };
  }
  rounds[state.roundIndex] = { ...round, proposal: { id: promptId, by: seat } };
  return { ...state, rounds };
}

/** Play the picked prompt. The round's prompt is handed back to the surface, which frames it. */
export function playRound(state: TradeState): TradeState {
  if (state.phase !== 'play') return state;
  const next = state.roundIndex + 1;
  if (next >= ROUNDS) {
    const progress = goalProgress(state);
    return { ...state, phase: 'end', won: progress.hit, decidedBy: decidingRoundIndex(state) };
  }
  return {
    ...state,
    phase: 'rank',
    roundIndex: next,
    ranker: 0,
    draft: [],
    rounds: [...state.rounds, freshRound(state.seed, next)],
  };
}

export interface Tally {
  free: number;
  agreed: number;
  expired: number;
  played: number;
  /** what each side took from the prompts they settled on */
  tookA: number;
  tookB: number;
}

export function tally(state: TradeState): Tally {
  const t: Tally = { free: 0, agreed: 0, expired: 0, played: 0, tookA: 0, tookB: 0 };
  for (const r of state.rounds) {
    if (!r.outcome) continue;
    t.played++;
    t[r.outcome]++;
    t.tookA += r.scored?.a ?? 0;
    t.tookB += r.scored?.b ?? 0;
  }
  return t;
}

/** Where the run stands: BOTH players must reach the goal — a combined total let one partner be sacrificed. */
export function goalProgress(state: TradeState): { a: number; b: number; total: number; goal: number; remaining: number; hit: boolean } {
  const t = tally(state);
  const goal = state.goal > 0 ? state.goal : EACH_GOAL;
  return {
    a: t.tookA,
    b: t.tookB,
    total: t.tookA + t.tookB,
    goal,
    remaining: Math.max(0, goal - t.tookA) + Math.max(0, goal - t.tookB),
    hit: t.tookA >= goal && t.tookB >= goal,
  };
}

/** The single beat that decided the run: the round that lifted the weaker side most. */
export function decidingRoundIndex(state: TradeState): number | null {
  let best: number | null = null;
  let bestScore = -1;
  state.rounds.forEach((r, i) => {
    if (!r.outcome) return;
    const score = Math.min(r.scored?.a ?? 0, r.scored?.b ?? 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

export type TradeOutcome = 'won' | 'lost';

export function outcomeOf(state: TradeState): TradeOutcome | null {
  if (state.phase !== 'end') return null;
  return (state.won ?? goalProgress(state).hit) ? 'won' : 'lost';
}

/** The payoff, named: what you built together and whether it reached the target. */
export function goalLine(state: TradeState): string {
  const p = goalProgress(state);
  if (p.hit) return `You banked ${p.a} and ${p.b} — both over ${p.goal}, you did it.`;
  return `You banked ${p.a} and ${p.b} of ${p.goal} each — ${p.remaining} short, not this time.`;
}

/** Counts and a question. No verdict, no index. */
export function closingLine(state: TradeState): string {
  const t = tally(state);
  if (!t.played) return 'No rounds were played.';
  if (t.free === t.played) return `You wanted the same thing first, all ${t.played} times.`;
  if (t.expired > 0) {
    return `${t.free} free pick${t.free === 1 ? '' : 's'}, ${t.agreed} agreed, ${t.expired} ran out of time and scored nothing. What was the one you would not give up?`;
  }
  return `${t.free} free pick${t.free === 1 ? '' : 's'} and ${t.agreed} agreed after talking. Which one did you have to be persuaded about?`;
}
