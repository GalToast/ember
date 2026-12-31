/**
 * The client side of a room.
 *
 * A game never learns whether it is playing realtime or async: it sends events and reads a view. The transport
 * decides how the view arrives (an SSE nudge, or a pull when the app comes back into focus). That is the whole
 * reason both modes are one feature.
 *
 * Two transports, same interface:
 *   - `loopback` — rooms live in this process. Pass-the-phone, and the harness the seat-privacy tests use.
 *   - `http`     — the store in server/rooms.mjs. Async is a GET with ?since=N; realtime adds an SSE nudge.
 */
import { noteStorageWrite } from '../storage-health.ts';
import { noteFailure } from '../diagnostics.ts';
import { probeOffset } from './beat.ts';
import {
  createRoom,
  KNOWN_ROOM_GAMES,
  join as joinSeat,
  append,
  appendAt,
  viewFor,
  since,
  watch,
  staleness,
  type Room,
  type RoomEvent,
  type Seat,
  type SeatId,
  type Cursor,
  type Watch,
} from './room.ts';
import { noteNetFailure } from '../net-health.ts';

export interface Pull {
  code: string;
  game: string;
  seats: Room['seats'];
  turn: Room['turn'];
  version: number;
  head: number;
  revealedSeats: Seat[];
  events: RoomEvent[];
}

export interface Transport {
  /** Create a room. With `senderId`, seat 'a' is reserved for the creator atomically at creation
   *  (and its token issued) — otherwise anyone who learns/guesses the code before the creator's
   *  follow-up join can take seat 'a' and lock the creator out of their own room. */
  create(game?: string, senderId?: SeatId): Promise<string>;
  join(code: string, seat: Seat, senderId: SeatId): Promise<Room>;
  send(code: string, senderId: SeatId, event: RoomEvent): Promise<{ seq: number; head: number; at?: number; noop?: boolean }>;
  /** Everything after the cursor, already redacted for this seat. */
  pull(code: string, seat: Seat, cursor: Cursor): Promise<Pull>;
  /** Round-trip clock probe for realtime games: echoes `clientAt` and adds the store's clock. */
  probe?(code: string, seat: Seat, clientAt: number): Promise<{ clientAt: number; storeAt: number }>;
  /** Ask to be told when there is news. Returns an unsubscribe. Async simply never calls it. */
  subscribe(code: string, seat: Seat, onNews: () => void): () => void;
  /**
   * Erase this device's copy of a room (fix300 #41). Loopback only: the room
   * log lives on this phone, so forgetting the list entry without this left
   * the full log (Signal secrets, strokes) in storage forever. The HTTP
   * transport omits it — there, forgetting is a local list act and server
   * deletion is the explicit Delete flow.
   */
  forget?(code: string): Promise<void>;
}

export type SendResult = { ok: true } | { ok: false; reason: string };

/* ---------------------------------------------------------------------------------------------------------- */

/**
 * In-process rooms: the pass-the-phone path, and the only transport the tests need to be deterministic.
 *
 * With `persistKey`, the rooms are also written to localStorage. That matters because the room LIST is persisted
 * while the rooms themselves are not, so a reload would leave a couple looking at a room that no longer exists —
 * a lie the list should never tell. Passing a key keeps the single-device demo honest; omitting it keeps the
 * tests pure.
 */
