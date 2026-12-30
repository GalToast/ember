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
 * `reset` stays a room-level operation either held seat may send — but a
 * reset with nothing live to reset is a no-op success that appends NOTHING,
 * so reset spam (or both phones tapping Again) cannot grow the log.
 */
import { acceptedRoomLog, appendMove } from '../minigames/tower-async.ts';
import type { TowerRoomEvent } from '../minigames/tower-room.ts';
import { validateBlindDrawEvent } from './games/blind-draw-room.ts';
import { codeSeed, validateCascadeEvent } from './games/cascade-room.ts';
import { validateHotColdEvent } from './games/hot-cold-room.ts';
import { validatePulseEvent } from './games/pulse-room.ts';
import { validateSignalEvent } from './games/signal-room.ts';
import { validateTradeEvent } from './games/trade-room.ts';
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
    const live = liveEvents(room.log).some((e) => e.type !== 'reset');
    // Normalize the payload too: a reset marker must not be a 64KB junk carrier.
    return live ? { ok: true, payload: {} } : { ok: true, payload: {}, noop: true };
  }
  if (room.log.length >= MAX_ROOM_LOG) return { ok: false, reason: 'room log is full — start a new room' };
  if (!KNOWN.has(room.game)) {
    if (room.game !== 'unknown') return { ok: false, reason: `unknown game ${room.game}` };
    let size = 0;
    try { size = JSON.stringify(payload ?? null).length; } catch { return { ok: false, reason: 'payload is not JSON' }; }
    if (size > MAX_GENERIC_PAYLOAD_BYTES) return { ok: false, reason: 'payload too large for a generic room' };
    return { ok: true };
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
      let ev: TowerRoomEvent = tower.ev;
      if (ev.type === 'pull') {
        const charge = Math.min(2.5, Math.max(1, Number.isFinite(ev.charge) ? ev.charge! : 1));
        const tremble = Math.min(1, Math.max(Number.isFinite(ev.tremble) ? ev.tremble! : 0.5, 0.12 * (charge - 1)));
        ev = { ...ev, roll: Math.random(), tremble, charge };
      } else if (ev.type === 'init' || ev.type === 'redeal') {
        ev = { ...ev, seed: Math.floor(Math.random() * 2147483647) };
      }
      const out = appendMove(acceptedRoomLog(room.log), seat, ev);
      if (!out.ok) break;
      return { ok: true, payload: { tower: { by: seat, ev } } };
    }
  }
  return ok ? { ok: true } : { ok: false, reason: `not a legal ${room.game} move for seat ${seat} right now` };
}
