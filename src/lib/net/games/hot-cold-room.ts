/**
 * Hot & Cold, across two phones.
 *
 * This game has a structural problem on one device that disappears on two: the seeker needs TEMPERATURE feedback,
 * and temperature is a function of the distance to a spot only the hider knows. On one phone the app computes it —
 * and the app is therefore holding the secret.
 *
 * Across two phones nobody has to hand it to a machine: **the hider adjudicates**. Every guess is public, the
 * hider's phone replies with a band, and the seeker's phone never receives the point at all. That is better than
 * the single-device version on its own terms — the hider watches you get warmer, which is the social pleasure the
 * one-phone version spends on an algorithm.
 *
 * Events, in the order they happen:
 *   secret { round, difficulty, point }   the hider's spot — never sent to the seeker
 *   move   { round, guess }               the seeker's tap, public
 *   move   { round, band }                the hider's adjudication, public (no distance: it triangulates)
 *   reveal { round }                      the end of a round: the point becomes public
 *
 * Pure: no DOM, no transport, no clock.
 */
import {
  DIFFICULTIES,
  MAX_TAPS,
  ROUNDS,
  bandFor,
  distance,
  radiusFor,
  rewardFor,
  heatFor,
  type Difficulty,
  type Point,
} from '../../minigames/hot-cold.ts';
import { REDACTED, liveEvents, type GameEventType, type RoomEvent, type Seat } from '../room.ts';
import { PAYOFF_CLAIM_AFTER_MS, claimDue, claimForfeitSend } from './payoff-claim.ts';

export { PAYOFF_CLAIM_AFTER_MS };

export interface Send {
  type: GameEventType;
  payload: unknown;
}

/** Round i is hider A's when i is even — both of you hide, both of you seek. */
export function hiderSeat(roundIndex: number): Seat {
  return roundIndex % 2 === 0 ? 'a' : 'b';
}

/**
 * The stake is PUBLIC and the spot is PRIVATE — two events, for the same reason Signal hands over its dials.
 *
 * The seeker is entitled to know how tight the target is (that is the wager the hider chose, and the game is
 * unplayable without it). The point is not: it is the answer. My first version put both in the secret, so the
 * seeker was never told the rung and could not reason about risk at all.
 */
export function setSpot(roundIndex: number, difficulty: Difficulty, point: Point): Send[] {
  return [
    { type: 'move', payload: { round: roundIndex, difficulty } },
    { type: 'secret', payload: { round: roundIndex, point } },
  ];
}

export function sendGuess(roundIndex: number, guess: Point): Send {
  return { type: 'move', payload: { round: roundIndex, guess } };
}

/**
 * The hider's answer. Only the BAND and a coarse distance travel — never a vector to the spot, which would let a
 * seeker triangulate after three guesses and end the round by arithmetic instead of by reading the warmth.
 */
export function adjudicate(roundIndex: number, point: Point, guess: Point, difficulty?: Difficulty | null): Send {
  const d = distance(point, guess);
  // Band only: an exact/coarse distance is triangulatable across guesses.
  return { type: 'move', payload: { round: roundIndex, band: d <= radiusFor(difficulty) ? 'found' : bandFor(d) } };
}

/**
 * The reveal carries the spot. The wire is append-only: the seeker received a tombstone, and a reveal that only
 * flipped a flag would leave them unable to see what they were hunting (the same bug Signal's first reveal had).
 */
export function endRound(roundIndex: number, point: Point): Send {
  // `seat` is part of the room's reveal contract (it names whose secret is being published). Leaving it out makes
  // the store reject the event, and a rejected send is silent unless the caller checks the result — which is
  // exactly how this failed the first time.
  return { type: 'reveal', payload: { seat: hiderSeat(roundIndex), round: roundIndex, point } };
}

/** The seeker's forfeit claim when the hider withholds the band or the reveal past the claim window. */
export function claimForfeit(roundIndex: number): Send {
  return claimForfeitSend(roundIndex);
}

