/**
 * Cascade — the SoulCycle DNA bent into two-player play.
 *
 * What came across from soul-cycle:
 *  - FRAGMENTS: every divergence between the two players is recorded as `category:choice`.
 *  - ANCHORS: a category that keeps recurring becomes an anchor, and anchors are SHOWN to the pair
 *    ("you two split on money every time") and appear more often. That is soul-cycle's promotion
 *    rule (a fragment seen in 2+ lives becomes an anchor) applied to disagreements instead of lives.
 *  - CRISIS UNDER A CLOCK: an event with two options and a shrinking window.
 *  - THE J-CURVE: the interval between events shrinks with the chain, so the run is calm and then
 *    suddenly not — same shape as the mortality curve, different subject.
 *  - DEATH IS THE END OF A RUN, not a fail state: the chain breaks, the record keeps the best.
 *
 * Pure and deterministic: no timers, no DOM, no storage. The component feeds it taps and elapsed
 * time; the tests feed it the same and assert the arithmetic.
 */

export type Category = 'money' | 'family' | 'time' | 'mess' | 'play' | 'work';

/**
 * Every option carries a STAKE. This is the difference between a coin flip and a decision: before stakes, both
 * options were free and matching was always correct, so the only question was "what will they press".
 *
 *  safe — matching grows the chain by one and restores nothing. Splitting costs 1 thread if both picks are safe.
 *  bold — matching grows the chain by TWO and gives a thread back. Splitting costs 2 threads if at least one pick is bold.
 *
 * So bold is only right when you think you are both going bold, and a pair that always plays safe bleeds threads
 * it can never earn back. That is the tension the game was missing.
 */
export type Stake = 'safe' | 'bold';

export interface CascadeEvent {
  id: string;
  category: Category;
  /** one short line: what is happening right now */
  text: string;
  /** exactly two options, both short enough to tap without reading twice */
  options: [string, string];
  /** one stake per option, same order */
  stakes: [Stake, Stake];
}

export type Phase = 'intro' | 'run' | 'beat' | 'result';

export interface CascadeState {
  phase: Phase;
  /** ms since the run started */
  t: number;
  /** how long the current event has been on screen */
  eventAge: number;
  chain: number;
  best: number;
  /** shared resource: 3 threads; a divergence costs one; at 0 the run ends */
  thread: number;
  current: CascadeEvent | null;
  /** what each player tapped for the current event (null = not yet) */
  taps: { a: 0 | 1 | null; b: 0 | 1 | null };
  /** divergences by category, this run — the fragments */
  split: Record<Category, number>;
  /** matched picks by category, this run (D1 theme record input) */
  agreed: Record<Category, number>;
  /** category:choice keys, this run */
  divergences: string[];
  /** events resolved so far */
  played: number;
  /** ms left in the beat that shows both choices; 0 outside a beat */
  beatMs: number;
  /** what the players chose in the beat being shown, and whether it matched */
  lastBeat: { a: 0 | 1 | null; b: 0 | 1 | null; matched: boolean; event: CascadeEvent } | null;
  /** sides matched in the current chain streak, oldest first — the window pattern pricing reads */
  matchedSides: Array<0 | 1>;
  /** stakes matched in the current chain streak, oldest first — stakes are labelled, so a
   *  blind always-bold (or always-safe, or stake-alternating) convention is priced here */
  matchedStakes: Stake[];
  /** set at the end: did the pair reach GOAL_CHAIN before the threads ran out */
  won: boolean;
}

export const START_THREAD = 3;
export const MAX_EVENTS = 24;

/**
 * THE RUN, not the tally (docs/games-structure.md). Before this, Cascade reported a number; now you can either
 * get where you were going or not.
 */
export const GOAL_CHAIN = 10;
/** How long the beat holds after each resolution, showing both choices. This is the payoff of a guessing game. */
export const BEAT_MS = 900;

export interface Act {
  n: 1 | 2 | 3;
  label: string;
  /** how long an event stays answerable in this act */
  window: number;
}

