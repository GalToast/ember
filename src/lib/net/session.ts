/**
 * One place that decides how this phone talks to the other.
 *
 * The app is a WebView on a phone and a tab on a laptop, and the same build has to work in both. So the transport
 * is chosen once, here, from configuration:
 *
 *   VITE_ROOMS_URL set   -> httpTransport against that store (async + SSE realtime)
 *   otherwise            -> loopback (two seats on one device: pass-the-phone, and the demo path)
 *
 * Nothing downstream knows which one it got. That is the point: a game asks for a RoomClient, and whether the
 * other person is across the room or across the country is a deployment detail.
 */
import { httpTransport, loopbackTransport, RoomClient, type Transport } from './transport.ts';
import { loadIdentity, roomFor, upsertRoom, forgetRoom, saveIdentity, type Identity, type KeyValueStore } from './identity.ts';
import { createIdentityWriteQueue } from './identity-write-queue.ts';
import { noteStorageWrite } from '../storage-health.ts';
import { noteNetFailure } from '../net-health.ts';

/** The web shell's store; a phone passes Capacitor Preferences in through `setStore`. */
export const webStore: KeyValueStore = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      noteStorageWrite(false, k);
      // benign read: private mode — rooms live for the session only
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
      noteStorageWrite(true, k);
    } catch {
      /* private mode: rooms live for the session only — write failure, say so on Privacy */
      noteStorageWrite(false, k);
    }
  },
};

let store: KeyValueStore = webStore;
let transport: Transport | null = null;
let identityPromise: Promise<Identity> | null = null;
/** Seat tokens keyed `${code}:${seat}` — the http transport's credential jar, mirrored into the identity store via rememberRoomToken. */
const seatTokens = new Map<string, string>();
const seatTokenKey = (code: string, seat: 'a' | 'b') => `${code}:${seat}`;

/** Privacy delete/import: drop every in-memory room cache so deleted rooms/tokens cannot resurrect on next write. */
export function resetSessionCaches(): void {
  identityPromise = null;
  seatTokens.clear();
  transport = null;
}

export function setStore(next: KeyValueStore): void {
  store = next;
  identityPromise = null;
  seatTokens.clear();
}

/** Resolve the transport once. Injected transports win, so tests and the loopback demo stay deterministic. */
export function getTransport(): Transport {
  if (transport) return transport;
  const base = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
  if (base) {
    // Realtime needs a push channel, and EventSource is the one every WebView has. Without it the client still
    // works — it just polls on focus, which is exactly the async behaviour, so a missing EventSource degrades to
    // async rather than breaking.
    const hasEventSource = typeof EventSource !== 'undefined';
    transport = httpTransport({
      baseUrl: base,
      tokenFor: (code, seat) => seatTokens.get(seatTokenKey(code, seat)),
      onToken: (code, seat, token) => {
        seatTokens.set(seatTokenKey(code, seat), token);
        void rememberRoomToken(code, seat, token);
      },
      ...(hasEventSource
        ? {
            eventSource: (url: string) => new EventSource(url) as unknown as {
              close(): void;
              onmessage: ((e: MessageEvent) => void) | null;
              addEventListener(t: string, fn: () => void): void;
            },
          }
        : {}),
    });
  } else {
    transport = loopbackTransport({ persistKey: 'ember.loopback.rooms.v1' });
  }
  return transport;
}

export function setTransport(next: Transport): void {
  transport = next;
}

/* UI audit 2026-12-10 #2: the deployed PWA ships without VITE_ROOMS_URL, so its Two-phones hub
   silently fell back to loopback — rooms that can never meet a second phone while the UI kept
   saying "read the four letters to them". The hub needs to KNOW it is in that state to say so.
   Read from the build-time constant, NOT from a flag set inside getTransport(): a first-version
   of this used such a flag and the hub rendered before any transport existed, so the banner
   silently never showed (caught by m22 hub shot, 2026-12-10). */
