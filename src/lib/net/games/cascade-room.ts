/**
 * Cascade, across two phones.
 *
 * Pure projection over the room event log: no DOM, no transport, no clock of its own. Both phones receive the
 * same store-stamped events and compute the same view from a shared `now` on the store clock. That makes a
 * two-beat disappearance safe to end: both phones derive the same origin, deadline, and abandon moment.
 *
 * Rounds:
 *   1. `open` is sent when a round has no events yet. The round origin is the earliest store stamp in the round.
 *   2. Both seats send at most one `tap` per round with option and store-clock tap time.
 *   3. A tap counts only inside [origin - early, deadline], arriving at the store within a short grace, and
 *      being the first valid tap for that seat. A round resolves when both taps exist, or at the deadline.
 *   4. The beat shows both choices for BEAT_MS, then the next round opens.
 *
 * Abandon rule (docs/realtime-games.md): two consecutive missed rounds while the partner tapped at least once
 * ends the run on both phones. The abandoning round's outcome is not applied.
 */
import {
  BEAT_MS,
  CATEGORIES,
  GOAL_CHAIN,
  MAX_EVENTS,
  START_THREAD,
  actFor,
  initRun,
  nextEvent,
  patternedSide,
  patternedStake,
  resultLine,
  windowMs,
  type Category,
  type CascadeEvent,
  type CascadeState,
  type Stake,
} from '../../minigames/cascade.ts';
import type { TimedEvent } from '../beat.ts';
import { REDACTED, roomSeed, type GameEventType, type RoomEvent, type Seat } from '../room.ts';

export interface CascadeSend {
  type: GameEventType;
  payload: unknown;
}

/** Backoff before re-sending an auto-open (or reveal) that failed: 1s, 2s, 4s… capped.
 * Both phones auto-open the same round; the loser is refused by the validator, and with
 * realtime down its board stays stale (needOpen) — clearing the in-flight mark and
 * retrying immediately hammered the store in a tight loop. */
export function retryDelayMs(attempt: number): number {
  return Math.min(15000, 1000 * 2 ** Math.max(0, Math.floor(attempt)));
}

export function openSend(round: number): CascadeSend {
  return { type: 'move', payload: { round, kind: 'open' } };
}

/** Presence handshake (fix300 #91): round 0 opens only after both seats
 * announced themselves in the room screen — bothSeated alone let the
 * auto-open burn rounds against a seated-but-absent partner. */
export function readySend(): CascadeSend {
  return { type: 'move', payload: { kind: 'ready' } };
}

/**
 * A tap is a SECRET, not a public move: as a move, the partner's choice sat in
 * both logs before the other seat tapped (UI-only concealment). The choice is
 * published by a bound `reveal` (see revealSend) once both seats have committed
 * or the deadline passes; viewFor redacts the secret until then.
 */
export function tapSend(round: number, choice: 0 | 1, tappedAt: number): CascadeSend {
  return { type: 'secret', payload: { round, kind: 'tap', choice, tappedAt } };
}

/** Publish my committed tap. Payload must match the secret tap exactly (store-checked). */
export function revealSend(seat: Seat, round: number, choice: 0 | 1, tappedAt: number): CascadeSend {
  return { type: 'reveal', payload: { seat, round, kind: 'tap', choice, tappedAt } };
}

/** Deterministic seed for a room code, so both phones deal the same events in the same order. */
export function codeSeed(code: string): number {
  return roomSeed(code);
}

export interface CascadeBeat {
  a: 0 | 1 | null;
  b: 0 | 1 | null;
  matched: boolean;
  event: CascadeEvent;
  reason: 'matched' | 'split' | 'silence';
}

export interface CascadeRoomView {
  phase: 'open' | 'run' | 'beat' | 'result';
  round: number;
  played: number;
  chain: number;
  thread: number;
  best: number;
  won: boolean;
  abandoned: boolean;
  absent: Seat | null;
  event: CascadeEvent | null;
  act: { n: 1 | 2 | 3; label: string; window: number };
  window: number;
  origin: number | null;
  deadline: number | null;
  leftMs: number;
  beatLeftMs: number;
  myTap: 0 | 1 | null;
  partnerTapped: boolean;
  lastBeat: CascadeBeat | null;
  agreed: Record<Category, number>;
  split: Record<Category, number>;
  divergences: string[];
  needOpen: boolean;
  line: string;
  ready: { a: boolean; b: boolean };
  bothReady: boolean;
}