/** Three acts, announced when they change, with the pressure rising in each. */
export const ACTS: Act[] = [
  { n: 1, label: 'Warm-up', window: 2400 },
  { n: 2, label: 'Pressure', window: 1600 },
  { n: 3, label: 'Edge', window: 1000 },
];

export function actFor(chain: number): Act {
  if (chain >= 6) return ACTS[2];
  if (chain >= 3) return ACTS[1];
  return ACTS[0];
}


/** How long an event stays answerable. Always leaves the last 250 ms quiet so a late tap is a miss. */
/** The window is the act's, not a smooth curve: an act boundary is something a player can feel. */
export function windowMs(chain: number): number {
  return actFor(chain).window;
}

export const CATEGORIES: Category[] = ['money', 'family', 'time', 'mess', 'play', 'work'];

/** A deck of micro-crises. Two options each, no "correct" answer — matching is the mechanic. */
export const EVENTS: CascadeEvent[] = [
  { id: 'buzz', category: 'time', text: "A phone buzzes at dinner.", options: ['Check it', 'Let it ring'], stakes: ['bold', 'safe'] },
  { id: 'split', category: 'money', text: 'The bill lands. Nobody reached first.', options: ['Split it', 'One of you takes it'], stakes: ['safe', 'bold'] },
  { id: 'mum', category: 'family', text: "Their mum calls on a Sunday morning.", options: ['Answer together', 'Let them call back'], stakes: ['bold', 'safe'] },
  { id: 'mess', category: 'mess', text: 'The kitchen is a disaster at 11pm.', options: ['Deal with it now', 'Morning'], stakes: ['bold', 'safe'] },
  { id: 'plan', category: 'time', text: 'Friday is free and unplanned.', options: ['Go out', 'Stay in'], stakes: ['bold', 'safe'] },
  { id: 'show', category: 'play', text: 'You both hated the film. Twenty minutes left.', options: ['Finish it', 'Bail'], stakes: ['safe', 'bold'] },
  { id: 'late', category: 'work', text: 'One of you is still working at nine.', options: ['Join them', 'Leave them to it'], stakes: ['bold', 'safe'] },
  { id: 'gift', category: 'money', text: 'A gift arrives that is clearly too much.', options: ['Say so', 'Say thank you'], stakes: ['bold', 'safe'] },
  { id: 'friend', category: 'family', text: "A friend's party starts in an hour. You are tired.", options: ['Go anyway', 'Stay home'], stakes: ['bold', 'safe'] },
  { id: 'chore', category: 'mess', text: 'The bin needs taking out. It is your turn. Allegedly.', options: ['Do it', 'Argue first'], stakes: ['safe', 'bold'] },
  { id: 'trip', category: 'play', text: 'A cheap flight to somewhere new appears.', options: ['Book it', 'Talk tomorrow'], stakes: ['bold', 'safe'] },
  { id: 'apology', category: 'family', text: 'Someone was short with the other at breakfast.', options: ['Bring it up', 'Let it go'], stakes: ['bold', 'safe'] },
  { id: 'meeting', category: 'work', text: 'A work dinner lands on your anniversary week.', options: ['Go', 'Say no'], stakes: ['safe', 'bold'] },
  { id: 'money-talk', category: 'money', text: 'A big purchase is on the table.', options: ['Decide tonight', 'Sleep on it'], stakes: ['bold', 'safe'] },
  { id: 'guest', category: 'family', text: 'Someone needs to stay for a week.', options: ['Yes', 'Not this time'], stakes: ['bold', 'safe'] },
  { id: 'snooze', category: 'time', text: 'The alarm is already on its third snooze.', options: ['Get up', 'Five more'], stakes: ['safe', 'bold'] },
  { id: 'gossip', category: 'play', text: 'The group chat is getting spicy.', options: ['Jump in', 'Watch'], stakes: ['bold', 'safe'] },
  { id: 'sick', category: 'work', text: 'One of you is clearly too ill to work.', options: ['Stay home', 'Push through'], stakes: ['safe', 'bold'] },
];

