/**
 * A room, for two people who each have the app.
 *
 * The whole design rests on one decision: **redaction happens at the wire, not in the UI.** A phone must never be
 * sent the thing it is not allowed to know, because any "hide it in the view" scheme is one devtools panel away
 * from being a lie. So the room owns a total-ordered log of events, and `viewFor(room, seat)` returns a COPY with
 * other seats' secrets replaced by a tombstone. The transport sends views, never the log.
 *
 * That single property is what makes the games work at all: Signal's psychic can set a private target, Trade's
 * two rankings can be private until the reveal, Cascade's stakes can be visible to one seat and not the other —
 * and the asymmetry is real rather than cosmetic, because the bytes are not on the other phone.
 *
 * Pure: no socket, no timer, no storage. The transport is somebody else's problem, deliberately.
 */

export type Seat = 'a' | 'b';
export type SeatId = string;

/** Every move is one of these. `secret` payloads are visible to their author and to nobody else until revealed. */
export type EventType =
  | 'seat-join'
  | 'move' // a public move: both seats see it
  | 'secret' // a private move: only its author sees the payload
  | 'reveal' // publish a previously private payload (the payoff moment)
  | 'state' // an authoritative snapshot: both seats see it
  | 'reset'; // start a fresh round on the SAME room: the room forgets this round, the log keeps the marker

/**
 * Events a game's send builders may produce. `reset` is deliberately excluded: it is the room's own control
 * event and is sent through the transport directly (the room surface owns it), never through a game builder.
 */
export type GameEventType = Exclude<EventType, 'reset'>;

export interface RoomEvent {
  /** position in the total order; must equal `room.log.length` when appended */
  seq: number;
  /** who sent it — the room rejects an event claiming a seat that connection does not hold */
  seat: Seat;
  type: EventType;
  /** opaque to the room: the game reducer owns this shape */
  payload: unknown;
  /** ms since the epoch, stamped by the store on append; games read it as the shared clock */
  at: number;
}

export interface Room {
  code: string;
  /**
   * Which game this room is for.
   *
   * It lives in the ROOM, not in each phone's local identity: a joiner otherwise has no way to know what they are
   * joining, and the surface would have to guess (or open the wrong game). The first version hardcoded 'signal' on
   * the joining side, which is a lie as soon as a second game exists.
   */
  game: string;
  seats: Partial<Record<Seat, SeatId>>;
  /** whose turn it is, when the game is turn-based; null means either seat may move */
  turn: Seat | null;
  log: RoomEvent[];
  /** bump on every accepted event, so a client can tell a stale view from a fresh one */
  version: number;
  /** seats whose secrets are no longer secret */
  revealedSeats: Seat[];
  /** sha256 hashes of per-seat auth tokens (server-issued at join). Hashes only:
   *  the plaintext token never enters room state transitions or any view. */
  seatTokenHashes?: Partial<Record<Seat, string>>;
}

export const REDACTED = '[hidden]' as const;

export type Outcome = { ok: true; room: Room } | { ok: false; reason: string };

/** A four-letter code, no ambiguous characters: someone will read this aloud across a room. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function roomCode(seed = Math.random()): string {
  let s = '';
  let x = Math.floor(Math.abs(seed) * 1e9) || 1;
  for (let i = 0; i < 4; i++) {
    s += ALPHABET[x % ALPHABET.length];
    x = Math.floor(x / ALPHABET.length) + 7919;
  }
  return s;
}

/** Deterministic content seed for a room: both phones (and the store validator)
 * derive the same deal from the code alone, salted per game so one code reused
 * across games does not deal the same opening. Reset-run offsets are added by
 * each game's projection (count of reset events), so "again" re-deals. */