const TAP_EARLY_MS = 120;
const ARRIVAL_GRACE_MS = 500;
/** A tappedAt claim may sit at most this far behind store arrival
 * (fix300 #83: 750ms let a tap arriving 400ms after the deadline claim
 * it tapped exactly on it — 400ms of extra thinking). */
export const TAP_CLAIM_BACK_MS = 250;
export const TAP_CLAIM_FWD_MS = 100;

const objectPayload = (p: unknown): Record<string, unknown> | null =>
  p && typeof p === 'object' ? (p as Record<string, unknown>) : null;

/** Exact key set — counts alone let a junk field replace a real one
 *  (a reveal with {junk} instead of {seat} passed the length check). */
const exactKeys = (p: Record<string, unknown>, keys: string[]) =>
  Object.keys(p).length === keys.length && keys.every((k) => k in p);

const roundOf = (e: TimedEvent): number | null => {
  const p = objectPayload(e.payload);
  if (!p) return null;
  return typeof p.round === 'number' && Number.isInteger(p.round) && p.round >= 0 ? p.round : null;
};

function orderedEvents(events: RoomEvent[]): TimedEvent[] {
  // A reset starts a NEW run: pre-reset events must not project into it.
  const lastReset = events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
  return events
    .filter((e) => e.type !== 'reset' && e.seq > lastReset)
    .slice()
    .sort((a, b) => a.seq - b.seq) as TimedEvent[];
}

function emptyCats(): Record<Category, number> {
  const out = {} as Record<Category, number>;
  for (const c of CATEGORIES) out[c] = 0;
  return out;
}

interface RoundTap {
  /** null while the partner's secret tap is still redacted on this phone */
  choice: 0 | 1 | null;
  tappedAt: number | null;
  /** store arrival of the commitment (timing checks when payload is redacted) */
  at: number;
  /** choice published: legacy move tap, own secret, or a bound reveal landed */
  revealed: boolean;
  revealAt: number | null;
}

/** After the deadline, committed-but-unrevealed taps get this long to reveal before counting as silence. */
export const REVEAL_GRACE_MS = 2500;

function openFor(events: TimedEvent[], round: number): TimedEvent | null {
  for (const e of events) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'open' || p.round !== round || !exactKeys(p, ['round', 'kind']) || !Number.isFinite(e.at)) continue;
    return e; // first open by seq wins; taps cannot start a round
  }
  return null;
}