export function loopbackTransport(opts: { persistKey?: string } = {}): Transport & { get(code: string): Room | undefined } {
  const rooms = new Map<string, Room>();
  const listeners = new Map<string, Set<() => void>>();

  /**
   * Per-room mutation queue: join/send run one at a time, in call order.
   *
   * `send` captures the room, then awaits the lazy validation import; two
   * concurrent sends both captured the same stale room, both appended at the
   * same seq, and the second `rooms.set` silently overwrote the first move —
   * both callers were told seq 0 and one move was gone. (The HTTP store has
   * the same queue server-side; loopback is a store too and needs its own.)
   * A rejected mutation must not poison the queue: the tail swallows the
   * rejection, the caller still receives it.
   */
  const tails = new Map<string, Promise<unknown>>();
  const enqueue = <T>(code: string, fn: () => Promise<T>): Promise<T> => {
    const prev = tails.get(code) ?? Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    tails.set(code, run);
    run.finally(() => {
      if (tails.get(code) === run) tails.delete(code);
    }).catch(() => {});
    return run;
  };

  const save = () => {
    if (!opts.persistKey) return;
    try {
      localStorage.setItem(opts.persistKey, JSON.stringify([...rooms.values()]));
      noteStorageWrite(true, opts.persistKey);
    } catch {
      /* private mode or quota: the session still works, it just will not survive a reload */
      noteStorageWrite(false, opts.persistKey);
    }
  };

  if (opts.persistKey) {
    try {
      const raw = localStorage.getItem(opts.persistKey);
      const parsed = raw ? (JSON.parse(raw) as Room[]) : [];
      for (const room of parsed) if (room?.code) rooms.set(room.code, room);
      // A successful READ says nothing about writes (100-bug #98): it used to
      // clear the storage-health warning while the night still wasn't saving.
    } catch {
      /* a corrupt blob must not stop the app booting — storage read failure, data loss */
      noteStorageWrite(false, opts.persistKey);
    }
  }

  const notify = (code: string) => {
    // Isolated: a throwing listener must not skip the rest, nor report a
    // committed mutation as failed (notify runs after rooms.set/save).
    for (const fn of [...(listeners.get(code) ?? [])]) {
      try { fn(); } catch { /* one bad listener is not the room's problem */ }
    }
  };
  // Callers never receive live references into the store: mutating a
  // returned room/seats/events used to corrupt the stored log in place.
  const clone = <T>(v: T): T => structuredClone(v);

  return {
    get: (code) => { const r = rooms.get(code); return r ? clone(r) : undefined; },
    async create(game = 'unknown', senderId?: SeatId) {
      if (game !== 'unknown' && !(KNOWN_ROOM_GAMES as readonly string[]).includes(game)) {
        throw new Error(`unknown game ${game}`);
      }
      let code = '';
      do code = randomCode(); while (rooms.has(code));
      let room = createRoom(code, game);
      if (senderId !== undefined) {
        if (typeof senderId !== 'string' || senderId.length < 1 || senderId.length > 64) {
          throw new Error('senderId required (max 64 chars)');
        }
        const out = joinSeat(room, 'a', senderId);
        if (!out.ok) throw new Error(out.reason);
        room = out.room;
      }
      rooms.set(code, room);
      save();
      return code;
    },
    join(code, seat, senderId) {
      return enqueue(code, async () => {
        const room = rooms.get(code);
        if (!room) throw new Error('no such room');
        const out = joinSeat(room, seat, senderId);
        if (!out.ok) throw new Error(out.reason);
        rooms.set(code, out.room);
        save();
        notify(code);
        return clone(out.room);
      });
    },
    send(code, senderId, event) {
      // Capture the room INSIDE the queue slot, after any earlier mutation
      // committed — capturing before the await is the lost-move bug.
      return enqueue(code, async () => {
        const room = rooms.get(code);
        if (!room) throw new Error('no such room');
        if (typeof senderId !== 'string' || senderId.length < 1 || senderId.length > 64) {
          throw new Error('senderId required (max 64 chars)');
        }
        // the store owns the position and the clock stamp: a phone out of the loop for two days must not have to
        // guess either. The event's `at` is ignored so loopback and the real store behave the same way.
        const at = Date.now();
        // Lazy: validation pulls every game projection; first paint must not.
        // Loopback is the pass-the-phone/dev store, so the chunk loads on send.
        const { validateGameEvent } = await import('./validate.ts');
        const valid = validateGameEvent(room, event.seat, event.type, event.payload, at);
        if (!valid.ok) throw new Error(valid.reason);
        if (valid.noop) {
          // Coalesced reset: success without appending (see validate.ts).
          // noop flag matters: on an empty log seq is -1, and a client that
          // recorded it invented a phantom reset (seed offset shifted).
          return { seq: room.log.length - 1, head: room.log.length, at: room.log[room.log.length - 1]?.at ?? at, noop: true };
        }
        // Store-stamped payload (e.g. Tower roll/seed) replaces the client's.
        const out = appendAt(room, event.seat, event.type, clone(valid.payload ?? event.payload), at, senderId);
        if (!out.ok) throw new Error(out.reason);
        rooms.set(code, out.room);
        save();
        notify(code);
        const stamped = out.room.log[out.room.log.length - 1]?.at ?? at;
        return { seq: out.room.log.length - 1, head: out.room.log.length, at: stamped };
      });
    },
    async probe(_code, _seat, clientAt) {
      return { clientAt, storeAt: Date.now() };
    },
    async pull(code, seat, cursor) {
      const room = rooms.get(code);
      if (!room) throw new Error('no such room');
      const view = viewFor(room, seat);
      return clone({
        code: view.code,
        game: view.game,
        seats: view.seats,
        turn: view.turn,
        version: view.version,
        head: view.log.length,
        revealedSeats: view.revealedSeats,
        events: since(view, cursor),
      });
    },
    subscribe(code, _seat, onNews) {
      if (!listeners.has(code)) listeners.set(code, new Set());
      // Wrapper entry: subscribing the same fn twice is two subscriptions,
      // and one unsubscribe must not kill the other.
      const entry = () => onNews();
      listeners.get(code)!.add(entry);
      return () => listeners.get(code)?.delete(entry);
    },
    forget(code) {
      // Through the per-room queue: a send already in flight must not
      // resurrect the room by saving after the delete.
      return enqueue(code, async () => {
        rooms.delete(code);
        listeners.delete(code);
        save();
      });
    },
  };
}

