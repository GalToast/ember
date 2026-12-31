/**
 * Signal, across two phones.
 *
 * This is the game the outside critics' finding was about. On one screen, the psychic's meaning is hidden by
 * trusting the UI; here it is hidden by the WIRE — the guesser's phone never receives the target, only the dials
 * the psychic chose to give. That is what turns "co-guessing a stranger's taste" into reading a person.
 *
 * The round is three events, and the split between them is the whole design:
 *
 *   1. move   { round, given }      PUBLIC. The told dials, so the partner can start reasoning.
 *   2. secret { round, target }     PRIVATE. The full reading. Redacted for the partner until the reveal.
 *   3. move   { round, guess }      The partner's reading of the hidden dials.
 *   4. reveal { seat, round }       The payoff: publishes the target so BOTH phones score identically.
 *
 * Pure: no DOM, no transport, no clock. The surface renders from `project()`, and the transport is somebody
 * else's job, so the flow is testable without either phone existing.
 */
import {
  DIALS,
  DIAL_ORDER,
  PROMPTS,
  ROUNDS,
  promptIndexFor,
  hiddenForRound,
  hintsForRound,
  neutralReadings,
  scoreDialFor,
  type Dial,
  type Readings,
  type SignalRound,
} from '../../minigames/signal.ts';
import { REDACTED, liveEvents, type GameEventType, type RoomEvent, type Seat } from '../room.ts';
import { PAYOFF_CLAIM_AFTER_MS, claimDue, claimForfeitSend } from './payoff-claim.ts';

export { PAYOFF_CLAIM_AFTER_MS };

export interface SignalSend {
  type: GameEventType;
  payload: unknown;
}

const promptFor = (seed: number, i: number) => PROMPTS[promptIndexFor(seed, i)];
/** Reset starts a new run on the same code; offset the deal so "again" is not the same prompts. */
const runSeed = (events: RoomEvent[], seed: number) =>
  seed ? seed + events.filter((e) => e.type === 'reset').length * 5 : 0;

/** Round i belongs to seat a when i is even — the same alternation the one-phone game uses. */
export function psychicSeat(roundIndex: number): Seat {
  return roundIndex % 2 === 0 ? 'a' : 'b';
}

/**
 * The psychic opens a round. Two events, in this order: the told dials go public so the partner can begin, the
 * target stays theirs. Sending the target first would be harmless on the wire but would let a fast partner see
 * "they have chosen" before there is anything to work with.
 */
export function openRound(roundIndex: number, target: Readings): SignalSend[] {
  const given: Partial<Record<Dial, number>> = {};
  for (const d of hintsForRound(roundIndex)) given[d] = target[d];
  return [
    { type: 'move', payload: { round: roundIndex, given } },
    { type: 'secret', payload: { round: roundIndex, target } },
  ];
}

export function setGuess(roundIndex: number, guess: Readings): SignalSend {
  return { type: 'move', payload: { round: roundIndex, guess } };
}

/**
 * The payoff event carries the meaning itself.
 *
 * This is not redundant with the secret: the wire is APPEND-ONLY, so the partner's copy of the secret was received
 * as a tombstone and can never turn back into a payload. A reveal that only flipped a flag would leave the
 * partner unable to score — which is exactly the bug the first version had. Carrying the target makes the
 * information arrive as new data, at a new seq, which is the only thing a cursor model can deliver.
 */
export function revealTarget(seat: Seat, roundIndex: number, target: Readings): SignalSend {
  return { type: 'reveal', payload: { seat, round: roundIndex, target } };
}

/**
 * Claim the forfeit when the psychic withholds the reveal past the claim
 * window. The round settles at full marks on the hidden dials — withholding
 * can never beat revealing (a reveal scores at most that), so the psychic
 * who knows the score cannot stall the run to protect it.
 */
export function claimForfeit(roundIndex: number): SignalSend {
  return claimForfeitSend(roundIndex);
}

export type Phase = 'psychic' | 'guess' | 'waiting-on-them' | 'reveal' | 'end';

