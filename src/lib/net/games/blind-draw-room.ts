/**
 * Blind Draw, across two phones.
 *
 * The one-phone version had the app score the copy: it held A's stroke and computed what fraction of B's line landed
 * near it. The outside critics named that as the game's central fault — *"a shared activity with an automatic
 * grader"* — and the fix they proposed was to let the DRAWER judge. That fix and the two-phone model turn out to be
 * the same thing:
 *
 *   A draws a shape privately  ->  B draws a copy blind  ->  A judges the copy in three bands
 *
 * Two consequences, both wanted:
 *  - **the app never holds the answer.** A's stroke is a `secret`; B's copy is a public `move`; the verdict is A's
 *    band. The machine is not in the loop at all, which is the critics' fix applied literally.
 *  - **no warmth feedback is needed**, so nothing has to leak a bearing. Warmth was how the single-device version
 *    taught B where the line was; here the drawer's judgement carries that role, and it is a human one.
 *
 * Events:
 *   secret { round, stroke }        A's shape, never sent to B
 *   move   { round, stroke }        B's copy, public once submitted
 *   move   { round, band }          A's verdict: 'not it' | 'close' | 'you read my hand'
 *   reveal { round }                end of round; publishes A's stroke so you can compare lines
 *
 * Pure: no DOM, no transport, no clock.
 */
import { WORDS, GOAL_READS, type Point, type Stroke } from '../../minigames/blind-draw.ts';
import { REDACTED, liveEvents, type GameEventType, type RoomEvent, type Seat } from '../room.ts';

export type Band = 'not it' | 'close' | 'you read my hand';

/** Ordered, so "best of two" and the run total mean something. */
export const BANDS: Band[] = ['not it', 'close', 'you read my hand'];

/**
 * The word both phones draw for a round.
 *
 * It has to be IDENTICAL on both devices and it has to be the same across a reload, so it is derived from the round
 * index, not dealt by one phone. (One-phone Blind Draw dealt a word from the app; the app is out of the loop here, so
 * the round index is the only shared authority both seats already have.)
 */
export function wordFor(roundIndex: number): string {
  return WORDS[((roundIndex % WORDS.length) + WORDS.length) % WORDS.length];
}

export function bandValue(band: Band): number {
  return band === 'you read my hand' ? 2 : band === 'close' ? 1 : 0;
}

export interface Send {
  type: GameEventType;
  payload: unknown;
}

export const ROUNDS = 3;

/** Round i is A's shape when i is even — both of you draw, both of you copy. */
export function drawerSeat(roundIndex: number): Seat {
  return roundIndex % 2 === 0 ? 'a' : 'b';
}

/**
 * The drawer opens the round with TWO events: a public "I have drawn" marker and the private shape.
 *
 * Without the marker the copier cannot tell an empty round from a drawn one — a tombstone says something exists but
 * not which kind of thing — so the copy screen would appear before there was anything to copy. Same lesson as
 * Trade's pick: a private value plus a public existence marker.
 */
export function setShape(roundIndex: number, stroke: Stroke): Send[] {
  return [
    { type: 'move', payload: { round: roundIndex, drew: true } },
    { type: 'secret', payload: { round: roundIndex, stroke } },
  ];
}

export function sendCopy(roundIndex: number, stroke: Stroke): Send {
  return { type: 'move', payload: { round: roundIndex, stroke } };
}

/**
 * The drawer's verdict, which also ENDS the round.
 *
 * Two events from one action, on purpose: the verdict (public, the result) and the reveal that publishes the shape
 * (which the copier needs to see what they were aiming at). Returning them together removes a phase — the first
 * version had a separate 'reveal' step that the view model could never actually reach, because judging already
 * advanced the current round.
 */
export function judgeCopy(roundIndex: number, band: Band, stroke: Stroke): Send[] {
  return [
    { type: 'move', payload: { round: roundIndex, band } },
    { type: 'reveal', payload: { seat: drawerSeat(roundIndex), round: roundIndex, stroke } },
  ];
}



export type Phase = 'draw' | 'copy' | 'judge' | 'waiting' | 'end';

export interface RoundView {
  index: number;
  /** the word to draw, shared by derivation rather than dealt */
  word: string;
  drawer: Seat;
  /** present for the drawer, and for everyone after the reveal */
  shape: Stroke | null;
  /** B's copy, once submitted */
  copy: Stroke | null;
  band: Band | null;
  points: number;
}

export interface BlindDrawView {
  roundIndex: number;
  phase: Phase;
  mine: boolean;
  round: RoundView;
  rounds: RoundView[];
  total: number;
  done: boolean;
  /** true when this seat drew the shape for the current round */
  iAmDrawer: boolean;
}

interface Acc {
  drawer: Seat;
  /** public: the drawer has committed a shape, whatever it is */
  drew?: boolean;
  secretStroke?: Stroke;
  copy?: Stroke;
  band?: Band;
}