/**
 * Scrub one room out of the persisted loopback blob without a live
 * transport (fix300 #41): forgetting before any transport was created, or
 * in HTTP mode with a stale loopback blob from an earlier configuration,
 * must still erase the log. Returns true when a room was removed. A corrupt
 * blob is left alone — it holds no readable room to erase.
 */
export function forgetPersistedLoopbackRoom(
  persistKey: string,
  code: string,
  storage: { getItem(k: string): string | null; setItem(k: string, v: string): void },
): boolean {
  try {
    const raw = storage.getItem(persistKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Room[];
    if (!Array.isArray(parsed)) return false;
    const kept = parsed.filter((room) => room?.code !== code);
    if (kept.length === parsed.length) return false;
    storage.setItem(persistKey, JSON.stringify(kept));
    return true;
  } catch {
    return false;
  }
}

/* ---------------------------------------------------------------------------------------------------------- */

export interface HttpTransportOptions {
  baseUrl: string;
  /** Stored credential lookup for a room/seat (identity store). Consulted when this transport instance has not just joined. */
  tokenFor?: (code: string, seat: Seat) => string | undefined;
  /** Called with the freshly issued token on every successful join (issue or rotation) so the caller can persist it. */
  onToken?: (code: string, seat: Seat, token: string) => void;
  /** injectable for tests; defaults to global fetch */
  fetch?: typeof fetch;
  /** per-request timeout ms (default 15s): a hung store must reject, not wedge resync forever */
  timeoutMs?: number;
  /** injectable for tests; defaults to EventSource when present */
  eventSource?: (url: string) => { close(): void; onmessage: ((e: MessageEvent) => void) | null; onerror?: ((e: unknown) => void) | null; addEventListener(t: string, fn: () => void): void };
}

/**
 * Build a store URL from a configured base, preserving any gateway query on
 * VITE_ROOMS_URL (e.g. `?sharecode=...`). Concatenating `${base}/room` would
 * put the path after the query string and break those hosted stores.
 */
export function storeUrl(base: string | undefined, path: string, extra = ''): string {
  if (!base) return '';
  const qAt = base.indexOf('?');
  const basePath = (qAt === -1 ? base : base.slice(0, qAt)).replace(/\/$/, '');
  const baseQuery = qAt === -1 ? '' : base.slice(qAt + 1);
  const q = [baseQuery, extra].filter(Boolean).join('&');
  return `${basePath}${path}${q ? `?${q}` : ''}`;
}

/** An HTTP failure carrying its status, so callers can tell 401 (dead seat token) from 404 (gone) from offline. */
export class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

/**
 * A pull is only a pull if its whole shape is present. A malformed 200
 * (events missing, head a string, an event without a seq) used to pass the
 * transport, then throw inside RoomClient.catchUp AFTER it had marked
 * itself hydrated — bricking the client until reload.
 */
export function isPull(data: unknown): data is Pull {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (typeof d.code !== 'string' || typeof d.game !== 'string') return false;
  if (!d.seats || typeof d.seats !== 'object' || Array.isArray(d.seats)) return false;
  if (d.turn !== 'a' && d.turn !== 'b' && d.turn !== null) return false;
  if (!Number.isInteger(d.version) || (d.version as number) < 0) return false;
  if (!Number.isInteger(d.head) || (d.head as number) < 0) return false;
  if (!Array.isArray(d.revealedSeats) || !d.revealedSeats.every((x) => x === 'a' || x === 'b')) return false;
  if (!Array.isArray(d.events)) return false;
  return d.events.every((e) => {
    if (!e || typeof e !== 'object') return false;
    const ev = e as Record<string, unknown>;
    return Number.isInteger(ev.seq) && (ev.seq as number) >= 0 &&
      (ev.seat === 'a' || ev.seat === 'b') &&
      typeof ev.type === 'string' && Number.isFinite(ev.at);
  });
}

export function httpTransport(opts: HttpTransportOptions): Transport {
  const url = (path: string, extra = '') => storeUrl(opts.baseUrl, path, extra);
  const rawFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  /**
   * Every store request is time-bounded, fetch AND body read inside ONE
   * deadline. Without this a hung pull never settles and resync wedges. Racing only the fetch
   * promise bounded the headers: a store (or middlebox) that sent headers
   * then trickled/stalled the body hung `r.json()` forever after the timer
   * was cleared — resync wedged exactly as if there were no timeout.
   * A non-JSON body is reported, not thrown as a bare SyntaxError: callers
   * must still see the HTTP status (a non-JSON 401 must evict the dead
   * token; a non-JSON 200 must not be mistaken for a pull).
   */
  const fetchJson = async (
    input: string,
    init: RequestInit = {},
    opts: { abortOnTimeout?: boolean; onLate?: (r: { ok: boolean; status: number; data: any; jsonOk: boolean }) => void } = {},
  ): Promise<{ ok: boolean; status: number; data: any; jsonOk: boolean }> => {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let expired = false;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        expired = true;
        // Join/create must NOT abort: the store may already have rotated /
        // issued the seat token, and aborting discards the only copy. The
        // caller still sees the timeout; the late answer is handed to
        // onLate so the credential is captured, not lost (seat bricked).
        if (opts.abortOnTimeout !== false) ctl.abort();
        reject(new Error('room store timed out'));
      }, timeoutMs);
    });
    const work = (async () => {
      const r = await rawFetch(input, { ...init, signal: ctl.signal });
      let data: any = {};
      let jsonOk = true;
      try {
        data = await r.json();
      } catch {
        jsonOk = false;
        data = {};
      }
      return { ok: r.ok, status: r.status, data, jsonOk };
    })();
    if (opts.onLate) {
      work.then((r) => { if (expired) opts.onLate!(r); }, () => { /* late failure: nothing to capture */ });
    }
    return Promise.race([work, timedOut]).finally(() => clearTimeout(timer)) as Promise<{
      ok: boolean; status: number; data: any; jsonOk: boolean;
    }>;
  };

  // Seat tokens: issued by the store at join, kept here in memory and mirrored
  // to the caller's store via onToken. Poll/send carry it as a header; the SSE
  // stream cannot set headers (EventSource), so subscribe falls back to the
  // query param — the one place a token rides in a URL.
  const tokens = new Map<string, string>();
  const tokenKey = (code: string, seat: Seat) => `${code}:${seat}`;
  const tokenForSeat = (code: string, seat: Seat) => tokens.get(tokenKey(code, seat)) ?? opts.tokenFor?.(code, seat);
  // A 401 means the PRESENTED token is dead (rotated/reset): evict it from
  // the jar so it is not presented forever — but ONLY if the jar still holds
  // that same token. Two concurrent joins race: the winner stores a fresh
  // token, the loser's 401 then used to delete the winner's fresh credential
  // unconditionally, bricking the seat that had just been won.
  const evictIf401 = (status: number, code?: string, seat?: Seat, presented?: string) => {
    if (status !== 401 || !code || !seat) return;
    if (!presented || tokens.get(tokenKey(code, seat)) !== presented) return;
    tokens.delete(tokenKey(code, seat));
  };

  const post = async (
    path: string,
    body: unknown,
    code?: string,
    seat?: Seat,
    late?: (data: any) => void,
  ) => {
    const presented = code && seat ? tokenForSeat(code, seat) : undefined;
    const { ok, status, data, jsonOk } = await fetchJson(url(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(presented ? { 'x-room-token': presented } : {}) },
      body: JSON.stringify(body),
    }, late ? {
      abortOnTimeout: false,
      onLate: (r) => { if (r.ok && r.jsonOk) late(r.data); },
    } : {});
    if (!jsonOk) noteFailure('net');
    if (!ok) {
      evictIf401(status, code, seat, presented);
      throw new HttpError(data.error ?? `HTTP ${status}`, status);
    }
    if (!jsonOk) throw new Error('room store returned a non-JSON response');
    return data;
  };

  return {
    async create(game = 'unknown', senderId?: SeatId) {
      const capture = (data: any) => {
        // Seat 'a' was reserved atomically at creation: keep its token so the
        // follow-up join presents it (rotation) instead of racing a stranger.
        // Also runs for a LATE answer after a caller-visible timeout: the
        // room exists and its token must not be discarded with the timeout.
        if (typeof data?.token === 'string' && (data.seat === 'a' || data.seat === 'b') && typeof data.code === 'string') {
          tokens.set(tokenKey(data.code, data.seat), data.token);
          opts.onToken?.(data.code, data.seat, data.token);
        }
      };
      const data = await post('/room', { game, ...(senderId ? { senderId } : {}) }, undefined, undefined, capture);
      capture(data);
      return data.code as string;
    },
    async join(code, seat, senderId) {
      const held = tokenForSeat(code, seat);
      const capture = (data: any) => {
        // A join ROTATES the seat token server-side. If the answer arrives
        // after our timeout, the old token is already dead — capturing the
        // fresh one here is the difference between a retry and a bricked seat.
        if (typeof data?.token === 'string') {
          tokens.set(tokenKey(code, seat), data.token);
          opts.onToken?.(code, seat, data.token);
        }
      };
      const data = await post(`/room/${code}/join`, { seat, senderId, ...(held ? { token: held } : {}) }, code, seat, capture);
      capture(data);
      return data.room as Room;
    },
    async send(code, senderId, event) {
      const data = await post(`/room/${code}/events`, { senderId, event }, code, event.seat);
      return {
        seq: data.seq as number,
        head: data.head as number,
        at: typeof data.at === 'number' ? (data.at as number) : undefined,
        noop: data.noop === true,
      };
    },
    async probe(code, seat, clientAt) {
      const presented = tokenForSeat(code, seat);
      const { ok, status, data } = await fetchJson(
        url(`/room/${code}/time`, `seat=${seat}&clientAt=${encodeURIComponent(String(clientAt))}`),
        { headers: presented ? { 'x-room-token': presented } : {} },
      );
      if (!ok) {
        evictIf401(status, code, seat, presented);
        throw new HttpError(data.error ?? `HTTP ${status}`, status);
      }
      // A malformed 200 (missing/non-numeric storeAt, or an echo that is not
      // our clientAt) is a FAILED probe, not a measurement: accepting it fed
      // probeOffset an unusable sample and wiped a good clock offset to 0.
      if (!Number.isFinite(data.storeAt) || data.clientAt !== clientAt) {
        throw new Error('room store returned a malformed clock probe');
      }
      return { clientAt, storeAt: data.storeAt as number };
    },
    async pull(code, seat, cursor) {
      const presented = tokenForSeat(code, seat);
      const { ok, status, data, jsonOk } = await fetchJson(url(`/room/${code}`, `seat=${seat}&since=${Number.isFinite(cursor) ? Math.max(0, Math.floor(cursor)) : 0}`), {
        headers: presented ? { 'x-room-token': presented } : {},
      });
      if (!ok) {
        // Even a non-JSON error body carries its status: a 401 here must
        // evict the dead token (it used to die as a SyntaxError before the
        // eviction line, so the dead token was presented forever).
        evictIf401(status, code, seat, presented);
        throw new HttpError(data.error ?? `HTTP ${status}`, status);
      }
      if (!jsonOk || !isPull(data)) {
        throw new Error('room store returned a malformed pull');
      }
      return data as Pull;
    },
    subscribe(code, seat, onNews) {
      if (!opts.eventSource) return () => {};
      // The stream URL captures the token at connect. When the seat token
      // rotates (rejoin / re-seat claim), the store prunes this stream; the
      // old code had no error handler, so realtime died forever and only
      // focus-polling remained. Now: on error, close and resubscribe with
      // the CURRENT token (jar / identity lookup), backing off so a dead
      // store is not hammered. A healthy ready/change resets the backoff.
      let closed = false;
      let es: ReturnType<NonNullable<HttpTransportOptions['eventSource']>> | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let delay = 1000;
      const connect = () => {
        if (closed) return;
        try {
          const tok = tokenForSeat(code, seat);
          es = opts.eventSource!(url(`/room/${code}/stream`, `seat=${seat}${tok ? `&token=${encodeURIComponent(tok)}` : ''}`));
        } catch {
          noteFailure('net'); // SSE subscribe failed: realtime is off, polling still works
          schedule();
          return;
        }
        const healthy = () => { delay = 1000; onNews(); };
        es.addEventListener('change', healthy);
        es.addEventListener('ready', healthy);
        const onError = () => {
          if (closed) return;
          try { es?.close(); } catch { /* already gone */ }
          es = null;
          schedule();
        };
        es.addEventListener('error', onError);
        if ('onerror' in es) es.onerror = onError;
      };
      const schedule = () => {
        if (closed || timer) return;
        timer = setTimeout(() => { timer = null; connect(); }, delay);
        delay = Math.min(delay * 2, 30_000);
      };
      connect();
      return () => {
        closed = true;
        if (timer) clearTimeout(timer);
        timer = null;
        try {
          es?.close();
        } catch {
          /* already gone — benign cleanup */
        }
        es = null;
      };
    },
  };
}