/**
 * Deterministic selection: same seed + history → same events. The caller supplies the seed.
 *
 * The pool (every event, anchor categories duplicated so they come up ~2x) is
 * SHUFFLED by the seed and dealt in order by `played`. The old stride-7 walk
 * over the pool collapsed whenever gcd(7, pool.length) > 1 — a single anchor
 * category with three events makes a 21-pool, and stride 7 over 21 visits
 * only 3 indices: the run looped the same three events and honest
 * bold-matching could never reach the goal (0/50 seeds). A seeded shuffle
 * deals distinct events until the pool wraps, whatever the anchor set.
 */
export function nextEvent(state: CascadeState, seed: number, anchors: Category[] = []): CascadeEvent {
  const pool: CascadeEvent[] = [];
  for (const e of EVENTS) {
    pool.push(e);
    if (anchors.includes(e.category)) pool.push(e);
  }
  // mulberry32, seeded from the run seed: same seed → same deck order.
  let a = (Math.floor(seed) * 2654435761) >>> 0;
  const rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let idx = ((state.played % pool.length) + pool.length) % pool.length;
  // An anchor duplicate can land beside its twin; never deal the event that
  // just resolved back-to-back.
  if (state.current && pool[idx].id === state.current.id && pool.length > 1) {
    idx = (idx + 1) % pool.length;
  }
  return pool[idx];
}

export function initRun(): CascadeState {
  return {
    phase: 'intro',
    t: 0,
    eventAge: 0,
    chain: 0,
    best: 0,
    thread: START_THREAD,
    current: null,
    taps: { a: null, b: null },
    split: { money: 0, family: 0, time: 0, mess: 0, play: 0, work: 0 },
    agreed: { money: 0, family: 0, time: 0, mess: 0, play: 0, work: 0 },
    divergences: [],
    played: 0,
    beatMs: 0,
    lastBeat: null,
    matchedSides: [],
    matchedStakes: [],
    won: false,
  };
}

export function begin(state: CascadeState, seed: number, anchors: Category[] = []): CascadeState {
  return { ...state, phase: 'run', t: 0, eventAge: 0, matchedSides: [], matchedStakes: [], current: nextEvent({ ...state, played: 0 }, seed, anchors) };
}

/**
 * ANTI-CONVENTION window: is this matched side just the next step of a short
 * cycle the pair have already repeated? A cycle of period p is priced once
 * the sequence has confirmed it — period 1 at three in a row, periods 2-4
 * once three consecutive steps match the cycle. (fix300 #21 softened the
 * confirms: pricing the first repeat and the fourth alternation capped any
 * honest streak at three paying matches, so only conventions could win.
 * Blind short cycles still stall under GOAL_CHAIN — always-left prices from
 * the third match, alternation from the fifth, and stake pricing catches
 * the bold-every-time variant.) Varied reads — sides that follow the
 * events, not a metronome — keep paying. A longer pre-planned irregular
 * sequence is indistinguishable from varied play and is not priced; that is
 * the honest limit of pattern pricing.
 */
export function patternedSide(history: Array<0 | 1>, side: 0 | 1): boolean {
  const seq = [...history, side];
  for (const [period, confirm] of [[1, 2], [2, 3], [3, 2], [4, 2]] as const) {
    if (seq.length - confirm - period < 0) continue;
    let confirmed = true;
    for (let i = 0; i < confirm; i++) {
      if (seq[seq.length - 1 - i] !== seq[seq.length - 1 - i - period]) confirmed = false;
    }
    if (confirmed) return true;
  }
  return false;
}