export interface SignalView {
  roundIndex: number;
  prompt: string;
  psychic: Seat;
  /** the seat this view was projected for */
  seat: Seat;
  /** true when this seat owes an action right now */
  mine: boolean;
  phase: Phase;
  /** what this seat may know of the target: their own reading, or the partner's after a reveal */
  target: Readings | null;
  /** the dials this seat was given (empty unless they are the guesser of an open round) */
  given: Partial<Record<Dial, number>>;
  hints: Dial[];
  hidden: Dial[];
  rounds: SignalRound[];
  points: number;
  done: boolean;
  /** the reveal is withheld past the claim window and this seat may claim the forfeit */
  canClaimForfeit: boolean;
  /** a forfeited round whose target this seat (the psychic) can still
   * publish late, so the guesser eventually sees the payoff (fix300 #95) */
  lateRevealOwed: { round: number; target: Readings } | null;
}

interface RoundState {
  given?: Partial<Record<Dial, number>>;
  /** a secret envelope has landed in phase, whether or not this seat may read it */
  secretSeen?: boolean;
  /** visible target: own secret, or the bound reveal payload */
  target?: Readings;
  /** full-log target used only to bind the reveal; never exposed by project() */
  secretTarget?: Readings;
  guess?: Readings;
  revealed?: boolean;
  /** settled by the guesser's forfeit claim instead of a reveal */
  forfeited?: boolean;
  /** store stamp of the guess — when the reveal came due, for claim timing */
  guessAt?: number;
  /** distinct gives accepted this round (initial + superseding re-gives, capped) */
  givenCount: number;
  /** store stamp of the last accepted given (identical-retry spacing) */
  lastGivenAt?: number;
  /** store stamp of the last accepted secret (identical-retry spacing) */
  lastSecretAt?: number;
  /** identical retries accepted per slot (bounded: fix300 #19) */
  givenRetries: number;
  secretRetries: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const validDialValue = (d: Dial, v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= DIALS[d].min && v <= DIALS[d].max;
const validReadings = (v: unknown): v is Readings =>
  isRecord(v) && Object.keys(v).length === DIAL_ORDER.length && DIAL_ORDER.every((d) => validDialValue(d, v[d]));
/** Exact payload shapes: junk fields are log bloat the partner must replay, so they never enter. */
const exactKeys = (payload: Record<string, unknown>, keys: string[]) =>
  Object.keys(payload).length === keys.length && keys.every((k) => k in payload);
/** Re-gives are a bounded recovery path, not an unbounded log-growth channel:
 * the initial given plus at most three SUPERSEDING re-gives per round. */
const MAX_GIVES = 4;
/** Identical re-sends (the ack-lost retry shape) are rate-limited, never
 * count-capped: a count cap was exhaustible — four retries whose secret
 * send kept failing used up the given budget, after which the surface's
 * given-first send threw before the secret was ever attempted and the
 * round bricked permanently. A minimum spacing bounds log growth the
 * same way without ever closing the recovery path for good. */
export const IDENTICAL_RETRY_MIN_MS = 1000;
/** Identical retries are also COUNT-capped (fix300 #19): spacing alone
 * let a crafted client append one retry a second for ~3h until the
 * room log filled and the room died. The cap cannot brick recovery —
 * the surface sends the secret even when the identical given is
 * refused, and an identical secret retry means the secret already
 * landed. */
export const MAX_IDENTICAL_RETRIES = 8;
const retrySpaced = (lastAt: number | undefined, at: number) =>
  typeof lastAt === 'number' && Number.isFinite(lastAt) && Number.isFinite(at) && at - lastAt >= IDENTICAL_RETRY_MIN_MS;
const validGiven = (round: number, v: unknown): v is Partial<Record<Dial, number>> => {
  if (!isRecord(v)) return false;
  const hints = hintsForRound(round);
  return Object.keys(v).length === hints.length && hints.every((d) => validDialValue(d, v[d]));
};
const sameReadings = (a: Readings, b: Readings) => DIAL_ORDER.every((d) => a[d] === b[d]);

/**
 * Accept events in log order, first valid event per phase slot wins — with one
 * recovery exception, below.
 *
 * The envelope seat is authority; payload seat claims never are. A round cannot
 * be pre-seeded: only the earliest unfinished round accepts events. Reveal is
 * bound to the first secret and to the public given dials. In a redacted
 * projection the guesser cannot compare reveal-to-secret locally (the secret
 * is a tombstone), so the store validator runs this same reducer over the
 * full log before append; projection still enforces seat/phase/first-wins and
 * given-binding on whatever log it is handed.
 *
 * Recovery: opening a round is two sends (given, then secret) and the second
 * can fail after the first lands. A given-only round used to brick: the guess
 * is rejected (no secret to bind a reveal to), and re-opening was rejected
 * too (given slot taken) — even with the identical target. So while NO secret
 * and NO guess exist, the psychic may re-give: the newest given supersedes.
 * This cannot be gamed — no guess can have landed (guesses require the
 * secret), so the psychic has seen nothing to adapt to; the guesser simply
 * reads the latest told dials. Once the secret lands, given is frozen again
 * and first-wins resumes. The store validator runs this same reducer, so
 * loopback and the HTTP store accept/reject identically. Re-gives are capped
 * (MAX_GIVES) and every payload shape is exact — a re-give carrying 60KB of
 * junk fields used to enter the log for the partner to replay forever.
 *
 * The reveal is the payoff step and the psychic knows the score before
 * deciding to send it. Withheld past PAYOFF_CLAIM_AFTER_MS from the guess,
 * the guesser may claim the forfeit (full marks, round settled).
 */
function reduceSignal(events: RoomEvent[], viewer: Seat | null): { rounds: Map<number, RoundState>; revealed: Set<number>; accepted: Set<number> } {
  const ordered = liveEvents([...events].sort((a, b) => a.seq - b.seq));
  const rounds = new Map<number, RoundState>();
  const revealed = new Set<number>();
  const accepted = new Set<number>();
  let current = 0;
  const at = (r: number): RoundState => {
    let s = rounds.get(r);
    if (!s) { s = { givenCount: 0, givenRetries: 0, secretRetries: 0 }; rounds.set(r, s); }
    return s;
  };

  for (const e of ordered) {
    // Late reveal for a forfeited round (fix300 #95): the claim settled
    // the score, but the payoff — seeing the target — must still be
    // publishable. Bound to the secret exactly like a live reveal;
    // scoring stays at the forfeit terms.
    if (e.type === 'reveal' && isRecord(e.payload) && typeof e.payload.round === 'number' && e.payload.round < current) {
      const r = e.payload.round;
      const acc = rounds.get(r);
      const target = e.payload.target;
      if (
        acc?.forfeited && !acc.revealed && e.seat === psychicSeat(r) && e.payload.seat === e.seat &&
        exactKeys(e.payload, ['seat', 'round', 'target']) && validReadings(target) &&
        hintsForRound(r).every((d) => target[d] === acc.given?.[d]) &&
        (!acc.secretTarget || sameReadings(target, acc.secretTarget))
      ) {
        acc.target = target;
        acc.revealed = true;
        revealed.add(r);
        accepted.add(e.seq);
      }
      continue;
    }
    if (current >= ROUNDS) break;
    const psychic = psychicSeat(current);
    const guesser: Seat = psychic === 'a' ? 'b' : 'a';
    const state = at(current);

    if (e.payload === REDACTED) {
      // A tombstone proves a secret exists only in the exact slot expecting one.
      if (e.type === 'secret' && e.seat === psychic && state.given && !state.secretSeen) {
        state.secretSeen = true;
        accepted.add(e.seq);
      }
      continue;
    }
    if (!isRecord(e.payload)) continue;
    const payload = e.payload;
    if (payload.round !== current) continue;

    if (e.type === 'move' && 'given' in payload) {
      if (e.seat !== psychic || !exactKeys(payload, ['round', 'given']) || !validGiven(current, payload.given)) continue;
      const given = payload.given;
      const identical = Boolean(state.given) && hintsForRound(current).every((d) => given[d] === state.given?.[d]);
      if (identical) {
        // The ack-lost retry shape: spaced AND count-capped (see above).
        if (!retrySpaced(state.lastGivenAt, e.at)) continue;
        if (state.givenRetries >= MAX_IDENTICAL_RETRIES) continue;
        state.givenRetries += 1;
      } else {
        // A superseding give: only before the secret exists (frozen after),
        // and bounded so the told dials cannot churn forever.
        if (state.secretSeen || state.guess) continue;
        if (state.givenCount >= MAX_GIVES) continue;
        state.givenCount += 1;
      }
      state.given = payload.given;
      state.lastGivenAt = e.at;
      accepted.add(e.seq);
    } else if (e.type === 'secret' && 'target' in payload) {
      const target = payload.target;
      if (e.seat !== psychic || !exactKeys(payload, ['round', 'target']) || !state.given || !validReadings(target)) continue;
      if (!hintsForRound(current).every((d) => target[d] === state.given?.[d])) continue;
      if (state.secretSeen) {
        if (!state.secretTarget || !sameReadings(target, state.secretTarget)) continue;
        if (!retrySpaced(state.lastSecretAt, e.at)) continue;
        if (state.secretRetries >= MAX_IDENTICAL_RETRIES) continue;
        state.secretRetries += 1;
        state.lastSecretAt = e.at;
        accepted.add(e.seq);
        continue;
      }
      state.secretSeen = true;
      state.lastSecretAt = e.at;
      state.secretTarget = target;
      if (viewer === null || viewer === psychic) state.target = target;
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'guess' in payload) {
      const guess = payload.guess;
      if (e.seat !== guesser || !exactKeys(payload, ['round', 'guess']) || !state.given || !state.secretSeen || state.guess || !validReadings(guess)) continue;
      if (!hintsForRound(current).every((d) => guess[d] === state.given?.[d])) continue;
      state.guess = guess;
      state.guessAt = e.at;
      accepted.add(e.seq);
    } else if (e.type === 'move' && payload.forfeit === true) {
      if (e.seat !== guesser || !exactKeys(payload, ['round', 'forfeit'])) continue;
      if (!state.guess || state.revealed || state.forfeited || !claimDue(state.guessAt, e.at)) continue;
      state.forfeited = true;
      revealed.add(current);
      accepted.add(e.seq);
      current += 1;
    } else if (e.type === 'reveal') {
      const target = payload.target;
      if (e.seat !== psychic || payload.seat !== e.seat || !exactKeys(payload, ['seat', 'round', 'target'])) continue;
      if (!state.guess || state.revealed || state.forfeited || !validReadings(target)) continue;
      if (!hintsForRound(current).every((d) => target[d] === state.given?.[d])) continue;
      if (state.secretTarget && !sameReadings(target, state.secretTarget)) continue;
      state.target = target;
      state.revealed = true;
      revealed.add(current);
      accepted.add(e.seq);
      current += 1;
    }
  }
  return { rounds, revealed, accepted };
}

/** Store-side check: would this candidate be the first valid event for its seat/phase slot? */
export function validateSignalEvent(events: RoomEvent[], candidate: RoomEvent): boolean {
  return reduceSignal([...events, candidate], null).accepted.has(candidate.seq);
}

export function project(events: RoomEvent[], seat: Seat, seed = 0, now: number = Date.now()): SignalView {
  seed = runSeed(events, seed);
  const { rounds, revealed } = reduceSignal(events, seat);

  const filled: SignalRound[] = [];
  let points = 0;
  const prevTargets: Readings[] = [];
  for (const r of [...rounds.keys()].sort((a, b) => a - b)) {
    const s = rounds.get(r)!;
    const score: Partial<Record<Dial, number>> = {};
    // Score ONLY settled rounds. The psychic's phone holds target+guess before
    // the reveal and used to bank the points then, while the guesser's phone
    // showed 0 for the same log — the two phones disagreed on the score until
    // the reveal landed. A forfeit settles at full marks (see claimForfeit).
    if (s.forfeited && s.guess) {
      for (const d of hiddenForRound(r)) {
        score[d] = 3;
        points += 3;
      }
    } else if (s.revealed && s.target && s.guess) {
      // Anti-convention, mirroring the one-phone game (fix300 #22): a hidden
      // dial repeating its value from either of the last two revealed
      // rounds is a convention cycle (A,B,A,B farmed full marks when only
      // the entire meaning / previous round counted), and an untouched
      // neutral guess caps at 1 — both price the dial at 1.
      const neutral = neutralReadings();
      for (const d of hiddenForRound(r)) {
        const dialPoints = scoreDialFor(d, s.target[d], s.guess[d]);
        const repeatedDial = prevTargets.some((t) => t[d] === s.target![d]);
        const untouchedGuess = s.guess[d] === neutral[d];
        score[d] = repeatedDial || untouchedGuess ? Math.min(dialPoints, 1) : dialPoints;
        points += score[d] ?? 0;
      }
    }
    if (s.revealed && s.target) { prevTargets.push(s.target); if (prevTargets.length > 2) prevTargets.shift(); }
    // A forfeit does NOT clear the repeat cap (fix300 #89): clearing it
    // let the pre-forfeit target repeat two rounds later at full marks,
    // so withholding laundered the anti-convention cap. The last
    // REVEALED meaning stays the comparison until another is revealed.
    filled.push({
      promptIndex: promptIndexFor(seed, r),
      psychic: psychicSeat(r),
      target: s.target ?? null,
      guess: s.guess ?? null,
      score: Object.keys(score).length ? score : null,
    });
  }

  /**
   * A round is only FINISHED once it has been revealed, not merely once it has a guess.
   *
   * The first version treated "target and guess both present" as complete, which advanced `current` past a round
   * that had not been revealed yet — so the psychic was told to wait on a round nobody had opened, and the guess
   * they were supposed to publish vanished from their view. A reveal is part of the round, not an afterthought.
   */
  const finished = (r: number) => {
    const s = rounds.get(r);
    return Boolean(s?.guess && (revealed.has(r) || s.forfeited) && (s.target || s.forfeited));
  };
  let current = 0;
  for (let r = 0; r < ROUNDS; r++) {
    if (!finished(r)) {
      current = r;
      break;
    }
    current = r;
  }
  const done = [...Array(ROUNDS).keys()].every(finished) && rounds.size >= ROUNDS;
  const psychic = psychicSeat(current);
  const state: Partial<RoundState> = rounds.get(current) ?? {};
  const iAmPsychic = psychic === seat;

  let phase: Phase;
  let mine = false;
  if (done) {
    phase = 'end';
  } else if (iAmPsychic) {
    if (!state.target) {
      phase = 'psychic';
      mine = true;
    } else if (!state.guess) {
      phase = 'waiting-on-them'; // they are reading you
    } else if (!revealed.has(current)) {
      phase = 'reveal'; // the guess is in; open your meaning
      mine = true;
    } else {
      phase = 'waiting-on-them';
    }
  } else {
    if (state.given && state.secretSeen && !state.guess) {
      phase = 'guess';
      mine = true;
    } else if (state.guess && !state.target) {
      phase = 'waiting-on-them'; // waiting for the reveal
    } else if (state.target) {
      phase = 'reveal';
      mine = false;
    } else {
      phase = 'waiting-on-them'; // they have not set it yet
    }
  }

  return {
    roundIndex: current,
    prompt: promptFor(seed, current),
    psychic,
    seat,
    mine,
    phase,
    target: state.target ?? null,
    given: !iAmPsychic ? (state.given ?? {}) : {},
    hints: hintsForRound(current),
    hidden: hiddenForRound(current),
    rounds: filled,
    points,
    done,
    canClaimForfeit: Boolean(
      !iAmPsychic && state.guess && !state.revealed && !state.forfeited && claimDue(state.guessAt, now),
    ),
    lateRevealOwed: (() => {
      for (const r of [...rounds.keys()].sort((a, b) => a - b)) {
        const s = rounds.get(r)!;
        if (s.forfeited && !s.revealed && psychicSeat(r) === seat && s.target) {
          return { round: r, target: s.target };
        }
      }
      return null;
    })(),
  };
}

/** A line for the waiting states — presence without pressure, and never a countdown. */
export function waitingLine(view: SignalView): string | null {
  switch (view.phase) {
    case 'waiting-on-them':
      // Was a tautology: psychic is BY DEFINITION the parity seat, so the
      // 'they have not set it yet' branch was unreachable and a guesser
      // waiting on the psychic to set was told they were being read. The
      // viewer's own seat is the discriminator. A guesser whose guess is
      // in (target still hidden) is waiting on the reveal, not the set.
      if (view.seat === view.psychic) return 'waiting for them to read you';
      return view.rounds[view.roundIndex]?.guess
        ? 'waiting for them to open their meaning'
        : 'they have not set it yet';
    case 'guess': {
      // Round-aware (2026-12-22): rounds 2-3 hand over ONE dial, not two - the old copy always said two.
      const handed = hintsForRound(view.roundIndex).length;
      return handed === 1
        ? 'they set what it means and gave you one dial. read the other two.'
        : 'they set what it means and gave you two dials. read the third.';
    }
    case 'reveal':
      return 'their meaning is open — see how close you were.';
    default:
      return null;
  }
}