/* ---------------------------------------------------------------------------------------------------------- */

/**
 * A seat on one phone: identity, cursor, and the small amount of memory that makes async work.
 *
 * The cursor is the entire async feature — persist it and a couple can put the game down for a week. This class
 * keeps it in memory and hands it to a caller to persist; it deliberately does not touch storage itself, because
 * the shell (Capacitor Preferences / localStorage) owns device state and the protocol should stay pure.
 */
export class RoomClient {
  readonly transport: Transport;
  readonly code: string;
  readonly seat: Seat;
  readonly senderId: SeatId;
  private cursor: Cursor = 0;
  /**
   * A persisted cursor says "already read up to here" — it does NOT carry the events themselves.
   * A fresh client built from a stored cursor (Signal/Cascade persist theirs) starts with an empty
   * `seen`, so pulling `since=cursor` blinds it to the whole history: the projection resets to
   * round 0 and duplicate moves overwrite the real game. The first catchUp therefore replays from
   * 0 to rebuild `seen`; only events at/after the stored cursor count as fresh news.
   */
  private hydrated = false;
  private last: Pull | null = null;
  /** events this client has actually seen, oldest first — the local view for status and staleness */
  private seen: RoomEvent[] = [];
  /**
   * Net health (B4 slice 2): the last transport failure's message, or null when the
   * last pull/send succeeded. A failed pull used to throw into each room screen's
   * bare catch, so a dead store looked exactly like "partner hasn't moved".
   */
  lastError: string | null = null;
  /** store clock minus local clock, measured by syncClock(); 0 until a probe answers */
  clockOffset = 0;
  private unsubscribes = new Set<() => void>();