/**
 * ANTI-CONVENTION on STAKES (fix300 #21): the bold option is labelled, so
 * "both tap bold, ignore the event" matched every time and won 961/1000
 * blind — side-pattern pricing never saw it, because the bold side moves
 * with the shuffled deck. A matched stake that merely continues a confirmed
 * stake cycle holds the chain and restores no thread, exactly like a
 * patterned side: three bold in a row price from the third (always-bold
 * stalls at chain 4), stake alternation B,S,B,S,B prices at the fifth
 * (stalls at 6), always-safe stalls at 2. Confirmation is gentler than for
 * sides — two bold reads in a row are a mood, not a metronome — so a pair
 * whose bold/safe mix follows the events keeps paying.
 */
export function patternedStake(history: Stake[], stake: Stake): boolean {
  const seq = [...history, stake];
  for (const [period, confirm] of [[1, 2], [2, 3], [3, 3]] as const) {
    if (seq.length - confirm - period < 0) continue;
    let confirmed = true;
    for (let i = 0; i < confirm; i++) {
      if (seq[seq.length - 1 - i] !== seq[seq.length - 1 - i - period]) confirmed = false;
    }
    if (confirmed) return true;
  }
  return false;
}

export function tap(state: CascadeState, player: 'a' | 'b', option: 0 | 1): CascadeState {
  if (state.phase !== 'run' || !state.current) return state;
  // A TAP AFTER THE WINDOW CLOSED IS NOT A TAP ON THE NEXT EVENT. Without this guard, a tap that arrives in
  // the same tick the window closes is applied to the freshly dealt event: one partner's choice is consumed
  // by a card they never saw, the other partner's tap then lands alone, and the pair is charged SILENCE for an
  // event nobody failed to answer. It showed up as a Playwright "element was detached from the DOM" flake in
  // the journey, which is the symptom; the cost to players was the bug.
  if (state.eventAge >= windowMs(state.chain)) return state;
  if (state.taps[player] !== null) return state; // one tap per player per event
  return { ...state, taps: { ...state.taps, [player]: option } };
}

/**
 * Advance the clock. The window closing resolves the event:
 *  - both picked the same option → chain + stake, thread restored by one on bold (max 3)
 *  - they diverged → chain halved, thread - 1 if both picks are safe, -2 if at least one pick is bold, and the divergence is recorded as a fragment.
 *    Halved, not zeroed (fix300 #21): with pattern pricing on sides AND stakes,
 *    a full reset made honest reading win ~3% at 85% agreement — only the
 *    blind convention could reach the goal. A split still breaks the streak
 *    and the pattern windows; it no longer erases the whole run.
 *  - silence (one or both picks missing) → chain halved, thread - 2. Silence used
 *    to cost 1 — cheaper than a bold disagreement — so withholding a tap was
 *    the discount play. Going quiet now costs at least as much as splitting.
 * The run ends when the thread hits 0 or the event cap is reached.
 */
