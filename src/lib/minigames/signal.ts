/**
 * Signal — one of you MEANS something, the other reads it.
 *
 * v3, after an outside critique that named the real fault in v2: the app held the target, so the pair were
 * co-guessing a stranger's taste rather than reading each other. In Wavelength the psychic chooses the clue for
 * a target they set — the creative act and the risk are the mechanic. This is that shape.
 *
 * Each round one player is the PSYCHIC: they see the prompt, and they SET the three dials to mean what they
 * think the prompt means. Then the phone changes hands. The GUESSER is shown the prompt and only SOME of the
 * psychic's dials — one in the early acts, two later… no: fewer and fewer — and must infer the rest.
 *
 * The app no longer knows the answer. The psychic does. A bad score has a face attached to it.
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
  // closeness 1..7 (fix300 #22): at 1..5 the only full-value readings were
  // 2 and 4 (1/5 rails, 3 neutral, all capped), so the two-round repeat
  // pricing made an honest exact run mathematically unable to reach 18 —
  // every closeness sequence either repeated or hit a cap. 1..7 gives four
  // full-value readings (2,3,5,6) to vary across four prompts.
  closeness: { min: 1, max: 7, low: 'playful', high: 'intimate' },
};

export const DIAL_ORDER: Dial[] = ['heat', 'pace', 'closeness'];

export type Readings = Record<Dial, number>;

/** The prompts are shared language only — the MEANING is now supplied by a player, not by the app. */
export const PROMPTS: string[] = [
  'The first night in a new flat, with nothing unpacked.',
  'A Sunday with no plans and no phones.',
  'Dinner with the people who raised you.',
  'The drive home after a good wedding.',
  'A week apart, for work.',
  'The morning after an argument neither of you finished.',
  'A cheap hotel with a bad view.',
  'The last day of a holiday.',
  'A hospital corridor at two in the morning.',
  'Money that is tighter than you said out loud.',
  'The first time you said it.',
  'A party where you only know each other.',
  'The kitchen at midnight, both of you still awake.',
  'A gift you have not given yet.',
  'The song that was playing when you met.',
  'A bill neither of you expected.',
  'Your partner asleep on the couch, mid-film.',
  'The last message you sent each other.',
  'A door you keep meaning to fix.',
  'The photograph you would save from a fire.',
  'Breakfast after a night neither of you slept.',
  'A secret you have not told anyone else.',
  'The drive to see family at the holidays.',
  'An empty house for one whole weekend.',
];

export const ROUNDS = 4;

/**
 * How many of the psychic's dials the guesser is TOLD, per round. It tightens as the run goes on: first you read
 * your partner with two thirds of their answer in front of you, then with one.
 */
export function hintsForRound(roundIndex: number): Dial[] {
  // two hints in the warm-up, one in the bare act — so the guesser has to infer one dial, then two
  if (roundIndex >= 2) return ['pace'];
  return ['heat', 'pace'];
}

/** The dials the guesser must actually infer. These are the only ones that score. */
export function hiddenForRound(roundIndex: number): Dial[] {
  const hints = hintsForRound(roundIndex);
  return DIAL_ORDER.filter((d) => !hints.includes(d));
}

export type Act = { n: 1 | 2; label: string };
export function actForRound(roundIndex: number): Act {
  return roundIndex >= 2 ? { n: 2, label: 'Bare hints' } : { n: 1, label: 'Warm-up' };
}

export type Phase = 'intro' | 'psychic' | 'veil' | 'guess' | 'reveal' | 'end';
export type Who = 'a' | 'b';

export interface SignalRound {
  promptIndex: number;
  /** whose meaning this round is */
  psychic: Who;
  /** what the psychic set — the truth for this round */
  target: Readings | null;
  /** what the guesser inferred */
  guess: Readings | null;
  /** per-dial points, only for the dials the guesser was not told */
  score: Partial<Record<Dial, number>> | null;
}

export interface SignalState {
  phase: Phase;
  roundIndex: number;
  rounds: SignalRound[];
  /** what the active player is dialling now */
  draft: Readings;
}

const clamp = (dial: Dial, value: number) => {
  const r = DIALS[dial];
  return Math.max(r.min, Math.min(r.max, Math.round(value)));
};
const mid = (dial: Dial) => Math.round((DIALS[dial].min + DIALS[dial].max) / 2);

export function neutralReadings(): Readings {
  return { heat: mid('heat'), pace: mid('pace'), closeness: mid('closeness') };
}

export function currentRound(state: SignalState): SignalRound {
  return state.rounds[state.roundIndex];
}

export function currentPrompt(state: SignalState): string {
  return PROMPTS[currentRound(state).promptIndex] ?? PROMPTS[0];
}

export function initSignal(seed = 0): SignalState {
  return { phase: 'intro', roundIndex: 0, rounds: [], draft: neutralReadings() };
}

/** The psychic alternates every round, so both of you get to be the one being read. */
export function psychicFor(roundIndex: number): Who {
  return roundIndex % 2 === 0 ? 'a' : 'b';
}