  constructor(transport: Transport, code: string, seat: Seat, senderId: SeatId, cursor: Cursor = 0) {
    this.transport = transport;
    this.code = code;
    this.seat = seat;
    this.senderId = senderId;
    this.cursor = Number.isFinite(cursor) ? Math.max(0, Math.floor(cursor)) : 0;
  }

  /** Pull anything new and advance the cursor. Idempotent: a pull with no news changes nothing. */
  async catchUp(): Promise<RoomEvent[]> {
    let freshFrom = this.cursor;
    const fail = (e: unknown): RoomEvent[] => {
      this.lastError = String((e as Error)?.message ?? e);
      noteFailure('net');
      noteNetFailure(false, 'rooms');
      return [];
    };
    // A pull answers `since=from` honestly only if its events are contiguous
    // and reach head-1: a gap (first seq past `from`, a hole mid-list, a
    // truncated tail, empty-but-head-ahead) must never advance the cursor
    // past events this client has not seen — they would vanish for good.
    const usable = (pull: Pull, from: number): boolean => {
      if (!isPull(pull)) return false;
      if (pull.head < from) return true; // shrink: handled by the re-pull below
      if (!pull.events.length) return pull.head === from;
      if (pull.events[0].seq > from) return false;
      for (let i = 1; i < pull.events.length; i++) {
        if (pull.events[i].seq !== pull.events[i - 1].seq + 1) return false;
      }
      return pull.events[pull.events.length - 1].seq === pull.head - 1;
    };
    let from = this.hydrated ? this.cursor : 0;
    let pull: Pull;
    try {
      pull = await this.transport.pull(this.code, this.seat, from);
    } catch (e) {
      return fail(e);
    }
    // Malformed or gapped: one recovery re-pull from 0 (a caught-up client
    // may have been handed a tail with a hole; the whole log is the truth).
    // Still bad -> fail WITHOUT touching hydrated/cursor/seen: a malformed
    // 200 used to throw after `hydrated = true` and brick the client.
    if (!usable(pull, from) && from > 0) {
      try {
        const whole = await this.transport.pull(this.code, this.seat, 0);
        if (usable(whole, 0)) {
          pull = whole;
          from = 0;
          freshFrom = this.cursor;
        }
      } catch (e) {
        return fail(e);
      }
    }
    if (!usable(pull, from)) return fail(new Error('room store returned a malformed pull'));
    this.lastError = null;
    noteNetFailure(true, 'rooms');
    // The log shrank under our cursor (store reset/recreated, room replaced):
    // history we hold is from a log that no longer exists. Recover whenever
    // it happens: drop `seen`, re-pull the whole (shorter) log, take it as
    // truth, cursor included.
    let shrank = false;
    if (pull.head < this.cursor) {
      if (from > 0) {
        try {
          pull = await this.transport.pull(this.code, this.seat, 0);
        } catch (e) {
          return fail(e);
        }
        if (!usable(pull, 0)) return fail(new Error('room store returned a malformed pull'));
      }
      shrank = true;
      this.seen = [];
      this.cursor = pull.head;
      freshFrom = 0;
    }
    this.last = pull;
    const hydrating = !this.hydrated || shrank;
    this.hydrated = true;
    // dedupe by seq: our own event may already be in `seen` because send() records it optimistically.
    // The store's copy is authoritative for `at` (the store stamps it), so a known seq is REPLACED in place
    // rather than skipped — otherwise a realtime game would keep the phone's own clock stamp for its own move
    // while the partner sees the store's, and the two phones would compute different round origins.
    const bySeq = new Map<number, RoomEvent>();
    for (const e of this.seen) bySeq.set(e.seq, e);
    const fresh: RoomEvent[] = [];
    for (const e of pull.events) {
      const known = bySeq.has(e.seq);
      // Hydration replays pre-cursor history into `seen` without reporting it as news;
      // a normal pull still ignores anything below the cursor it did not already hold.
      if (!hydrating && e.seq < freshFrom && !known) continue;
      bySeq.set(e.seq, e);
      if (!known && e.seq >= freshFrom) fresh.push(e);
    }
    this.seen = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
    if (pull.head > this.cursor) this.cursor = pull.head;
    return fresh;
  }

