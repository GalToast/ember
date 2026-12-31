/**
 * What a phone remembers about itself.
 *
 * Three things, and no more:
 *   1. WHO it is (a stable device id + a display name) — so a seat is still yours after a restart
 *   2. WHICH rooms it is in, and how far it has read each one — the cursor is the entire async feature
 *   3. Nothing else. No card history here, no preferences, no analytics.
 *
 * The store is injected rather than imported: the shell passes Capacitor Preferences on a phone and localStorage
 * on the web, and the tests pass a plain Map. That keeps this file pure and provable, which matters because a bug
 * here loses a couple's game rather than breaking a screen.
 */

export interface StoredRoom {
  code: string;
  seat: 'a' | 'b';
  /** how many events this device has already seen */
  cursor: number;
  /** whose move it is, as of the last sync — for the home screen, not for authority */
  turn: 'a' | 'b' | null;
  /** game id, so the home screen can name it without opening the room */
  game: string;
  /** ms since epoch of the last event this device saw */
  lastAt: number;
  /** ms since epoch: when this room was joined */
  joinedAt: number;
  /** the partner's display name, once known */
  partner?: string;
  /** server-issued seat token for this room (http transport only; loopback ignores it). This IS a credential — it lives only in this device's store, never in room state or views. */
  token?: string;
  /** ms since epoch of the partner's most recent event, as of last sync */
  partnerLastAt?: number;
}

export interface Identity {
  id: string;
  name: string;
  /** rooms this device is in, newest first */
  rooms: StoredRoom[];
}

/** The minimum a shell has to implement. Capacitor Preferences and localStorage both fit this shape. */
export interface KeyValueStore {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
  remove?(key: string): Promise<void> | void;
}

export const STORAGE_KEY = 'ember.identity.v1';

const NAMES = [
  'Otter',
  'Magpie',
  'Fern',
  'Ember',
  'Kestrel',
  'Sable',
  'Wren',
  'Juniper',
  'Moth',
  'Thistle',
  'Heron',
  'Bramble',
];

/** A readable default name, because asking someone to invent one at the door is friction. */
export function suggestName(seed: number = Math.random()): string {
  const i = Math.floor(Math.abs(seed) * NAMES.length) % NAMES.length;
  return NAMES[i] ?? NAMES[0] ?? 'Robin';
}

export function newIdentity(name?: string, random = Math.random): Identity {
  return { id: deviceId(random), name: name?.trim() || suggestName(random()), rooms: [] };
}

/** A device id that is unique enough for two phones and carries no personal information. */
export function deviceId(random = Math.random): string {
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 16; i++) s += hex[Math.floor(random() * 16)];
  return s;
}

/**
 * Bounds for a parsed identity (overflow audit): an imported identity used
 * to keep a 100k-char id (sent as senderId on every room call) and 5,000
 * room records (home list + resync pulls each). Ember mints 16-hex ids;
 * 64 leaves room for a future format. The room bound is parse-side only
 * and far above any real couple's list — upsertRoom still never silently
 * drops a credential in normal use; only a crafted/corrupt blob carrying
 * more than MAX_STORED_ROOMS records is trimmed, newest first.
 */
export const MAX_ID_CHARS = 64;
export const MAX_STORED_ROOMS = 500;

/** Parse defensively: a corrupt or half-written value must never stop the app booting. */
export function parseIdentity(raw: string | null): Identity {
  if (!raw) return newIdentity();
  try {
    const parsed = JSON.parse(raw) as Partial<Identity>;
    if (!parsed || typeof parsed !== 'object') return newIdentity();
    const id = typeof parsed.id === 'string' && parsed.id.length >= 8 && parsed.id.length <= MAX_ID_CHARS ? parsed.id : deviceId();
    const name = typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim().slice(0, 40) : suggestName();
    // Dedupe by code (first wins = newest first): a duplicated record would
    // shadow the real credential and resync would pull the room twice.
    const seenCodes = new Set<string>();
    const rooms = (Array.isArray(parsed.rooms) ? parsed.rooms.filter(isStoredRoom).map(sanitizeRoom) : [])
      .filter((r) => (seenCodes.has(r.code) ? false : (seenCodes.add(r.code), true)))
      .slice(0, MAX_STORED_ROOMS);
    return { id, name, rooms };
  } catch {
    return newIdentity(); // defensive parse: corrupt or half-written identity never stops app booting
    // benign: corrupt/half-written stored identity — fresh identity, no state change
    return newIdentity();
  }
}

function isStoredRoom(r: unknown): r is StoredRoom {
  if (!r || typeof r !== 'object') return false;
  const o = r as Partial<StoredRoom>;
  return typeof o.code === 'string' && o.code.trim().length > 0 && (o.seat === 'a' || o.seat === 'b');
}

function sanitizeRoom(r: StoredRoom): StoredRoom {
  return {
    code: String(r.code).slice(0, 12).toUpperCase(),
    seat: r.seat,
    cursor: Number.isFinite(r.cursor) ? Math.max(0, Math.floor(r.cursor)) : 0,
    turn: r.turn === 'a' || r.turn === 'b' ? r.turn : null,
    game: typeof r.game === 'string' ? r.game.slice(0, 40) : 'unknown',
    lastAt: Number.isFinite(r.lastAt) ? Math.max(0, Math.floor(r.lastAt)) : 0,
    joinedAt: Number.isFinite(r.joinedAt) ? Math.max(0, Math.floor(r.joinedAt)) : 0,
    partner: typeof r.partner === 'string' ? r.partner.slice(0, 40) : undefined,
    token: typeof r.token === 'string' && r.token ? r.token.slice(0, 80) : undefined,
    partnerLastAt: Number.isFinite(r.partnerLastAt) ? Math.max(0, Math.floor(r.partnerLastAt ?? 0)) : undefined,
  };
}

