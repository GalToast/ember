/**
 * Tower Async — play-by-notification move exchange (redesign spine #1).
 *
 * The move LOG is the game: a sequenced chain of tower-room events persisted
 * as one blob (rooms-store blob / localStorage hot-seat). Each phone replays
 * the same log through the same engine (tower-room.applyEvent) whenever it
 * opens — sync, async, and hot-seat are three tempos of ONE replay.
 *
 * Validation is local and strict: seq must be monotonic, pulls/cools come
 * only from the seat whose turn the replayed state says it is, steady may
 * come from either seat (the partner steadies — that asymmetry is the game),
 * pause from either seat in build, resume from either seat in repair/fallen.
 * A redeal after a terminal phase starts a new deck but CONTINUES the chain (seq never resets),
 * so a single log can carry a whole evening.
 */
import { replay, applyEvent, type TowerRoomEvent } from './tower-room.ts';
import { TUNING_VERSIONS, initialTower, legalPulls, type TowerState } from './tower-pull.ts';

export type Seat = 'a' | 'b';

export interface LoggedMove {
  seq: number;
  by: Seat;
  ev: TowerRoomEvent;
}

export type AsyncLog = LoggedMove[];

export type AppendResult =
  | { ok: true; log: AsyncLog }
  | { ok: false; reason: 'seq-gap' | 'wrong-seat' | 'wrong-phase' | 'empty-log' | 'bad-init' | 'illegal-pull' | 'no-op' | 'log-full'; log: AsyncLog };

/**
 * Hard cap on moves in one deal (init/redeal segment). appendMove replays
 * the whole log to validate, so an unbounded log is O(n^2) work on every
 * append and every phone that opens it — and pause/resume (or formerly
 * no-op cools) could grow it forever without a single pull. A real deal
 * needs at most MAX_MOVES pulls + an admit each + 4 token spends +
 * pause/resume beats; 160 leaves generous room for check-ins while
 * bounding replay. A redeal after a terminal phase opens a fresh segment.
 */
export const MAX_SEGMENT_MOVES = 160;

/** Replay a chain to the current TowerState (empty log = fresh tower).
 *  Bounded: an init installs a fresh deck and a redeal installs one too
 *  (preserving only constsV), so state depends only on the last
 *  init/redeal segment (<= MAX_SEGMENT_MOVES in any validated log), never
 *  on the whole 20k-move history. Replaying everything per candidate made
 *  validation O(n^2) over a room's life. */
export function replayAsync(log: AsyncLog): TowerState {
  let start = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].ev.type === 'init' || log[i].ev.type === 'redeal') { start = i; break; }
  }
  if (start === 0) return replay(log.map((m) => m.ev));
  let state: TowerState;
  if (log[start].ev.type === 'redeal') {
    // The redeal preserves the tuning version of the last init before it.
    let constsV: number | undefined;
    for (let i = start - 1; i >= 0; i--) {
      const ev = log[i].ev;
      if (ev.type === 'init') { constsV = ev.constsV; break; }
    }
    state = initialTower([], undefined, constsV);
  } else {
    state = initialTower([]);
  }
  for (let i = start; i < log.length; i++) state = applyEvent(state, log[i].ev);
  return state;
}

export function nextSeq(log: AsyncLog): number {
  return log.length ? log[log.length - 1].seq + 1 : 0;
}

type CheckResult = { ok: true } | { ok: false; reason: Exclude<AppendResult, { ok: true }>['reason'] };

/**
 * The append rules against an already-replayed state. Split out so callers
 * that walk a log (acceptedRoomLog) or only its last segment (store
 * validation) maintain the state incrementally instead of replaying the
 * whole history for every candidate — that was O(n^2) at the 20k cap.
 * `accepted` is the accepted-move count (0 = empty), `prev` the last
 * accepted move, `segment` the accepted count since the last init/redeal.
 */
