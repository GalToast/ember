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
import { httpTransport, loopbackTransport, forgetPersistedLoopbackRoom, RoomClient, type Transport } from './transport.ts';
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
/** Rooms whose seat token the store rejected (401): not pulled again this session — see isSeatAuthError. */
const seatLostRooms = new Set<string>();

/** Privacy delete/import: drop every in-memory room cache so deleted rooms/tokens cannot resurrect on next write. */
export function resetSessionCaches(): void {
  identityPromise = null;
  seatTokens.clear();
  seatLostRooms.clear();
  transport = null;
}

export function setStore(next: KeyValueStore): void {
  store = next;
  identityPromise = null;
  seatTokens.clear();
  seatLostRooms.clear();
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
        seatLostRooms.delete(seatTokenKey(code, seat));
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
  if (!identityPromise) {
    // A transient store failure must not be cached forever: the rejected
    // promise used to brick every identity op until reload. Clear the cache
    // on rejection so the next caller retries the load.
    identityPromise = loadIdentity(store).catch((e) => {
      identityPromise = null;
      throw e;
    });
  }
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
  if (patch.token) seatLostRooms.delete(seatTokenKey(patch.code, patch.seat));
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
export async function forgetRoomEverywhere(_identity: Identity, code: string): Promise<Identity> {
  const next = await mutateIdentity((current) => forgetRoom(current, code));
  // fix300 #41: forgetting used to remove only the list entry. The loopback
  // room log (Signal secrets, BlindDraw strokes — the whole game) stayed in
  // ember.loopback.rooms.v1 forever, as did the per-room tower log, and the
  // seat token stayed in the in-memory jar. Erase all of it.
  seatTokens.delete(seatTokenKey(code, 'a'));
  seatTokens.delete(seatTokenKey(code, 'b'));
  seatLostRooms.delete(seatTokenKey(code, 'a'));
  seatLostRooms.delete(seatTokenKey(code, 'b'));
  if (transport?.forget) {
    await transport.forget(code);
  } else if (typeof localStorage !== 'undefined') {
    // No live loopback transport (never created, or HTTP mode with a stale
    // blob): scrub the persisted copy directly. When a loopback transport
    // IS live its forget() above already rewrote the blob, and scrubbing
    // behind its back would be overwritten by its next save().
    forgetPersistedLoopbackRoom('ember.loopback.rooms.v1', code, localStorage);
  }
  if (typeof localStorage !== 'undefined') {
    try { localStorage.removeItem(`ember.towerasync.${code}`); } catch { /* private mode: nothing persisted */ }
    const upper = code.toUpperCase();
    if (upper !== code) {
      try { localStorage.removeItem(`ember.towerasync.${upper}`); } catch { /* as above */ }
    }
  }
  return next;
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

/**
 * True when the store rejected this phone's seat token (401): the seat was
 * rotated/reset or this phone lost its credential. Distinct from gone (404)
 * and from unreachable — the room exists, this phone just cannot prove its
 * seat. Unclassified, it looped as "store unreachable" forever.
 */
export function isSeatAuthError(e: unknown): boolean {
  const status = (e as { status?: unknown })?.status;
  if (status === 401) return true;
  const msg = String((e as { message?: unknown })?.message ?? e);
  return /seat token required|HTTP 401|\b401\b/.test(msg);
}

/** The one honest line for a dead seat token: name the recovery, don't blame the store. */
export const SEAT_LOST_LINE = 'This phone lost its seat in this room (its seat token was rejected). Ask your partner to re-seat you from their phone, or start a new room from the hub.';

/** One room's outcome from a resync pass. */
export interface ResyncOutcome {
  code: string;
  seat: 'a' | 'b';
  /** the store answered (turn/presence written) */
  ok: boolean;
  /** the store says the room is gone (404) */
  gone: boolean;
  /** the store rejected this phone's seat token (401) — needs a re-seat, not a retry */
  seatLost: boolean;
  /** the store did not answer (unreachable / offline) */
  error?: string;
  turn: 'a' | 'b' | null;
}

let resyncInflight: Promise<ResyncOutcome[]> | null = null;

/**
 * Whose move is it, per the GAME — not per the last envelope.
 *
 * Deriving turn as "flip the last mover" is wrong for multi-step actions:
 * a Signal psychic who has given but whose secret failed still owes the
 * secret; a Trade player who ranked still owes a pick after the partner
 * ranks; a reset means either may open. The async games' projections know
 * (`mine`), so resync asks them, over the full log (one extra pull only
 * when there is news and the cursor pull was a tail). Realtime/unknown
 * games fall back to last-mover, skipping non-move envelopes, with a
 * trailing reset meaning either-of-you. Lazy imports keep the game
 * projections out of the first-paint bundle.
 */
async function projectedTurn(
  transport: Transport,
  room: { code: string; seat: 'a' | 'b'; cursor: number; game: string },
  pull: { game: string; head: number; events: { seat: 'a' | 'b'; type: string }[] },
  events: { seat: 'a' | 'b'; type: string }[],
  shrank: boolean,
): Promise<'a' | 'b' | null> {
  const other: 'a' | 'b' = room.seat === 'a' ? 'b' : 'a';
  const game = pull.game || room.game;
  if (['signal', 'hot-cold', 'trade', 'blind-draw'].includes(game)) {
    try {
      const full = shrank || room.cursor === 0
        ? pull.events
        : (await transport.pull(room.code, room.seat, 0)).events;
      const { roomSeed } = await import('./room.ts');
      let view: { mine: boolean; done: boolean };
      if (game === 'signal') {
        const m = await import('./games/signal-room.ts');
        view = m.project(full as never, room.seat, roomSeed(room.code, 'signal'));
      } else if (game === 'hot-cold') {
        const m = await import('./games/hot-cold-room.ts');
        view = m.project(full as never, room.seat);
      } else if (game === 'trade') {
        const m = await import('./games/trade-room.ts');
        view = m.project(full as never, room.seat, roomSeed(room.code, 'trade'));
      } else {
        const m = await import('./games/blind-draw-room.ts');
        view = m.project(full as never, room.seat, roomSeed(room.code, 'blind-draw'));
      }
      return view.done ? null : view.mine ? room.seat : other;
    } catch {
      /* projection/pull failed: fall through to the envelope heuristic */
    }
  }
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'reset') return null;
    if (e.type === 'state' || e.type === 'seat-join') continue;
    return e.seat === 'a' ? 'b' : 'a';
  }
  return null;
}

