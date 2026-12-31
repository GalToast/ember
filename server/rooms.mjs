#!/usr/bin/env node
/**
 * The room store: one small server, both clocks.
 *
 * Async and realtime read and write the SAME log; the difference is only how a client learns there is something
 * new (poll on focus vs an SSE push). That is why this is ~200 lines instead of two systems.
 *
 * The one rule this server must never break: it sends `viewFor(room, seat)`, never `room.log`. Redaction lives
 * here, on the wire, so a phone cannot read its partner's secret even with devtools open.
 *
 * Zero dependencies (node:http only). Persistence is one JSON file per room, written atomically on change, so a
 * couple can pick a game back up after either of them restarts anything.
 */
import { createServer } from 'node:http';
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

// The protocol is shared with the app — imported from the SAME file, so there is no second implementation to
// drift. Node 24 strips TypeScript types natively, so this needs no build step and no loader flag.
import {
  createRoom,
  KNOWN_ROOM_GAMES,
  join as joinSeat,
  append,
  appendAt,
  viewFor,
  since,
  bothSeated,
} from '../src/lib/net/room.ts';
import { validateGameEvent } from '../src/lib/net/validate.ts';

// 8891: the port every doc, Dockerfile, README and test expects (npm run rooms
// used to default to 8791 here while docs said 8891 — the quickstart failed
// on its first command; 2026-12-14 audit #23).
const PORT = Number(process.env.ROOM_PORT ?? 8891);
const HOST = process.env.ROOM_HOST ?? '0.0.0.0';
const STORE = process.env.ROOM_STORE ?? join(process.cwd(), '.rooms');
/** Rooms older than this are dropped (boot sweep AND periodic sweep); async needs durability, not immortality. */
const TTL_MS = Number(process.env.ROOM_TTL_MS ?? 1000 * 60 * 60 * 24 * 30);
/** A room nobody ever sat in is almost certainly an abandoned/spammed create: it expires fast. */
const EMPTY_TTL_MS = Number(process.env.ROOM_EMPTY_TTL_MS ?? 1000 * 60 * 60);
/** A seated room with no moves yet gets longer (partner may join tomorrow), but not the full TTL. */
const NO_LOG_TTL_MS = Number(process.env.ROOM_NO_LOG_TTL_MS ?? 1000 * 60 * 60 * 24 * 7);
/** How often the periodic TTL sweep runs (boot-only sweeping let a long-lived store grow without bound). */
const SWEEP_MS = Number(process.env.ROOM_SWEEP_MS ?? 1000 * 60 * 60);
/** Hard cap on live rooms: creation past this is 503, not another file on disk. */
const MAX_ROOMS = Number(process.env.ROOM_MAX_ROOMS ?? 10_000);
/** Stricter per-IP cap on creation than on writes generally (creation mints files). 0 disables. */
const CREATE_LIMIT_PER_MIN = Number(process.env.ROOM_CREATE_LIMIT_PER_MIN ?? 20);
/** Deadline for a request body to fully arrive. Bodies are read BEFORE the room lock (see handler),
 *  so a slow body ties up only its own connection — and only for this long. */
const BODY_TIMEOUT_MS = Number(process.env.ROOM_BODY_TIMEOUT_MS ?? 30_000);

// Per-IP fixed-window rate limit on writes (roadmap Phase 1.1). The store is
// internet-facing via funnel; generous default (120/min) that normal couples
// never approach, env-tunable to 0 = disabled for local dev/tests.
const RATE_LIMIT_PER_MIN = Number(process.env.ROOM_RATE_LIMIT_PER_MIN ?? 120);
const rateWindows = new Map();
const createRateWindows = new Map();
function rateLimitedIn(windows, limit, req) {
  if (!(limit > 0)) return false;
  const ip = req.socket?.remoteAddress ?? 'unknown';
  const now = Date.now();
  let w = windows.get(ip);
  if (!w || now - w.start > 60_000) {
    if (windows.size > 10_000) windows.clear();
    w = { start: now, count: 0 };
    windows.set(ip, w);
  }
  w.count += 1;
  return w.count > limit;
}
const rateLimited = (req) => rateLimitedIn(rateWindows, RATE_LIMIT_PER_MIN, req);
const createRateLimited = (req) => rateLimitedIn(createRateWindows, CREATE_LIMIT_PER_MIN, req);
// GETs were unlimited: 150 concurrent pulls/SSE from one IP all answered.
// Pulls get their own generous window (realtime news can pull several times
// a minute; 300/min is 5/s sustained). Disabling the write limiter
// (ROOM_RATE_LIMIT_PER_MIN=0, local dev/tests) disables this too unless
// ROOM_GET_LIMIT_PER_MIN is set explicitly.
const GET_LIMIT_PER_MIN = Number(process.env.ROOM_GET_LIMIT_PER_MIN ?? (RATE_LIMIT_PER_MIN === 0 ? 0 : 300));
const getRateWindows = new Map();
const getRateLimited = (req) => rateLimitedIn(getRateWindows, GET_LIMIT_PER_MIN, req);
// Concurrent SSE caps: a stream is a held connection + ping timer, so the
// bound is on concurrency, not rate. Per-IP leaves room for a couple on one
// NAT plus reconnect overlap; per-room/per-seat stop one room being flooded.
const SSE_MAX_PER_IP = Number(process.env.ROOM_SSE_MAX_PER_IP ?? 24);
const SSE_MAX_PER_ROOM = Number(process.env.ROOM_SSE_MAX_PER_ROOM ?? 8);
const SSE_MAX_PER_SEAT = Number(process.env.ROOM_SSE_MAX_PER_SEAT ?? 4);
const SSE_MAX_TOTAL = Number(process.env.ROOM_SSE_MAX_TOTAL ?? 512);

// Web Push (async your-move pings). VAPID keys come from the environment; without
// them subscriptions are still stored (a later deploy can start sending) but
// nothing is transmitted. Generate with: npx web-push generate-vapid-keys.
// Keys set but the `web-push` module missing (bare checkout, no node_modules)
// is the same no-op, logged once so nobody mistakes "stored" for "sent".
const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY ?? '';
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY ?? '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT ?? 'mailto:ember@example.com';
let webPushPromise = null;
let webPushWarned = false;
function loadWebPush() {
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return Promise.resolve(null);
  webPushPromise ??= import('web-push').then((m) => {
    const wp = m.default ?? m;
    wp.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
    return wp;
  }).catch((e) => {
    if (!webPushWarned) {
      webPushWarned = true;
      console.warn(`[rooms] VAPID keys are set but web-push is unavailable (${String(e?.message ?? e)}): subscriptions stay stored, pings are NOT sent until 'npm install' provides web-push.`);
    }
    return null;
  });
  return webPushPromise;
}