function checkMove(
  state: TowerState,
  accepted: number,
  prev: LoggedMove | undefined,
  segment: number,
  by: Seat,
  ev: TowerRoomEvent,
): CheckResult {
  if (ev.type === 'init') {
    if (accepted > 0) return { ok: false, reason: 'bad-init' };
  } else if (accepted === 0) {
    return { ok: false, reason: 'empty-log' };
  }
  switch (ev.type) {
    case 'init':
      if (ev.constsV !== undefined && !(ev.constsV in TUNING_VERSIONS)) {
        return { ok: false, reason: 'bad-init' };
      }
      break;
    case 'pull':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase' };
      if (by !== state.turn) return { ok: false, reason: 'wrong-seat' };
      // Top-layer (or nonexistent) pulls never enter the log — the engine
      // refuses them too, but a logged no-op would still burn the turn.
      if (!legalPulls(state).some((l) => l.blockId === ev.blockId)) {
        return { ok: false, reason: 'illegal-pull' };
      }
      break;
    case 'steady':
      if (state.phase === 'summit' || state.phase === 'exhausted') return { ok: false, reason: 'wrong-phase' };
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat' };
      break; // either seat may steady (actor spends own token) — the ask is the partner's verb
    case 'pause':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase' };
      // Pause/resume cycling filled the 160-move segment and bricked the
      // deal (fix300 #14): a fresh pause needs a real move (pull, token
      // spend, admit) since the last resume. The first pause of a segment
      // is always available, and stopping play never needs this event.
      if (prev?.ev.type === 'resume') return { ok: false, reason: 'no-op' };
      break;
    case 'resume':
      if (state.phase !== 'repair' && state.phase !== 'fallen')
        return { ok: false, reason: 'wrong-phase' };
      break;
    case 'admit': {
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase' };
      if (!prev || prev.by !== by || prev.ev.type !== 'pull') {
        return { ok: false, reason: 'wrong-seat' }; // only the last puller may admit their own pull
      }
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat' };
      break;
    }
    case 'cool':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase' };
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat' };
      break; // either seat may cool prep; token spender must match actor
    case 'redeal':
      // either seat, but only once the run is over: mid-build a unilateral
      // redeal erased the partner's run (and reset the tuning version)
      if (state.phase !== 'summit' && state.phase !== 'exhausted') return { ok: false, reason: 'wrong-phase' };
      break;
    default:
      return { ok: false, reason: 'wrong-phase' };
  }
  if (ev.type !== 'redeal' && segment >= MAX_SEGMENT_MOVES) return { ok: false, reason: 'log-full' };
  // No-op moves never enter the log: a cool on a nonexistent/heat-1 block,
  // a steady with no tokens, a duplicate admit — each used to append fine,
  // growing the replayed log (O(n^2) validation) while changing nothing.
  // The engine is pure, so "did it change the state" is decidable here.
  if (ev.type !== 'init' && JSON.stringify(applyEvent(state, ev)) === JSON.stringify(state)) {
    return { ok: false, reason: 'no-op' };
  }
  return { ok: true };
}

function segmentLength(log: AsyncLog): number {
  let segment = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    segment++;
    if (log[i].ev.type === 'init' || log[i].ev.type === 'redeal') break;
  }
  return segment;
}

/**
 * Append a move with validation against the replayed state.
 * seq is assigned by the caller via nextSeq(log) — appendMove verifies it
 * matches, so two phones appending from the same base cannot fork silently:
 * the second append sees a seq-gap and must rebase on the fresh log.
 */
export function appendMove(log: AsyncLog, by: Seat, ev: TowerRoomEvent): AppendResult {
  const out = checkMove(replayAsync(log), log.length, log[log.length - 1], segmentLength(log), by, ev);
  if (!out.ok) return { ok: false, reason: out.reason, log };
  return { ok: true, log: [...log, { seq: nextSeq(log), by, ev }] };
}

