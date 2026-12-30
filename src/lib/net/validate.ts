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
 * Unknown games keep the generic room rules (envelope seat, order, reveal
 * ownership in room.ts). Known games accept only their own event shapes:
 * `state`/`seat-join` snapshots are not a back door around phase checks.
 * `reset` stays a room-level operation either held seat may send.
 */
import { acceptedRoomLog, appendMove } from '../minigames/tower-async.ts';
import type { TowerRoomEvent } from '../minigames/tower-room.ts';
import { validateBlindDrawEvent } from './games/blind-draw-room.ts';
import { codeSeed, validateCascadeEvent } from './games/cascade-room.ts';
import { validateHotColdEvent } from './games/hot-cold-room.ts';
import { validatePulseEvent } from './games/pulse-room.ts';
import { validateSignalEvent } from './games/signal-room.ts';
import { validateTradeEvent } from './games/trade-room.ts';
import type { EventType, Room, RoomEvent, Seat } from './room.ts';

export type Validation = { ok: true } | { ok: false; reason: string };

const KNOWN = new Set(['signal', 'hot-cold', 'trade', 'blind-draw', 'cascade', 'pulse', 'tower-async']);

export function validateGameEvent(
  room: Room,
  seat: Seat,
  type: EventType,
  payload: unknown,
  at: number,
): Validation {
  if (!KNOWN.has(room.game)) return { ok: true };
  if (type === 'reset') return { ok: true };
  if (seat !== 'a' && seat !== 'b') return { ok: false, reason: 'seat must be a or b' };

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
      ok = validateTradeEvent(room.log, candidate);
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
      ok = appendMove(acceptedRoomLog(room.log), seat, tower.ev).ok;
      break;
    }
  }
  return ok ? { ok: true } : { ok: false, reason: `not a legal ${room.game} move for seat ${seat} right now` };
}