  /**
   * Measure the store clock offset with a few round-trip probes and keep the tightest sample.
   * Transports without a probe (tests, future offline modes) leave the offset at 0.
   */
  async syncClock(samples = 3): Promise<number> {
    if (typeof this.transport.probe !== 'function') return this.clockOffset;
    const got = [];
    for (let i = 0; i < Math.max(1, samples); i++) {
      const clientAt = Date.now();
      try {
        const r = await this.transport.probe(this.code, this.seat, clientAt);
        const receivedAt = Date.now();
        got.push({
          clientAt: typeof r.clientAt === 'number' ? r.clientAt : clientAt,
          storeAt: r.storeAt,
          receivedAt,
        });
      } catch {
        /* one failed probe is not fatal: keep the offset we have */
      }
    }
    // Only a probe that ANSWERED USABLY may move the offset: probeOffset([])
    // is 0, and assigning it on total failure — or on malformed 200s whose
    // storeAt is missing/non-finite — threw away a good measured offset and
    // tap windows shifted by the full clock skew.
    const usable = got.filter(
      (g) => Number.isFinite(g.clientAt) && Number.isFinite(g.storeAt) && Number.isFinite(g.receivedAt),
    );
    if (usable.length) this.clockOffset = probeOffset(usable);
    return this.clockOffset;
  }

