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
import { WORDS, GOAL_READS, isValidStroke, type Point, type Stroke } from '../../minigames/blind-draw.ts';
import { REDACTED, liveEvents, type GameEventType, type RoomEvent, type Seat } from '../room.ts';
import { PAYOFF_CLAIM_AFTER_MS, claimDue, claimForfeitSend } from './payoff-claim.ts';

export { PAYOFF_CLAIM_AFTER_MS };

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
export function wordFor(roundIndex: number, seed = 0): string {
  const i = Math.abs(Math.floor(seed)) + Math.max(0, Math.floor(roundIndex)) * 5;
  return WORDS[i % WORDS.length];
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
 * Cap a stroke for the wire. A legal stroke may carry 4096 points, which is
 * 81-146KB of JSON — past the room store's 64KB body limit, so an honest
 * detailed drawing died on send (and the socket with it). Downsample to at
 * most MAX_WIRE_POINTS evenly spaced points (endpoints and the bounding-box
 * extremes always kept, so the shape's extent — what isValidStroke measures
 * — survives) and round coordinates to 4 decimals: ~512 x 21 bytes worst
 * case, comfortably under the limit, visually identical at canvas size.
 */
export const MAX_WIRE_POINTS = 512;
export function downsampleStroke(stroke: Stroke, maxPoints: number = MAX_WIRE_POINTS): Stroke {
  const round4 = (pt: Point): Point => ({
    x: Math.round(pt.x * 10000) / 10000,
    y: Math.round(pt.y * 10000) / 10000,
  });
  if (stroke.length <= maxPoints) return stroke.map(round4);
  const keep = new Set<number>([0, stroke.length - 1]);
  // bounding-box extremes, so extent checks see the same span
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  stroke.forEach((pt, i) => {
    if (pt.x < stroke[minX].x) minX = i;
    if (pt.x > stroke[maxX].x) maxX = i;
    if (pt.y < stroke[minY].y) minY = i;
    if (pt.y > stroke[maxY].y) maxY = i;
  });
  for (const i of [minX, maxX, minY, maxY]) keep.add(i);
  // The extremes are part of the budget, not on top of it: sampling a full
  // maxPoints evenly-spaced set AND adding up to 4 extremes returned 516
  // points for a 512 cap. Sample only the slots the extremes did not take.
  const slots = Math.max(0, maxPoints - keep.size);
  if (slots > 0) {
    const step = (stroke.length - 1) / (slots + 1);
    for (let i = 1; i <= slots; i++) keep.add(Math.round(i * step));
  }
  return [...keep].sort((a, b) => a - b).slice(0, Math.max(0, maxPoints)).map((i) => round4(stroke[i]));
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



/** Claim the forfeit when the drawer withholds the judgement past the claim
 * window. The round settles at the top band — withholding can never beat
 * judging (a judgement pays at most that), so the drawer who knows how the
 * copy came out cannot stall the run to protect the score. */
export function claimForfeit(roundIndex: number): Send {
  return claimForfeitSend(roundIndex);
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
  /** settled by the copier's forfeit claim instead of a judgement */
  forfeited: boolean;
  points: number;
  /** the shape was published — the copier can compare lines */
  revealed: boolean;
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
  /** the judgement is withheld past the claim window and this seat may claim the forfeit */
  canClaimForfeit: boolean;
}

interface Acc {
  drawer: Seat;
  /** public: the drawer has committed a shape, whatever it is */
  drew?: boolean;
  secretSeen?: boolean;
  secretStroke?: Stroke;
  /** full-log shape used only to bind reveal; never exposed pre-reveal */
  boundStroke?: Stroke;
  copy?: Stroke;
  /** store stamp of the copy — when the judgement came due, for claim timing */
  copyAt?: number;
  band?: Band;
  forfeited?: boolean;
  revealed?: boolean;
  /** identical retries accepted so far, PER KIND (fix300 #81: a shared
   * budget let marker retries eat the secret's and brick the round) */
  retries: Record<string, number>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v && typeof v === 'object' && !Array.isArray(v));
// Shape AND copy must span meaningful extent (isValidStroke): a two-point
// centre dash is not a shape, and a dash copy of it must not reach the judge
// as a perfect read. No warmth field here, so a too-small draft can simply
// be redrawn bigger — the component gates Done on the same predicate.
const validStroke = (v: unknown): v is Stroke =>
  Array.isArray(v) && v.length >= 2 && v.length <= 4096 &&
  v.every((pt) => isRecord(pt) && Object.keys(pt).length === 2 && typeof pt.x === 'number' && typeof pt.y === 'number' &&
    Number.isFinite(pt.x) && Number.isFinite(pt.y) && pt.x >= 0 && pt.x <= 1 && pt.y >= 0 && pt.y <= 1) &&
  isValidStroke(v as Stroke);
/** The exact gate the store applies to a stroke (bounds [0,1] included) — the
 * surface gates Done on this, not just isValidStroke, so an off-canvas draft
 * can never enable a send the validator will refuse. */
export const isSendableStroke = (v: unknown): v is Stroke => validStroke(v);
const sameStroke = (a: Stroke, b: Stroke) =>
  a.length === b.length && a.every((pt, i) => pt.x === b[i].x && pt.y === b[i].y);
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
 * First valid event per seat/phase slot wins. Drawer alone marks/draws/judges/
 * reveals; copier alone copies, only after the shape commitment. A judged
 * round may reveal late (band and reveal are separate sends), but reveal is
 * first-wins and binds to the first secret shape on the full log. Future
 * rounds cannot be pre-seeded before the current round is judged.
 *
 * Drawing is two sends (drew marker, then secret shape). If the secret fails
 * after the marker lands, the retry re-sends BOTH: an identical marker (and
 * an identical secret/copy/reveal, if that landed but its ack was lost) is
 * accepted idempotently, bounded by MAX_RETRIES. A different shape is refused.
 */
function reduceBlindDraw(events: RoomEvent[], viewer: Seat | null): { rounds: Map<number, Acc>; accepted: Set<number> } {
  const ordered = liveEvents([...events].sort((a, b) => a.seq - b.seq));
  const rounds = new Map<number, Acc>();
  const accepted = new Set<number>();
  let current = 0;
  const at = (r: number): Acc => {
    let a = rounds.get(r);
    if (!a) { a = { drawer: drawerSeat(r), retries: {} }; rounds.set(r, a); }
    return a;
  };

  for (const e of ordered) {
    // Identical band re-sent after its ack was lost (fix300 #85): the
    // judge pair is band-then-reveal, and a rejected duplicate band
    // threw before the reveal was ever attempted, stranding the shape.
    if (e.type === 'move' && isRecord(e.payload) && typeof e.payload.round === 'number' && 'band' in e.payload) {
      const acc = rounds.get(e.payload.round);
      if (
        acc?.band && !acc.forfeited && acc.band === e.payload.band && e.seat === acc.drawer &&
        exactKeys(e.payload, ['round', 'band']) && retryOk(acc, 'band')
      ) {
        accepted.add(e.seq);
        continue;
      }
      if (e.payload.round < current) continue;
    }
    // Late reveal for an already-judged round: the only out-of-current event.
    if (e.type === 'reveal' && isRecord(e.payload) && typeof e.payload.round === 'number') {
      const r = e.payload.round;
      const acc = rounds.get(r);
      if (
        acc?.band && e.seat === acc.drawer && e.payload.seat === e.seat &&
        exactKeys(e.payload, ['seat', 'round', 'stroke']) && validStroke(e.payload.stroke)
      ) {
        if (acc.revealed) {
          // identical reveal re-sent after its ack was lost
          if (acc.boundStroke && sameStroke(e.payload.stroke, acc.boundStroke) && retryOk(acc, 'reveal')) {
            accepted.add(e.seq);
            continue;
          }
        } else if (!acc.boundStroke || sameStroke(e.payload.stroke, acc.boundStroke)) {
          acc.secretStroke = e.payload.stroke;
          acc.revealed = true;
          accepted.add(e.seq);
          continue;
        }
      }
    }
    if (current >= ROUNDS) continue;
    const acc = at(current);
    const drawer = acc.drawer;
    const copier: Seat = drawer === 'a' ? 'b' : 'a';

    if (e.payload === REDACTED) {
      if (e.type === 'secret' && e.seat === drawer && acc.drew && !acc.secretSeen) {
        acc.secretSeen = true;
        accepted.add(e.seq);
      }
      continue;
    }
    if (!isRecord(e.payload) || e.payload.round !== current) continue;
    const payload = e.payload;

    if (e.type === 'move' && payload.drew === true) {
      if (e.seat !== drawer || !exactKeys(payload, ['round', 'drew'])) continue;
      if (acc.drew) {
        if (!retryOk(acc, 'drew')) continue;
        accepted.add(e.seq);
        continue;
      }
      acc.drew = true;
      accepted.add(e.seq);
    } else if (e.type === 'secret' && 'stroke' in payload) {
      if (e.seat !== drawer || !acc.drew || !exactKeys(payload, ['round', 'stroke']) || !validStroke(payload.stroke)) continue;
      if (acc.secretSeen) {
        if (!acc.boundStroke || !sameStroke(payload.stroke, acc.boundStroke) || !retryOk(acc, 'secret')) continue;
        accepted.add(e.seq);
        continue;
      }
      acc.secretSeen = true;
      acc.boundStroke = payload.stroke;
      if (viewer === null || viewer === drawer) acc.secretStroke = payload.stroke;
      accepted.add(e.seq);
    } else if (e.type === 'move' && 'stroke' in payload) {
      if (e.seat !== copier || !acc.drew || !acc.secretSeen || !exactKeys(payload, ['round', 'stroke']) || !validStroke(payload.stroke)) continue;
      if (acc.copy) {
        if (!sameStroke(payload.stroke, acc.copy) || !retryOk(acc, 'copy')) continue;
        accepted.add(e.seq);
        continue;
      }
      acc.copy = payload.stroke;
      acc.copyAt = e.at;
      accepted.add(e.seq);
    } else if (e.type === 'move' && payload.forfeit === true) {
      if (e.seat !== copier || !exactKeys(payload, ['round', 'forfeit'])) continue;
      if (!acc.copy || acc.band || !claimDue(acc.copyAt, e.at)) continue;
      acc.band = 'you read my hand';
      acc.forfeited = true;
      accepted.add(e.seq);
      current += 1;
    } else if (e.type === 'move' && 'band' in payload) {
      if (e.seat !== drawer || !acc.copy || acc.band || !exactKeys(payload, ['round', 'band']) || !BANDS.includes(payload.band as Band)) continue;
      acc.band = payload.band as Band;
      accepted.add(e.seq);
      current += 1;
    }
  }
  return { rounds, accepted };
}

/** Store-side check over the full (unredacted) log. */
export function validateBlindDrawEvent(events: RoomEvent[], candidate: RoomEvent): boolean {
  return reduceBlindDraw([...events, candidate], null).accepted.has(candidate.seq);
}

export function project(events: RoomEvent[], seat: Seat, seed = 0, now: number = Date.now()): BlindDrawView {
  // Same code, new run after reset: shift the word deal (see signal-room).
  if (seed) seed += events.filter((e) => e.type === 'reset').length * 7;
  const { rounds } = reduceBlindDraw(events, seat);

  const build = (r: number): RoundView => {
    const a = rounds.get(r) ?? { drawer: drawerSeat(r), retries: {} };
    return {
      index: r,
      word: wordFor(r, seed),
      drawer: a.drawer,
      shape: a.secretStroke ?? null,
      copy: a.copy ?? null,
      band: a.band ?? null,
      forfeited: Boolean(a.forfeited),
      points: a.band ? bandValue(a.band) : 0,
      revealed: Boolean(a.revealed),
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
  } else if (acc?.drew && acc?.secretSeen && !acc?.copy && !iAmDrawer) {
    // secretSeen, not just drew: in the marker-only state (secret send failed)
    // there is no shape to copy yet and a copy would bounce off the validator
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

  const canClaimForfeit = Boolean(
    !done && !iAmDrawer && acc?.copy && !acc?.band && claimDue(acc.copyAt, now),
  );
  return { roundIndex: current, phase: done ? 'end' : phase, mine, round, rounds: all, total, done, iAmDrawer, canClaimForfeit };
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
