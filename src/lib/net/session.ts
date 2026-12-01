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
import { httpTransport, loopbackTransport, RoomClient, type Transport } from './transport';
import { loadIdentity, roomFor, upsertRoom, forgetRoom, saveIdentity, type Identity, type KeyValueStore } from './identity';
import { createIdentityWriteQueue } from './identity-write-queue';

/** The web shell's store; a phone passes Capacitor Preferences in through `setStore`. */
export const webStore: KeyValueStore = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode: rooms live for the session only */
    }
  },
};

let store: KeyValueStore = webStore;
let transport: Transport | null = null;
let identityPromise: Promise<Identity> | null = null;

export function setStore(next: KeyValueStore): void {
  store = next;
  identityPromise = null;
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
  return mutateIdentity((current) => upsertRoom(current, patch));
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

/** A client for a room this device is already in. Returns null if the room is not one of ours. */
export async function clientFor(code: string): Promise<{ client: RoomClient; seat: 'a' | 'b' } | null> {
  const identity = await getIdentity();
  const stored = roomFor(identity, code);
  if (!stored) return null;
  return {
    client: new RoomClient(getTransport(), code, stored.seat, identity.id, stored.cursor),
    seat: stored.seat,
  };
}

export { RoomClient };
export type { Transport };
