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
  const expected = nextSeq(log);
  if (ev.type === 'init') {
    if (log.length > 0) return { ok: false, reason: 'bad-init', log };
  } else if (log.length === 0) {
    return { ok: false, reason: 'empty-log', log };
  }
  const state = replayAsync(log);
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
    case 'pause':
      if (state.phase !== 'build') return { ok: false, reason: 'wrong-phase', log };
      break;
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
  // Segment cap (see MAX_SEGMENT_MOVES): count back to the last init/redeal.
  let segment = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    segment++;
    if (log[i].ev.type === 'init' || log[i].ev.type === 'redeal') break;
  }
  if (ev.type !== 'redeal' && segment >= MAX_SEGMENT_MOVES) return { ok: false, reason: 'log-full', log };
  // No-op moves never enter the log: a cool on a nonexistent/heat-1 block,
  // a steady with no tokens, a duplicate admit — each used to append fine,
  // growing the replayed log (O(n^2) validation) while changing nothing.
  // The engine is pure, so "did it change the state" is decidable here.
  if (ev.type !== 'init' && JSON.stringify(applyEvent(state, ev)) === JSON.stringify(state)) {
    return { ok: false, reason: 'no-op', log };
  }
  return { ok: true, log: [...log, { seq: expected, by, ev }] };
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
 */
export function acceptedRoomLog(
  events: readonly { seq: number; seat: Seat; type: string; payload: unknown }[],
): AsyncLog {
  let log: AsyncLog = [];
  const seenSeq = new Set<number>();
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    if (seenSeq.has(e.seq)) continue;
    seenSeq.add(e.seq);
    if (e.type === 'reset') { log = []; continue; }
    if (e.type !== 'move' || (e.seat !== 'a' && e.seat !== 'b')) continue;
    const tower = (e.payload as { tower?: { by?: unknown; ev?: TowerRoomEvent } } | null)?.tower;
    if (!tower?.ev || tower.by !== e.seat) continue;
    const out = appendMove(log, e.seat, tower.ev);
    if (out.ok) log = out.log;
  }
  return log;
}