export type Phase = 'hide' | 'seek' | 'adjudicate' | 'reveal' | 'end';

export interface RoundView {
  index: number;
  hider: Seat;
  difficulty: Difficulty | null;
  /** the hider's spot — present only for the hider, or after the reveal */
  point: Point | null;
  guesses: { point: Point; band?: string; distance?: number }[];
  found: boolean;
  tapsLeft: number;
  /** the spot was published — the payoff the seeker compares against */
  revealed: boolean;
  /** the round was settled by a forfeit claim instead of a reveal */
  forfeited: boolean;
}

export interface HotColdView {
  roundIndex: number;
  phase: Phase;
  mine: boolean;
  round: RoundView;
  rounds: RoundView[];
  /** points banked per PERSON (the hider alternates, so role totals mix both players into both buckets) */
  score: { a: number; b: number };
  /** who banked more, once the run is done; null while it is live */
  winner: Seat | 'draw' | null;
  /** the hider has withheld the band/reveal past the claim window and this seat may claim the forfeit */
  canClaimForfeit: boolean;
  done: boolean;
  /** what this seat is allowed to know about the spot */
  knowsSpot: boolean;
}

interface Acc {
  hider: Seat;
  difficulty?: Difficulty;
  secretSeen?: boolean;
  point?: Point;
  secretPoint?: Point;
  guesses: { point: Point; band?: string; distance?: number }[];
  revealed?: boolean;
  /** settled by the seeker's forfeit claim (band or reveal withheld) */
  forfeited?: boolean;
  /** a withheld band forfeits as FOUND: withholding must never pay better than answering */
  forfeitFound?: boolean;
  /** store stamp of the latest guess (band due) and latest band (reveal due), for claim timing */
  lastGuessAt?: number;
  lastBandAt?: number;
  /** identical retries accepted so far, PER KIND (fix300 #81) */
  retries: Record<string, number>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const validPoint = (v: unknown): v is Point =>
  isRecord(v) && Object.keys(v).length === 2 && typeof v.x === 'number' && typeof v.y === 'number' &&
  Number.isFinite(v.x) && Number.isFinite(v.y) && v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1;
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const BAND_WORDS = new Set(['found', 'hot', 'warm', 'cool', 'cold', 'freezing']);
/** Exact payload shapes: junk fields are log bloat the partner must replay, so they never enter. */
const exactKeys = (payload: Record<string, unknown>, keys: string[]) =>
  Object.keys(payload).length === keys.length && keys.every((k) => k in payload);
/** Identical re-sends of the marker/secret pair are accepted (a dropped ack must not brick the
 * round), but only a bounded number — idempotency is a retry path, not a spam channel. */
const MAX_RETRIES = 4;
const retryOk = (acc: Acc, kind: string): boolean => {
  if ((acc.retries[kind] ?? 0) >= MAX_RETRIES) return false;
  acc.retries[kind] = (acc.retries[kind] ?? 0) + 1;
  return true;
};

/**
 * First valid event per seat/phase slot wins. Only the earliest unfinished
 * round accepts events, so future rounds cannot be pre-seeded. The hider alone
 * sets difficulty/spot/band/reveal; the seeker alone guesses, and only while
 * the previous guess has been answered. Reveal binds to the first secret.
 * Store validation runs this over the full log, where band truth can also be
 * recomputed from the secret spot; a redacted projection enforces the same
 * seat/phase/order rules on the envelopes it can see.
 *
 * Two recovery paths keep a dropped request from bricking the round:
 *  - Hiding is two sends (difficulty marker, then secret spot). If the secret
 *    fails after the marker lands, the retry re-sends BOTH: an identical
 *    marker (and an identical secret, if that landed but its ack was lost)
 *    is accepted idempotently, bounded by MAX_RETRIES. A DIFFERENT marker
 *    or spot is still refused — first wins.
 *  - The payoff steps (band, reveal) belong to the hider, who knows the
 *    outcome. Withheld past PAYOFF_CLAIM_AFTER_MS, the seeker may claim the
 *    forfeit: a withheld band settles as found, a withheld reveal settles
 *    on the public bands. Either way the round ends instead of freezing.
 */
function reduceHotCold(events: RoomEvent[], viewer: Seat | null): { rounds: Map<number, Acc>; accepted: Set<number> } {
  const ordered = liveEvents([...events].sort((a, b) => a.seq - b.seq));
  const rounds = new Map<number, Acc>();
  const accepted = new Set<number>();
  let current = 0;
  const accFor = (r: number): Acc => {
    let a = rounds.get(r);
    if (!a) { a = { hider: hiderSeat(r), guesses: [], retries: {} }; rounds.set(r, a); }
    return a;
  };
  const settled = (a: Acc) => Boolean(a.revealed || a.forfeited);
  const roundDone = (a: Acc) =>
    Boolean(
      a.forfeited ||
        (a.revealed && (a.guesses.some((g) => g.band === 'found') || a.guesses.length >= MAX_TAPS)),
    );

  for (const e of ordered) {
    // Reveal for an already-settled round: an idempotent duplicate (ack
    // lost, bounded) or the FIRST reveal after a forfeit claim — the
    // score settled on the claim, but the spot payoff must still be
    // publishable (fix300 #95). Bound to the secret either way.
    if (e.type === 'reveal' && isRecord(e.payload) && typeof e.payload.round === 'number' && e.payload.round < current) {
      const prev = rounds.get(e.payload.round);
      if (
        prev && (prev.revealed || prev.forfeited) && e.seat === prev.hider && e.payload.seat === e.seat &&
        exactKeys(e.payload, ['seat', 'round', 'point']) && validPoint(e.payload.point) &&
        prev.secretPoint && samePoint(e.payload.point, prev.secretPoint) &&
        (prev.revealed ? retryOk(prev, 'reveal') : true)
      ) {
        prev.point = e.payload.point;
        prev.revealed = true;
        accepted.add(e.seq);
      }
      continue;
    }
    if (current >= ROUNDS) break;
    const acc = accFor(current);
    const hider = acc.hider;
    const seeker: Seat = hider === 'a' ? 'b' : 'a';
    const found = acc.guesses.some((g) => g.band === 'found');
    const exhausted = acc.guesses.length >= MAX_TAPS && acc.guesses.every((g) => g.band);
    const awaitingBand = acc.guesses.length > 0 && !acc.guesses[acc.guesses.length - 1].band;

    if (e.payload === REDACTED) {
      if (e.type === 'secret' && e.seat === hider && acc.difficulty && !acc.secretSeen) {
        acc.secretSeen = true;
        accepted.add(e.seq);
      }
      continue;
    }
    if (!isRecord(e.payload) || e.payload.round !== current) continue;
    const payload = e.payload;

    if (e.type === 'move' && 'difficulty' in payload) {
      if (e.seat !== hider || !exactKeys(payload, ['round', 'difficulty'])) continue;
      if (!DIFFICULTIES.some((d) => d.id === payload.difficulty)) continue;
      if (acc.difficulty) {
        // identical marker re-sent on retry: accept, change nothing
        if (payload.difficulty !== acc.difficulty || !retryOk(acc, 'difficulty')) continue;
        accepted.add(e.seq);
        continue;
      }
      acc.difficulty = payload.difficulty as Difficulty;
      accepted.add(e.seq);
    } else if (e.type === 'secret' && 'point' in payload) {
      if (e.seat !== hider || !acc.difficulty || !exactKeys(payload, ['round', 'point']) || !validPoint(payload.point)) continue;
      if (acc.secretSeen) {
        if (!acc.secretPoint || !samePoint(payload.point, acc.secretPoint) || !retryOk(acc, 'secret')) continue;
        accepted.add(e.seq);
        continue;
      }
      acc.secretSeen = true;
      acc.secretPoint = payload.point;
      if (viewer === null || viewer === hider) acc.point = payload.point;
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'guess' in payload) {
      if (e.seat !== seeker || !acc.secretSeen || found || exhausted || settled(acc)) continue;
      if (!exactKeys(payload, ['round', 'guess'])) continue;
      if (acc.guesses.length >= MAX_TAPS || awaitingBand || !validPoint(payload.guess)) continue;
      acc.guesses.push({ point: payload.guess });
      acc.lastGuessAt = e.at;
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'band' in payload) {
      const last = acc.guesses[acc.guesses.length - 1];
      if (e.seat !== hider || !exactKeys(payload, ['round', 'band'])) continue;
      if (typeof payload.band !== 'string' || !BAND_WORDS.has(payload.band)) continue;
      if (!last) continue;
      if (last.band) {
        if (payload.band !== last.band || !retryOk(acc, 'band')) continue;
        accepted.add(e.seq);
        continue;
      }
      if (acc.secretPoint) {
        const d = distance(acc.secretPoint, last.point);
        const truth = d <= radiusFor(acc.difficulty) ? 'found' : bandFor(d);
        if (payload.band !== truth) continue;
      }
      last.band = payload.band;
      acc.lastBandAt = e.at;
      accepted.add(e.seq);
    } else if (e.type === 'move' && payload.forfeit === true) {
      // The seeker claims a withheld payoff. Band withheld -> found;
      // reveal withheld (found/exhausted, all bands public) -> settle as-is.
      if (e.seat !== seeker || !exactKeys(payload, ['round', 'forfeit']) || settled(acc)) continue;
      const bandDue = awaitingBand ? acc.lastGuessAt : null;
      const revealDue = !awaitingBand && (found || exhausted) ? acc.lastBandAt : null;
      const dueAt = bandDue ?? revealDue;
      if (dueAt === undefined || dueAt === null || !claimDue(dueAt, e.at)) continue;
      acc.forfeited = true;
      if (awaitingBand) acc.forfeitFound = true;
      accepted.add(e.seq);
    } else if (e.type === 'reveal') {
      if (e.seat !== hider || payload.seat !== e.seat || settled(acc) || !(found || exhausted)) continue;
      if (!exactKeys(payload, ['seat', 'round', 'point']) || !validPoint(payload.point)) continue;
      if (acc.secretPoint && !samePoint(payload.point, acc.secretPoint)) continue;
      acc.point = payload.point;
      acc.revealed = true;
      accepted.add(e.seq);
    } else {
      continue;
    }
    if (roundDone(acc)) current += 1;
  }
  return { rounds, accepted };
}

/** Store-side check over the full (unredacted) log. */
export function validateHotColdEvent(events: RoomEvent[], candidate: RoomEvent): boolean {
  return reduceHotCold([...events, candidate], null).accepted.has(candidate.seq);
}

export function project(events: RoomEvent[], seat: Seat, now: number = Date.now()): HotColdView {
  const { rounds } = reduceHotCold(events, seat);

  const build = (r: number): RoundView => {
    const a = rounds.get(r) ?? { hider: hiderSeat(r), guesses: [], retries: {} };
    const radius = radiusFor(a.difficulty);
    const found = Boolean(
      a.forfeitFound ||
        a.guesses.some((g) => g.band === 'found' || (a.revealed && a.point && distance(a.point, g.point) <= radius)),
    );
    return {
      index: r,
      hider: a.hider,
      difficulty: a.difficulty ?? null,
      point: a.point ?? null,
      guesses: a.guesses,
      found,
      tapsLeft: Math.max(0, MAX_TAPS - a.guesses.length),
      revealed: Boolean(a.revealed),
      forfeited: Boolean(a.forfeited),
    };
  };

  // the current round is the first that is not settled (revealed or forfeited), else the last
  let current = 0;
  for (let r = 0; r < ROUNDS; r++) {
    const a = rounds.get(r);
    current = r;
    if (!a?.revealed && !a?.forfeited) break;
  }

  const round = build(current);
  const acc = rounds.get(current);
  const iAmHider = round.hider === seat;
  const knowsSpot = iAmHider || round.revealed;
  const awaitingBand = round.guesses.length > 0 && !round.guesses[round.guesses.length - 1].band;
  const settled = round.revealed || round.forfeited;

  let phase: Phase;
  let mine = false;
  if (!acc?.secretSeen) {
    // No spot is committed yet — including the marker-only state where the
    // difficulty landed but the secret did not. The HIDER still owns the
    // round (they re-hide to complete the pair); the seeker waits. Telling
    // the seeker to tap here inverted the roles and every guess bounced.
    phase = iAmHider ? 'hide' : 'seek';
    mine = iAmHider;
  } else if (awaitingBand && !settled) {
    // The hider owes a band — including on the LAST tap. Checking exhaustion
    // first sent a 12-tap round to 'reveal' with no band, where the reveal
    // was validator-rejected and the round (and run) bricked.
    phase = iAmHider ? 'adjudicate' : 'seek';
    mine = iAmHider;
  } else if (round.found || round.tapsLeft === 0) {
    phase = settled && current + 1 >= ROUNDS ? 'end' : 'reveal';
    mine = settled ? false : iAmHider; // only the hider can end the round
  } else {
    phase = 'seek'; // the seeker taps; the hider waits
    mine = !iAmHider;
  }

  const all = [...Array(ROUNDS).keys()].map(build);
  const done = all.every((rv) => rv.revealed || rv.forfeited);

  // Score per PERSON: a found spot pays that round's seeker, a survived one
  // its hider. Role totals mixed both players into both buckets because the
  // hider alternates every round.
  const score = { a: 0, b: 0 };
  for (const rv of all) {
    if (!rv.revealed && !rv.forfeited) continue;
    const stake = rewardFor(rv.difficulty);
    const seekerSeat: Seat = rv.hider === 'a' ? 'b' : 'a';
    if (rv.found) score[seekerSeat] += stake;
    else if (rv.tapsLeft === 0 || rv.forfeited) score[rv.hider] += stake;
  }
  const winner: Seat | 'draw' | null = !done ? null : score.a === score.b ? 'draw' : score.a > score.b ? 'a' : 'b';

  const canClaimForfeit = Boolean(
    !iAmHider &&
      !settled &&
      ((awaitingBand && claimDue(acc?.lastGuessAt, now)) ||
        (!awaitingBand && (round.found || round.tapsLeft === 0) && claimDue(acc?.lastBandAt, now))),
  );

  return {
    roundIndex: current,
    phase: done ? 'end' : phase,
    mine,
    round,
    rounds: all,
    score,
    winner,
    canClaimForfeit,
    done,
    knowsSpot,
  };
}

/** The end line from this seat's side: who banked more across the four hides. */
export function hotColdOutcomeLine(view: HotColdView, seat: Seat): string {
  const mine = view.score[seat];
  const theirs = view.score[seat === 'a' ? 'b' : 'a'];
  if (view.winner === 'draw') return `dead even — ${mine} each.`;
  if (view.winner === seat) return `you banked ${mine} to their ${theirs} — the hunt is yours.`;
  if (view.winner) return `they banked ${theirs} to your ${mine} — the hunt is theirs.`;
  return `you ${mine} · them ${theirs}`;
}

/** What the seeker is told after each tap — warmth in words, never a bearing. */
export function bandLine(band: string | undefined): string {
  switch (band) {
    case 'found':
      return 'found it';
    case 'hot':
      return 'hot — you are close';
    case 'warm':
      return 'warmer';
    case 'cool':
      return 'cooling';
    case 'cold':
      return 'cold — a way off';
    case 'freezing':
      return 'freezing';
    default:
      return 'waiting for them to say';
  }
}


export { DIFFICULTIES, ROUNDS, MAX_TAPS, heatFor };
