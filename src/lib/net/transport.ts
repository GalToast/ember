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
  create(game?: string): Promise<string>;
  join(code: string, seat: Seat, senderId: SeatId): Promise<Room>;
  send(code: string, senderId: SeatId, event: RoomEvent): Promise<{ seq: number; head: number; at?: number }>;
  /** Everything after the cursor, already redacted for this seat. */
  pull(code: string, seat: Seat, cursor: Cursor): Promise<Pull>;
  /** Round-trip clock probe for realtime games: echoes `clientAt` and adds the store's clock. */
  probe?(code: string, seat: Seat, clientAt: number): Promise<{ clientAt: number; storeAt: number }>;
  /** Ask to be told when there is news. Returns an unsubscribe. Async simply never calls it. */
  subscribe(code: string, seat: Seat, onNews: () => void): () => void;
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
    for (const fn of listeners.get(code) ?? []) fn();
  };

  return {
    get: (code) => rooms.get(code),
    async create(game = 'unknown') {
      let code = '';
      do code = randomCode(); while (rooms.has(code));
      rooms.set(code, createRoom(code, game));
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
        return out.room;
      });
    },
    send(code, senderId, event) {
      // Capture the room INSIDE the queue slot, after any earlier mutation
      // committed — capturing before the await is the lost-move bug.
      return enqueue(code, async () => {
        const room = rooms.get(code);
        if (!room) throw new Error('no such room');
        // the store owns the position and the clock stamp: a phone out of the loop for two days must not have to
        // guess either. The event's `at` is ignored so loopback and the real store behave the same way.
        const at = Date.now();
        // Lazy: validation pulls every game projection; first paint must not.
        // Loopback is the pass-the-phone/dev store, so the chunk loads on send.
        const { validateGameEvent } = await import('./validate.ts');
        const valid = validateGameEvent(room, event.seat, event.type, event.payload, at);
        if (!valid.ok) throw new Error(valid.reason);
        // Store-stamped payload (e.g. Tower roll/seed) replaces the client's.
        const out = appendAt(room, event.seat, event.type, valid.payload ?? event.payload, at, senderId);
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
      return {
        code: view.code,
        game: view.game,
        seats: view.seats,
        turn: view.turn,
        version: view.version,
        head: view.log.length,
        revealedSeats: view.revealedSeats,
        events: since(view, cursor),
      };
    },
    subscribe(code, _seat, onNews) {
      if (!listeners.has(code)) listeners.set(code, new Set());
      listeners.get(code)!.add(onNews);
      return () => listeners.get(code)?.delete(onNews);
    },
  };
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
  eventSource?: (url: string) => { close(): void; onmessage: ((e: MessageEvent) => void) | null; addEventListener(t: string, fn: () => void): void };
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

export function httpTransport(opts: HttpTransportOptions): Transport {
  const url = (path: string, extra = '') => storeUrl(opts.baseUrl, path, extra);
  const rawFetch = opts.fetch ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 15_000;
  /**
   * Every store request is time-bounded. Without this a hung pull never
   * settles, session's resyncInflight joins the dead run forever, and the
   * badge/home resync stays frozen until reload. AbortController asks the
   * fetch to stop; the race guarantees rejection even if it ignores the signal.
   */
  const doFetch = (input: string, init: RequestInit = {}): Promise<Response> => {
    const ctl = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        ctl.abort();
        reject(new Error('room store timed out'));
      }, timeoutMs);
    });
    return Promise.race([rawFetch(input, { ...init, signal: ctl.signal }), timedOut]).finally(() =>
      clearTimeout(timer),
    ) as Promise<Response>;
  };

  // Seat tokens: issued by the store at join, kept here in memory and mirrored
  // to the caller's store via onToken. Poll/send carry it as a header; the SSE
  // stream cannot set headers (EventSource), so subscribe falls back to the
  // query param — the one place a token rides in a URL.
  const tokens = new Map<string, string>();
  const tokenKey = (code: string, seat: Seat) => `${code}:${seat}`;
  const tokenForSeat = (code: string, seat: Seat) => tokens.get(tokenKey(code, seat)) ?? opts.tokenFor?.(code, seat);
  const authHeaders = (code: string, seat: Seat): Record<string, string> => {
    const t = tokenForSeat(code, seat);
    return t ? { 'x-room-token': t } : {};
  };

  // A 401 means the presented token is dead (rotated/reset): evict it from
  // the jar so it is not presented forever. The caller (session) evicts the
  // persisted copy and surfaces the seat-lost state.
  const evictIf401 = (status: number, code?: string, seat?: Seat) => {
    if (status === 401 && code && seat) tokens.delete(tokenKey(code, seat));
  };

  const post = async (path: string, body: unknown, code?: string, seat?: Seat) => {
    const r = await doFetch(url(path), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(code && seat ? authHeaders(code, seat) : {}) },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => {
      noteFailure('net');
      return {};
    });
    if (!r.ok) {
      evictIf401(r.status, code, seat);
      throw new HttpError(data.error ?? `HTTP ${r.status}`, r.status);
    }
    return data;
  };

  return {
    async create(game = 'unknown') {
      const data = await post('/room', { game });
      return data.code as string;
    },
    async join(code, seat, senderId) {
      const held = tokenForSeat(code, seat);
      const data = await post(`/room/${code}/join`, { seat, senderId, ...(held ? { token: held } : {}) }, code, seat);
      if (typeof data.token === 'string') {
        tokens.set(tokenKey(code, seat), data.token);
        opts.onToken?.(code, seat, data.token);
      }
      return data.room as Room;
    },
    async send(code, senderId, event) {
      const data = await post(`/room/${code}/events`, { senderId, event }, code, event.seat);
      return {
        seq: data.seq as number,
        head: data.head as number,
        at: typeof data.at === 'number' ? (data.at as number) : undefined,
      };
    },
    async probe(code, seat, clientAt) {
      const r = await doFetch(url(`/room/${code}/time`, `seat=${seat}&clientAt=${encodeURIComponent(String(clientAt))}`), {
        headers: authHeaders(code, seat),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        evictIf401(r.status, code, seat);
        throw new HttpError(data.error ?? `HTTP ${r.status}`, r.status);
      }
      return {
        clientAt: typeof data.clientAt === 'number' ? (data.clientAt as number) : clientAt,
        storeAt: data.storeAt as number,
      };
    },
    async pull(code, seat, cursor) {
      const r = await doFetch(url(`/room/${code}`, `seat=${seat}&since=${cursor}`), { headers: authHeaders(code, seat) });
      const data = await r.json();
      if (!r.ok) {
        evictIf401(r.status, code, seat);
        throw new HttpError(data.error ?? `HTTP ${r.status}`, r.status);
      }
      return data as Pull;
    },
    subscribe(code, seat, onNews) {
      if (!opts.eventSource) return () => {};
      let es: ReturnType<NonNullable<HttpTransportOptions['eventSource']>> | null = null;
      try {
        const tok = tokenForSeat(code, seat);
        es = opts.eventSource(url(`/room/${code}/stream`, `seat=${seat}${tok ? `&token=${encodeURIComponent(tok)}` : ''}`));
        es.addEventListener('change', onNews);
        es.addEventListener('ready', onNews);
      } catch {
        noteFailure('net'); // SSE subscribe failed: realtime is off, polling still works
        /* EventSource unavailable — best-effort probe, benign */
        return () => {};
      }
      return () => {
        try {
          es?.close();
        } catch {
          /* already gone — benign cleanup */
        }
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
  private unsubscribe: (() => void) | null = null;

  constructor(transport: Transport, code: string, seat: Seat, senderId: SeatId, cursor: Cursor = 0) {
    this.transport = transport;
    this.code = code;
    this.seat = seat;
    this.senderId = senderId;
    this.cursor = cursor;
  }

  /** Pull anything new and advance the cursor. Idempotent: a pull with no news changes nothing. */
  async catchUp(): Promise<RoomEvent[]> {
    let pull: Pull;
    let freshFrom = this.cursor;
    try {
      pull = await this.transport.pull(this.code, this.seat, this.hydrated ? this.cursor : 0);
      this.lastError = null;
      noteNetFailure(true);
    } catch (e) {
      this.lastError = String((e as Error).message ?? e);
      noteFailure('net');
      noteNetFailure(false);
      return [];
    }
    this.last = pull;
    const hydrating = !this.hydrated;
    this.hydrated = true;
    // The room shrank under our stored cursor (recreated/reset store): history we hold is from a
    // log that no longer exists. Drop it and take the pulled log as truth, cursor included.
    if (hydrating && pull.head < freshFrom) {
      this.seen = [];
      this.cursor = pull.head;
      freshFrom = 0;
    }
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
    // Only a probe that ANSWERED may move the offset: probeOffset([]) is 0,
    // and assigning it on total failure threw away a good measured offset —
    // tap windows shifted by the full clock skew (the comment above promised
    // the opposite).
    if (got.length) this.clockOffset = probeOffset(got);
    return this.clockOffset;
  }

  /** Local time expressed on the store clock, for ticking schedules against store-stamped origins. */
  storeNow(): number {
    return Date.now() + this.clockOffset;
  }

  /** Realtime: be told when there is news, and catch up. Returns an unsubscribe. */
  listen(onNews: () => void): () => void {
    this.unsubscribe?.();
    this.unsubscribe = this.transport.subscribe(this.code, this.seat, onNews);
    return () => {
      this.unsubscribe?.();
      this.unsubscribe = null;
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
      if (!this.seen.some((e) => e.seq === out.seq)) {
        this.seen.push({ seq: out.seq, seat: this.seat, type, payload, at });
        this.seen.sort((a, b) => a.seq - b.seq);
      }
      this.lastError = null;
      noteNetFailure(true);
      return { ok: true };
    } catch (e) {
      this.lastError = String((e as Error).message ?? e);
      noteFailure('net');
      noteNetFailure(false);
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
