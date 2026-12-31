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
import { TUNING_VERSIONS, legalPulls, type TowerState } from './tower-pull.ts';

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

/** Replay a whole chain to the current TowerState (empty log = fresh tower). */
export function replayAsync(log: AsyncLog): TowerState {
  return replay(log.map((m) => m.ev));
}

export function nextSeq(log: AsyncLog): number {
  return log.length ? log[log.length - 1].seq + 1 : 0;
}

/**
 * Append a move with validation against the replayed state.
 * seq is assigned by the caller via nextSeq(log) — appendMove verifies it
 * matches, so two phones appending from the same base cannot fork silently:
 * the second append sees a seq-gap and must rebase on the fresh log.
 */
export function appendMove(log: AsyncLog, by: Seat, ev: TowerRoomEvent): AppendResult {
  let segment = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    segment++;
    if (log[i].ev.type === 'init' || log[i].ev.type === 'redeal') break;
  }
  const out = appendMoveAgainst(log, replayAsync(log), segment, by, ev);
  return out.ok ? { ok: true, log: out.log } : out;
}

type AppendAgainstResult =
  | { ok: true; log: AsyncLog; state: TowerState; segment: number }
  | { ok: false; reason: Exclude<AppendResult, { ok: true }>['reason']; log: AsyncLog };

function appendMoveAgainst(log: AsyncLog, state: TowerState, segment: number, by: Seat, ev: TowerRoomEvent): AppendAgainstResult {
  const expected = nextSeq(log);
  if (ev.type === 'init') {
    if (log.length > 0) return { ok: false, reason: 'bad-init', log };
  } else if (log.length === 0) {
    return { ok: false, reason: 'empty-log', log };
  }
  switch (ev.type) {
    case 'init':
      if (ev.constsV !== undefined && !(ev.constsV in TUNING_VERSIONS)) {
        return { ok: false, reason: 'bad-init', log };
      }
      break;
    case 'pull':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', log };
      if (by !== state.turn) return { ok: false, reason: 'wrong-seat', log };
      // Top-layer (or nonexistent) pulls never enter the log — the engine
      // refuses them too, but a logged no-op would still burn the turn.
      if (!legalPulls(state).some((l) => l.blockId === ev.blockId)) {
        return { ok: false, reason: 'illegal-pull', log };
      }
      break;
    case 'steady':
      if (state.phase === 'summit' || state.phase === 'exhausted') return { ok: false, reason: 'wrong-phase', log };
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat', log };
      break; // either seat may steady (actor spends own token) — the ask is the partner's verb
    case 'pause': {
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', log };
      // Pause/resume cycling filled the 160-move segment and bricked the
      // deal (fix300 #14): a fresh pause needs a real move (pull, token
      // spend, admit) since the last resume. The first pause of a segment
      // is always available, and stopping play never needs this event.
      const prev = log[log.length - 1];
      if (prev?.ev.type === 'resume') return { ok: false, reason: 'no-op', log };
      break;
    }
    case 'resume':
      if (state.phase !== 'repair' && state.phase !== 'fallen')
        return { ok: false, reason: 'wrong-phase', log };
      break;
    case 'admit': {
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', log };
      const prev = log[log.length - 1];
      if (!prev || prev.by !== by || prev.ev.type !== 'pull') {
        return { ok: false, reason: 'wrong-seat', log }; // only the last puller may admit their own pull
      }
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat', log };
      break;
    }
    case 'cool':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', log };
      if (ev.by !== by) return { ok: false, reason: 'wrong-seat', log };
      break; // either seat may cool prep; token spender must match actor
    case 'redeal':
      // either seat, but only once the run is over: mid-build a unilateral
      // redeal erased the partner's run (and reset the tuning version)
      if (state.phase !== 'summit' && state.phase !== 'exhausted') return { ok: false, reason: 'wrong-phase', log };
      break;
    default:
      return { ok: false, reason: 'wrong-phase', log };
  }
  // Segment cap (see MAX_SEGMENT_MOVES): moves since the last init/redeal.
  if (ev.type !== 'redeal' && segment >= MAX_SEGMENT_MOVES) return { ok: false, reason: 'log-full', log };
  // No-op moves never enter the log: a cool on a nonexistent/heat-1 block,
  // a steady with no tokens, a duplicate admit — each used to append fine,
  // growing the replayed log (O(n^2) validation) while changing nothing.
  // The engine is pure, so "did it change the state" is decidable here.
  const nextState = applyEvent(state, ev);
  if (ev.type !== 'init' && JSON.stringify(nextState) === JSON.stringify(state)) {
    return { ok: false, reason: 'no-op', log };
  }
  return {
    ok: true,
    log: [...log, { seq: expected, by, ev }],
    state: nextState,
    segment: ev.type === 'init' || ev.type === 'redeal' ? 1 : segment + 1,
  };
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


/**
 * Project room events into the accepted tower log: envelope seat is authority,
 * payload.by must match it, and every move must pass appendMove against the
 * accepted prefix. Forged/out-of-phase/duplicate moves are dropped, so a bad
 * event cannot poison replay or burn a turn.
 *
 * Incremental (fix300 #96): the replayed state and segment length are
 * carried across events, so projecting an N-event log is O(N) state steps,
 * not N full replays. appendMoveAgainst is the shared core; appendMove
 * (single candidate, caller-held log) replays once to seed it.
 */
export function acceptedRoomLog(
  events: readonly { seq: number; seat: Seat; type: string; payload: unknown }[],
): AsyncLog {
  let log: AsyncLog = [];
  let state: TowerState = replayAsync([]);
  let segment = 0;
  const seenSeq = new Set<number>();
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    if (seenSeq.has(e.seq)) continue;
    seenSeq.add(e.seq);
    if (e.type === 'reset') { log = []; state = replayAsync([]); segment = 0; continue; }
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const tower = (e.payload as { tower?: { by?: unknown; ev?: TowerRoomEvent } } | null)?.tower;
    if (!tower?.ev || tower.by !== e.seat) continue;
    const out = appendMoveAgainst(log, state, segment, e.seat, tower.ev);
    if (out.ok) { log = out.log; state = out.state; segment = out.segment; }
  }
  return log;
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
