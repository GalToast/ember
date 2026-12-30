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
  resultLine,
  windowMs,
  type Category,
  type CascadeEvent,
  type CascadeState,
} from '../../minigames/cascade.ts';
import type { TimedEvent } from '../beat.ts';
import type { GameEventType, RoomEvent, Seat } from '../room.ts';

export interface CascadeSend {
  type: GameEventType;
  payload: unknown;
}

export function openSend(round: number): CascadeSend {
  return { type: 'move', payload: { round, kind: 'open' } };
}

export function tapSend(round: number, choice: 0 | 1, tappedAt: number): CascadeSend {
  return { type: 'move', payload: { round, kind: 'tap', choice, tappedAt } };
}

/** Deterministic seed for a room code, so both phones deal the same events in the same order. */
export function codeSeed(code: string): number {
  let h = 0x811c9dc5;
  for (const ch of String(code).toUpperCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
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
}

const TAP_EARLY_MS = 120;
const ARRIVAL_GRACE_MS = 500;

const objectPayload = (p: unknown): Record<string, unknown> | null =>
  p && typeof p === 'object' ? (p as Record<string, unknown>) : null;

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
  choice: 0 | 1;
  tappedAt: number;
}

function openFor(events: TimedEvent[], round: number): TimedEvent | null {
  for (const e of events) {
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'open' || p.round !== round || !Number.isFinite(e.at)) continue;
    return e; // first open by seq wins; taps cannot start a round
  }
  return null;
}

function tapFor(events: TimedEvent[], round: number, seat: Seat, origin: number, deadline: number, openSeq: number): RoundTap | null {
  for (const e of events) {
    if (e.type !== 'move' || e.seat !== seat || e.seq <= openSeq) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'tap' || p.round !== round) continue;
    if (p.choice !== 0 && p.choice !== 1) continue;
    const tappedAt = typeof p.tappedAt === 'number' && Number.isFinite(p.tappedAt) ? p.tappedAt : null;
    if (tappedAt === null) continue;
    if (tappedAt < origin - TAP_EARLY_MS || tappedAt > deadline) continue;
    if (!Number.isFinite(e.at) || e.at > deadline + ARRIVAL_GRACE_MS) continue;
    // Bounded claim: tappedAt must sit near its store arrival, not be backdated into the window.
    if (tappedAt < e.at - 750 || tappedAt > e.at + 300) continue;
    return { choice: p.choice, tappedAt };
  }
  return null;
}

export function projectCascade(events: RoomEvent[], seat: Seat, now: number, seed: number): CascadeRoomView {
  const ordered = orderedEvents(events);

  let chain = 0;
  let thread = START_THREAD;
  let played = 0;
  let best = 0;
  let agreed = emptyCats();
  let split = emptyCats();
  let divergences: string[] = [];
  let won = false;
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
    const both = tapA !== null && tapB !== null;

    round = r;
    event = ev;
    origin = originR;
    deadline = deadlineR;
    window = win;
    lastWindow = win;
    curA = tapA ? tapA.choice : null;
    curB = tapB ? tapB.choice : null;
    needOpen = false;

    if (!both && now < deadlineR) {
      phase = 'run';
      break;
    }

    for (const s of ['a', 'b'] as Seat[]) {
      const tapped = s === 'a' ? tapA !== null : tapB !== null;
      const otherTapped = s === 'a' ? tapB !== null : tapA !== null;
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

    const a = curA;
    const b = curB;
    if (a !== null && b !== null && a === b) {
      agreed = { ...agreed, [ev.category]: agreed[ev.category] + 1 };
      const bold = ev.stakes[a] === 'bold';
      chain += bold ? 2 : 1;
      if (bold) thread = Math.min(START_THREAD, thread + 1);
    } else {
      chain = 0;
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

    const nextOpenAt = (both ? Math.max(tapA!.tappedAt, tapB!.tappedAt) : deadlineR) + BEAT_MS;
    if (now < nextOpenAt) {
      phase = 'beat';
      beatUntil = nextOpenAt;
      break;
    }
  }

  const myChoice = seat === 'a' ? curA : curB;
  const otherChoice = seat === 'a' ? curB : curA;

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
    partnerTapped: phase === 'run' ? otherChoice !== null : false,
    lastBeat,
    agreed,
    split,
    divergences,
    needOpen,
    line: resultLine({ best } as CascadeState, []),
  };
}


/** Store-side check: open only the projected open round; tap only the live round, first admissible per seat. */
export function validateCascadeEvent(events: RoomEvent[], candidate: RoomEvent, seed: number): boolean {
  if (candidate.type !== 'move' || (candidate.seat !== 'a' && candidate.seat !== 'b')) return false;
  const p = objectPayload(candidate.payload);
  if (!p || typeof p.round !== 'number' || !Number.isInteger(p.round) || p.round < 0) return false;
  const view = projectCascade(events, candidate.seat, candidate.at, seed);
  if (p.kind === 'open') return view.phase === 'open' && view.needOpen && view.round === p.round;
  if (p.kind !== 'tap' || view.phase !== 'run' || view.round !== p.round || view.myTap !== null) return false;
  if (view.origin === null || view.deadline === null) return false;
  const ordered = orderedEvents([...events, candidate]);
  const open = openFor(ordered, p.round);
  if (!open) return false;
  const tap = tapFor(ordered, p.round, candidate.seat, view.origin, view.deadline, open.seq);
  return tap !== null && tap.choice === p.choice && tap.tappedAt === p.tappedAt;
}