export function advance(
  state: CascadeState,
  dtMs: number,
  seed: number,
  anchors: Category[] = [],
): CascadeState {
  if (state.phase !== 'run' || !state.current) return state;
  const age = state.eventAge + dtMs;
  if (age < windowMs(state.chain)) return { ...state, t: state.t + dtMs, eventAge: age };

  const a = state.taps.a;
  const b = state.taps.b;
  let chain = state.chain;
  let thread = state.thread;
  let split = state.split;
  let divergences = state.divergences;

  let agreed = state.agreed;
  let matchedSides: Array<0 | 1> = [];
  let matchedStakes: Stake[] = [];
  if (a !== null && b !== null && a === b) {
    agreed = { ...agreed, [state.current.category]: agreed[state.current.category] + 1 };
    // the stake decides what agreement is WORTH: safe keeps the chain moving, bold doubles it and buys back a
    // thread. A pair that always plays safe can never regain a thread, which is what makes bold the right call
    // when you believe you are both going to take it.
    const bold = state.current.stakes[a] === 'bold';
    // ANTI-CONVENTION: a match that merely continues a repeated short cycle of
    // sides (always-left, alternating 0,1,0,1, 0,0,1,1, ...) holds the chain
    // where it is and restores no thread. A metronome is not a read of your
    // partner — it must not reach GOAL_CHAIN. Reading the event (sides that
    // vary with what is actually asked) is what grows the chain.
    const history = state.matchedSides ?? (state.lastBeat?.matched && state.lastBeat.a !== null ? [state.lastBeat.a] : []);
    const stakeHistory = state.matchedStakes ?? [];
    const stake: Stake = bold ? 'bold' : 'safe';
    if (!patternedSide(history, a) && !patternedStake(stakeHistory, stake)) {
      chain += bold ? 2 : 1;
      if (bold) thread = Math.min(START_THREAD, thread + 1);
    }
    // A priced (patterned) match holds the chain and restores no thread.
    // GOAL_CHAIN is 10 (fix300 #21): at 8 a blind 0,0,1,1 side cycle banked
    // enough unpriced steps to win ~23% of seeds; at 10 it stalls, while
    // honest 90%-agreement reading still wins about half its runs.
    matchedSides = [...history, a].slice(-12);
    matchedStakes = [...stakeHistory, stake].slice(-12);
  } else {
    chain = Math.floor(chain / 2);
    if (a !== null && b !== null) {
      const bold = state.current.stakes[a] === 'bold' || state.current.stakes[b] === 'bold';
      thread -= bold ? 2 : 1;
      const key = `${state.current.category}:${a}`;
      divergences = [...divergences, key];
      split = { ...split, [state.current.category]: split[state.current.category] + 1 };
    } else {
      thread -= 2;
    }
  }

  const played = state.played + 1;
  const best = Math.max(state.best, chain);
  const won = chain >= GOAL_CHAIN;
  const lost = thread <= 0;
  const ended = won || lost || played >= MAX_EVENTS;

  // THE BEAT: hold the moment where both choices are visible. Phases, not a text line — this is the half-second
  // a two-player guessing game is actually made of.
  return {
    ...state,
    t: state.t + dtMs,
    eventAge: 0,
    chain,
    best,
    thread,
    split,
    agreed,
    divergences,
    played,
    // taps are KEPT through the beat so the surface can show what each of them pressed
    phase: 'beat',
    beatMs: ended ? BEAT_MS : BEAT_MS,
    lastBeat: { a, b, matched: a !== null && b !== null && a === b, event: state.current },
    matchedSides,
    matchedStakes,
    current: state.current,
    won,
    ...(ended && lost ? {} : {}),
  };
}

/** Close the beat: either deal the next event, or end the run. */
export function endBeat(state: CascadeState, seed: number, anchors: Category[] = []): CascadeState {
  if (state.phase !== 'beat') return state;
  const played = state.played;
  const ended = state.won || state.thread <= 0 || played >= MAX_EVENTS;
  if (ended) {
    return { ...state, phase: 'result', beatMs: 0, current: null, taps: { a: null, b: null } };
  }
  const next: CascadeState = {
    ...state,
    phase: 'run',
    beatMs: 0,
    eventAge: 0,
    taps: { a: null, b: null },
  };
  next.current = nextEvent(next, seed, anchors);
  return next;
}

/** Advance the beat clock; the component calls this while the beat is showing. */
export function tickBeat(state: CascadeState, dtMs: number): { state: CascadeState; beatOver: boolean } {
  if (state.phase !== 'beat') return { state, beatOver: false };
  const beatMs = Math.max(0, state.beatMs - dtMs);
  return { state: { ...state, beatMs }, beatOver: beatMs === 0 };
}

/**
 * Which categories keep splitting — the anchor rule: a fragment seen twice becomes an anchor.
 *
 * Counted by CATEGORY, not by full `category:choice` key. My first version counted the whole key, so
 * money:0 and money:1 each scored 1 and never promoted — the rule was inverted exactly where it mattered:
 * a couple that splits on money while agreeing on the choice is still a couple that splits on money.
 */
export function promoteAnchors(history: string[]): Category[] {
  const counts = new Map<string, number>();
  for (const key of history) {
    const cat = key.split(':')[0];
    counts.set(cat, (counts.get(cat) ?? 0) + 1);
  }
  const anchors: Category[] = [];
  for (const [cat, n] of counts) if (n >= 2 && CATEGORIES.includes(cat as Category)) anchors.push(cat as Category);
  return anchors;
}