/**
 * Pull every room this device knows once, bringing stored turns/presence current.
 *
 * Concurrent calls share one run. This is the single engine behind both `refreshWaitingRooms` (the badge/home
 * screen) and `resyncRooms` (the surfaces that need to know WHICH rooms failed). One dead room never blocks the
 * rest, and an empty room's null turn is never corrupted by a boolean.
 */
async function runResync(): Promise<ResyncOutcome[]> {
  if (resyncInflight) return resyncInflight;
  resyncInflight = (async () => {
    try {
      const identity = await getIdentity();
      const transport = getTransport();
      // Rooms pull in PARALLEL: sequential pulls meant one hung store
      // stalled the whole resync 15s (the per-request timeout) PER ROOM.
      // Identity writes still serialize through mutateIdentity's queue,
      // and Promise.all preserves outcome order.
      const outcomes = await Promise.all(identity.rooms.map(async (room): Promise<ResyncOutcome> => {
        let outcome: ResyncOutcome = { code: room.code, seat: room.seat, ok: false, gone: false, seatLost: false, turn: room.turn };
        let presentedToken: string | undefined;
        try {
          // A seat the store already rejected is not retried every foreground
          // check: it needs a re-seat, and hammering it only re-401s.
          if (seatLostRooms.has(seatTokenKey(room.code, room.seat))) {
            return { ...outcome, seatLost: true, error: SEAT_LOST_LINE };
          }
          // Seat tokens survive a reload only in the identity store; the transport's token
          // jar is in-memory. Hydrate it before pulling (clientFor does the same) or the
          // pull goes out unauthenticated -> 401 -> console error on every foreground check.
          // Only fill an EMPTY jar slot: the identity snapshot this run started
          // from can be older than a token a concurrent join just rotated into
          // the jar, and overwriting the fresh token with the stale one made
          // the pull 401 — after which eviction deleted the fresh credential.
          const jarKey = seatTokenKey(room.code, room.seat);
          if (room.token && !seatTokens.has(jarKey)) seatTokens.set(jarKey, room.token);
          // The credential this run actually presents; a 401 may only evict
          // THIS token, never a fresher one rotated in while we pulled.
          presentedToken = seatTokens.get(jarKey);
          let pull = await transport.pull(room.code, room.seat, room.cursor);
          // The log shrank under our cursor (store reset/recreated): events
          // below the stale cursor would be skipped forever. Re-pull whole.
          const shrank = pull.head < room.cursor;
          if (shrank) pull = await transport.pull(room.code, room.seat, 0);
          // room.turn is never assigned by any game (turn-based gating would
          // reject simultaneous moves), so pull.turn is always null and the
          // waiting badge was always 0. Derive the effective turn instead:
          // an explicit turn if a game ever sets one, else whoever did NOT
          // make the last move owes the next one. No news: keep the stored
          // turn (the in-room surfaces maintain it via syncRoomTurn).
          let events = pull.events;
          if (pull.turn === null && events.length === 0 && room.turn === null && pull.head > 0) {
            // Cursor already at head but turn never derived (e.g. a surface
            // persisted the cursor alone): one tail event names the last mover.
            events = (await transport.pull(room.code, room.seat, pull.head - 1)).events;
          }
          const turn: 'a' | 'b' | null = pull.turn ??
            (events.length ? await projectedTurn(transport, room, pull, events, shrank) : room.turn);
          const other: 'a' | 'b' = room.seat === 'a' ? 'b' : 'a';
          let partnerLastAt = 0;
          for (const e of events) {
            if (e.seat === other && Number.isFinite(e.at) && e.at > partnerLastAt) partnerLastAt = e.at;
          }
          // One identity write: advance the cursor to head (resync used to
          // pull the full log on EVERY focus because the cursor never moved),
          // store the derived turn, and refresh partner presence.
          await mutateIdentity((current) => {
            const stored = current.rooms.find((r) => r.code === room.code);
            if (!stored) return current;
            // This pull may be STALE by the time the write runs: a room
            // surface can have advanced the stored cursor (and turn) while
            // we were pulling. Writing pull.head unconditionally rewound
            // the cursor past events already seen (re-delivery / badge
            // flapping) and clobbered the fresher turn. Only a genuine
            // shrink — and only when nobody advanced past our snapshot —
            // may move the cursor backwards.
            const advanced = stored.cursor > room.cursor;
            const cursor = shrank && !advanced ? pull.head : Math.max(stored.cursor, pull.head);
            const effectiveTurn = advanced && stored.cursor > pull.head ? stored.turn : turn;
            const next = {
              ...stored,
              cursor,
              turn: effectiveTurn,
              partnerLastAt: Math.max(stored.partnerLastAt ?? 0, partnerLastAt) || undefined,
              lastAt: stored.turn !== effectiveTurn ? Date.now() : stored.lastAt,
            };
            if (
              next.cursor === stored.cursor && next.turn === stored.turn &&
              next.partnerLastAt === stored.partnerLastAt && next.lastAt === stored.lastAt
            ) return current;
            return { ...current, rooms: current.rooms.map((r) => (r.code === room.code ? next : r)) };
          });
          outcome = { ...outcome, ok: true, turn };
        } catch (e) {
          if (isSeatAuthError(e)) {
            // Dead token: evict it everywhere (jar + persisted copy) and mark
            // the room seat-lost so surfaces can prompt a re-seat instead of
            // reporting "store unreachable" forever. ONLY the token this run
            // presented, though: if a concurrent join rotated a fresh token
            // into the jar/store while our pull was in flight, this 401 is
            // about the OLD credential — evicting unconditionally deleted
            // the fresh one and marked a healthy seat lost.
            const jarKey = seatTokenKey(room.code, room.seat);
            const stillOurs = seatTokens.get(jarKey) === presentedToken; // both undefined = no credential at all: also seat-lost
            if (stillOurs) {
              seatTokens.delete(jarKey);
              const after = await mutateIdentity((current) => ({
                ...current,
                rooms: current.rooms.map((r) => {
                  if (r.code !== room.code || r.token !== presentedToken) return r;
                  const { token: _dead, ...rest } = r;
                  return rest;
                }),
              })).catch(() => null /* eviction is best-effort */);
              // The persisted copy may already hold a FRESHER token than the
              // one that 401'd (rotated + remembered while we pulled): then
              // the seat is not lost and must not be marked as such.
              const storedToken = after?.rooms.find((r) => r.code === room.code)?.token;
              if (storedToken && storedToken !== presentedToken) {
                seatLostRooms.delete(jarKey);
                outcome = { ...outcome, error: 'seat token rotated during resync — will retry with the fresh token' };
              } else {
                seatLostRooms.add(jarKey);
                outcome = { ...outcome, seatLost: true, error: SEAT_LOST_LINE };
              }
            } else {
              // A fresher token exists: the seat is not lost, this run was
              // just stale. Next resync presents the fresh credential.
              outcome = { ...outcome, error: 'seat token rotated during resync — will retry with the fresh token' };
            }
          } else {
            /* one unreachable room must not block the rest — transport failure surfaced via RoomClient.lastError */
            noteNetFailure(false, 'rooms');
            outcome = { ...outcome, gone: isRoomGoneError(e), error: String((e as Error).message ?? e) };
          }
        }
        return outcome; // one unreachable room must not block the rest
      }));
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
 * The effective turn is derived from the last mover when the room carries no
 * explicit turn (see runResync); an empty room's turn stays null.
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
  // Fill an empty jar slot only — never overwrite a fresher rotated token
  // with the stored snapshot (see runResync).
  if (stored.token && !seatTokens.has(seatTokenKey(code, stored.seat))) {
    seatTokens.set(seatTokenKey(code, stored.seat), stored.token);
  }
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
      if (isSeatAuthError(e)) throw new Error(SEAT_LOST_LINE);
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