export function isLoopback(): boolean {
  const base = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ROOMS_URL;
  return !base;
}

export function getIdentity(): Promise<Identity> {
  if (!identityPromise) identityPromise = loadIdentity(store);
  return identityPromise;
}

/**
 * Every write to the identity goes through this queue: one at a time, each computed from the current record. See
 * identity-write-queue.ts for why (the same lost update shipped twice).
 */
const mutateIdentity = createIdentityWriteQueue({
  read: () => getIdentity(),
  write: (next) => saveIdentity(store, next),
  setCache: (next) => {
    identityPromise = Promise.resolve(next);
  },
});

/**
 * `identity` is accepted for call-site compatibility and ignored on purpose: the write is computed from whatever is
 * current when it runs, so a caller holding a stale snapshot cannot resurrect the fields someone else just changed.
 */
export function rememberRoom(_identity: Identity, patch: Parameters<typeof upsertRoom>[1]): Promise<Identity> {
  return mutateIdentity((current) => {
    // The hub often remembers the room AFTER transport.join captured its token
    // (rememberRoomToken no-ops until the room is stored) — carry the jar's token
    // here so the credential lands with the room record, not lost between the two.
    const token = patch.token ?? seatTokens.get(seatTokenKey(patch.code, patch.seat));
    return upsertRoom(current, token ? { ...patch, token } : patch);
  });
}

/** Persist a freshly issued/rotated seat token against its stored room (no-op if the room is not stored yet — joinRoomFromLink's rememberRoom carries it). */
async function rememberRoomToken(code: string, seat: 'a' | 'b', token: string): Promise<void> {
  await mutateIdentity((current) => {
    const stored = current.rooms.find((r) => r.code === code);
    if (!stored || stored.seat !== seat || stored.token === token) return current;
    return upsertRoom(current, { ...stored, token, lastAt: Date.now() });
  });
}

/** Leave a room. Same one-cache rule as rememberRoom, or the list and the router disagree about what exists. */
export function forgetRoomEverywhere(_identity: Identity, code: string): Promise<Identity> {
  return mutateIdentity((current) => forgetRoom(current, code));
}

/**
 * Keep the stored turn in step with what the game says, so the home screen can answer "is it on me?".
 *
 * The room itself has no turn for these games — a Signal round is not seat A's then seat B's in any way the protocol
 * understands. But each game's projection KNOWS whose move it is, and the room list is the one place a couple looks
 * between sessions. So the surface reports it back after every refresh. Without this the list says "either of you"
 * forever, which is the least useful thing it could say.
 */
export async function syncRoomTurn(code: string, yourMove: boolean, seat: 'a' | 'b'): Promise<void> {
  const desired: 'a' | 'b' = yourMove ? seat : seat === 'a' ? 'b' : 'a';
  await mutateIdentity((current) => {
    const stored = current.rooms.find((r) => r.code === code);
    if (!stored || stored.turn === desired) return current;
    return upsertRoom(current, { ...stored, turn: desired, lastAt: Date.now() });
  });
}

/**
 * Update the partner's last event timestamp from a pull response.
 * Called after a successful pull to keep the home screen's presence signal fresh.
 */
export async function syncPartnerLastAt(code: string, seat: 'a' | 'b', events: { seat: 'a' | 'b'; at: number }[]): Promise<void> {
  const other: 'a' | 'b' = seat === 'a' ? 'b' : 'a';
  let partnerLastAt = 0;
  for (const e of events) {
    if (e.seat === other && Number.isFinite(e.at) && e.at > partnerLastAt) partnerLastAt = e.at;
  }
  if (partnerLastAt === 0) return; // no partner events in this pull
  await mutateIdentity((current) => {
    const stored = current.rooms.find((r) => r.code === code);
    if (!stored || (stored.partnerLastAt ?? 0) >= partnerLastAt) return current;
    return upsertRoom(current, { ...stored, partnerLastAt });
  });
}