/**
 * The prompt a round deals: four DISTINCT prompts (fix300 #22). Rounds 2-3
 * used to re-deal rounds 0-1's prompts, and the reveal had already shown
 * both meanings — scoring zero for the first half and simply recalling the
 * revealed dials on the re-deal banked 14, over GOAL, without reading
 * anyone. A fresh prompt every round means every point is a read, not a
 * memory test.
 *
 * Overflow: the old deal was base + fixed offsets [0,5,2,7] mod 12, so
 * there were exactly TWELVE possible runs — see one prompt and the other
 * three were determined. The pool is now shuffled by the seed (mulberry32,
 * same as Cascade's deck) and rounds take the first four: distinct by
 * construction, and no prompt predicts its run-mates.
 */
export function promptIndexFor(seed: number, roundIndex: number): number {
  const n = PROMPTS.length;
  const order = Array.from({ length: n }, (_, i) => i);
  let a = (Math.floor(seed) * 2654435761) >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const r = Math.max(0, Math.min(ROUNDS - 1, Math.floor(roundIndex)));
  return order[r];
}

export function beginSignal(state: SignalState, seed = 0): SignalState {
  const promptIndex = promptIndexFor(seed, 0);
  return {
    ...state,
    phase: 'psychic',
    roundIndex: 0,
    draft: neutralReadings(),
    rounds: [{ promptIndex, psychic: psychicFor(0), target: null, guess: null, score: null }],
  };
}

export function setDial(state: SignalState, dial: Dial, value: number): SignalState {
  if (state.phase !== 'psychic' && state.phase !== 'guess') return state;
  // A dial the guesser was TOLD is evidence, not an input: it is fixed at the psychic's
  // value and cannot be moved, so the reveal can never show a "read" nobody made.
  if (state.phase === 'guess' && hintsForRound(state.roundIndex).includes(dial)) return state;
  return { ...state, draft: { ...state.draft, [dial]: clamp(dial, value) } };
}

/** The psychic commits their meaning. The draft is wiped: the meaning now lives only
 *  in the round, so no surface (or resumed save) can show it during the handover. */
export function commitPsychic(state: SignalState): SignalState {
  if (state.phase !== 'psychic') return state;
  const rounds = state.rounds.slice();
  rounds[state.roundIndex] = { ...rounds[state.roundIndex], target: state.draft };
  return { ...state, phase: 'veil', rounds, draft: neutralReadings() };
}

export function passVeil(state: SignalState): SignalState {
  if (state.phase !== 'veil') return state;
  // The guesser starts from neutral on the dials they must read, with the told dials
  // pre-filled at the psychic's values — the only part of the meaning they may see.
  const draft = neutralReadings();
  const target = currentRound(state).target;
  if (target) for (const d of hintsForRound(state.roundIndex)) draft[d] = target[d];
  return { ...state, phase: 'guess', draft };
}

/**
 * The guesser commits. Scoring counts ONLY the dials they were not told: copying a hint is not reading a person.
 * The told dials were pre-filled into their draft by passVeil, so the recorded guess is honest on every dial.
 */
export function commitGuess(state: SignalState): SignalState {
  if (state.phase !== 'guess') return state;
  const i = state.roundIndex;
  const round = state.rounds[i];
  if (!round.target) return state;
  // ANTI-CONVENTION window, per hidden dial: a hidden dial set to the SAME
  // value as the previous round is a convention, not a meaning — capped at 1.
  // The old check compared the ENTIRE meaning, so alternating the unscored
  // pace hint (2,4,2,4) while holding the scored dials constant evaded the
  // cap and farmed 18/18. Pace is shown, not scored; varying it must not
  // launder a fixed hidden meaning. The window is the previous TWO rounds
  // (fix300 #22): pricing only the immediately previous round let an
  // alternating convention (meaning A, B, A, B with exact guesses) farm
  // 18/18 — each round differed from its predecessor. A hidden dial that
  // repeats its value from either of the last two rounds is a convention
  // cycle, capped at 1; a meaning that follows the prompt keeps paying.
  // An UNTOUCHED guess is priced the same way: a hidden dial left at the
  // neutral starting value caps at 1, so sitting on the draft against a
  // near-neutral meaning (one step away on every dial, 2 points each) no
  // longer banks the goal untouched.
  const prevTargets = [state.rounds[i - 1]?.target, state.rounds[i - 2]?.target].filter(Boolean);
  const neutral = neutralReadings();
  const scored: Partial<Record<Dial, number>> = {};
  for (const d of hiddenForRound(i)) {
    const points = scoreDialFor(d, round.target[d], state.draft[d]);
    const repeatedDial = prevTargets.some((t) => t![d] === round.target![d]);
    const untouchedGuess = state.draft[d] === neutral[d];
    scored[d] = repeatedDial || untouchedGuess ? Math.min(points, 1) : points;
  }
  const rounds = state.rounds.slice();
  rounds[i] = { ...round, guess: state.draft, score: scored };
  return { ...state, phase: 'reveal', rounds, draft: neutralReadings() };
}