/** Web Push TTL: a your-move ping is worth a day, not the push service's
 *  multi-week default (a stale "your move" for a finished game is noise). */
const PUSH_TTL_S = Number(process.env.ROOM_PUSH_TTL_S ?? 24 * 60 * 60);
const PUSH_TIMEOUT_MS = Number(process.env.ROOM_PUSH_TIMEOUT_MS ?? 10_000);

/**
 * Is this event worth waking the other phone for? Realtime beats (Pulse /
 * Cascade taps, starts, opens) expire in seconds — a push for one is always
 * stale on arrival, and the partner is either watching (presence check
 * below) or the run is already over. Tower check-in verbs likewise.
 * Everything else (a secret to answer, a reveal, a reset, an async move)
 * genuinely waits on the other seat.
 */
function pushWorthy(event) {
  if (!event || event.type === 'seat-join' || event.type === 'state') return false;
  const kind = event.payload?.kind;
  if (kind === 'tap' || kind === 'start' || kind === 'open' || kind === 'push') return false;
  const towerEv = event.payload?.tower?.ev?.type;
  if (towerEv && towerEv !== 'pull' && towerEv !== 'redeal' && towerEv !== 'init') return false;
  return true;
}

/** Ping the OTHER seat's devices that something needs them. Fire-and-forget. */
async function notifyOtherSeat(room, fromSeat, event) {
  if (!pushWorthy(event)) return;
  const other = fromSeat === 'a' ? 'b' : 'a';
  const subs = room.subscriptions?.[other] ?? [];
  if (!subs.length) return;
  // Presence: the other seat has a live stream in this room — they are
  // looking at it (or their phone is), a push would ping in-app.
  pruneStreams(room.code);
  for (const entry of streams.get(room.code) ?? []) {
    if (entry.seat === other) return;
  }
  const wp = await loadWebPush();
  if (!wp) return;
  const payload = JSON.stringify({ title: 'Your move in Ember', body: `It's your turn (${room.game}).`, tag: `ember-${room.code}`, url: `./?room=${room.code}` });
  // Parallel with a per-endpoint deadline: one hung push endpoint used to
  // delay every other device's ping behind its own timeout.
  await Promise.allSettled(subs.map(async (sub) => {
    try {
      await Promise.race([
        wp.sendNotification(sub, payload, { TTL: PUSH_TTL_S, urgency: 'normal', topic: `ember-${room.code}` }),
        new Promise((_, reject) => {
          const t = setTimeout(() => reject(new Error('push timed out')), PUSH_TIMEOUT_MS);
          t.unref?.();
        }),
      ]);
    } catch (e) {
      // 404/410: subscription gone. 400: subscription malformed — it will
      // never succeed. 401/403 are VAPID/config faults: keep the sub, the
      // fix is server-side and pruning would destroy every subscription.
      if (e?.statusCode === 410 || e?.statusCode === 404 || e?.statusCode === 400) {
        // Prune under the room lock on a clone, persist-then-commit like every
        // other mutation: this runs outside the handler that sent the ping, so
        // mutating the captured room here could persist a stale snapshot over a
        // newer committed move, and a failed persist would still prune in memory.
        const release = await acquireRoomLock(room.code);
        try {
          const current = rooms.get(room.code);
          const list = current?.subscriptions?.[other] ?? [];
          const kept = list.filter((x) => x.endpoint !== sub.endpoint);
          if (current && kept.length !== list.length) {
            const next = structuredClone(current);
            next.subscriptions[other] = kept;
            await commitRoom(room.code, next);
          }
        } catch {
          /* a dead subscription that cannot be pruned now is pruned on the next ping */
        } finally {
          release();
        }
      }
    }
  }));
}

const rooms = new Map(); // code -> room
const streams = new Map(); // code -> Set<{res, seat, hash}> — hash = sha256 of the token the stream presented
const roomActivity = new Map(); // code -> last activity ms (creation / commit / boot mtime), for the TTL sweep
// Deleted codes stay tombstoned (in memory + a marker file) so an in-flight
// persist or a restart can never resurrect a room the couple deleted, and a
// fresh room never reuses the code while old tokens/streams may still exist.
const tombstones = new Map(); // code -> deletedAt ms

// Per-room mutex: mutations (POST/DELETE on one room) run one at a time, in
// arrival order. Without it two phones tapping together both captured the
// same stale room across `await readBody(req)`, appended from the same base,
// and the second `rooms.set` silently overwrote the first move (same seq).
const roomLockTails = new Map(); // code -> tail promise of the lock queue
function acquireRoomLock(code) {
  const prev = roomLockTails.get(code) ?? Promise.resolve();
  let release;
  const held = new Promise((r) => { release = r; });
  const tail = prev.catch(() => {}).then(() => held);
  roomLockTails.set(code, tail);
  tail.finally(() => {
    if (roomLockTails.get(code) === tail) roomLockTails.delete(code);
  }).catch(() => {});
  return prev.catch(() => {}).then(() => release);
}

/* ---------------------------------------------------------------------------------------------------------- */

const fileFor = (code) => join(STORE, `${code}.json`);
const markerFor = (code) => join(STORE, `${code}.deleted`);