export function project(events: RoomEvent[], seat: Seat): BlindDrawView {
  events = liveEvents(events); // events before the last reset are history, never the round
  const rounds = new Map<number, Acc>();
  for (const e of events) {
    const p = e.payload;
    if (typeof p === 'string' && p === REDACTED) continue; // the shape exists and is not ours
    if (!p || typeof p !== 'object') continue;
    const payload = p as Record<string, unknown>;
    if (typeof payload.round !== 'number') continue;
    const r = payload.round;
    let a = rounds.get(r);
    if (!a) {
      a = { drawer: drawerSeat(r) };
      rounds.set(r, a);
    }
    if (e.type === 'move' && payload.drew === true) {
      a.drew = true;
    }
    if (e.type === 'secret' && Array.isArray(payload.stroke)) {
      a.secretStroke = payload.stroke as Stroke; // only ever our own
    }
    if (e.type === 'move' && Array.isArray(payload.stroke)) {
      a.copy = payload.stroke as Stroke;
    }
    if (e.type === 'move' && typeof payload.band === 'string') {
      a.band = payload.band as Band;
    }
    if (e.type === 'reveal' && Array.isArray(payload.stroke)) {
      a.secretStroke = payload.stroke as Stroke; // published by the reveal
    }
  }

  const build = (r: number): RoundView => {
    const a = rounds.get(r) ?? { drawer: drawerSeat(r) };
    return {
      index: r,
      word: wordFor(r),
      drawer: a.drawer,
      shape: a.secretStroke ?? null,
      copy: a.copy ?? null,
      band: a.band ?? null,
      points: a.band ? bandValue(a.band) : 0,
    };
  };

  // the current round is the first that has not been judged yet
  let current = 0;
  for (let r = 0; r < ROUNDS; r++) {
    const a = rounds.get(r);
    if (!a?.band) {
      current = r;
      break;
    }
    current = r;
  }

  const round = build(current);
  const acc = rounds.get(current);
  const iAmDrawer = round.drawer === seat;

  let phase: Phase;
  let mine = false;
  if (!acc?.secretStroke && iAmDrawer) {
    phase = 'draw';
    mine = true;
  } else if (acc?.drew && !acc?.copy && !iAmDrawer) {
    phase = 'copy';
    mine = true;
  } else if (acc?.copy && !acc?.band && iAmDrawer) {
    phase = 'judge'; // the drawer decides; there is no machine score behind this
    mine = true;
  } else if (acc?.band) {
    // the round is judged and published: both seats are simply waiting for the next one
    phase = 'waiting';
  } else {
    phase = 'waiting';
  }

  const all = [...Array(ROUNDS).keys()].map(build);
  const done = all.every((r) => r.band !== null);
  const total = all.reduce((n, r) => n + r.points, 0);

  return { roundIndex: current, phase: done ? 'end' : phase, mine, round, rounds: all, total, done, iAmDrawer };
}

/**
 * The run's shared target: this many reads across three shapes to win.
 * The band is public, so both seats compute the same total.
 */
export const BLIND_DRAW_GOAL = GOAL_READS;

/** Did the pair reach the goal — the band total is public, so both seats compute the same number. */
export function blindDrawOutcome(view: BlindDrawView): 'won' | 'lost' {
  return view.total >= BLIND_DRAW_GOAL ? 'won' : 'lost';
}

/** The payoff line for the end screen: total reads against the goal. */
export function blindDrawGoalLine(view: BlindDrawView): string {
  const won = blindDrawOutcome(view) === 'won';
  if (won) return `You read each other — ${view.total} of ${BLIND_DRAW_GOAL}.`;
  return `${view.total} of ${BLIND_DRAW_GOAL} reads — not this time.`;
}

/** How many times each band was awarded across the run. */
export function blindDrawTally(view: BlindDrawView): Record<Band, number> {
  const tally: Record<Band, number> = { 'not it': 0, close: 0, 'you read my hand': 0 };
  for (const r of view.rounds) {
    if (r.band) tally[r.band] += 1;
  }
  return tally;
}

/** One line per state, written for the person who is not looking at the other phone. */
export function waitingLine(view: BlindDrawView): string {
  switch (view.phase) {
    case 'draw':
      return 'draw a shape. They will copy it without seeing it.';
    case 'copy':
      return 'copy the shape from the word alone — you cannot see their line, and they will judge how close you came.';
    case 'judge':
      return 'they have drawn their copy. Only you can see how close it is.';
    case 'waiting': {
      // A real phone caught this: with no events at all, the copier was told to wait for a JUDGEMENT that could not
      // exist yet. 'waiting' is three different situations and the copy must say which one it is.
      if (view.round.copy) return 'waiting for them to judge';
      if (view.round.shape) return 'waiting for them to draw';
      return view.iAmDrawer ? 'waiting for them to copy' : 'waiting for them to draw';
    }
    default:
      return 'that is the run';
  }
}
