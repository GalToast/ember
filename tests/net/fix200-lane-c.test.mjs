/**
 * fix200 lane C (2026-12-30 bugs #16-31), client half:
 *  #19 reset spam coalesces, #22 unknown games/types rejected,
 *  #23 body-trickle timeout, #24 non-JSON 401 evicts, #25 shrink recovery,
 *  #26 concurrent-join loser cannot evict winner, #27 resync stale pull,
 *  #28 resync 401 vs rotated token, #29 no silent room cap,
 *  #30 malformed clock probe, #18 creator seat reserved (loopback half).
 * Server half: fix200-lane-c-server.test.mjs.
 */
import { loopbackTransport, httpTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { validateGameEvent, MAX_ROOM_LOG } from '../../src/lib/net/validate.ts';
import { newIdentity, upsertRoom, roomFor } from '../../src/lib/net/identity.ts';
import { createRoom, join } from '../../src/lib/net/room.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- #19/#22 validate: reset coalescing, unknown game/type ------------------
{
  let room = join(join(createRoom('VAL1', 'signal'), 'a', 'alice').room, 'b', 'bob').room;
  check('#19 reset on empty log is a no-op success', validateGameEvent(room, 'a', 'reset', {}, 0).noop === true);
  room = { ...room, log: [{ seq: 0, seat: 'a', type: 'move', payload: {}, at: 0 }] };
  // fix300 #96: a unilateral mid-game reset is refused; restart needs both
  // seats — partner proposal first, then this reset is the consent.
  const refused = validateGameEvent(room, 'b', 'reset', { junk: 'x'.repeat(1000) }, 0);
  check('#96 mid-game unilateral reset refused', !refused.ok, refused);
  room = { ...room, log: [...room.log,
    { seq: 1, seat: 'a', type: 'move', payload: { kind: 'reset-propose' }, at: 0 }] };
  const live = validateGameEvent(room, 'b', 'reset', { junk: 'x'.repeat(1000) }, 0);
  check('#19/#96 reset after partner proposal appends, payload normalized', live.ok && !live.noop && JSON.stringify(live.payload) === '{}', live);
  room = { ...room, log: [...room.log, { seq: 2, seat: 'b', type: 'reset', payload: {}, at: 1 }] };
  check('#19 second consecutive reset coalesces', validateGameEvent(room, 'a', 'reset', {}, 0).noop === true);
  check('#22 unknown game accepts no moves',
    !validateGameEvent({ ...room, game: 'unknown-x' }, 'a', 'move', {}, 0).ok);
  check('#22 bogus event type rejected even in generic room',
    !validateGameEvent({ ...room, game: 'unknown' }, 'a', 'bogus-type', {}, 0).ok);
  check('#22 generic room payload is bounded',
    !validateGameEvent({ ...room, game: 'unknown' }, 'a', 'move', { blob: 'x'.repeat(9000) }, 0).ok);
  const full = { ...room, game: 'unknown', log: Array.from({ length: MAX_ROOM_LOG }, (_, i) => ({ seq: i, seat: 'a', type: 'move', payload: {}, at: i })) };
  check('#19 log ceiling refuses further appends', !validateGameEvent(full, 'a', 'move', {}, 0).ok);
}
{
  const t = loopbackTransport();
  const code = await t.create('unknown', 'creator');
  check('#18 loopback create reserves seat a for creator', t.get(code).seats.a === 'creator', t.get(code).seats);
  await t.join(code, 'b', 'partner');
  const attacker = await t.join(code, 'a', 'attacker').then(() => 'joined', (e) => String(e.message));
  check('#18 attacker cannot take the creator seat', /taken/.test(attacker), attacker);
  const A = new RoomClient(t, code, 'a', 'creator');
  const B = new RoomClient(t, code, 'b', 'partner');
  for (let i = 0; i < 10; i++) await A.send('reset', {});
  check('#19 solo reset spam appends nothing', t.get(code).log.length === 0, t.get(code).log.length);
  await A.send('move', { n: 1 });
  const [r1, r2] = await Promise.all([A.send('reset', {}), B.send('reset', {})]);
  check('#19 concurrent Again taps both succeed, one marker', r1.ok && r2.ok && t.get(code).log.length === 2,
    { r1, r2, log: t.get(code).log.map((e) => e.type) });
  const badGame = await t.create('unknown-x').then(() => 'created', (e) => String(e.message));
  check('#22 loopback create rejects unknown game', /unknown game/.test(badGame), badGame);
}

// ---- #29 identity: 21st room does not discard the oldest credential --------
{
  let id = newIdentity('Sam');
  for (let i = 0; i < 25; i++) {
    id = upsertRoom(id, {
      code: `R${String(i).padStart(3, '0')}`, seat: 'a', cursor: 0, turn: null,
      game: 'signal', lastAt: i, joinedAt: i, token: `tok-${i}`,
    });
  }
  check('#29 all 25 rooms kept', id.rooms.length === 25, id.rooms.length);
  check('#29 oldest credential intact', roomFor(id, 'R000')?.token === 'tok-0', roomFor(id, 'R000'));
}

// ---- #23 body trickle: headers arrive, body never does ----------------------
{
  const trickle = httpTransport({
    baseUrl: 'https://store.example',
    timeoutMs: 40,
    fetch: async () => ({ ok: true, status: 200, json: () => new Promise(() => {}) }),
  });
  const err = await Promise.race([
    trickle.pull('ABCD', 'a', 0).then(() => null, (e) => e),
    sleep(1000).then(() => new Error('HUNG')),
  ]);
  check('#23 stalled body rejects on the deadline', /timed out/.test(String(err?.message)), err?.message);
}

// ---- #24 non-JSON 401 still evicts the dead token ---------------------------
{
  const seenHeaders = [];
  let pulls = 0;
  const fakeFetch = async (u, init = {}) => {
    seenHeaders.push(init.headers ?? {});
    if (String(u).endsWith('/join')) {
      return { ok: true, status: 200, json: async () => ({ seat: 'a', token: 'tok-dead', room: { code: 'ABCD', seats: { a: 'x' }, log: [] } }) };
    }
    pulls++;
    return { ok: false, status: 401, json: async () => { throw new SyntaxError('Unexpected token <'); } };
  };
  const th = httpTransport({ baseUrl: 'https://store.example', fetch: fakeFetch });
  await th.join('ABCD', 'a', 'x');
  const err = await th.pull('ABCD', 'a', 0).then(() => null, (e) => e);
  check('#24 non-JSON 401 surfaces as HttpError 401, not SyntaxError', err?.status === 401, err);
  await th.pull('ABCD', 'a', 0).catch(() => {});
  check('#24 dead token evicted after non-JSON 401', !('x-room-token' in seenHeaders.at(-1)), seenHeaders);
  void pulls;
}

// ---- #26 concurrent join loser must not evict the winner's fresh token -----
{
  const seenHeaders = [];
  const fakeFetch = async (u, init = {}) => {
    seenHeaders.push(init.headers ?? {});
    const body = init.body ? JSON.parse(init.body) : {};
    if (String(u).endsWith('/join') && body.senderId === 'loser') {
      await sleep(30); // loser resolves AFTER the winner stored its token
      return { ok: false, status: 401, json: async () => ({ error: 'seat token required' }) };
    }
    if (String(u).endsWith('/join')) {
      return { ok: true, status: 200, json: async () => ({ seat: 'a', token: 'tok-fresh', room: { code: 'ABCD', seats: { a: 'winner' }, log: [] } }) };
    }
    return { ok: true, status: 200, json: async () => ({ code: 'ABCD', game: 'signal', seats: {}, turn: null, version: 1, head: 0, revealedSeats: [], events: [] }) };
  };
  const th = httpTransport({ baseUrl: 'https://store.example', fetch: fakeFetch });
  const loser = th.join('ABCD', 'a', 'loser').then(() => 'joined', (e) => e);
  await th.join('ABCD', 'a', 'winner');
  const loserErr = await loser;
  check('#26 loser join still fails 401', loserErr?.status === 401, loserErr);
  await th.pull('ABCD', 'a', 0);
  check('#26 winner fresh token survives loser 401', seenHeaders.at(-1)['x-room-token'] === 'tok-fresh', seenHeaders);
}

// ---- #30 malformed probe cannot wipe the clock offset -----------------------
{
  const badProbe = httpTransport({
    baseUrl: 'https://store.example',
    tokenFor: () => 'tok',
    fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
  });
  const err = await badProbe.probe('ABCD', 'a', 1234).then(() => null, (e) => e);
  check('#30 malformed 200 probe is a failure, not a measurement', /malformed/.test(String(err?.message)), err?.message);

  let mode = 'good';
  const stub = {
    create: async () => 'ABCD', join: async () => ({}),
    send: async () => ({ seq: 0, head: 1 }),
    pull: async () => ({ code: 'ABCD', game: 'x', seats: {}, turn: null, version: 0, head: 0, revealedSeats: [], events: [] }),
    subscribe: () => () => {},
    probe: async (_c, _s, clientAt) => (mode === 'good'
      ? { clientAt, storeAt: clientAt + 5000 }
      : { clientAt, storeAt: undefined }),
  };
  const c = new RoomClient(stub, 'ABCD', 'a', 'x');
  const measured = await c.syncClock(1);
  mode = 'bad';
  const kept = await c.syncClock(2);
  check('#30 malformed probe round keeps measured offset', kept === measured && Math.abs(measured - 5000) < 100, { measured, kept });
}

// ---- #25 log shrinks after hydration: client recovers, not bricks ----------
{
  const ev = (seq, n) => ({ seq, seat: 'b', type: 'move', payload: { n }, at: seq });
  let phase = 0;
  const stub = {
    create: async () => 'ABCD', join: async () => ({}),
    send: async () => ({ seq: 0, head: 1 }),
    subscribe: () => () => {},
    pull: async (_c, _s, cursor) => {
      if (phase === 0) return { code: 'ABCD', game: 'x', seats: { a: 'x', b: 'y' }, turn: null, version: 3, head: 3, revealedSeats: [], events: [ev(0, 'old0'), ev(1, 'old1'), ev(2, 'old2')].filter((e) => e.seq >= cursor) };
      if (phase === 1) {
        // store was reset/recreated: head 1, and since=3 yields nothing
        return { code: 'ABCD', game: 'x', seats: { a: 'x', b: 'y' }, turn: null, version: 1, head: 1, revealedSeats: [], events: cursor === 0 ? [ev(0, 'new0')] : [] };
      }
      return { code: 'ABCD', game: 'x', seats: { a: 'x', b: 'y' }, turn: null, version: 2, head: 2, revealedSeats: [], events: [ev(1, 'new1')].filter((e) => e.seq >= cursor) };
    },
  };
  const c = new RoomClient(stub, 'ABCD', 'a', 'x');
  await c.catchUp();
  check('#25 hydrated at head 3', c.position.cursor === 3 && c.events.length === 3, c.position);
  phase = 1;
  const fresh = await c.catchUp();
  check('#25 shrink after hydration drops phantom history', c.events.length === 1 && c.events[0].payload.n === 'new0', c.events);
  check('#25 cursor rewinds to the new head', c.position.cursor === 1, c.position);
  check('#25 new log reported as fresh', fresh.length === 1 && fresh[0].payload.n === 'new0', fresh);
  phase = 2;
  const news = await c.catchUp();
  check('#25 client keeps receiving after shrink', news.length === 1 && c.events.length === 2, { news, events: c.events });
}

// ---- #27/#28 session resync races (bundled, waiting-refresh pattern) -------
{
  const { build } = await import('esbuild');
  const { writeFileSync } = await import('node:fs');
  const { mkdir } = await import('node:fs/promises');
  const path = (await import('node:path')).default;
  const os = (await import('node:os')).default;
  const { pathToFileURL } = await import('node:url');
  const ROOT = path.resolve(import.meta.dirname, '..', '..');
  const OUT = path.join(os.tmpdir(), 'ember-test-bundle-fix200c');
  await mkdir(OUT, { recursive: true });
  const entryFile = path.join(OUT, 'entry.ts');
  writeFileSync(entryFile, [
    `export { setStore, setTransport, resyncRooms, getIdentity, rememberRoom } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/session.ts'))};`,
    `export { saveIdentity, newIdentity } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/identity.ts'))};`,
  ].join('\n'));
  await build({
    entryPoints: [entryFile], bundle: true, format: 'esm', platform: 'neutral',
    write: true, outfile: path.join(OUT, 'session.mjs'), logLevel: 'silent', loader: { '.json': 'json' },
  });
  const S = await import(pathToFileURL(path.join(OUT, 'session.mjs')).href + '?v=' + Date.now());
  const map = new Map();
  const store = { get: async (k) => (map.has(k) ? map.get(k) : null), set: async (k, v) => { map.set(k, v); } };
  S.setStore(store);
  const id0 = S.newIdentity('Tester');
  const roomRec = (over) => ({
    code: 'AAAA', seat: 'a', cursor: 5, turn: 'b', game: 'signal',
    lastAt: 1000, joinedAt: 1000, token: 'tok-old', ...over,
  });
  await S.saveIdentity(store, { ...id0, rooms: [roomRec({})] });

  // #27: surface advances cursor to 9 + turn 'a' while resync pull is in flight;
  // the stale pull (head 6) must not rewind either.
  S.setTransport({
    create: async () => 'AAAA', join: async () => ({}), send: async () => ({ seq: 0, head: 0 }),
    subscribe: () => () => {},
    pull: async () => {
      const id = await S.getIdentity();
      await S.rememberRoom(id, roomRec({ cursor: 9, turn: 'a', lastAt: 2000 }));
      return { code: 'AAAA', game: 'signal', seats: { a: 'x', b: 'y' }, turn: 'b', version: 6, head: 6, revealedSeats: [], events: [] };
    },
  });
  await S.resyncRooms();
  let stored = (await S.getIdentity()).rooms.find((r) => r.code === 'AAAA');
  check('#27 stale resync pull does not rewind cursor', stored.cursor === 9, stored);
  check('#27 stale resync pull does not clobber fresher turn', stored.turn === 'a', stored);

  // #28: token rotates (remembered fresh) while the resync pull 401s on the old one.
  S.setTransport({
    create: async () => 'AAAA', join: async () => ({}), send: async () => ({ seq: 0, head: 0 }),
    subscribe: () => () => {},
    pull: async () => {
      const id = await S.getIdentity();
      await S.rememberRoom(id, roomRec({ cursor: 9, turn: 'a', token: 'tok-fresh', lastAt: 3000 }));
      const e = new Error('seat token required');
      e.status = 401;
      throw e;
    },
  });
  const outcomes = await S.resyncRooms();
  stored = (await S.getIdentity()).rooms.find((r) => r.code === 'AAAA');
  check('#28 rotated token survives resync 401 on the old token', stored.token === 'tok-fresh', stored);
  check('#28 seat not marked lost when a fresh token exists', outcomes[0].seatLost === false, outcomes);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