async function loadAll() {
  if (!existsSync(STORE)) return;
  const { readdir } = await import('node:fs/promises');
  const entries = await readdir(STORE);
  const files = entries.filter((f) => f.endsWith('.json'));
  const now = Date.now();
  // Tombstones first: a marker means the couple deleted this room. Drop any
  // room file a crash left behind and keep the code dead; markers older than
  // the room TTL are swept (the room file is long gone by then).
  // Crash litter: persist() tmp files are never live at boot.
  for (const f of entries.filter((f) => f.endsWith('.tmp'))) {
    await unlink(join(STORE, f)).catch(() => {});
  }
  for (const f of entries.filter((f) => f.endsWith('.deleted'))) {
    const code = f.slice(0, -'.deleted'.length).toUpperCase();
    const mtimeMs = (await stat(join(STORE, f)).catch(() => null))?.mtimeMs || now;
    if (now - mtimeMs > TTL_MS) {
      await unlink(join(STORE, f)).catch(() => {});
      continue;
    }
    tombstones.set(code, mtimeMs);
    await unlink(fileFor(code)).catch(() => {});
    await unlink(join(STORE, `${code.toLowerCase()}.json`)).catch(() => {});
  }
  let sweptExpired = 0;
  for (const f of files.sort()) {
    let room;
    try {
      const raw = await readFile(join(STORE, f), 'utf8').catch(() => null);
      if (raw === null) continue; // transient read failure: leave the file
      try {
        room = JSON.parse(raw);
      } catch {
        // Corrupt JSON escaped cleanup forever (the catch below only
        // skipped it): it occupied the code on disk across every boot.
        await unlink(join(STORE, f)).catch(() => {});
        continue;
      }
      // A room file is only a room if it is named for its own code and has the
      // core shape. A backup copy (`ABCD-copy.json`, or a second file whose
      // JSON says ABCD) used to resurrect a tombstoned room on boot, and a
      // malformed `{"code":"WXYZ"}` loaded, occupied the code, then 400'd on
      // join and 401'd on delete forever — undeletable. Tombstoned or
      // malformed files are removed so the code is honestly free/dead.
      const fileCode = f.slice(0, -'.json'.length);
      // Codes are uppercase on the wire (the handler uppercases), so a
      // lowercase file/code loaded under 'abcd' was unreachable forever.
      // Normalize to the canonical code instead of dropping the room.
      const canonical = fileCode.toUpperCase();
      const logOk = Array.isArray(room?.log) && room.log.every((e, i) =>
        e && typeof e === 'object' && e.seq === i &&
        (e.seat === 'a' || e.seat === 'b') && typeof e.type === 'string' &&
        Number.isFinite(e.at));
      const shapeOk =
        room && typeof room === 'object' && !Array.isArray(room) &&
        typeof room.code === 'string' && room.code.toUpperCase() === canonical &&
        /^[A-Z0-9]{4,12}$/.test(canonical) &&
        typeof room.game === 'string' &&
        room.seats && typeof room.seats === 'object' && !Array.isArray(room.seats) &&
        logOk;
      if (!shapeOk || tombstones.has(canonical) || rooms.has(canonical)) {
        await unlink(join(STORE, f)).catch(() => {});
        continue;
      }
      const wasLowercase = f !== `${canonical}.json` || room.code !== canonical;
      room.code = canonical;
      // Normalize optional fields a hand-edited/older file may lack, and drop
      // seat values that are not sender ids.
      room.version = Number.isFinite(room.version) ? room.version : room.log.length;
      room.revealedSeats = Array.isArray(room.revealedSeats) ? room.revealedSeats.filter((s) => s === 'a' || s === 'b') : [];
      room.turn = room.turn === 'a' || room.turn === 'b' ? room.turn : null;
      for (const s of ['a', 'b']) {
        if (room.seats[s] !== undefined && !validSenderId(room.seats[s])) delete room.seats[s];
      }
      if (room.subscriptions && typeof room.subscriptions === 'object') {
        for (const s of ['a', 'b']) {
          const list = Array.isArray(room.subscriptions[s]) ? room.subscriptions[s] : [];
          room.subscriptions[s] = list.filter((sub) => validSubscription(sub)).slice(-4);
        }
      } else {
        delete room.subscriptions;
      }
      const last = room.log?.length ? room.log[room.log.length - 1].at : 0;
      // Empty-log rooms (created, never played) expire by file mtime instead.
      const staleSince = last || (await stat(join(STORE, f)).catch(() => null))?.mtimeMs || 0;
      // Boot sweep honours the same tiers as the periodic sweep: unseated
      // rooms die on EMPTY_TTL and seated-but-unplayed on NO_LOG_TTL, not
      // just played rooms on the full TTL. Boot used to check TTL_MS only,
      // so a 2-day-old empty room and a 10-day-old seated room survived
      // every restart (and a store that restarts often never swept them).
      const bootTtl = !room.seats?.a && !room.seats?.b ? EMPTY_TTL_MS : room.log.length ? TTL_MS : NO_LOG_TTL_MS;
      if (staleSince && now - staleSince > bootTtl) {
        // boot sweep: expired files are deleted, not just skipped in memory,
        // or the store directory grows without bound across boots
        sweptExpired++;
        await unlink(join(STORE, f)).catch(() => {});
        continue;
      }
      // Pre-token rooms (persisted before seat auth): release held seats, keep the
      // log. Partners rejoin and get tokens; a senderId-only reclaim path would
      // keep the old impersonation hole open for exactly those rooms.
      if (!room.seatTokenHashes?.a && !room.seatTokenHashes?.b && (room.seats?.a || room.seats?.b)) {
        room.seats = {};
        room.seatTokenHashes = {};
        room.reSeatTokens = {};
        await persist(room);
      } else {
        room.seatTokenHashes = room.seatTokenHashes ?? {};
        room.reSeatTokens = room.reSeatTokens && typeof room.reSeatTokens === 'object' ? room.reSeatTokens : {};
      }
      rooms.set(room.code, room);
      roomActivity.set(room.code, staleSince || now);
      if (wasLowercase) {
        // Rewrite under the canonical name, then drop the lowercase file
        // (persist first: a crash between must not lose the room).
        await persist(room).catch(() => {});
        if (f !== `${canonical}.json`) await unlink(join(STORE, f)).catch(() => {});
      }
    } catch {
      /* a corrupt file must not stop the store booting */
    }
  }
  if (sweptExpired > 0) console.log(`[rooms] boot sweep removed ${sweptExpired} expired room file(s)`);
}

const persistChains = new Map();

