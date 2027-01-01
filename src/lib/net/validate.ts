/**
 * Store-side game validation: seat, phase, and first-wins.
 *
 * Projections enforce the same rules on the log a phone receives, but only
 * the store sees every secret. That makes the store the one place a reveal
 * can be bound to the secret it claims to publish, a Hot & Cold band can be
 * recomputed from the spot, and a Trade publish can be checked against the
 * private pick. Both stores (loopback transport and server/rooms.mjs) call
 * this before append; a rejected event never enters the log.
 *
 * Unknown games do NOT get a free pass: a game id the store does not know
 * (and that is not the legacy generic 'unknown') accepts no events at all,
 * and even generic rooms accept only real envelope types with bounded
 * payloads. Known games accept only their own event shapes:
 * `state`/`seat-join` snapshots are not a back door around phase checks.
 * `reset` is the Again button: unilateral only once the run is actually
 * over (terminal/done/abandoned projection), the partner seat is empty, or
 * the room is generic. Mid-game, a crafted reset used to erase the
 * partner's live run in every game, so restart needs BOTH seats: one sends
 * a `reset-propose` move and the partner's reset is the consent (a game
 * move after the proposal voids it).
 * A reset with nothing live to reset is a no-op success that appends
 * NOTHING, so reset spam (or both phones tapping Again) cannot grow the log.
 * Generic ('unknown') rooms have no run to protect and keep either-seat reset.
 */
import { towerRoomState, validateRoomTowerMove } from '../minigames/tower-async.ts';
import { CHARGE_MAX, CHARGE_MAX_LEGACY, TUNING_CURRENT_VERSION, trembleFloor } from '../minigames/tower-pull.ts';
import type { TowerRoomEvent } from '../minigames/tower-room.ts';
import { project as projectBlindDraw, validateBlindDrawEvent } from './games/blind-draw-room.ts';
import { codeSeed, projectCascade, validateCascadeEvent } from './games/cascade-room.ts';
import { project as projectHotCold, validateHotColdEvent } from './games/hot-cold-room.ts';
import { projectPulse, validatePulseEvent } from './games/pulse-room.ts';
import { project as projectSignal, validateSignalEvent } from './games/signal-room.ts';
import { project as projectTrade, validateTradeEvent } from './games/trade-room.ts';
import { KNOWN_ROOM_GAMES, liveEvents, roomSeed, type EventType, type Room, type RoomEvent, type Seat } from './room.ts';

/**
 * `payload` is present when the store must stamp/normalize the event before
 * append (Tower: the roll and deck seed are the store's, never the client's —
 * a client-supplied roll is a forged outcome). Callers MUST append the
 * returned payload instead of the client's when present.
 */
export type Validation =
  | { ok: true; payload?: unknown; noop?: boolean }
  | { ok: false; reason: string };

const KNOWN = new Set<string>(KNOWN_ROOM_GAMES);
const EVENT_TYPES = new Set<string>(['seat-join', 'move', 'secret', 'reveal', 'state', 'reset']);
/** Hard ceiling on a room log: every append rewrites the whole room file, so an unbounded log is O(n^2) IO. */
export const MAX_ROOM_LOG = 20_000;
/** Generic ('unknown') rooms have no game validator to bound payloads, so the envelope bounds them. */
const MAX_GENERIC_PAYLOAD_BYTES = 8192;

const isResetProposal = (e: RoomEvent): boolean =>
  e.type === 'move' && Boolean(e.payload) && typeof e.payload === 'object' &&
  (e.payload as { kind?: unknown }).kind === 'reset-propose' &&
  Object.keys(e.payload as object).length === 1;

/** Is the current run over, per the game's own projection at `at`? The store
 *  sees the full log, so this is the same verdict both phones' Again buttons
 *  key off (done / result phase / tower terminal). Unknown games: no run,
 *  no reset. Generic rooms: no game state to erase, reset stays legal.
 *  Tower uses the bounded segment replay, not a whole-log projection. */
