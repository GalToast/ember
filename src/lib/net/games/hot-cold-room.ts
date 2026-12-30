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
}

export interface HotColdView {
  roundIndex: number;
  phase: Phase;
  mine: boolean;
  round: RoundView;
  rounds: RoundView[];
  score: { hider: number; seeker: number };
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
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
const validPoint = (v: unknown): v is Point =>
  isRecord(v) && typeof v.x === 'number' && typeof v.y === 'number' &&
  Number.isFinite(v.x) && Number.isFinite(v.y) && v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1;
const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const BAND_WORDS = new Set(['found', 'hot', 'warm', 'cool', 'cold', 'freezing']);

/**
 * First valid event per seat/phase slot wins. Only the earliest unfinished
 * round accepts events, so future rounds cannot be pre-seeded. The hider alone
 * sets difficulty/spot/band/reveal; the seeker alone guesses, and only while
 * the previous guess has been answered. Reveal binds to the first secret.
 * Store validation runs this over the full log, where band truth can also be
 * recomputed from the secret spot; a redacted projection enforces the same
 * seat/phase/order rules on the envelopes it can see.
 */
function reduceHotCold(events: RoomEvent[], viewer: Seat | null): { rounds: Map<number, Acc>; accepted: Set<number> } {
  const ordered = liveEvents([...events].sort((a, b) => a.seq - b.seq));
  const rounds = new Map<number, Acc>();
  const accepted = new Set<number>();
  let current = 0;
  const accFor = (r: number): Acc => {
    let a = rounds.get(r);
    if (!a) { a = { hider: hiderSeat(r), guesses: [] }; rounds.set(r, a); }
    return a;
  };
  const roundDone = (a: Acc) =>
    Boolean(a.revealed && (a.guesses.some((g) => g.band === 'found') || a.guesses.length >= MAX_TAPS));

  for (const e of ordered) {
    if (current >= ROUNDS) break;
    const acc = accFor(current);
    const hider = acc.hider;
    const seeker: Seat = hider === 'a' ? 'b' : 'a';
    const found = acc.guesses.some((g) => g.band === 'found');
    const exhausted = acc.guesses.length >= MAX_TAPS && acc.guesses.every((g) => g.band);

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
      if (e.seat !== hider || acc.difficulty || !DIFFICULTIES.some((d) => d.id === payload.difficulty)) continue;
      acc.difficulty = payload.difficulty as Difficulty;
      accepted.add(e.seq);
    } else if (e.type === 'secret' && 'point' in payload) {
      if (e.seat !== hider || !acc.difficulty || acc.secretSeen || !validPoint(payload.point)) continue;
      acc.secretSeen = true;
      acc.secretPoint = payload.point;
      if (viewer === null || viewer === hider) acc.point = payload.point;
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'guess' in payload) {
      if (e.seat !== seeker || !acc.secretSeen || found || exhausted || acc.revealed) continue;
      if (acc.guesses.length >= MAX_TAPS || acc.guesses.some((g) => !g.band) || !validPoint(payload.guess)) continue;
      acc.guesses.push({ point: payload.guess });
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'band' in payload) {
      const last = acc.guesses[acc.guesses.length - 1];
      if (e.seat !== hider || !last || last.band || typeof payload.band !== 'string' || !BAND_WORDS.has(payload.band)) continue;
      if (acc.secretPoint) {
        const d = distance(acc.secretPoint, last.point);
        const truth = d <= radiusFor(acc.difficulty) ? 'found' : bandFor(d);
        if (payload.band !== truth) continue;
      }
      last.band = payload.band;
      accepted.add(e.seq);
    } else if (e.type === 'reveal') {
      if (e.seat !== hider || payload.seat !== e.seat || acc.revealed || !(found || exhausted)) continue;
      if (!validPoint(payload.point)) continue;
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

export function project(events: RoomEvent[], seat: Seat): HotColdView {
  const { rounds } = reduceHotCold(events, seat);

  const build = (r: number): RoundView => {
    const a = rounds.get(r) ?? { hider: hiderSeat(r), guesses: [] };
    const radius = radiusFor(a.difficulty);
    const found = a.guesses.some((g) => g.band === 'found' || (a.revealed && a.point && distance(a.point, g.point) <= radius));
    return {
      index: r,
      hider: a.hider,
      difficulty: a.difficulty ?? null,
      point: a.point ?? null,
      guesses: a.guesses,
      found,
      tapsLeft: Math.max(0, MAX_TAPS - a.guesses.length),
    };
  };

  // the current round is the first that is not finished (found, or out of taps, and revealed), else the last
  let current = 0;
  for (let r = 0; r < ROUNDS; r++) {
    const rv = build(r);
    const finished = (rv.found || rv.tapsLeft === 0) && Boolean(rounds.get(r)?.revealed);
    if (!finished) {
      current = r;
      break;
    }
    current = r;
  }

  const round = build(current);
  const iAmHider = round.hider === seat;
  const knowsSpot = iAmHider || Boolean(rounds.get(current)?.revealed);
  const awaitingBand = round.guesses.length > 0 && !round.guesses[round.guesses.length - 1].band;

  let phase: Phase;
  let mine = false;
  if (!round.difficulty) {
    // nobody has hidden yet: only the hider can start
    phase = iAmHider ? 'hide' : 'seek';
    mine = iAmHider;
  } else if (round.found || round.tapsLeft === 0) {
    const revealed = Boolean(rounds.get(current)?.revealed);
    phase = revealed ? (current + 1 >= ROUNDS ? 'end' : 'reveal') : 'reveal';
    mine = revealed ? false : true; // whichever seat ends the round, someone opens it
  } else if (awaitingBand) {
    phase = iAmHider ? 'adjudicate' : 'seek';
    mine = iAmHider;
  } else {
    phase = iAmHider ? 'seek' : 'seek'; // the seeker taps; the hider waits
    mine = !iAmHider;
  }

  const all = [...Array(ROUNDS).keys()].map(build);
  const done = all.every((rv) => rv.found || rv.tapsLeft === 0) && all.every((rv, i) => Boolean(rounds.get(i)?.revealed));

  // score: a found spot pays the seeker, a survived one pays the hider — the rung sets the stake
  let hider = 0;
  let seeker = 0;
  for (const rv of all) {
    if (!rounds.get(rv.index)?.revealed) continue;
    const stake = rewardFor(rv.difficulty);
    if (rv.found) seeker += stake;
    else if (rv.tapsLeft === 0) hider += stake;
  }

  return {
    roundIndex: current,
    phase: done ? 'end' : phase,
    mine,
    round,
    rounds: all,
    score: { hider, seeker },
    done,
    knowsSpot,
  };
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

/** A human line for the hider's turn to adjudicate. */
export function adjudicateLine(view: HotColdView): string {
  const last = view.round.guesses[view.round.guesses.length - 1];
  if (!last) return 'they have not tapped yet';
  return last.band ? `said: ${bandLine(last.band)}` : 'they tapped — tell them how close it was';
}

export { DIFFICULTIES, ROUNDS, MAX_TAPS, heatFor };
