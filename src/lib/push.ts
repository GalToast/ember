/**
 * Web Push subscription plumbing shared by Rooms (toggle/register), Privacy
 * (delete-all must unsubscribe, fix300 #42) and the pushsubscriptionchange
 * recovery path (#46). Pure-ish: every browser surface is injected, so the
 * rules are unit-testable without a service worker.
 *
 * Why this exists: the toggle logic lived only in Rooms.svelte, so
 * delete-all in Privacy wiped local data but left the push subscription
 * live — the server kept pinging a phone that had deleted everything, and
 * Rooms remounted claiming alerts were on. And a rotated subscription
 * (pushsubscriptionchange) was handled nowhere: the browser minted a new
 * endpoint, the server kept the dead one, alerts silently stopped while
 * the toggle still claimed on.
 */
import { storeUrl } from './net/transport.ts';

export interface PushRoom {
  code: string;
  seat: 'a' | 'b';
  token?: string;
}

export interface PushSubscriptionLike {
  endpoint: string;
  toJSON(): unknown;
  unsubscribe(): Promise<boolean>;
}

export interface PushRegistrationLike {
  pushManager: {
    getSubscription(): Promise<PushSubscriptionLike | null>;
    subscribe(options?: { userVisibleOnly?: boolean; applicationServerKey?: BufferSource | string | null }): Promise<PushSubscriptionLike>;
  };
}

export interface PushDeps {
  /** navigator.serviceWorker.ready / getRegistration(), or a test double.
   *  Null means no registration exists, so no subscription can either. */
  ready: Promise<PushRegistrationLike | null>;
  roomsBase: string | undefined;
  senderId: string;
  fetchImpl?: typeof fetch;
  /** Deadline for `ready` and each server call. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 5000;

/** Race a promise against a deadline; rejects with a named TimeoutError. */
export function withPushTimeout<T>(promise: Promise<T>, timeoutMs: number, what: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => {
      const e = new Error(`${what} timed out`);
      e.name = 'TimeoutError';
      reject(e);
    }, timeoutMs)),
  ]);
}

function roomUrl(base: string, code: string, action: string): string {
  // storeUrl preserves any query the configured base carries (funnel auth).
  return storeUrl(base, `/room/${code}/${action}`);
}

async function postRoom(deps: PushDeps, room: PushRoom, action: string, body: unknown): Promise<boolean> {
  if (!deps.roomsBase || !room.token) return false;
  const fetchImpl = deps.fetchImpl ?? fetch;
  try {
    const res = await fetchImpl(roomUrl(deps.roomsBase, room.code, action), {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-room-token': room.token },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Register `sub` for every room that carries a seat token. Returns how many
 * registrations the store accepted — the only honest basis for claiming
 * alerts are on. Idempotent server-side (same endpoint replaces itself), so
 * re-registering after a subscription rotation is safe.
 */
export async function registerPushForRooms(
  deps: PushDeps,
  rooms: PushRoom[],
  sub: PushSubscriptionLike,
): Promise<number> {
  let registered = 0;
  for (const room of rooms) {
    if (!room.token) continue;
    const ok = await postRoom(deps, room, 'subscribe', {
      seat: room.seat,
      senderId: deps.senderId,
      subscription: sub.toJSON(),
    });
    if (ok) registered++;
  }
  return registered;
}

/**
 * Turn alerts fully off: tell the store to drop this endpoint for every
 * room, then unsubscribe locally. Local unsubscribe runs even when the
 * server is unreachable (the endpoint dies with it; the store's copy then
 * 410s and is pruned) — a hung server must not keep alerts alive through a
 * delete-all. Returns whether a subscription existed and was removed.
 */
export async function unsubscribePush(deps: PushDeps, rooms: PushRoom[]): Promise<boolean> {
  let reg: PushRegistrationLike | null;
  try {
    reg = await withPushTimeout(deps.ready, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS, 'service worker ready');
  } catch {
    return false;
  }
  if (!reg) return false;
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  if (!sub) return false;
  for (const room of rooms) {
    if (!room.token) continue;
    await postRoom(deps, room, 'unsubscribe', {
      seat: room.seat,
      senderId: deps.senderId,
      endpoint: sub.endpoint,
    });
  }
  await sub.unsubscribe().catch(() => false);
  return true;
}

/**
 * Reconcile after a possible subscription rotation (#46): whatever
 * subscription the browser currently holds is (re-)registered for every
 * room. `ready` is raced against a deadline — registerPushForRoom used to
 * await it bare and could hang forever. Returns the live subscription (or
 * null) and how many rooms the store accepted it for, so the toggle can
 * claim "on" only when a registration actually landed.
 */
export async function reconcilePush(
  deps: PushDeps,
  rooms: PushRoom[],
): Promise<{ subscription: PushSubscriptionLike | null; registered: number }> {
  const reg = await withPushTimeout(deps.ready, deps.timeoutMs ?? DEFAULT_TIMEOUT_MS, 'service worker ready');
  if (!reg) return { subscription: null, registered: 0 };
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return { subscription: null, registered: 0 };
  const registered = await registerPushForRooms(deps, rooms, sub);
  return { subscription: sub, registered };
}