/**
 * A record read back from storage/import is untrusted: counts may be
 * negative, fractional, NaN, or astronomically large, and keys may be junk.
 * Flattening it with Array(count) threw RangeError on a negative count (and
 * would try to allocate on a huge one), crashing the result screen and the
 * import path. Sanitize to known `category:choice` keys with integer
 * counts clamped to a sane ceiling; everything else is dropped.
 */
export const MAX_RECORD_COUNT = 999;
export function sanitizeRecord(record: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!record || typeof record !== 'object' || Array.isArray(record)) return out;
  for (const [key, n] of Object.entries(record as Record<string, unknown>)) {
    const [cat, choice] = key.split(':');
    if (!CATEGORIES.includes(cat as Category) || (choice !== '0' && choice !== '1')) continue;
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const count = Math.min(MAX_RECORD_COUNT, Math.floor(n));
    if (count > 0) out[key] = count;
  }
  return out;
}

/** Anchors straight from a stored record, without materialising count copies. */
export function anchorsFromRecord(record: unknown): Category[] {
  const clean = sanitizeRecord(record);
  const byCategory = new Map<Category, number>();
  for (const [key, n] of Object.entries(clean)) {
    const cat = key.split(':')[0] as Category;
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + n);
  }
  return CATEGORIES.filter((cat) => (byCategory.get(cat) ?? 0) >= 2);
}

/**
 * Merge this run's fragments into the soul's record; returns the new
 * record and the anchors.
 *
 * ANCHORS DECAY (overflow): counts only ever grew, so a category split
 * twice once anchored forever — the game kept coming back to a split the
 * pair had long since stopped having, and the anchor line's "always" was
 * a lie about the present. Each finished run now fades every fragment
 * the run did NOT split on by one (dropping at zero), and counts cap at
 * ANCHOR_COUNT_CAP so a farmed category still fades within a few quiet
 * runs. An anchor is a current pattern, not a life sentence.
 */
export const ANCHOR_COUNT_CAP = 4;
export function mergeRecord(
  record: Record<string, number>,
  run: CascadeState,
): { record: Record<string, number>; anchors: Category[] } {
  const fresh = new Set<string>();
  for (const key of run.divergences) {
    const [cat, choice] = key.split(':');
    if (CATEGORIES.includes(cat as Category) && (choice === '0' || choice === '1')) fresh.add(key);
  }
  const next: Record<string, number> = {};
  for (const [key, n] of Object.entries(sanitizeRecord(record))) {
    const faded = fresh.has(key) ? Math.min(n, ANCHOR_COUNT_CAP) : Math.min(n, ANCHOR_COUNT_CAP) - 1;
    if (faded > 0) next[key] = faded;
  }
  for (const key of run.divergences) {
    if (!fresh.has(key)) continue;
    next[key] = Math.min(ANCHOR_COUNT_CAP, (next[key] ?? 0) + 1);
  }
  return { record: next, anchors: anchorsFromRecord(next) };
}

export function resultLine(state: CascadeState, anchors: Category[]): string {
  if (state.best >= 8) return `A chain of ${state.best}. You two think with one head.`;
  if (state.best >= 4) return `A chain of ${state.best}. Then the guessing started.`;
  if (state.best >= 1) return `A chain of ${state.best}, then the first split.`;
  return 'The chain broke on the first one. That is the game.';
}

export function anchorLine(anchors: Category[]): string | null {
  if (!anchors.length) return null;
  const names: Record<Category, string> = {
    money: 'money',
    family: 'family',
    time: 'time',
    mess: 'the mess',
    play: 'play',
    work: 'work',
  };
  const list = anchors.map((a) => names[a]);
  return list.length === 1
    ? `You two always split on ${list[0]} — the game will keep coming back to it.`
    : `You keep splitting on ${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}. It will keep coming back.`;
}