function tapFor(events: TimedEvent[], round: number, seat: Seat, origin: number, deadline: number, openSeq: number): RoundTap | null {
  let commit: RoundTap | null = null;
  for (const e of events) {
    if (e.seat !== seat || e.seq <= openSeq) continue;
    // Partner's secret tap, still redacted: a commitment exists, choice unknown.
    // Arrival time is store-stamped, so the window check still binds.
    if (e.type === 'secret' && e.payload === REDACTED) {
      if (commit) continue;
      if (!Number.isFinite(e.at) || e.at < origin - TAP_EARLY_MS || e.at > deadline + ARRIVAL_GRACE_MS) continue;
      commit = { choice: null, tappedAt: null, at: e.at, revealed: false, revealAt: null };
      continue;
    }
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'tap' || p.round !== round) continue;
    // Exact shapes (fix300 #86 + overflow): junk fields never enter via
    // projection, and a reveal must name its seat — the seat in the
    // payload is bound to the event seat, not free-floating.
    if (e.type === 'reveal'
      ? !exactKeys(p, ['seat', 'round', 'kind', 'choice', 'tappedAt']) || p.seat !== seat
      : !exactKeys(p, ['round', 'kind', 'choice', 'tappedAt'])) continue;
    if (p.choice !== 0 && p.choice !== 1) continue;
    const tappedAt = typeof p.tappedAt === 'number' && Number.isFinite(p.tappedAt) ? p.tappedAt : null;
    if (tappedAt === null) continue;
    if (tappedAt < origin - TAP_EARLY_MS || tappedAt > deadline) continue;
    if (e.type === 'reveal') {
      // A reveal publishes the earlier commitment; it must match it exactly.
      if (!commit || commit.revealed) continue;
      if (commit.choice !== null && (commit.choice !== p.choice || commit.tappedAt !== tappedAt)) continue;
      if (commit.choice === null && (tappedAt < commit.at - TAP_CLAIM_BACK_MS || tappedAt > commit.at + TAP_CLAIM_FWD_MS)) continue;
      commit = { choice: p.choice, tappedAt, at: commit.at, revealed: true, revealAt: e.at };
      continue;
    }
    if (e.type !== 'secret' && e.type !== 'move') continue;
    if (commit) continue; // first valid commitment wins
    if (!Number.isFinite(e.at) || e.at > deadline + ARRIVAL_GRACE_MS) continue;
    // Bounded claim: tappedAt must sit near its store arrival, not be backdated into the window.
    if (tappedAt < e.at - TAP_CLAIM_BACK_MS || tappedAt > e.at + TAP_CLAIM_FWD_MS) continue;
    // Legacy public move taps are already published; secret taps are not,
    // even when this phone can read its own (or a post-reveal unredacted) copy.
    const revealed = e.type === 'move';
    commit = { choice: p.choice, tappedAt, at: e.at, revealed, revealAt: null };
  }
  return commit;
}