export function roomSeed(code: string, salt = ''): number {
  let h = 0x811c9dc5;
  for (const ch of salt ? `${salt}:${String(code).toUpperCase()}` : String(code).toUpperCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Games with a store-side validator. Anything else is not a room game the store will create or accept moves for
 *  ('unknown' is the legacy generic room: constrained envelope rules only, see validate.ts). */
export const KNOWN_ROOM_GAMES = ['signal', 'hot-cold', 'trade', 'blind-draw', 'cascade', 'pulse', 'tower-async'] as const;

export function createRoom(code = roomCode(), game = 'unknown'): Room {
  return { code, game, seats: {}, turn: null, log: [], version: 0, revealedSeats: [], seatTokenHashes: {} };
}

/** A seat is taken once; the same connection may reclaim its own seat (reconnect). */
export function join(room: Room, seat: Seat, id: SeatId): Outcome {
  // An empty sender id is no identity: loopback used to seat '' (the HTTP
  // store rejects it), after which appendAt's falsy-sender check bricked
  // the seat and both seats could claim the same empty id.
  if (typeof id !== 'string' || id.length < 1 || id.length > 64) return { ok: false, reason: 'senderId required (max 64 chars)' };
  const held = room.seats[seat];
  if (held && held !== id) return { ok: false, reason: `seat ${seat} is taken` };
  if (held === id) return { ok: true, room };
  const other: Seat = seat === 'a' ? 'b' : 'a';
  if (room.seats[other] === id) return { ok: false, reason: `connection already holds seat ${other}` };
  return { ok: true, room: { ...room, seats: { ...room.seats, [seat]: id }, version: room.version + 1 } };
}

export function bothSeated(room: Room): boolean {
  return Boolean(room.seats.a && room.seats.b);
}

/**
 * Append an event. This is the whole authorisation surface, so it is strict on purpose:
 *  - the sender must hold the seat it claims
 *  - the event must sit at the end of the total order (no gaps, no rewinds)
 *  - on a turn-based game, only the seat whose turn it is may move
 *  - a `reveal` must name the sender's own seat, and that seat must have emitted a secret in the current round
 *
 * `tombstonedReveal` is private and used by `adopt()` only: a wire view received for the partner carries a
 * pre-reset reveal as `REDACTED`, which has no `payload.seat`. A tombstone still has to pass the envelope
 * rules (sender holds `event.seat`, total order, turn) and that seat's own current-round secret must exist.
 * It is recorded as a non-revealing envelope event and NEVER adds to `revealedSeats`: only a live reveal
 * payload that names its own seat may authorize publication, so a forged or replayed tombstone cannot
 * expose a current-round secret. Live `append()` calls stay strict.
 */
function appendEvent(room: Room, event: RoomEvent, senderId: SeatId, tombstonedReveal: boolean): Outcome {
  if (room.seats[event.seat] !== senderId) return { ok: false, reason: `connection does not hold seat ${event.seat}` };
  if (event.seq !== room.log.length) return { ok: false, reason: `out of order: expected seq ${room.log.length}, got ${event.seq}` };
  // A reset is a room-level operation, not a game move: it is allowed on any turn, by either held seat.
  if (room.turn !== null && event.type !== 'seat-join' && event.type !== 'state' && event.type !== 'reset' && event.seat !== room.turn) {
    return { ok: false, reason: `not seat ${event.seat}'s turn` };
  }
  if (event.type === 'reveal') {
    const p = event.payload as { seat?: Seat } | null;
    const tombstone = event.payload === REDACTED;
    if (tombstone && !tombstonedReveal) return { ok: false, reason: 'reveal must name a seat' };
    const target = tombstone ? event.seat : p?.seat;
    if (target !== 'a' && target !== 'b') return { ok: false, reason: 'reveal must name a seat' };
    if (target !== event.seat) return { ok: false, reason: `seat ${event.seat} cannot reveal seat ${target}` };
    if (!liveEvents(room.log).some((e) => e.type === 'secret' && e.seat === target)) {
      return { ok: false, reason: `seat ${target} has no secret to reveal` };
    }
  }
  // A reset is the fresh round: nothing is revealed yet, and either seat may move.
  // The marker stays in the log (append-only), so a client with a stale cursor still learns about it;
  // the projections drop everything before it.
  if (event.type === 'reset') {
    return {
      ok: true,
      room: {
        ...room,
        log: [...room.log, event],
        version: room.version + 1,
        revealedSeats: [],
        turn: null,
      },
    };
  }
  // A tombstoned reveal (adopt only) is authorization-neutral: it enters the log so views converge on log
  // shape, but it never marks a seat revealed. Only a live reveal payload that names its own seat may
  // authorize publication; otherwise a forged or replayed REDACTED reveal could expose a current-round secret.
  const revealSeat =
    event.type === 'reveal' && event.payload !== REDACTED ? (event.payload as { seat: Seat }).seat : null;
  const revealedSeats =
    revealSeat && !room.revealedSeats.includes(revealSeat) ? [...room.revealedSeats, revealSeat] : room.revealedSeats;
  const turn = event.type === 'state' ? room.turn : nextTurn(room, event);
  return { ok: true, room: { ...room, log: [...room.log, event], version: room.version + 1, revealedSeats, turn } };
}

export function append(room: Room, event: RoomEvent, senderId: SeatId): Outcome {
  return appendEvent(room, event, senderId, false);
}

/**
 * Append a move WITHOUT the client knowing the head.
 *
 * A phone that has been in a pocket for two days cannot know the true `seq`, so making senders supply it means
 * every async move risks being refused as "out of order" — a failure mode I hit immediately in the client tests.
 * The store assigns the position; `append` stays strict for events arriving from the peer, where ordering IS the
 * thing being checked.
 */
export function appendAt(room: Room, seat: Seat, type: EventType, payload: unknown, at = 0, senderId?: SeatId): Outcome {
  const sender = senderId ?? room.seats[seat];
  if (!sender) return { ok: false, reason: `seat ${seat} is not taken` };
  return append(room, { seq: room.log.length, seat, type, payload, at }, sender);
}

/**
 * Turn passing is a game rule, so the room does not invent one: it alternates by default, and a game that needs
 * something else sends a `state` event that sets `turn` explicitly.
 */
function nextTurn(room: Room, event: RoomEvent): Seat | null {
  if (room.turn === null) return null;
  if (event.type === 'secret' || event.type === 'move') return room.turn === 'a' ? 'b' : 'a';
  return room.turn;
}

/**
 * What a seat's phone is allowed to receive.
 *
 * Other seats' `secret` events keep their envelope (so the UI can show "they have chosen") but lose the payload
 * unless a later reveal from that seat opened that secret's game round. A reset is the round boundary: pre-reset secrets
 * stay tombstones even after a later reveal.
 *
 * A `reveal` event also carries the secret itself (Signal's target, Hot & Cold's point, Blind Draw's stroke), so
 * another seat's reveal payload is withheld before the current round's boundary too: after a reset the old payoff
 * must not leak back onto the partner's wire (view or `since` catch-up). The author keeps its own payloads.
 * This is the function the transport calls — nothing else should ever hand a log to a client.
 */
export function viewFor(room: Room, seat: Seat): Room {
  let roundBoundary = -1;
  for (let i = 0; i < room.log.length; i++) {
    if (room.log[i].type === 'reset') roundBoundary = i;
  }
  // A reveal publishes only the secrets it actually opened: ones from the same seat, in the current
  // reset-round, that already existed when the reveal landed — and, when the reveal names a game round,
  // only that round's secrets. `revealedSeats` alone is per-seat and survives into later game rounds
  // (Signal/Hot & Cold/Blind Draw never send `reset`), so trusting it here handed the partner every
  // FUTURE secret from a seat that had revealed once. The reveal event is the scope, not the seat.
  const roundOf = (e: RoomEvent): number | null => {
    const p = e.payload as { round?: unknown } | null;
    return p && typeof p === 'object' && typeof p.round === 'number' ? p.round : null;
  };
  const secretRevealed = (e: RoomEvent, i: number): boolean =>
    room.log.some(
      (r, j) =>
        r.type === 'reveal' &&
        r.seat === e.seat &&
        r.payload !== REDACTED &&
        j > i &&
        j > roundBoundary &&
        // A reveal with no round opens only no-round (generic) secrets: it
        // used to wildcard-match and publish EVERY round secret that seat
        // had logged. Round secrets need a reveal naming their round.
        roundOf(r) === roundOf(e),
    );
  const log = room.log.map((e, i) => {
    if (e.type === 'secret') {
      if (e.seat === seat) return e;
      if (i > roundBoundary && secretRevealed(e, i)) return e; // opened by a later reveal of this round
      return { ...e, payload: REDACTED };
    }
    if (e.type === 'reveal') {
      if (e.seat === seat) return e; // the author's own payload (and its secret) is theirs to see
      if (i > roundBoundary && room.revealedSeats.includes(e.seat)) return e; // current-round reveal: the payoff
      return { ...e, payload: REDACTED }; // a pre-reset reveal carries a secret the reset made unrevealable
    }
    return e;
  });
  return { ...room, log };
}

/**
 * Merge events received from the peer. Idempotent: an already-known seq is dropped, not duplicated.
 *
 * This is the wire-merge path: it accepts what a seat legitimately receives from a redacted view —
 * tombstoned `secret` payloads and `REDACTED` pre-reset `reveal` payloads — under the same authorisation
 * rules as `append()` (holder of the seat, total order, turn, and a current-round secret from that seat).
 * The tombstone stays a tombstone in the merged log and is authorization-neutral: it never adds to
 * `revealedSeats`, so only a live reveal payload can publish a secret. `append()` itself still refuses a
 * live tombstone.
 */
export function adopt(room: Room, incoming: RoomEvent[], senderId: SeatId): Outcome {
  let next = room;
  for (const e of incoming) {
    if (e.seq < next.log.length) continue; // already have it
    const out = appendEvent(next, e, senderId, true);
    if (!out.ok) return out;
    next = out.room;
  }
  return { ok: true, room: next };
}

/**
 * A fingerprint of the log's shape — not its contents. Two seats compare this to detect a fork cheaply: same
 * length and same per-event (seq, seat, type) means they are playing the same game, whatever their secrets are.
 */
export function digest(room: Room): string {
  let h = 0x811c9dc5;
  for (const e of room.log) {
    const s = `${e.seq}:${e.seat}:${e.type};`;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The event a game sends to start a turn-based round. Convenience so games do not hand-build envelopes. */
export function event(room: Room, seat: Seat, type: EventType, payload: unknown, at = 0): RoomEvent {
  return { seq: room.log.length, seat, type, payload, at };
}

/**
 * Events that belong to the CURRENT round — everything from the last reset onward.
 *
 * Resets are the one way the log is allowed to lie about "the game is fresh": the marker stays in the log (so
 * the wire stays append-only and a stale client still learns about it), but a game must never see pre-reset
 * events — not a stale ranking, not a stale pick, not a stale round index. Every projection filters through
 * this helper instead of trusting the log's history.
 *
 * No reset event means the whole log is live (the common case).
 */
export function liveEvents(events: RoomEvent[]): RoomEvent[] {
  let lastReset = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i].type === 'reset') lastReset = i;
  }
  if (lastReset === -1) return events;
  return events.slice(lastReset);
}

/* ---------------------------------------------------------------------------------------------------------
 * TWO CLOCKS, ONE LOG.
 *
 * Realtime and async are the same protocol with a different cursor speed. In realtime the cursor advances while
 * you watch (a socket pushes each new seq); in async it advances when you next open the app (an HTTP GET with
 * ?since=N). No game needs to know which one is running — that is why this stays transport-free.
 * ------------------------------------------------------------------------------------------------------- */

/** How many events a client has seen. Persisted per device, per room; that is the whole of "async". */
export type Cursor = number;

export const START: Cursor = 0;

/** Everything after a cursor. This is what an async client asks for when it comes back a day later. */
export function since(room: Room, cursor: Cursor): RoomEvent[] {
  // Cursor is an integer position: a fractional cursor (0.5) silently
  // skipped seq 0 on loopback (the HTTP store 400s it). Floor, never skip.
  const from = Number.isFinite(cursor) ? Math.max(0, Math.floor(cursor)) : 0;
  return room.log.filter((e) => e.seq >= from);
}

/** The cursor a fully caught-up client holds. */
export function head(room: Room): Cursor {
  return room.log.length;
}

export interface Watch {
  /** true when this seat owes the next move */
  yourTurn: boolean;
  /** the seat you are waiting on, when it is not your turn */
  waitingOn: Seat | null;
  /** events this seat has not seen yet, redacted for it */
  unread: number;
  /** events in the room's order, including your own */
  total: number;
}

/**
 * The home-screen question for an async room: "is it on me, or on them?" Redaction is applied first, so the
 * unread count never leaks a secret's payload — only that something happened.
 */
export function watch(room: Room, seat: Seat, cursor: Cursor): Watch {
  const view = viewFor(room, seat);
  const pending = view.log.filter((e) => e.seq >= cursor);
  const other: Seat = seat === 'a' ? 'b' : 'a';
  if (room.turn === null) {
    return { yourTurn: false, waitingOn: bothSeated(room) ? null : other, unread: pending.length, total: view.log.length };
  }
  return {
    yourTurn: room.turn === seat,
    waitingOn: room.turn === seat ? null : room.turn,
    unread: pending.length,
    total: view.log.length,
  };
}

/**
 * Async needs a nudge, not a timeout: nobody loses a game because they went to work. `staleness` is how long the
 * room has sat on the other seat, so the UI can say "waiting on them since Tuesday" without inventing a rule.
 */
export function staleness(room: Room, now: number): { since: number; tooQuiet: boolean } {
  const last = room.log.length ? room.log[room.log.length - 1] : null;
  const since = last ? Math.max(0, now - last.at) : 0;
  return { since, tooQuiet: since > 1000 * 60 * 60 * 48 }; // two days of silence is worth mentioning
}

/**
 * What a game must declare to be playable in each mode. Realtime means "decisions depend on reacting to the other
 * person within a second"; async means "each turn is a decision you can make alone and come back to".
 */
export interface ModeSupport {
  realtime: boolean;
  async: boolean;
  /** async turns in a typical full game — what the home screen counts down */
  turns?: number;
  /** realtime: does a player ever need the other's *live* reaction (not just their last move)? */
  needsPresence?: boolean;
}

/**
 * A seat's device identity. Persisted by the shell (Capacitor Preferences / localStorage), never by the room.
 * Two seats may share one device (pass-the-phone) — that is the loopback transport, not a special case here.
 */
export interface DeviceIdentity {
  id: SeatId;
  name: string;
}

export function sameDevice(a: Room, b: Room): boolean {
  return a.code === b.code && digest(a) === digest(b) && a.version === b.version;
}