/** Wire-form integrity: seq 0..n-1 monotonic, exactly one init at seq 0. */
export function validateChain(log: AsyncLog): { ok: true } | { ok: false; reason: string; at: number } {
  if (!log.length) return { ok: false, reason: 'empty', at: 0 };
  if (log[0].ev.type !== 'init') return { ok: false, reason: 'first move must be init', at: 0 };
  for (let i = 0; i < log.length; i++) {
    if (log[i].seq !== i) return { ok: false, reason: `seq gap at ${i}: got ${log[i].seq}`, at: i };
    if (log[i].ev.type === 'init' && i > 0) return { ok: false, reason: 'duplicate init', at: i };
  }
  return { ok: true };
}

/** Whose move is it? 'done' at summit or exhausted; 'either' in repair/fallen (rebuild is shared). */
export function pendingTurn(log: AsyncLog): { seat: Seat } | { either: true } | { done: true } {
  if (!log.length) return { either: true }; // host to init
  const state = replayAsync(log);
  if (state.phase === 'summit' || state.phase === 'exhausted') return { done: true };
  if (state.phase === 'repair' || state.phase === 'fallen') return { either: true };
  return { seat: state.turn };
}

// ---- blob persistence (string in/out; storage mechanism is the caller's) ----

export function serializeLog(log: AsyncLog): string {
  return JSON.stringify({ v: 1, moves: log });
}

export function parseLog(raw: string | null): AsyncLog {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { v?: number; moves?: LoggedMove[] };
    if (parsed.v !== 1 || !Array.isArray(parsed.moves)) return [];
    return validateChain(parsed.moves).ok ? parsed.moves : [];
  } catch {
    return [];
  }
}

/** localStorage key for a room-scoped async tower (hot-seat fallback uses 'local'). */
export function asyncLogKey(roomCode: string): string {
  return `ember.towerasync.${roomCode}`;
}

export { applyEvent };


type RoomEventLike = { seq: number; seat: Seat; type: string; payload: unknown };

const towerEvOf = (e: RoomEventLike): TowerRoomEvent | null => {
  if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) return null;
  const tower = (e.payload as { tower?: { by?: unknown; ev?: TowerRoomEvent } } | null)?.tower;
  return tower?.ev && tower.by === e.seat ? tower.ev : null;
};

/**
 * Project room events into the accepted tower log: envelope seat is authority,
 * payload.by must match it, and every move must pass the append rules against
 * the accepted prefix. Forged/out-of-phase/duplicate moves are dropped, so a bad
 * event cannot poison replay or burn a turn.
 *
 * Incremental (fix300 #96): state/segment/prev are maintained as the walk
 * proceeds, so this is O(n) applies — it used to call appendMove per event,
 * each replaying the whole accepted prefix (O(n^2), seconds at the 20k room
 * cap). A log already in seq order (the store's own) is not re-sorted.
 */
export function acceptedRoomLog(events: readonly RoomEventLike[]): AsyncLog {
  let ordered: readonly RoomEventLike[] = events;
  for (let i = 1; i < events.length; i++) {
    if (events[i].seq < events[i - 1].seq) {
      ordered = [...events].sort((a, b) => a.seq - b.seq);
      break;
    }
  }
  let log: AsyncLog = [];
  let state = initialTower([]);
  let segment = 0;
  const seenSeq = new Set<number>();
  for (const e of ordered) {
    if (seenSeq.has(e.seq)) continue;
    seenSeq.add(e.seq);
    if (e.type === 'reset') {
      log = [];
      state = initialTower([]);
      segment = 0;
      continue;
    }
    const ev = towerEvOf(e);
    if (!ev) continue;
    if (!checkMove(state, log.length, log[log.length - 1], segment, e.seat, ev).ok) continue;
    state = applyEvent(state, ev);
    segment = ev.type === 'init' || ev.type === 'redeal' ? 1 : segment + 1;
    log.push({ seq: log.length, by: e.seat, ev });
  }
  return log;
}