let refreshInflight: Promise<number> | null = null;

/** Rooms-list expansion survives hub unmount/remount (20-list #8): module-level, session-scoped. */
let showAllRoomsState = false;
export function getShowAllRooms(): boolean { return showAllRoomsState; }
export function setShowAllRooms(v: boolean): void { showAllRoomsState = v; }

/**
 * True when a failed room pull/join means the room is gone from the store (a 404 / 'no such room').
 *
 * Deliberately narrow: a network failure (store down, offline, DNS) is NOT "gone" — only the store's own answer
 * is. Treating a flaky connection as a deleted room would let the UI say "this room ended" about a store that is
 * merely unreachable, which is a lie in the other direction.
 */
export function isRoomGoneError(e: unknown): boolean {
  const msg = String((e as { message?: unknown })?.message ?? e);
  return /no such room|HTTP 404|\b404\b/.test(msg);
}

/** The one friendly line for a room that ended, used everywhere the room can no longer be reached. */
export const ROOM_GONE_LINE = 'This room ended — it may have been deleted, expired, or never existed. Start a new room from the hub.';

/** One room's outcome from a resync pass. */
export interface ResyncOutcome {
  code: string;
  seat: 'a' | 'b';
  /** the store answered (turn/presence written) */
  ok: boolean;
  /** the store says the room is gone (404) */
  gone: boolean;
  /** the store did not answer (unreachable / offline) */
  error?: string;
  turn: 'a' | 'b' | null;
}

let resyncInflight: Promise<ResyncOutcome[]> | null = null;

/**
 * Pull every room this device knows once, bringing stored turns/presence current.
 *
 * Concurrent calls share one run. This is the single engine behind both `refreshWaitingRooms` (the badge/home
 * screen) and `resyncRooms` (the surfaces that need to know WHICH rooms failed). One dead room never blocks the
 * rest, and a null-turn room is never corrupted by a boolean.
 */
async function runResync(): Promise<ResyncOutcome[]> {
  if (resyncInflight) return resyncInflight;
  resyncInflight = (async () => {
    try {
      const identity = await getIdentity();
      const transport = getTransport();
      const outcomes: ResyncOutcome[] = [];
      for (const room of identity.rooms) {
        let outcome: ResyncOutcome = { code: room.code, seat: room.seat, ok: false, gone: false, turn: null };
        try {
          // Seat tokens survive a reload only in the identity store; the transport's token
          // jar is in-memory. Hydrate it before pulling (clientFor does the same) or the
          // pull goes out unauthenticated -> 401 -> console error on every foreground check.
          if (room.token) seatTokens.set(seatTokenKey(room.code, room.seat), room.token);
          const pull = await transport.pull(room.code, room.seat, room.cursor);
          outcome = { ...outcome, ok: true, turn: pull.turn };
          // Update partner's last event timestamp for presence
          await syncPartnerLastAt(room.code, room.seat, pull.events);
          if (pull.turn === null) continue; // either-of-you is not corrupted by a boolean
          const mine = pull.turn === room.seat;
          await syncRoomTurn(room.code, mine, room.seat);
        } catch (e) {
          /* one unreachable room must not block the rest — transport failure surfaced via RoomClient.lastError */
          noteNetFailure(false);
          outcome = { ...outcome, gone: isRoomGoneError(e), error: String((e as Error).message ?? e) };
        } finally {
          outcomes.push(outcome); // one unreachable room must not block the rest
        }
      }
      return outcomes;
    } finally {
      resyncInflight = null;
    }
  })();
  return resyncInflight;
}

/**
 * Foreground recheck (top50-v2 #5): pull every room this device knows once and
 * bring the stored turns current, returning how many are waiting on this seat.
 * Null-turn rooms are left untouched: `turn: null`
 * means "either of you may move", and syncRoomTurn's boolean would corrupt it.
 * One dead room never blocks the rest. Concurrent calls share one run.
 */
