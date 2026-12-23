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
  PROMPTS,
  ROUNDS,
  promptIndexFor,
  hiddenForRound,
  hintsForRound,
  scoreDial,
  type Dial,
  type Readings,
  type SignalRound,
} from '../../minigames/signal.ts';
import { REDACTED, type GameEventType, type RoomEvent, type Seat } from '../room.ts';

export interface SignalSend {
  type: GameEventType;
  payload: unknown;
}

const promptFor = (i: number) => PROMPTS[promptIndexFor(0, i)];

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

export type Phase = 'psychic' | 'guess' | 'waiting-on-them' | 'reveal' | 'end';

export interface SignalView {
  roundIndex: number;
  prompt: string;
  psychic: Seat;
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
}

interface RoundState {
  given?: Partial<Record<Dial, number>>;
  /** visible target: own secret, or any secret once revealed */
  target?: Readings;
  guess?: Readings;
}

export function project(events: RoomEvent[], seat: Seat): SignalView {
  const revealed = new Set<Seat>();
  const rounds = new Map<number, RoundState>();

  const at = (r: number): RoundState => {
    let s = rounds.get(r);
    if (!s) {
      s = {};
      rounds.set(r, s);
    }
    return s;
  };

  for (const e of events) {
    const p = e.payload;
    if (typeof p === 'string' && p === REDACTED) {
      // a hidden secret: the envelope is all we get, and all we need — "they have set something"
      continue;
    }
    if (!p || typeof p !== 'object') continue;
    const payload = p as Record<string, unknown>;
    const r = typeof payload.round === 'number' ? payload.round : null;
    if (r === null) {
      if (e.type === 'reveal' && (payload.seat === 'a' || payload.seat === 'b')) revealed.add(payload.seat as Seat);
      continue;
    }

    if (e.type === 'move' && payload.given && typeof payload.given === 'object') {
      at(r).given = payload.given as Partial<Record<Dial, number>>;
    } else if (e.type === 'move' && payload.guess && typeof payload.guess === 'object') {
      at(r).guess = payload.guess as Readings;
    } else if (e.type === 'secret' && payload.target && typeof payload.target === 'object') {
      if (e.seat === seat) at(r).target = payload.target as Readings;
    } else if (e.type === 'reveal') {
      if (payload.seat === 'a' || payload.seat === 'b') revealed.add(payload.seat as Seat);
      if (payload.target && typeof payload.target === 'object' && e.type === 'reveal') {
        at(r).target = payload.target as Readings;
      }
    }
  }

  // second pass: a revealed seat's targets become visible, and every complete round scores the same way on both
  for (const e of events) {
    const p = e.payload;
    if (!p || typeof p !== 'object') continue;
    const payload = p as Record<string, unknown>;
    if (e.type === 'secret' && payload.target && typeof payload.round === 'number') {
      if (revealed.has(e.seat)) at(payload.round).target = payload.target as Readings;
    }
  }

  const filled: SignalRound[] = [];
  let points = 0;
  for (const r of [...rounds.keys()].sort((a, b) => a - b)) {
    const s = rounds.get(r)!;
    const score: Partial<Record<Dial, number>> = {};
    if (s.target && s.guess) {
      for (const d of hiddenForRound(r)) {
        score[d] = scoreDial(s.target[d], s.guess[d]);
        points += score[d] ?? 0;
      }
    }
    filled.push({
      promptIndex: r,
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
    return Boolean(s?.target && s?.guess && revealed.has(psychicSeat(r)));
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
  const state = rounds.get(current) ?? {};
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
    } else if (!revealed.has(seat)) {
      phase = 'reveal'; // the guess is in; open your meaning
      mine = true;
    } else {
      phase = 'waiting-on-them';
    }
  } else {
    if (state.given && !state.guess) {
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
    prompt: promptFor(current),
    psychic,
    mine,
    phase,
    target: state.target ?? null,
    given: !iAmPsychic ? (state.given ?? {}) : {},
    hints: hintsForRound(current),
    hidden: hiddenForRound(current),
    rounds: filled,
    points,
    done,
  };
}

/** A line for the waiting states — presence without pressure, and never a countdown. */
export function waitingLine(view: SignalView): string | null {
  switch (view.phase) {
    case 'waiting-on-them':
      return view.psychic === (view.roundIndex % 2 === 0 ? 'a' : 'b')
        ? 'waiting for them to read you'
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