export function nextRound(state: SignalState, seed = 0): SignalState {
  if (state.phase !== 'reveal') return state;
  const next = state.roundIndex + 1;
  if (next >= ROUNDS) return { ...state, phase: 'end' };
  const promptIndex = promptIndexFor(seed, next);
  return {
    ...state,
    phase: 'psychic',
    roundIndex: next,
    draft: neutralReadings(),
    rounds: [...state.rounds, { promptIndex, psychic: psychicFor(next), target: null, guess: null, score: null }],
  };
}

/** Score a single prediction: exact 3, one step 2, else 0. Exported for the tests and the surface. */
export function scoreDial(target: number, guess: number): number {
  const delta = Math.abs(target - guess);
  return delta === 0 ? 3 : delta === 1 ? 2 : 0;
}

/**
 * ANTI-CONVENTION pricing: landing exactly on NEUTRAL or on a RAIL (either end
 * of the dial) is worth 1, not 3. Neutral is where both drafts start, so a
 * pair that touches nothing used to score a perfect 18/18; slamming every
 * dial to max (or min) on both sides did the same. Both are conventions,
 * priced like ones: six hidden dials x 1 = 6, under GOAL. Meaning something
 * specific — off-centre and off the rails — and being read there pays full.
 */
export function scoreDialFor(dial: Dial, target: number, guess: number): number {
  // The cap covers the whole convention TARGET, not just the exact hit:
  // pricing only the exact read at 1 made missing a rail by one (10 vs 9)
  // pay 2 — more than reading it exactly. A convention meaning pays at
  // most 1 however close the read lands, so exact never pays less than near.
  if (target === mid(dial) || target === DIALS[dial].min || target === DIALS[dial].max) {
    return Math.min(scoreDial(target, guess), 1);
  }
  return scoreDial(target, guess);
}

/**
 * How a read is LABELLED at the reveal: by the GAP, never by the points.
 * A priced exact read (neutral/rail/repeat, 1 point) used to render "far"
 * because the label keyed off the score — "6 · 6 — far". The label says how
 * close the read was; the points say what it banked.
 */
export function readLabel(target: number, guess: number): 'exact' | 'one step' | 'far' {
  const gap = Math.abs(target - guess);
  return gap === 0 ? 'exact' : gap === 1 ? 'one step' : 'far';
}

export interface Run {
  /** hidden dials the guesser landed exactly */
  exact: number;
  /** hidden dials within one step */
  near: number;
  /** hidden dials that were played at all */
  attempted: number;
  /** the loudest miss: the dial with the biggest gap across the run */
  worst: { dial: Dial; gap: number } | null;
}

/** Counts, not an index. Every number here is a count of dials, and the worst gap is named. */
export function run(state: SignalState): Run {
  let exact = 0;
  let near = 0;
  let attempted = 0;
  let worst: Run['worst'] = null;
  for (let i = 0; i < state.rounds.length; i++) {
    const r = state.rounds[i];
    if (!r.score || !r.target || !r.guess) continue;
    for (const d of hiddenForRound(i)) {
      attempted++;
      const gap = Math.abs(r.target[d] - r.guess[d]);
      // Count by the GAP, not the points: a priced exact read (rail/neutral/
      // repeat, 1 point) IS an exact read — keying off score===3 reported
      // "0 landed" for a run of exact reads that were merely priced.
      if (gap === 0) exact++;
      else if (gap === 1) near++;
      if (!worst || gap > worst.gap) worst = { dial: d, gap };
    }
  }
  return { exact, near, attempted, worst };
}

/** The goal: land most of the hidden dials exactly. A run you can miss. */
export function goalPoints(state: SignalState): number {
  return state.rounds.reduce(
    (sum, r) => sum + (r.score ? Object.values(r.score).reduce((a, b) => a + (b ?? 0), 0) : 0),
    0,
  );
}

export const GOAL = 12;

export function won(state: SignalState): boolean {
  return goalPoints(state) >= GOAL;
}

export function closingLine(state: SignalState): string {
  const r = run(state);
  if (!r.attempted) return 'Nothing was played: 0 readings landed.';
  if (r.exact === r.attempted) return `Every hidden reading landed — ${r.exact} of ${r.attempted}. You two mean the same things.`;
  if (r.exact >= r.attempted / 2) return `${r.exact} of ${r.attempted} hidden readings landed. The rest is where you two mean something different by the same words.`;
  return `${r.exact} of ${r.attempted} hidden readings landed. You are reading a person, and tonight you read a different one.`;
}

/** The dial to talk about: the biggest gap between meaning and reading across the run. */
export function gapLine(state: SignalState): string | null {
  const r = run(state);
  if (!r.worst || r.worst.gap === 0) return null;
  return `The widest gap was ${r.worst.dial}: ${r.worst.gap} apart.`;
}