export function serializeIdentity(identity: Identity): string {
  return JSON.stringify({ id: identity.id, name: identity.name, rooms: identity.rooms });
}

export async function loadIdentity(store: KeyValueStore): Promise<Identity> {
  const raw = await store.get(STORAGE_KEY);
  return parseIdentity(typeof raw === 'string' ? raw : null);
}

export async function saveIdentity(store: KeyValueStore, identity: Identity): Promise<void> {
  await store.set(STORAGE_KEY, serializeIdentity(identity));
}

/* ---------------------------------------------------------------------------------------------------------- */

/**
 * Add or update a room. Newest first, and a room that is already known keeps its cursor unless the caller has
 * moved further — so a stale screen cannot silently rewind a game and re-deliver old events.
 */
export function upsertRoom(identity: Identity, room: StoredRoom): Identity {
  const next = sanitizeRoom(room);
  const existing = identity.rooms.find((r) => r.code === next.code);
  if (!existing) {
    // NO silent cap: this list holds seat TOKENS. Dropping the oldest room
    // at 21 silently discarded its credential while the seat stayed held
    // server-side — the couple was locked out with no warning and no way
    // back short of a re-seat. A room record is ~200 bytes; keeping every
    // room the user actually joined is the honest behaviour. Leaving a
    // room is forgetRoom, an explicit act.
    return { ...identity, rooms: [next, ...identity.rooms] };
  }
  const merged: StoredRoom = {
    ...existing,
    ...next,
    cursor: Math.max(existing.cursor, next.cursor),
    joinedAt: existing.joinedAt || next.joinedAt,
    partner: next.partner ?? existing.partner,
    // A patch that does not carry a token must not erase the stored credential —
    // UNLESS the seat changed: the old seat's token presented for the new
    // seat is a dead credential that 401s and evicts itself as seat-lost.
    token: next.token ?? (next.seat === existing.seat ? existing.token : undefined),
    // partnerLastAt only moves forward (new syncs only increase it)
    partnerLastAt: Math.max(existing.partnerLastAt ?? 0, next.partnerLastAt ?? 0) || undefined,
  };
  const rooms = identity.rooms.map((r) => (r.code === next.code ? merged : r));
  // keep the most recently touched first
  rooms.sort((a, b) => (b.lastAt ?? b.joinedAt) - (a.lastAt ?? a.joinedAt));
  return { ...identity, rooms };
}

export function forgetRoom(identity: Identity, code: string): Identity {
  return { ...identity, rooms: identity.rooms.filter((r) => r.code !== code) };
}

export function roomFor(identity: Identity, code: string): StoredRoom | undefined {
  return identity.rooms.find((r) => r.code === code);
}

/**
 * The home screen's ordering and language.
 *
 * `yourTurn` is deliberately nullable: a room with no turn (a game where either of you may move) is neither
 * "yours" nor "theirs", and pretending otherwise would make the list lie.
 */
export interface RoomSummary {
  code: string;
  game: string;
  seat: 'a' | 'b';
  yourTurn: boolean | null;
  partner?: string;
  cursor: number;
  lastAt: number;
  /** how long since the last move, in the units the UI will print */
  quietFor: number;
  /** true once the partner has been quiet long enough that a nudge is kind rather than nagging */
  waitingOnThem: boolean;
  /** ms since epoch of the partner's most recent event, as of last sync */
  partnerLastAt?: number;
  /** presence derived from partnerLastAt: 'here' if partner active within threshold, else 'away' */
  presence: 'here' | 'away';
}

export const QUIET_MS = 1000 * 60 * 60 * 48;
/** Presence threshold: partner is 'here' if their last event was within this window. */
export const PRESENCE_THRESHOLD_MS = 45_000;

export function summarise(identity: Identity, now = Date.now()): RoomSummary[] {
  return identity.rooms
    .map((r) => {
      const yourTurn = r.turn === null ? null : r.turn === r.seat;
      const quietFor = r.lastAt ? Math.max(0, now - r.lastAt) : 0;
      const partnerLastAt = r.partnerLastAt ?? 0;
      const presence: 'here' | 'away' = partnerLastAt > 0 && now - partnerLastAt < PRESENCE_THRESHOLD_MS ? 'here' : 'away';
      return {
        code: r.code,
        game: r.game,
        seat: r.seat,
        yourTurn,
        partner: r.partner,
        cursor: r.cursor,
        lastAt: r.lastAt ?? 0,
        quietFor,
        waitingOnThem: yourTurn === false && quietFor > QUIET_MS,
        partnerLastAt,
        presence,
      };
    })
    .sort((a, b) => {
      // your move first, then rooms that are moving, then quiet ones
      const rank = (s: RoomSummary) => (s.yourTurn === true ? 0 : s.yourTurn === null ? 1 : s.waitingOnThem ? 3 : 2);
      const d = rank(a) - rank(b);
      return d !== 0 ? d : (b.lastAt ?? 0) - (a.lastAt ?? 0);
    });
}

/** "your move" / "waiting on Sam" / "waiting on them since Tuesday" — one place, so the copy cannot drift. */
export function roomLine(s: RoomSummary, now = Date.now()): string {
  const who = s.partner ?? 'them';
  if (s.yourTurn === true) return 'your move';
  if (s.yourTurn === null) return s.quietFor > QUIET_MS ? `quiet for ${days(s.quietFor)} days` : 'either of you';
  if (!s.waitingOnThem) return `waiting on ${who}`;
  return `waiting on ${who} for ${days(s.quietFor)} days`;
}

function days(ms: number): number {
  return Math.max(1, Math.floor(ms / (1000 * 60 * 60 * 24)));
}
