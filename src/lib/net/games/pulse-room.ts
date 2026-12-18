/**
 * Pulse, across two phones.
 *
 * Pure projection over the room event log, sharing Cascade's clock model: a start event whose store `at` is the
 * origin, then a fixed click schedule derived from it. Every phone computes the same click times, deadlines,
 * and verdicts.
 *
 * A beat's tap counts when it is the first admissible tap for that seat and beat in sequence order and reached
 * the store by the deadline (click + tolerance + grace). Presence is any admissible tap, even an off-beat one.
 * The beat resolves at the deadline. The single-device push mechanic is omitted; abandon rule matches Cascade.
 */
import {
  BEAT_TOLERANCE_MS,
  GOAL_STREAK,
  MAX_SLIPS,
  actForBeat,
  beatMs,
  closingLine,
  judgeBeat,
  type BeatRecord,
  type PulseState,
  type Verdict,
} from '../../minigames/pulse.ts';
import type { GameEventType, RoomEvent, Seat } from '../room.ts';

export interface PulseSend {
  type: GameEventType;
  payload: unknown;
}

export function startSend(): PulseSend {
  return { type: 'move', payload: { kind: 'start' } };
}

export function tapSend(beat: number, tappedAt: number): PulseSend {
  return { type: 'move', payload: { beat, kind: 'tap', tappedAt } };
}

export const PULSE_RESOLVE_GRACE_MS = 300;
export const MAX_BEATS = 48;

export interface PulseRoomView {
  phase: 'intro' | 'run' | 'result';
  beat: number;
  origin: number | null;
  clickAt: number | null;
  phaseOf: number;
  streak: number;
  best: number;
  slips: number;
  won: boolean;
  abandoned: boolean;
  absent: Seat | null;
  history: BeatRecord[];
  lastVerdict: Verdict | null;
  act: { n: 1 | 2 | 3; label: string; bpm: number };
  myTap: boolean;
  partnerTapped: boolean;
  taps: { a: boolean; b: boolean };
  beatLeftMs: number;
  needStart: boolean;
  ended: boolean;
  line: string;
}

const objectPayload = (p: unknown): Record<string, unknown> | null =>
  p && typeof p === 'object' ? (p as Record<string, unknown>) : null;

function orderedEvents(events: RoomEvent[]): RoomEvent[] {
  return events
    .filter((e) => e.type !== 'reset')
    .slice()
    .sort((a, b) => a.seq - b.seq);
}

/** When the click for beat `beat` lands, measured from the start event's store stamp. */
export function clickAtFor(origin: number, beat: number): number {
  let t = origin + beatMs(actForBeat(0).bpm);
  for (let i = 1; i <= beat; i++) t += beatMs(actForBeat(i).bpm);
  return t;
}

/** When beat `beat` can be judged: the click plus on-beat tolerance and arrival grace. */
export function beatDeadlineFor(origin: number, beat: number): number {
  return clickAtFor(origin, beat) + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
}

function tapFor(events: RoomEvent[], beat: number, seat: Seat, deadline: number): number | null {
  for (const e of events) {
    if (e.type !== 'move' || e.seat !== seat) continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'tap' || p.beat !== beat) continue;
    const tappedAt = typeof p.tappedAt === 'number' && Number.isFinite(p.tappedAt) ? p.tappedAt : null;
    if (tappedAt === null) continue;
    if (!Number.isFinite(e.at) || e.at > deadline) continue;
    return tappedAt;
  }
  return null;
}

function introView(): PulseRoomView {
  return {
    phase: 'intro',
    beat: 0,
    origin: null,
    clickAt: null,
    phaseOf: 0,
    streak: 0,
    best: 0,
    slips: 0,
    won: false,
    abandoned: false,
    absent: null,
    history: [],
    lastVerdict: null,
    act: actForBeat(0),
    myTap: false,
    partnerTapped: false,
    taps: { a: false, b: false },
    beatLeftMs: 0,
    needStart: true,
    ended: false,
    line: '',
  };
}

export function projectPulse(events: RoomEvent[], seat: Seat, now: number): PulseRoomView {
  const ordered = orderedEvents(events);

  let origin: number | null = null;
  for (const e of ordered) {
    if (e.type !== 'move') continue;
    const p = objectPayload(e.payload);
    if (!p || p.kind !== 'start') continue;
    if (!Number.isFinite(e.at)) continue;
    if (origin === null || e.at < origin) origin = e.at;
  }
  if (origin === null) return introView();

  let streak = 0;
  let best = 0;
  let slips = 0;
  let history: BeatRecord[] = [];
  let lastVerdict: Verdict | null = null;
  let won = false;
  let abandoned = false;
  let absent: Seat | null = null;
  let ended = false;
  const missStreak: Record<Seat, number> = { a: 0, b: 0 };
  const otherTappedDuring: Record<Seat, boolean> = { a: false, b: false };

  let phase: 'run' | 'result' = 'run';
  let beat = 0;
  let clickAt: number | null = null;
  let deadline: number | null = null;
  let liveA: number | null = null;
  let liveB: number | null = null;

  for (let n = 0; n < MAX_BEATS; n++) {
    const click = clickAtFor(origin, n);
    const deadlineN = click + BEAT_TOLERANCE_MS + PULSE_RESOLVE_GRACE_MS;
    const tapA = tapFor(ordered, n, 'a', deadlineN);
    const tapB = tapFor(ordered, n, 'b', deadlineN);

    beat = n;
    clickAt = click;
    deadline = deadlineN;

    if (now < deadlineN) {
      phase = 'run';
      liveA = tapA;
      liveB = tapB;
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
      ended = true;
      phase = 'result';
      liveA = null;
      liveB = null;
      break;
    }

    const verdict = judgeBeat(click, tapA, tapB);
    const record: BeatRecord = {
      index: n,
      verdict,
      a: tapA === null ? null : Math.round(tapA - click),
      b: tapB === null ? null : Math.round(tapB - click),
    };
    history = [...history, record];
    if (verdict === 'together') {
      streak += 1;
      best = Math.max(best, streak);
    } else {
      streak = 0;
      if (verdict === 'slip') slips += 1;
    }
    lastVerdict = verdict;
    won = streak >= GOAL_STREAK;
    const lost = slips >= MAX_SLIPS;
    ended = won || lost || n + 1 >= MAX_BEATS;
    liveA = null;
    liveB = null;
    if (ended) {
      phase = 'result';
      break;
    }
  }

  const act = actForBeat(beat);
  const span = Math.max(1, beatMs(act.bpm));
  const phaseOf =
    phase === 'run' && clickAt !== null ? Math.max(0, Math.min(1, (now - (clickAt - span)) / span)) : 0;
  const myLive = phase === 'run' ? (seat === 'a' ? liveA : liveB) : null;
  const otherLive = phase === 'run' ? (seat === 'a' ? liveB : liveA) : null;
  const runTaps = {
    a: phase === 'run' && liveA !== null,
    b: phase === 'run' && liveB !== null,
  };

  return {
    phase,
    beat,
    origin,
    clickAt,
    phaseOf,
    streak,
    best,
    slips,
    won,
    abandoned,
    absent,
    history,
    lastVerdict,
    act,
    myTap: myLive !== null,
    partnerTapped: otherLive !== null,
    taps: runTaps,
    beatLeftMs: phase === 'run' && deadline !== null ? Math.max(0, deadline - now) : 0,
    needStart: false,
    ended,
    line: closingLine({ won, best, beatIndex: beat } as PulseState),
  };
}