  /** Local time expressed on the store clock, for ticking schedules against store-stamped origins. */
  storeNow(): number {
    return Date.now() + this.clockOffset;
  }

  /** Realtime: be told when there is news, and catch up. Returns an unsubscribe. */
  listen(onNews: () => void): () => void {
    // Every listen() is its own subscription: a second listen used to
    // unsubscribe the first (and its stale unsubscribe then killed the
    // second), so two surfaces sharing a client silently deafened each
    // other. Unsubscribing removes only itself.
    const unsub = this.transport.subscribe(this.code, this.seat, onNews);
    this.unsubscribes.add(unsub);
    return () => {
      if (!this.unsubscribes.delete(unsub)) return;
      unsub();
    };
  }

  async send(type: RoomEvent['type'], payload: unknown, now = Date.now()): Promise<SendResult> {
    // seq is a placeholder: the store assigns the real position. A client that has been away cannot know it.
    try {
      const out = await this.transport.send(this.code, this.senderId, { seq: -1, seat: this.seat, type, payload, at: now });
      /**
       * NEVER ADVANCE THE CURSOR ON SEND.
       *
       * The first version jumped to `out.head`, and that is wrong whenever the partner's event landed between our
       * last pull and our send: the cursor skipped past an event we had never seen, and it vanished from our log
       * for good — a silently lost move, the worst failure in an async game. Trying to detect it locally does not
       * work either: we believe we are caught up precisely because we have not heard from them yet. So the cursor
       * only moves in catchUp(), and our own event is recorded in `seen` so the UI shows it immediately.
       */
      const at = typeof out.at === 'number' ? out.at : now;
      // A concurrent catchUp may already have pulled this very event while the
      // send was in flight; pushing blindly duplicated the seq in `seen` and
      // projections saw the move twice. The pulled copy is authoritative
      // (store-stamped), so keep it and insert only when absent.
      // A coalesced noop appended nothing: recording it invented a phantom
      // event — on an empty log a reset at seq -1, shifting this phone's
      // reset seed offset away from the partner's. seq < 0 is never real.
      if (!out.noop && out.seq >= 0 && !this.seen.some((e) => e.seq === out.seq)) {
        this.seen.push({ seq: out.seq, seat: this.seat, type, payload, at });
        this.seen.sort((a, b) => a.seq - b.seq);
      }
      this.lastError = null;
      noteNetFailure(true, 'rooms');
      return { ok: true };
    } catch (e) {
      this.lastError = String((e as Error).message ?? e);
      noteFailure('net');
      noteNetFailure(false, 'rooms');
      return { ok: false, reason: this.lastError };
    }
  }