export function projectCascade(events: RoomEvent[], seat: Seat, now: number, seed: number): CascadeRoomView {
  const ordered = orderedEvents(events);
  // Again re-deals (fix300 #20): offset the deal seed by the reset count,
  // like Trade/Signal/BlindDraw — the same code dealt the identical deck.
  if (seed) seed += events.filter((e) => e.type === 'reset').length * 104729;
  const ready = { a: false, b: false };
  for (const e of ordered) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const p = objectPayload(e.payload);
    if (p?.kind === 'open') break;
    if (p?.kind === 'ready' && exactKeys(p, ['kind'])) ready[e.seat] = true;
  }

  let chain = 0;
  let thread = START_THREAD;
  let played = 0;
  let best = 0;
  let agreed = emptyCats();
  let split = emptyCats();
  let divergences: string[] = [];
  let won = false;
  let matchedSides: Array<0 | 1> = [];
  let matchedStakes: Stake[] = [];
  let lastBeat: CascadeBeat | null = null;
  let abandoned = false;
  let absent: Seat | null = null;
  const missStreak: Record<Seat, number> = { a: 0, b: 0 };
  const otherTappedDuring: Record<Seat, boolean> = { a: false, b: false };

  let phase: CascadeRoomView['phase'] = 'open';
  let round = 0;
  let event: CascadeEvent | null = null;
  let origin: number | null = null;
  let deadline: number | null = null;
  let window = windowMs(chain);
  let lastWindow = window;
  let curA: 0 | 1 | null = null;
  let curB: 0 | 1 | null = null;
  let curTapA = false;
  let curTapB = false;
  let beatUntil: number | null = null;
  let needOpen = true;

  for (let r = 0; ; r++) {
    const open = openFor(ordered, r);
    const originR = open ? open.at : null;
    if (originR === null || !open) {
      phase = 'open';
      round = r;
      event = null;
      origin = null;
      deadline = null;
      window = windowMs(chain);
      needOpen = true;
      break;
    }

    const ev = nextEvent({ ...initRun(), played: r }, seed, []);
    const win = windowMs(chain);
    const deadlineR = originR + win;
    const tapA = tapFor(ordered, r, 'a', originR, deadlineR, open.seq);
    const tapB = tapFor(ordered, r, 'b', originR, deadlineR, open.seq);
    const both = Boolean(tapA?.revealed && tapB?.revealed);
    const anyUnrevealed = Boolean((tapA && !tapA.revealed) || (tapB && !tapB.revealed));

    round = r;
    event = ev;
    origin = originR;
    deadline = deadlineR;
    window = win;
    lastWindow = win;
    curA = tapA ? tapA.choice : null;
    curB = tapB ? tapB.choice : null;
    curTapA = tapA !== null;
    curTapB = tapB !== null;
    needOpen = false;

    if (!both && (now < deadlineR || (anyUnrevealed && now < deadlineR + REVEAL_GRACE_MS))) {
      phase = 'run';
      break;
    }

    for (const s of ['a', 'b'] as Seat[]) {
      // Presence means a REVEALED tap. A commitment whose reveal is withheld
      // past the grace scores as silence — counting it as present let a seat
      // tap-never-reveal forever, evading abandon while burning the partner's
      // threads one silence at a time. Withholding is absence.
      const tapped = s === 'a' ? Boolean(tapA?.revealed) : Boolean(tapB?.revealed);
      const otherTapped = s === 'a' ? Boolean(tapB?.revealed) : Boolean(tapA?.revealed);
      if (tapped) {
        missStreak[s] = 0;
        otherTappedDuring[s] = false;
      } else {
        missStreak[s] += 1;
        if (otherTapped) otherTappedDuring[s] = true;
      }
    }
    const abandonSeat: Seat | null =
      missStreak.a >= 2 && otherTappedDuring.a ? 'a' : missStreak.b >= 2 && otherTappedDuring.b ? 'b' : null;

    if (abandonSeat) {
      abandoned = true;
      absent = abandonSeat;
      lastBeat = null;
      phase = 'result';
      beatUntil = null;
      break;
    }

    // Only revealed choices score; a commitment never revealed counts as silence.
    const a = tapA?.revealed ? tapA.choice : null;
    const b = tapB?.revealed ? tapB.choice : null;
    if (a !== null && b !== null && a === b) {
      agreed = { ...agreed, [ev.category]: agreed[ev.category] + 1 };
      const bold = ev.stakes[a] === 'bold';
      // Anti-convention (mirrors cascade.ts, fix300 #21): a match continuing
      // a repeated short cycle of sides (always-left, alternating, ...) OR
      // of stakes (always-bold — the labelled option both tap blind) holds
      // the chain and restores no thread.
      const stake: Stake = bold ? 'bold' : 'safe';
      if (!patternedSide(matchedSides, a) && !patternedStake(matchedStakes, stake)) {
        chain += bold ? 2 : 1;
        if (bold) thread = Math.min(START_THREAD, thread + 1);
      }
      matchedSides = [...matchedSides, a].slice(-12);
      matchedStakes = [...matchedStakes, stake].slice(-12);
    } else {
      matchedSides = [];
      matchedStakes = [];
      // Halved, not zeroed (fix300 #21, mirrors cascade.ts): a split breaks
      // the streak and the pattern windows, not the whole run.
      chain = Math.floor(chain / 2);
      thread -= 1;
      if (a !== null && b !== null) {
        divergences = [...divergences, `${ev.category}:${a}`];
        split = { ...split, [ev.category]: split[ev.category] + 1 };
      }
    }

    played += 1;
    best = Math.max(best, chain);
    won = chain >= GOAL_CHAIN;
    const lost = thread <= 0;
    const ended = won || lost || played >= MAX_EVENTS;
    lastBeat = {
      a,
      b,
      matched: a !== null && b !== null && a === b,
      event: ev,
      reason: a !== null && b !== null ? (a === b ? 'matched' : 'split') : 'silence',
    };

    if (ended) {
      phase = 'result';
      beatUntil = null;
      break;
    }

    const nextOpenAt = (both ? Math.max(tapA!.tappedAt ?? 0, tapB!.tappedAt ?? 0, tapA!.revealAt ?? 0, tapB!.revealAt ?? 0) : deadlineR + (anyUnrevealed ? REVEAL_GRACE_MS : 0)) + BEAT_MS;
    if (now < nextOpenAt) {
      phase = 'beat';
      beatUntil = nextOpenAt;
      break;
    }
  }

  const myChoice = seat === 'a' ? curA : curB;

  return {
    phase,
    round,
    played,
    chain,
    thread,
    best,
    won,
    abandoned,
    absent,
    event,
    act: actFor(chain),
    window: phase === 'beat' || phase === 'result' ? lastWindow : window,
    origin,
    deadline,
    leftMs: phase === 'run' && deadline !== null ? Math.max(0, deadline - now) : 0,
    beatLeftMs: phase === 'beat' && beatUntil !== null ? Math.max(0, beatUntil - now) : 0,
    myTap: phase === 'run' ? myChoice : null,
    partnerTapped: phase === 'run' ? (seat === 'a' ? curTapB : curTapA) : false,
    lastBeat,
    agreed,
    split,
    divergences,
    needOpen,
    line: resultLine({ best } as CascadeState, []),
    ready,
    bothReady: ready.a && ready.b,
  };
}


