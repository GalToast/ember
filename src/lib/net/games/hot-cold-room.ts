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
 *   move   { round, band, distance }      the hider's adjudication, public (distance is coarse on purpose)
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
import { REDACTED, type GameEventType, type RoomEvent, type Seat } from '../room.ts';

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
export function adjudicate(roundIndex: number, point: Point, guess: Point): Send {
  const d = distance(point, guess);
  return { type: 'move', payload: { round: roundIndex, band: bandFor(d), distance: Math.round(d * 100) / 100 } };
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
  point?: Point;
  guesses: { point: Point; band?: string; distance?: number }[];
  revealed?: boolean;
}

function accFor(map: Map<number, Acc>, roundIndex: number): Acc {
  let a = map.get(roundIndex);
  if (!a) {
    a = { hider: hiderSeat(roundIndex), guesses: [] };
    map.set(roundIndex, a);
  }
  return a;
}

export function project(events: RoomEvent[], seat: Seat): HotColdView {
  const rounds = new Map<number, Acc>();
  let maxRound = 0;

  for (const e of events) {
    const p = e.payload;
    if (typeof p === 'string' && p === REDACTED) {
      if (e.type === 'secret') {
        // the spot exists and is not ours: note the round so the flow advances without leaking anything
        accFor(rounds, 0);
      }
      continue;
    }
    if (!p || typeof p !== 'object') continue;
    const payload = p as Record<string, unknown>;
    const r = typeof payload.round === 'number' ? payload.round : 0;
    maxRound = Math.max(maxRound, r);
    const acc = accFor(rounds, r);

    if (payload.difficulty) acc.difficulty = payload.difficulty as Difficulty;
    if (e.type === 'secret' && payload.point && typeof payload.point === 'object') {
      // only ever present for the hider: the store redacted it for everyone else
      acc.point = payload.point as Point;
    }
    if (e.type === 'move' && payload.guess && typeof payload.guess === 'object') {
      acc.guesses.push({ point: payload.guess as Point });
    }
    if (e.type === 'move' && typeof payload.band === 'string') {
      // attach the band to the most recent unanswered guess
      const last = [...acc.guesses].reverse().find((g) => !g.band);
      if (last) {
        last.band = payload.band;
        if (typeof payload.distance === 'number') last.distance = payload.distance;
      }
    }
    if (e.type === 'reveal') {
      acc.revealed = true;
      if (payload.point && typeof payload.point === 'object') acc.point = payload.point as Point;
    }
  }

  const build = (r: number): RoundView => {
    const a = rounds.get(r) ?? { hider: hiderSeat(r), guesses: [] };
    const radius = radiusFor(a.difficulty);
    const found = a.guesses.some((g) => g.band === 'found' || (a.point && distance(a.point, g.point) <= radius));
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