/**
 * Bounded store-side validation of one candidate against a room log: only
 * the current segment (since the last reset, from its init/redeal) is
 * replayed — at most MAX_SEGMENT_MOVES applies in a validated log, however
 * long the room's history. The store's log contains only moves that passed
 * validation when appended, so the segment's init/redeal is a real boundary;
 * untrusted logs still go through acceptedRoomLog's full walk.
 * Returns the current state too, so reset gating shares the same bound.
 */
export function towerRoomState(events: readonly RoomEventLike[]): {
  state: TowerState;
  accepted: number;
  prev: LoggedMove | undefined;
  segment: number;
} {
  // Collect the current segment backwards: stop at a reset (fresh run) or
  // at the segment's init/redeal (inclusive).
  const seg: { seat: Seat; ev: TowerRoomEvent }[] = [];
  let boundary: 'reset' | 'init' | 'redeal' | 'start' = 'start';
  let constsV: number | undefined;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'reset') { boundary = 'reset'; break; }
    const ev = towerEvOf(e);
    if (!ev) continue;
    seg.push({ seat: e.seat, ev });
    if (ev.type === 'init' || ev.type === 'redeal') {
      boundary = ev.type;
      if (ev.type === 'redeal') {
        // Tuning version rides from the session's init (cheap scan, no applies).
        for (let j = i - 1; j >= 0; j--) {
          if (events[j].type === 'reset') break;
          const prior = towerEvOf(events[j]);
          if (prior?.type === 'init') { constsV = prior.constsV; break; }
        }
      }
      break;
    }
  }
  seg.reverse();
  let state = initialTower([], undefined, constsV);
  let accepted = boundary === 'redeal' ? 1 : 0; // a redeal implies a prior accepted run
  let segment = 0;
  let prev: LoggedMove | undefined;
  for (const { seat, ev } of seg) {
    // The segment-opening redeal was validated against the prior segment's
    // terminal state when it was appended; that state is exactly what the
    // bound refuses to replay, so apply the redeal directly.
    const openingRedeal = ev.type === 'redeal' && segment === 0 && boundary === 'redeal';
    if (!openingRedeal && !checkMove(state, accepted, prev, segment, seat, ev).ok) continue;
    state = applyEvent(state, ev);
    accepted++;
    segment = ev.type === 'init' || ev.type === 'redeal' ? 1 : segment + 1;
    prev = { seq: accepted - 1, by: seat, ev };
  }
  return { state, accepted, prev, segment };
}

/** Would this candidate be accepted into the room's tower log? (Bounded: see towerRoomState.) */
export function validateRoomTowerMove(events: readonly RoomEventLike[], seat: Seat, ev: TowerRoomEvent): boolean {
  const { state, accepted, prev, segment } = towerRoomState(events);
  return checkMove(state, accepted, prev, segment, seat, ev).ok;
}

/**
 * Should a refresh accept a SHORTER server log over the local one
 * (fix300 #84)? A stale in-flight pull returns a strict prefix of the
 * local log (the optimistic append has not landed in that snapshot) —
 * keep local. Anything else shorter is a different history (reset,
 * reused room code, stale localStorage from another run) and the
 * server wins, or the stale tower never reconciles. Store-stamped
 * fields (roll/seed/constsV) may differ on the shared prefix, so the
 * prefix test compares move kind/actor/target, not stamped values.
 */
export function shouldAcceptServerLog(local: AsyncLog, server: AsyncLog): boolean {
  if (server.length >= local.length) return true;
  if (server.length === 0) return true; // reset/reused code: no tower on server
  const sameMove = (x: LoggedMove, y: LoggedMove): boolean => {
    if (x.by !== y.by || x.ev.type !== y.ev.type) return false;
    const a = x.ev as { blockId?: string }; const b = y.ev as { blockId?: string };
    return a.blockId === b.blockId;
  };
  return !server.every((m, i) => sameMove(m, local[i]));
}