export function refreshWaitingRooms(): Promise<number> {
  return runResync().then((outcomes) =>
    outcomes.filter((o) => o.ok && o.turn !== null && o.turn === o.seat).length,
  );
}

/**
 * The same recheck, with the per-room outcome.
 *
 * The surfaces that render "what happened" (the room list, the room view) need to know whether a pull failed and
 * WHY — a room that is gone from the store is a different fact from a store that is merely unreachable, and the
 * honest line is different in each case. Concurrent calls share one run with `refreshWaitingRooms`.
 */
export function resyncRooms(): Promise<ResyncOutcome[]> {
  return runResync();
}

/** A client for a room this device is already in. Returns null if the room is not one of ours. */
export async function clientFor(code: string): Promise<{ client: RoomClient; seat: 'a' | 'b' } | null> {
  const identity = await getIdentity();
  const stored = roomFor(identity, code);
  if (!stored) return null;
  if (stored.token) seatTokens.set(seatTokenKey(code, stored.seat), stored.token);
  return {
    client: new RoomClient(getTransport(), code, stored.seat, identity.id, stored.cursor),
    seat: stored.seat,
  };
}

/**
 * A client for a room this device is NOT yet in — by joining it.
 *
 * The whole point of a four-letter code is that one person sends it to the other, so `?room=ABCD` opened on the
 * PARTNER'S phone has to work. It did not: the router answered "that room is not on this phone any more", which is
 * precisely the phone the link was meant for. (Found by opening such a link on a second real phone.)
 *
 * Joining takes the same path as the Join button — the free seat, then remember it — so the two routes cannot drift.
 * A room with no free seat returns null and the caller keeps its own wording.
 */
export async function joinRoomFromLink(code: string): Promise<{ client: RoomClient; seat: 'a' | 'b' } | null> {
  const existing = await clientFor(code);
  if (existing) return existing;
  const identity = await getIdentity();
  const transport = getTransport();
  // ask for the seat the JOIN BUTTON asks for first ('b'), then fall back to 'a' — the creator holds 'a', so a link
  // opened by the partner must try 'b' BEFORE concluding the room is full. (First version asked for 'a', got a
  // legitimate "seat a is taken", and told the partner the room was full.)
  let room: Awaited<ReturnType<typeof transport.join>> | null = null;
  for (const wanted of ['b', 'a'] as const) {
    try {
      room = await transport.join(code, wanted, identity.id);
      break;
    } catch (e) {
      // An ended/never-existed room gets the one friendly line, not a raw 404. A store that is
      // merely unreachable gets an honest "couldn't reach" line, not the network error itself.
      // A full room is the one exception: it falls through to the seats-taken path.
      if (isRoomGoneError(e)) throw new Error(ROOM_GONE_LINE);
      if (!/taken/.test(String((e as Error).message ?? e))) {
        throw new Error('Couldn’t reach the room store — check that it is running and try again.');
      }
    }
  }
  // Both seats taken and neither is ours. Say so plainly: the phone cannot enter, but it can still be TOLD why, and
  // the one useful next step (open the link the partner sent) needs no new capability. Before this the hub said
  // "that room is full", which is true and tells nobody anything. (What actually recovers the seat is still an open
  // product decision — docs/seat-recovery.md.)
  if (!room) {
    return null;
  }
  // room.seats is seat -> id, so the seat this device just took is the one holding our id
  const taken = (['a', 'b'] as const).find((seat) => room.seats[seat] === identity.id);
  if (!taken) return null;
  await rememberRoom(identity, {
    code,
    seat: taken,
    cursor: 0,
    turn: null,
    game: room.game,
    lastAt: Date.now(),
    joinedAt: Date.now(),
    token: seatTokens.get(seatTokenKey(code, taken)),
  });
  return { client: new RoomClient(transport, code, taken, identity.id, 0), seat: taken };
}


export { RoomClient };
export type { Transport };