async function persist(room) {
  const code = room.code;
  const data = JSON.stringify(room);
  // Two seats can save this room at the same time (simultaneous taps). Chain writes per room and use a
  // unique temporary file: a shared .tmp path made one rename fail with ENOENT (HTTP 400) and could let
  // an older snapshot land after a newer one.
  const prev = persistChains.get(code) ?? Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    if (tombstones.has(code)) return; // deleted: a late persist must not resurrect the file
    await mkdir(STORE, { recursive: true });
    const tmp = `${fileFor(code)}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    try {
      await writeFile(tmp, data, 'utf8');
      await rename(tmp, fileFor(code)); // atomic: a crash mid-write cannot truncate a live game
    } catch (e) {
      await unlink(tmp).catch(() => {}); // a failed persist must not litter the store with .tmp files
      throw e;
    }
  });
  persistChains.set(code, next);
  next.finally(() => {
    if (persistChains.get(code) === next) persistChains.delete(code);
  }).catch(() => {});
  return next;
}

/**
 * Persist-then-commit: the ONLY way a handler mutation becomes visible.
 *
 * Handlers build the next room state on a clone (structuredClone — rooms are
 * JSON-safe by construction, they persist as JSON), persist the clone, and
 * only then swap it into `rooms`. If persist throws (disk full, IO error),
 * the handler answers 400 and NOTHING applied: no seat held by a join that
 * "failed", no event in the log the sender was told was refused, no token
 * rotation locking out the holder who never received the fresh token, no
 * re-seat token consumed by a claim that errored. Mutating the live room
 * before `await persist` did all four. Callers hold the per-room lock, so
 * the clone cannot go stale between capture and commit; GETs meanwhile keep
 * reading the last committed state, which is the truth until commit lands.
 */
async function commitRoom(code, next) {
  await persist(next);
  rooms.set(code, next);
  roomActivity.set(code, Date.now());
  return next;
}

// Codes reserved by an in-flight create (persisted, not yet committed): a
// second create must not mint the same code while the first is still writing.
const pendingCodes = new Set();

/** Tell every stream the room is deleted, then close them: a deleted room
 *  must not keep SSE connections (or their ping timers) alive. */
function closeStreams(code) {
  const set = streams.get(code);
  if (!set) return;
  streams.delete(code);
  for (const entry of set) {
    try {
      entry.res.write(`event: change\ndata: ${JSON.stringify({ deleted: true, version: 0 })}\n\n`);
      entry.res.end();
    } catch {
      /* already gone */
    }
  }
}

/**
 * Close streams whose presented token is no longer the seat's token.
 *
 * A stream used to be authorized once at connect and then lived forever:
 * after a re-seat (or a join rotation) evicted a seat, the evicted phone's
 * SSE stream stayed live and kept receiving change nudges for a room it
 * could no longer pull (401). Every rotation path calls this after commit,
 * and broadcast/ping re-check as defence in depth.
 */
function pruneStreams(code) {
  const set = streams.get(code);
  if (!set) return;
  const room = rooms.get(code);
  for (const entry of [...set]) {
    const want = room?.seatTokenHashes?.[entry.seat];
    if (!room || !want || !codeMatches(entry.hash, want)) {
      set.delete(entry);
      try { entry.res.end(); } catch { /* already gone */ }
    }
  }
  if (!set.size) streams.delete(code);
}

/**
 * Periodic TTL sweep. Expiry used to run only at boot, so a long-lived
 * store accumulated every room ever created (at the write rate limit,
 * ~172k files/day) until restart. Now: unseated rooms expire on the short
 * EMPTY_TTL, seated-but-never-played on NO_LOG_TTL, played rooms on the
 * full TTL since last activity. Each expiry takes the room lock and
 * re-checks, tombstones first (an in-flight persist must not resurrect
 * the file), then unlinks and closes streams.
 */
async function sweepRooms(now = Date.now()) {
  for (const [code, deletedAt] of [...tombstones]) {
    if (now - deletedAt > TTL_MS) {
      tombstones.delete(code);
      await unlink(markerFor(code)).catch(() => {});
    }
  }
  for (const code of [...rooms.keys()]) {
    const room = rooms.get(code);
    if (!room) continue;
    const last = roomActivity.get(code) ?? 0;
    const ttl = !room.seats?.a && !room.seats?.b ? EMPTY_TTL_MS : room.log.length ? TTL_MS : NO_LOG_TTL_MS;
    if (!last || now - last <= ttl) continue;
    const release = await acquireRoomLock(code);
    try {
      const current = rooms.get(code);
      const currentLast = roomActivity.get(code) ?? 0;
      if (!current || now - currentLast <= ttl) continue; // activity landed while we waited
      tombstones.set(code, now);
      rooms.delete(code);
      roomActivity.delete(code);
      await persistChains.get(code)?.catch(() => {});
      await unlink(fileFor(code)).catch(() => {});
      closeStreams(code);
    } finally {
      release();
    }
  }
}

function broadcast(code) {
  pruneStreams(code);
  const set = streams.get(code);
  if (!set) return;
  for (const entry of set) {
    try {
      entry.res.write(`event: change\ndata: ${JSON.stringify({ version: rooms.get(code)?.version ?? 0 })}\n\n`);
    } catch {
      set.delete(entry);
    }
  }
}

/* ---------------------------------------------------------------------------------------------------------- */

const json = (res, code, body) => {
  const s = JSON.stringify(body);
  res.writeHead(code, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(s),
    'access-control-allow-origin': '*',
    'cache-control': 'no-store',
  });
  res.end(s);
};

const readBody = (req, limit = 64 * 1024) =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let settled = false;
    // A body that never finishes must not hold anything forever: bodies are
    // read before the room lock, and this deadline bounds even the
    // connection. An unauthenticated slow-trickle used to lock the room
    // indefinitely (lock first, readBody second, no deadline).
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      chunks.length = 0;
      const e = new Error('body timed out');
      e.statusCode = 408;
      reject(e);
    }, BODY_TIMEOUT_MS);
    timer.unref?.();
    const settle = (fn, v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(v);
    };
    req.on('data', (c) => {
      if (settled) return; // drain-and-discard the rest; the handler is answering 413/408
      size += c.length;
      if (size > limit) {
        // Reject with a status the handler turns into a graceful 413. The old
        // code destroyed the socket here, so a legal-but-large move (a long
        // Blind Draw stroke) died as a connection reset with no answer at all.
        chunks.length = 0;
        const e = new Error('body too large');
        e.statusCode = 413;
        settle(reject, e);
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        settle(resolve, chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
      } catch (e) {
        settle(reject, new Error('bad json'));
      }
    });
    req.on('error', (e) => settle(reject, e));
    req.on('close', () => {
      // Client vanished mid-body: settle instead of leaking the handler.
      const e = new Error('body aborted');
      e.statusCode = 408;
      settle(reject, e);
    });
  });

const tokenHash = (t) => createHash('sha256').update(String(t)).digest('hex');

/**
 * Bounds on client-asserted strings that get PERSISTED and echoed in views.
 * senderId rides in every pull's `seats`; push endpoints/keys are stored per
 * seat. Unbounded, one join could park a 60k-char senderId in every view and
 * ~60KB of junk subscription per slot. Real values are tiny (16-hex device
 * ids, ~200-char endpoints, 87-char p256dh, 22-char auth), so these caps are
 * generous. Function declarations: loadAll (above) uses them at boot.
 */
function validSenderId(v) {
  return typeof v === 'string' && v.length >= 1 && v.length <= 64;
}
function validSubscription(sub) {
  return Boolean(
    sub && typeof sub === 'object' &&
    typeof sub.endpoint === 'string' && sub.endpoint.length >= 1 && sub.endpoint.length <= 1024 &&
    typeof sub.keys?.p256dh === 'string' && sub.keys.p256dh.length >= 1 && sub.keys.p256dh.length <= 256 &&
    typeof sub.keys?.auth === 'string' && sub.keys.auth.length >= 1 && sub.keys.auth.length <= 128,
  );
}

/** Issue a fresh seat token; only its sha256 hash is kept (persisted with the room, never sent in any view). */
function issueSeatToken(room, seat) {
  const token = randomBytes(24).toString('base64url');
  room.seatTokenHashes = { ...(room.seatTokenHashes ?? {}), [seat]: tokenHash(token) };
  // A credential change IS a room change: version must move so stream/pull
  // consumers can tell the room changed under them. Rotation used to leave
  // version identical, so a pruned stream's replacement looked like no news.
  room.version = (Number.isFinite(room.version) ? room.version : 0) + 1;
  return token;
}

function seatTokenOk(room, seat, presented) {
  const want = room.seatTokenHashes?.[seat];
  if (!want || !presented) return false;
  return codeMatches(tokenHash(presented), want);
}

/** Header only — except the SSE stream, which cannot set headers
 *  (EventSource) and is the one place a token may ride in the query.
 *  Every other endpoint used to accept ?token= too, putting the seat
 *  credential in logs, history and screenshots for pull/export/delete. */
const presentedToken = (req, url, allowQuery = false) =>
  req.headers['x-room-token'] ?? (allowQuery ? url.searchParams.get('token') : null) ?? null;

/** Constant-time compare, because a room code is a weak secret and timing leaks make weak secrets weaker. */
function codeMatches(a, b) {
  const A = Buffer.from(String(a));
  const B = Buffer.from(String(b));
  if (A.length !== B.length) return false;
  return timingSafeEqual(A, B);
}

// ---- Re-seat tokens (D3, 2026-12-18) ----
// A current seat-holder (the host on the other phone, or the same seat reclaiming
// itself) can mint a single-use, short-TTL token so a phone that lost its storage
// can take a seat back. Minting never touches the seat's regular token hash: the
// old device keeps working until the new device claims, and the claim rotates it.
const RESEAT_TTL_MS = Number(process.env.ROOM_RESEAT_TTL_MS ?? 15 * 60 * 1000);

function reSeatStore(room) {
  // A plain object, NOT a Map: rooms are persisted with JSON.stringify, and a Map
  // serializes as {} — every pending re-seat token would vanish across a restart.
  if (!room.reSeatTokens || typeof room.reSeatTokens !== 'object') room.reSeatTokens = {};
  return room.reSeatTokens;
}

/** Mint a host-authenticated, single-use, short-TTL re-seat token.
 *  The requester must present a valid current seat token for either seat (proof of
 *  hosthood). Only the sha256 hash is stored; the receipt is { token } and no PII.
 */
const RESEAT_MAX_PENDING_PER_SEAT = Number(process.env.ROOM_RESEAT_MAX_PENDING ?? 3);
function mintReSeatToken(room, seat, presentedCurrentToken) {
  if (!seatTokenOk(room, 'a', presentedCurrentToken) && !seatTokenOk(room, 'b', presentedCurrentToken)) {
    throw new Error('seat token required');
  }
  if (!room.seats?.[seat]) throw new Error('seat is not held');
  const store = reSeatStore(room);
  const now = Date.now();
  for (const [hash, entry] of Object.entries(store)) {
    if (!entry || !(entry.expiresAt > now)) delete store[hash];
  }
  // Bounded: minting was unbounded (51 mints = 51 live credentials, each a
  // persisted whole-room rewrite). Keep at most a few pending per seat;
  // the oldest are revoked so the freshest — the one just handed over —
  // always works.
  const mine = Object.entries(store)
    .filter(([, entry]) => entry.seat === seat)
    .sort((x, y) => (x[1].createdAt ?? 0) - (y[1].createdAt ?? 0));
  while (mine.length >= Math.max(1, RESEAT_MAX_PENDING_PER_SEAT)) {
    delete store[mine.shift()[0]];
  }
  const token = randomBytes(24).toString('base64url');
  store[tokenHash(token)] = { seat, createdAt: now, expiresAt: now + RESEAT_TTL_MS };
  room.version = (Number.isFinite(room.version) ? room.version : 0) + 1;
  return token;
}

/** Claim a re-seat token: consume it, reassign the seat to senderId, and issue a
 *  fresh regular seat token. The previous seat token dies with the rotation.
 */
function claimReSeatToken(room, token, senderId) {
  const store = reSeatStore(room);
  const hash = tokenHash(token);
  const entry = store[hash];
  if (!entry) return { ok: false, reason: 'invalid re-seat token' };
  delete store[hash];
  if (!entry.expiresAt || !(entry.expiresAt > Date.now())) return { ok: false, reason: 're-seat token expired' };
  if (entry.seat !== 'a' && entry.seat !== 'b') return { ok: false, reason: 'invalid re-seat token' };
  // One connection, one seat (join() enforces this; the claim path did not):
  // claiming seat a while already holding seat b left a=b=same senderId,
  // a "couple" of one — both seats' secrets readable by one phone.
  const other = entry.seat === 'a' ? 'b' : 'a';
  if (room.seats?.[other] === senderId) return { ok: false, reason: `connection already holds seat ${other}` };
  room.seats = { ...(room.seats ?? {}), [entry.seat]: senderId };
  const fresh = issueSeatToken(room, entry.seat);
  return { ok: true, seat: entry.seat, token: fresh };
}

const server = createServer(async (req, res) => {
  // Never build the base from the Host header: `Host: [::1` made new URL
  // throw OUTSIDE the try, crashing the whole store with one unauthenticated
  // packet. The path/query are all we read; the host is not ours to trust.
  let url;
  try {
    url = new URL(req.url ?? '/', 'http://rooms.invalid');
  } catch {
    return json(res, 400, { error: 'bad request target' });
  }
  const parts = url.pathname.split('/').filter(Boolean);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
      'access-control-allow-headers': 'content-type,x-room-token',
      'access-control-max-age': '86400',
    });
    return res.end();
  }

  let releaseRoomLock = null;
  try {
    if ((req.method === 'POST' || req.method === 'DELETE') && rateLimited(req)) {
      return json(res, 429, { error: 'rate limited — try again in a minute' });
    }
    if (req.method === 'GET' && getRateLimited(req)) {
      return json(res, 429, { error: 'rate limited — try again in a minute' });
    }
    // POSTs must be JSON. A text/plain (or form) body is a CORS "simple
    // request": any website could fire create/join from a visitor's browser
    // with no preflight, burning their IP's rate budget and minting rooms.
    // application/json forces a preflight; every real client already sends it.
    if (req.method === 'POST') {
      const ct = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      if (ct !== 'application/json') {
        return json(res, 415, { error: 'content-type must be application/json' });
      }
    }
    // POST /room { game, senderId? } -> { code, seat?, token? }
    // With senderId, seat 'a' is reserved for the creator ATOMICALLY with
    // creation and its token issued in the same response. Creation used to
    // reserve no seat: anyone who learned (or guessed) the code before the
    // creator's follow-up join could take seat 'a', and the creator got 409
    // from their own room. Without senderId the room is created unseated
    // (legacy clients/tests) and expires on the short empty-room TTL.
    if (req.method === 'POST' && parts.length === 1 && parts[0] === 'room') {
      if (createRateLimited(req)) {
        return json(res, 429, { error: 'rate limited — try again in a minute' });
      }
      const body = await readBody(req).catch((e) => { if (e?.statusCode) throw e; return {}; });
      const game = typeof body?.game === 'string' ? body.game.slice(0, 40) : 'unknown';
      if (game !== 'unknown' && !KNOWN_ROOM_GAMES.includes(game)) {
        return json(res, 400, { error: `unknown game ${game}` });
      }
      const senderId = body?.senderId;
      if (senderId !== undefined && !validSenderId(senderId)) {
        return json(res, 400, { error: 'senderId must be at most 64 chars' });
      }
      // Cap check after the body read, in the same synchronous stretch as
      // pendingCodes.add below: checking before the await let a burst of
      // concurrent creates all pass under the cap.
      if (MAX_ROOMS > 0 && rooms.size + pendingCodes.size >= MAX_ROOMS) {
        return json(res, 503, { error: 'room store is full — try again later' });
      }
      let code;
      do code = randomCode(); while (rooms.has(code) || tombstones.has(code) || pendingCodes.has(code));
      pendingCodes.add(code);
      try {
        let room = createRoom(code, game);
        let token;
        if (senderId) {
          const out = joinSeat(room, 'a', senderId);
          if (!out.ok) return json(res, 409, { error: out.reason });
          room = structuredClone(out.room);
          token = issueSeatToken(room, 'a');
        }
        await commitRoom(code, room);
        return json(res, 201, token ? { code, seat: 'a', token } : { code });
      } finally {
        pendingCodes.delete(code);
      }
    }

    if (parts[0] !== 'room' || !parts[1]) return json(res, 404, { error: 'not found' });
    const code = parts[1].toUpperCase();
    // Exact route shapes only. Dispatch used to look at parts[2] alone, so
    // POST /room/:code/join/extra (or /events/anything) matched the join/
    // events handler — suffix confusion that rotated tokens and appended
    // events on URLs that are not routes at all.
    const POST_ACTIONS = new Set(['join', 'reseat-mint', 'reseat-claim', 'events', 'subscribe', 'unsubscribe']);
    const GET_ACTIONS = new Set(['export', 'time', 'stream']);
    const routeOk =
      (parts.length === 2 && (req.method === 'GET' || req.method === 'DELETE')) ||
      (parts.length === 3 && req.method === 'POST' && POST_ACTIONS.has(parts[2])) ||
      (parts.length === 3 && req.method === 'GET' && GET_ACTIONS.has(parts[2]));
    if (!routeOk || code.length > 12) return json(res, 404, { error: 'not found' });
    // Read the body BEFORE taking the room lock. The lock used to be taken
    // first, so an unauthenticated slow-trickle body held the room
    // indefinitely and every legitimate move queued behind it. The room
    // snapshot is still captured only AFTER the lock, so handlers never act
    // on stale state; a complete request simply no longer queues behind an
    // incomplete one. GETs stay lock-free — the stream is long-lived.
    let body = {};
    if (req.method === 'POST') {
      body = await readBody(req).catch((e) => {
        if (e?.statusCode) throw e;
        if (parts[2] === 'reseat-mint') return {}; // mint tolerated a missing/bad body before; keep that
        throw e;
      });
    }
    if (req.method === 'POST' || req.method === 'DELETE') {
      releaseRoomLock = await acquireRoomLock(code);
    }
    const room = rooms.get(code);
    if (!room) return json(res, 404, { error: 'no such room' });

    // DELETE /room/:code?seat=a with the seat token -> the couple's own delete.
    // The privacy promise covers server-held room data too, not just the phone.
    if (req.method === 'DELETE' && parts.length === 2) {
      const seat = url.searchParams.get('seat');
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      // Tombstone first, then drain the persist chain: a write already in
      // flight must land (and be unlinked below), never rename itself back
      // into existence after the delete. The marker file makes the delete
      // survive a restart even if the unlink below is lost to a crash.
      tombstones.set(code, Date.now());
      rooms.delete(code);
      roomActivity.delete(code);
      await persistChains.get(code)?.catch(() => {});
      await mkdir(STORE, { recursive: true }).catch(() => {});
      // Either durability mechanism suffices — the marker makes loadAll drop
      // the room file on boot, the unlink removes it outright — but if BOTH
      // fail the room resurrects on restart, so answering 200 would be a lie.
      // Roll the in-memory delete back and say so; the couple can retry.
      const markerOk = await writeFile(markerFor(code), String(Date.now()), 'utf8').then(() => true, () => false);
      const unlinkOk = await unlink(fileFor(code)).then(
        () => true,
        (e) => e?.code === 'ENOENT', // already gone is deleted
      );
      if (!markerOk && !unlinkOk) {
        tombstones.delete(code);
        rooms.set(code, room);
        roomActivity.set(code, Date.now());
        return json(res, 500, { error: 'delete could not be made durable — room not deleted, try again' });
      }
      closeStreams(code);
      return json(res, 200, { deleted: true, code });
    }

    // GET /room/:code/export?seat=a with the seat token -> this seat's record of the room.
    // Redacted for the requesting seat exactly like every other view: export is not a
    // side door around viewFor, or either seat could pull the partner's unrevealed
    // Signal target / Trade ranking / Blind Draw shape before the reveal.
    if (req.method === 'GET' && parts[2] === 'export') {
      // Export is token-gated; throttle attempts so the token can't be guessed online.
      if (rateLimited(req)) return json(res, 429, { error: 'rate limited — try again in a minute' });
      const seat = url.searchParams.get('seat');
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      return json(res, 200, { exportedAt: new Date().toISOString(), room: redactFor(room, seat) });
    }

    // POST /room/:code/join { seat, senderId, token? } — free seat: issue a token.
    // Held by you: reclaim ROTATES the token, but only with the current one presented.
    // Held by another sender: 409 (unchanged). The token is the credential; the
    // senderId alone never is (it is self-asserted and appears in views).
    if (req.method === 'POST' && parts[2] === 'join') {
      const { seat, senderId, token } = body ?? {};
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!validSenderId(senderId)) return json(res, 400, { error: 'senderId required (max 64 chars)' });
      const heldBy = room.seats[seat];
      if (heldBy && heldBy !== senderId) return json(res, 409, { error: `seat ${seat} is taken` });
      if (heldBy === senderId) {
        if (!seatTokenOk(room, seat, token)) return json(res, 401, { error: 'seat token required' });
        // Rotate on a clone: if persist fails the holder keeps the token they
        // presented instead of being locked out by a rotation they never received.
        const next = structuredClone(room);
        const fresh = issueSeatToken(next, seat);
        await commitRoom(code, next);
        broadcast(code);
        return json(res, 200, { seat, token: fresh, room: redactFor(next, seat) });
      }
      const out = joinSeat(room, seat, senderId);
      if (!out.ok) return json(res, 409, { error: out.reason });
      const next = structuredClone(out.room);
      const fresh = issueSeatToken(next, seat);
      await commitRoom(code, next);
      broadcast(code);
      return json(res, 200, { seat, token: fresh, room: redactFor(next, seat) });
    }

    /** Host-approved re-seat token mint.
     *  A current seat-holder (either seat) presents a valid seat token via header
     *  x-room-token or body.token. The re-seat token is single-use, short TTL,
     *  stored as a sha256 hash under room.reSeatTokens. Receipt is { token } only.
     */
    if (req.method === 'POST' && parts[2] === 'reseat-mint') {
      const seat = body?.seat;
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      const presented = req.headers['x-room-token'] ?? body?.token ?? null;
      try {
        const next = structuredClone(room);
        const token = mintReSeatToken(next, seat, presented);
        await commitRoom(code, next);
        broadcast(code);
        return json(res, 200, { token });
      } catch (e) {
        const msg = String(e?.message ?? e);
        return json(res, msg === 'seat token required' ? 401 : 400, { error: msg });
      }
    }

    /** Claim a re-seat token, releasing the old seat and assigning it to the new senderId.
     *  The re-seat token is consumed (single-use).
     *  On success a fresh regular seat token is issued for the new holder.
     */
    if (req.method === 'POST' && parts[2] === 'reseat-claim') {
      const { token, senderId } = body ?? {};
      if (!token || !validSenderId(senderId)) return json(res, 400, { error: 'token and senderId (max 64 chars) required' });
      // Claim on a clone: a persist failure must not consume the single-use
      // token or rotate the seat — the claimer retries with the same token.
      const next = structuredClone(room);
      const result = claimReSeatToken(next, String(token), senderId);
      if (!result.ok) return json(res, 400, { error: result.reason });
      await commitRoom(code, next);
      broadcast(code);
      return json(res, 200, { seat: result.seat, token: result.token });
    }

    // POST /room/:code/events { senderId, event }
    if (req.method === 'POST' && parts[2] === 'events') {
      const { senderId, event } = body ?? {};
      if (!validSenderId(senderId) || !event) return json(res, 400, { error: 'senderId (max 64 chars) and event required' });
      if (!seatTokenOk(room, event.seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      // the store assigns both the position AND the clock stamp: a phone's `at` is its own clock and cannot be trusted
      // as the shared beat. Every event carries the store's receipt time so both phones compute the same origin.
      const at = Date.now();
      const valid = validateGameEvent(room, event.seat, event.type, event.payload, at);
      if (!valid.ok) return json(res, 409, { error: valid.reason, expectedSeq: room.log.length });
      if (valid.noop) {
        // Coalesced reset (nothing live to reset): success, but nothing
        // appended, persisted, broadcast, or pinged — reset spam cannot
        // grow the log or force whole-room rewrites.
        return json(res, 200, {
          version: room.version,
          seq: room.log.length - 1,
          head: room.log.length,
          at: room.log[room.log.length - 1]?.at ?? at,
          noop: true,
        });
      }
      // Store-stamped payload (e.g. Tower roll/seed) replaces the client's.
      const out = appendAt(room, event.seat, event.type, valid.payload ?? event.payload, at, senderId);
      if (!out.ok) return json(res, 409, { error: out.reason, expectedSeq: room.log.length });
      // appendAt returns a fresh room object; commit it only once persisted,
      // so a refused (400) send never lands in the log behind the sender's back.
      const committed = await commitRoom(code, structuredClone(out.room));
      broadcast(code);
      void notifyOtherSeat(committed, event.seat, committed.log[committed.log.length - 1]);
      const stamped = committed.log[committed.log.length - 1]?.at ?? at;
      return json(res, 200, { version: committed.version, seq: committed.log.length - 1, head: committed.log.length, at: stamped });
    }

    // POST /room/:code/subscribe {seat, senderId, subscription} — register a Web Push
    // subscription for a seat (token-checked like every other seat action).
    if (req.method === 'POST' && parts[2] === 'subscribe') {
      const { seat, senderId, subscription } = body ?? {};
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!validSenderId(senderId)) return json(res, 400, { error: 'senderId required (max 64 chars)' });
      if (!validSubscription(subscription)) {
        return json(res, 400, { error: 'subscription endpoint+keys required (within size bounds)' });
      }
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      const next = structuredClone(room);
      next.subscriptions ??= { a: [], b: [] };
      const list = next.subscriptions[seat].filter((s) => s.endpoint !== subscription.endpoint);
      list.push({ endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } });
      next.subscriptions[seat] = list.slice(-4);
      await commitRoom(code, next);
      return json(res, 200, { subscribed: true, seat });
    }

    // POST /room/:code/unsubscribe {seat, senderId, endpoint}
    if (req.method === 'POST' && parts[2] === 'unsubscribe') {
      const { seat, senderId, endpoint } = body ?? {};
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!validSenderId(senderId) || typeof endpoint !== 'string' || endpoint.length > 1024) return json(res, 400, { error: 'senderId and endpoint (within size bounds) required' });
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      if (room.subscriptions?.[seat]) {
        const next = structuredClone(room);
        next.subscriptions[seat] = next.subscriptions[seat].filter((s) => s.endpoint !== endpoint);
        await commitRoom(code, next);
      }
      return json(res, 200, { unsubscribed: true, seat });
    }

    // GET /room/:code/time?seat=a&clientAt=... -> store clock probe for realtime games.
    // Echoes the client's timestamp and adds the store's own, so the phone can bound the round trip and
    // learn its offset from the shared clock. Seat-token checked like every other seat action.
    if (req.method === 'GET' && parts[2] === 'time') {
      const seat = url.searchParams.get('seat');
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      const clientAt = Number(url.searchParams.get('clientAt'));
      return json(res, 200, { clientAt: Number.isFinite(clientAt) ? clientAt : null, storeAt: Date.now() });
    }

    // GET /room/:code?seat=a&since=0  -> the redacted view (this is the whole async path)
    if (req.method === 'GET' && parts.length === 2) {
      const seat = url.searchParams.get('seat');
      // Cursor is an integer position: a fractional/negative since silently
      // skipped events (seq >= 0.5 drops seq 0) and desynced the client.
      const sinceRaw = url.searchParams.get('since');
      if (sinceRaw !== null && !/^\d+$/.test(sinceRaw)) {
        return json(res, 400, { error: 'since must be a non-negative integer' });
      }
      const cursor = sinceRaw === null ? 0 : Number(sinceRaw);
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!seatTokenOk(room, seat, presentedToken(req, url))) return json(res, 401, { error: 'seat token required' });
      const view = redactFor(room, seat);
      return json(res, 200, {
        code: view.code,
        game: view.game,
        seats: view.seats,
        turn: view.turn,
        version: view.version,
        head: view.log.length,
        revealedSeats: view.revealedSeats,
        mode: url.searchParams.get('mode') === 'realtime' ? 'realtime' : 'async',
        events: since(view, cursor),
      });
    }

    // GET /room/:code/stream?seat=a -> SSE; each `change` means "pull, you have news"
    if (req.method === 'GET' && parts[2] === 'stream') {
      const seat = url.searchParams.get('seat');
      if (seat !== 'a' && seat !== 'b') return json(res, 400, { error: 'seat must be a or b' });
      if (!seatTokenOk(room, seat, presentedToken(req, url, true))) return json(res, 401, { error: 'seat token required' });
      // Concurrent-stream caps (see SSE_MAX_*): refuse before holding the
      // connection open. Counts are over live entries across all rooms.
      {
        const ip = req.socket?.remoteAddress ?? 'unknown';
        let total = 0;
        let perIp = 0;
        for (const set of streams.values()) {
          total += set.size;
          for (const e of set) if (e.ip === ip) perIp++;
        }
        const roomSet = streams.get(code);
        const perSeat = roomSet ? [...roomSet].filter((e) => e.seat === seat).length : 0;
        if (
          (SSE_MAX_TOTAL > 0 && total >= SSE_MAX_TOTAL) ||
          (SSE_MAX_PER_IP > 0 && perIp >= SSE_MAX_PER_IP) ||
          (SSE_MAX_PER_ROOM > 0 && (roomSet?.size ?? 0) >= SSE_MAX_PER_ROOM) ||
          (SSE_MAX_PER_SEAT > 0 && perSeat >= SSE_MAX_PER_SEAT)
        ) {
          return json(res, 429, { error: 'too many live streams — try again shortly' });
        }
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
        'access-control-allow-origin': '*',
      });
      res.write(`event: ready\ndata: ${JSON.stringify({ version: room.version })}\n\n`);
      // Remember WHICH credential this stream presented: if that seat's
      // token rotates (re-seat / rejoin), pruneStreams closes this stream
      // instead of leaving an evicted phone receiving change nudges.
      const entry = { res, seat, hash: tokenHash(presentedToken(req, url, true)), ip: req.socket?.remoteAddress ?? 'unknown' };
      if (!streams.has(code)) streams.set(code, new Set());
      streams.get(code).add(entry);
      const ping = setInterval(() => {
        pruneStreams(code); // defence in depth: a stale stream dies within one ping
        if (!streams.get(code)?.has(entry)) {
          clearInterval(ping);
          return;
        }
        try {
          res.write(': ping\n\n'); // keeps proxies from closing a quiet async room
        } catch {
          /* ignore */
        }
      }, 25000);
      ping.unref?.();
      req.on('close', () => {
        clearInterval(ping);
        streams.get(code)?.delete(entry);
      });
      return;
    }

    return json(res, 404, { error: 'not found' });
  } catch (e) {
    if (e?.statusCode === 408) res.setHeader('connection', 'close');
    return json(res, e?.statusCode ?? 400, { error: String(e.message ?? e) });
  } finally {
    releaseRoomLock?.();
  }
});

function redactFor(room, seat) {
  // viewFor is the single redaction implementation; the server must never hand out the raw log.
  // Token hashes are server-held credentials — strip them from every view/persist echo.
  const { seatTokenHashes, reSeatTokens, subscriptions: _subs, ...safe } = viewFor(room, seat);
  return safe;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function randomCode() {
  const b = randomBytes(4);
  return [...b].map((x) => ALPHABET[x % ALPHABET.length]).join('');
}

// Graceful shutdown: containers and test harnesses stop us with a signal.
// Use server.closeAllConnections() (Node 18.2+) to avoid libuv teardown assertion on Windows.
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    // Close all connections idiomatically (Node 18.2+), with graceful fallback.
    try {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      } else if (typeof server.closeIdleConnections === 'function') {
        server.closeIdleConnections();
      } else {
        // Fallback: manual close (pre-Node 18.2)
        for (const set of streams.values()) {
          for (const entry of set) {
            try { entry.res.end(); } catch { /* already closed */ }
          }
        }
      }
    } catch { /* ignore closeAllConnections errors */ }
    streams.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 300).unref();
  });
}

await loadAll();
if (SWEEP_MS > 0) {
  const sweepTimer = setInterval(() => { void sweepRooms().catch(() => {}); }, SWEEP_MS);
  sweepTimer.unref?.();
}
server.listen(PORT, HOST, () => {
  const n = rooms.size;
  console.log(`[rooms] listening on http://${HOST}:${PORT}  store=${STORE}  rooms=${n}`);
});

export { server };