  /** The home-screen answer: is it on me, or on them? */
  status(): Watch {
    if (!this.last) return { yourTurn: false, waitingOn: null, unread: 0, total: 0 };
    return watch(
      {
        code: this.last.code,
        seats: this.last.seats,
        turn: this.last.turn,
        log: this.seen,
        version: this.last.version,
        revealedSeats: this.last.revealedSeats,
      } as Room,
      this.seat,
      this.cursor,
    );
  }

  /** How long the room has been quiet, from the newest event this client knows about. */
  quietFor(now = Date.now()): { since: number; tooQuiet: boolean } {
    const newest = this.seen.length ? this.seen[this.seen.length - 1] : null;
    if (!newest) return { since: 0, tooQuiet: false };
    return staleness({ log: [newest] } as Room, now);
  }

  /** Everything this phone has actually seen, including its own moves. A game's view is built from this. */
  get events(): RoomEvent[] {
    return this.seen.slice();
  }

  /** the newest position the store has acknowledged, as far as this client knows */
  get head(): number {
    return Math.max(this.cursor, this.last?.head ?? 0);
  }

  /** Both seats taken, per the last pull. False until the first pull answers — never guess presence. */
  get bothSeated(): boolean {
    return Boolean(this.last?.seats?.a && this.last?.seats?.b);
  }

  get position(): { cursor: Cursor; head: number } {
    return { cursor: this.cursor, head: this.last?.head ?? this.cursor };
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return s;
}