/**
 * The reveal this seat owes right now, if any: my secret tap is committed, not
 * yet revealed, and either the partner has committed too or the deadline has
 * passed. The component auto-sends it; revealing early would hand the partner
 * my choice while they can still tap.
 */
export function revealDue(events: RoomEvent[], seat: Seat, now: number, seed: number): CascadeSend | null {
  const view = projectCascade(events, seat, now, seed);
  if (view.phase !== 'run' || view.myTap === null || view.deadline === null) return null;
  if (!view.partnerTapped && now <= view.deadline) return null;
  const ordered = orderedEvents(events);
  const open = openFor(ordered, view.round);
  if (!open || view.origin === null) return null;
  const mine = tapFor(ordered, view.round, seat, view.origin, view.deadline, open.seq);
  if (!mine || mine.revealed || mine.choice === null || mine.tappedAt === null) return null;
  return revealSend(seat, view.round, mine.choice, mine.tappedAt);
}

/**
 * Store-side check: open only the projected open round; secret tap only the
 * live round, first admissible per seat; reveal only bound to my committed
 * secret tap, once both seats committed or the deadline passed. Public move
 * taps are refused — that was the leak.
 */
export function validateCascadeEvent(events: RoomEvent[], candidate: RoomEvent, seed: number): boolean {
  if (candidate.seat !== 'a' && candidate.seat !== 'b') return false;
  const p = objectPayload(candidate.payload);
  if (!p) return false;
  const view = projectCascade(events, candidate.seat, candidate.at, seed);
  if (p.kind === 'ready') {
    return candidate.type === 'move' && exactKeys(p, ['kind']) &&
      view.phase === 'open' && view.round === 0 && !view.ready[candidate.seat];
  }
  if (typeof p.round !== 'number' || !Number.isInteger(p.round) || p.round < 0) return false;
  if (p.kind === 'open') {
    return candidate.type === 'move' && exactKeys(p, ['round', 'kind']) && view.phase === 'open' && view.needOpen &&
      view.round === p.round && (p.round > 0 || view.bothReady);
  }
  if (p.kind !== 'tap' || view.phase !== 'run' || view.round !== p.round) return false;
  if (view.origin === null || view.deadline === null) return false;
  const ordered = orderedEvents(events);
  const open = openFor(ordered, p.round);
  if (!open) return false;
  if (candidate.type === 'secret') {
    // Exact shape: junk fields are log bloat the partner must replay.
    if (Object.keys(p).length !== 4) return false;
    if (view.myTap !== null) return false;
    const withCandidate = orderedEvents([...events, candidate]);
    const tap = tapFor(withCandidate, p.round, candidate.seat, view.origin, view.deadline, open.seq);
    return tap !== null && tap.choice === p.choice && tap.tappedAt === p.tappedAt && !tap.revealed;
  }
  if (candidate.type === 'reveal') {
    if (Object.keys(p).length !== 5) return false;
    if (p.seat !== candidate.seat) return false;
    const mine = tapFor(ordered, p.round, candidate.seat, view.origin, view.deadline, open.seq);
    if (!mine || mine.revealed || mine.choice !== p.choice || mine.tappedAt !== p.tappedAt) return false;
    const other: Seat = candidate.seat === 'a' ? 'b' : 'a';
    const theirs = tapFor(ordered, p.round, other, view.origin, view.deadline, open.seq);
    return theirs !== null || candidate.at > view.deadline;
  }
  return false;
}