function gameFinished(room: Room, seat: Seat, at: number): boolean {
  switch (room.game) {
    case 'unknown':
      return true;
    case 'signal':
      return projectSignal(room.log, seat, roomSeed(room.code, 'signal'), at).done;
    case 'hot-cold':
      return projectHotCold(room.log, seat, at).done;
    case 'trade':
      return projectTrade(room.log, seat, roomSeed(room.code, 'trade'), at).done;
    case 'blind-draw':
      return projectBlindDraw(room.log, seat, roomSeed(room.code, 'blind-draw'), at).done;
    case 'cascade':
      return projectCascade(room.log, seat, at, codeSeed(room.code)).phase === 'result';
    case 'pulse':
      return projectPulse(room.log, seat, at).phase === 'result';
    case 'tower-async': {
      const phase = towerRoomState(room.log).state.phase;
      return phase === 'summit' || phase === 'exhausted';
    }
    default:
      return false;
  }
}

export function validateGameEvent(
  room: Room,
  seat: Seat,
  type: EventType,
  payload: unknown,
  at: number,
): Validation {
  if (seat !== 'a' && seat !== 'b') return { ok: false, reason: 'seat must be a or b' };
  if (!EVENT_TYPES.has(type)) return { ok: false, reason: `unknown event type ${String(type)}` };
  if (type === 'reset') {
    // Nothing live since the last reset (or ever): coalesce. Both phones
    // tapping Again, a double-tap, and a reset-spam loop all land here —
    // success, but no marker appended and no whole-room rewrite.
    const live = liveEvents(room.log).filter((e) => e.type !== 'reset');
    if (!live.length) return { ok: true, payload: {}, noop: true };
    // Mid-game reset needs BOTH seats (fix300 #96): either seat could
    // unilaterally erase the partner's run with a crafted send. A reset
    // is unilateral only when the game is finished (Again), the partner
    // seat is empty, the room is generic, or the partner proposed a
    // restart and no game move has landed since their proposal.
    const other: Seat = seat === 'a' ? 'b' : 'a';
    const partnerProposed = (() => {
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i];
        if (isResetProposal(e)) {
          if (e.seat === other) return true;
          continue;
        }
        return false; // a game move after any proposal voids it
      }
      return false;
    })();
    if (!KNOWN.has(room.game) && room.game !== 'unknown') {
      return { ok: false, reason: `unknown game ${room.game}` };
    }
    if (
      KNOWN.has(room.game) && room.seats[other] && !partnerProposed &&
      !gameFinished(room, seat, at)
    ) {
      return { ok: false, reason: 'restart needs both of you — propose it and let them agree' };
    }
    // Normalize the payload too: a reset marker must not be a 64KB junk carrier.
    return { ok: true, payload: {} };
  }
  if (room.log.length >= MAX_ROOM_LOG) return { ok: false, reason: 'room log is full — start a new room' };
  if (!KNOWN.has(room.game)) {
    if (room.game !== 'unknown') return { ok: false, reason: `unknown game ${room.game}` };
    let size = 0;
    try { size = JSON.stringify(payload ?? null).length; } catch { return { ok: false, reason: 'payload is not JSON' }; }
    if (size > MAX_GENERIC_PAYLOAD_BYTES) return { ok: false, reason: 'payload too large for a generic room' };
    return { ok: true };
  }

  if (type === 'move' && isResetProposal({ type, payload } as RoomEvent)) {
    // One live proposal per seat; a repeat coalesces instead of growing
    // the log. Proposals are room-level, handled before game validators.
    const live = liveEvents(room.log);
    const already = live.some((e) => e.seat === seat && isResetProposal(e) &&
      !live.slice(live.indexOf(e) + 1).some((x) => x.type !== 'reset' && !isResetProposal(x)));
    return already ? { ok: true, payload: { kind: 'reset-propose' }, noop: true }
      : { ok: true, payload: { kind: 'reset-propose' } };
  }
  const candidate: RoomEvent = { seq: room.log.length, seat, type, payload, at };
  let ok = false;
  switch (room.game) {
    case 'signal':
      ok = validateSignalEvent(room.log, candidate);
      break;
    case 'hot-cold':
      ok = validateHotColdEvent(room.log, candidate);
      break;
    case 'trade':
      ok = validateTradeEvent(room.log, candidate, roomSeed(room.code, 'trade'));
      break;
    case 'blind-draw':
      ok = validateBlindDrawEvent(room.log, candidate);
      break;
    case 'cascade':
      ok = validateCascadeEvent(room.log, candidate, codeSeed(room.code));
      break;
    case 'pulse':
      ok = validatePulseEvent(room.log, candidate);
      break;
    case 'tower-async': {
      if (type !== 'move') break;
      const tower = (payload as { tower?: { by?: unknown; ev?: TowerRoomEvent } } | null)?.tower;
      if (!tower?.ev || tower.by !== seat) break;
      // Store authority: the collapse roll and the deck seed are stamped here,
      // never taken from the client. A forged roll:0.999 / tremble:0 /
      // charge:max summit, or a seed-shopped init/redeal, cannot enter the log.
      // Charge is a hold-length wager, so it also floors tremble: max charge
      // needs a long hold, and a long hold cannot be tremble-free.
      // Exact shapes only (fix300 #86): the event is REBUILT from known
      // fields, so junk keys (50-60KB of them) never enter the log the
      // partner must replay. Unknown kinds are refused outright.
      const raw = tower.ev as unknown as Record<string, unknown>;
      let ev: TowerRoomEvent;
      switch (raw.type) {
        case 'init':
          // Tuning version is the store's, never the client's (fix300
          // #15): a client-picked constsV:2 dealt a 20-point summit
          // under old tuning and redeal preserved it forever.
          ev = { type: 'init', seed: Math.floor(Math.random() * 2147483647), constsV: TUNING_CURRENT_VERSION };
          break;
        case 'redeal':
          ev = { type: 'redeal', seed: Math.floor(Math.random() * 2147483647) };
          break;
        case 'pull': {
          if (typeof raw.blockId !== 'string') break;
          // Charge cap is versioned (fix300 #25): v6 rooms cap at 1.8, a
          // pre-v6 room still playing its tuning caps at the legacy 2.5.
          const towerState = towerRoomState(room.log).state;
          const chargeCap = towerState.constsV >= 6 ? CHARGE_MAX : CHARGE_MAX_LEGACY;
          const charge = Math.min(chargeCap, Math.max(1, Number.isFinite(raw.charge) ? (raw.charge as number) : 1));
          // Tremble floor prices the claimed hold against the block's
          // heat (fix300 #16); heat comes from the replayed tower.
          const heat = towerState.layers.flat()
            .find((b) => b.id === raw.blockId)?.heat ?? 5;
          const tremble = Math.min(1, Math.max(
            Number.isFinite(raw.tremble) ? (raw.tremble as number) : 0.5,
            trembleFloor(charge, heat, towerState.constsV),
          ));
          ev = { type: 'pull', blockId: raw.blockId, roll: Math.random(), tremble, charge };
          break;
        }
        case 'steady':
        case 'admit':
          if (raw.by !== seat) break;
          ev = { type: raw.type, by: seat };
          break;
        case 'cool':
          if (raw.by !== seat || typeof raw.blockId !== 'string') break;
          ev = { type: 'cool', blockId: raw.blockId, by: seat };
          break;
        case 'pause':
        case 'resume':
          ev = { type: raw.type };
          break;
        default:
          break;
      }
      if (!ev!) break;
      // Bounded: only the current segment replays, not the whole log.
      if (!validateRoomTowerMove(room.log, seat, ev)) break;
      return { ok: true, payload: { tower: { by: seat, ev } } };
    }
  }
  return ok ? { ok: true } : { ok: false, reason: `not a legal ${room.game} move for seat ${seat} right now` };
}
