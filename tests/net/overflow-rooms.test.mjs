/**
 * Overflow rooms/net regressions (third 100-bug audit overflow + earlier
 * rooms items): resync turn/parallelism, no-round reveal scope, Signal
 * waiting line, malformed store files, downsample cap, upsert token on
 * seat change, phantom seq-1 reset, probeOffset wild sample, fractional
 * since, loopback empty sender, listen unsubscribe, Cascade junk fields.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRoom, join as joinSeat, append, event, viewFor, since, REDACTED } from '../../src/lib/net/room.ts';
import { loopbackTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { downsampleStroke, MAX_WIRE_POINTS } from '../../src/lib/net/games/blind-draw-room.ts';
import { project as projectSignal, openRound, setGuess, waitingLine } from '../../src/lib/net/games/signal-room.ts';
import { probeOffset } from '../../src/lib/net/beat.ts';
import { newIdentity, upsertRoom } from '../../src/lib/net/identity.ts';
import { validateCascadeEvent, readySend, openSend, tapSend, revealSend, codeSeed } from '../../src/lib/net/games/cascade-room.ts';

let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };
const ev = (seq, seat, type, payload, at = 1000 + seq) => ({ seq, seat, type, payload, at });

// ---- no-round reveal publishes only no-round secrets ---------------------
{
  let room = createRoom('ABCD', 'unknown');
  room = joinSeat(room, 'a', 'dev-a').room;
  room = joinSeat(room, 'b', 'dev-b').room;
  room = append(room, event(room, 'a', 'secret', { round: 0, target: 'r0' }), 'dev-a').room;
  room = append(room, event(room, 'a', 'secret', { round: 2, target: 'r2' }), 'dev-a').room;
  room = append(room, event(room, 'a', 'secret', { target: 'generic' }), 'dev-a').room;
  room = append(room, event(room, 'a', 'reveal', { seat: 'a' }), 'dev-a').room;
  const wire = viewFor(room, 'b');
  check('no-round reveal does not publish round secrets', wire.log[0].payload === REDACTED && wire.log[1].payload === REDACTED, wire.log.map((e) => e.payload));
  check('no-round reveal still publishes the generic secret', wire.log[2].payload.target === 'generic', wire.log[2]);
}

// ---- fractional since never skips -----------------------------------------
{
  const room = { ...createRoom('ABCD'), log: [ev(0, 'a', 'move', {}), ev(1, 'b', 'move', {})] };
  check('fractional since floors instead of skipping seq 0', since(room, 0.5).length === 2, since(room, 0.5));
  check('negative/NaN since starts at 0', since(room, -3).length === 2 && since(room, NaN).length === 2);
}

// ---- loopback empty sender --------------------------------------------------
{
  const t = loopbackTransport();
  const code = await t.create('signal');
  let err = '';
  try { await t.join(code, 'a', ''); } catch (e) { err = String(e.message); }
  check('loopback join rejects empty senderId', /senderId/.test(err), err);
  err = '';
  try { await t.create('signal', ''); } catch (e) { err = String(e.message); }
  check('loopback create rejects empty senderId', /senderId/.test(err), err);
  await t.join(code, 'a', 'dev-a');
  err = '';
  try { await t.send(code, '', ev(-1, 'a', 'move', { round: 0, given: { heat: 1, pace: 1 } })); } catch (e) { err = String(e.message); }
  check('loopback send rejects empty senderId', /senderId/.test(err), err);
}

// ---- listen: second listener does not kill the first -----------------------
{
  const t = loopbackTransport();
  const code = await t.create('signal');
  await t.join(code, 'a', 'dev-a');
  await t.join(code, 'b', 'dev-b');
  const client = new RoomClient(t, code, 'a', 'dev-a');
  let first = 0, second = 0;
  const stopFirst = client.listen(() => first++);
  const stopSecond = client.listen(() => second++);
  const [given] = openRound(0, { heat: 8, pace: 2, closeness: 6 });
  await t.send(code, 'dev-a', ev(-1, 'a', given.type, given.payload));
  check('both listen() subscriptions fire', first === 1 && second === 1, { first, second });
  stopFirst();
  const [, secret] = openRound(0, { heat: 8, pace: 2, closeness: 6 });
  await t.send(code, 'dev-a', ev(-1, 'a', secret.type, secret.payload));
  check('unsubscribing the first does not kill the second', first === 1 && second === 2, { first, second });
  stopSecond();
}

// ---- phantom seq-1 reset -----------------------------------------------------
{
  const t = loopbackTransport();
  const code = await t.create('signal');
  await t.join(code, 'a', 'dev-a');
  const client = new RoomClient(t, code, 'a', 'dev-a');
  const out = await client.send('reset', {});
  check('reset on an empty log is a noop success', out.ok, out);
  check('no phantom seq-1 reset recorded in seen', client.events.length === 0, client.events);
}

// ---- downsample cap is a cap --------------------------------------------------
{
  const stroke = Array.from({ length: 4096 }, (_, i) => ({
    x: (i % 97) / 97, y: ((i * 37) % 89) / 89,
  }));
  // Force distinct bounding-box extremes away from sampled points.
  stroke[123] = { x: -1, y: 0.5 }; stroke[2345] = { x: 2, y: 0.5 };
  stroke[3456] = { x: 0.5, y: -1 }; stroke[678] = { x: 0.5, y: 2 };
  const wire = downsampleStroke(stroke);
  check(`downsample returns at most ${MAX_WIRE_POINTS} points`, wire.length <= MAX_WIRE_POINTS, wire.length);
  check('downsample keeps bounding-box extremes', wire.some((p) => p.x === -1) && wire.some((p) => p.x === 2) && wire.some((p) => p.y === -1) && wire.some((p) => p.y === 2));
}

// ---- Signal waiting line is not a tautology -----------------------------------
{
  const target = { heat: 8, pace: 2, closeness: 6 };
  const guesserWaiting = projectSignal([], 'b', 7);
  check('guesser waiting on the set is told so', waitingLine(guesserWaiting) === 'they have not set it yet', waitingLine(guesserWaiting));
  const [given, secret] = openRound(0, target);
  const opened = [ev(0, 'a', given.type, given.payload), ev(1, 'a', secret.type, secret.payload)];
  const psychicWaiting = projectSignal(opened, 'a', 7);
  check('psychic waiting on the read is told so', waitingLine(psychicWaiting) === 'waiting for them to read you', waitingLine(psychicWaiting));
  const guess = setGuess(0, { heat: 8, pace: 2, closeness: 5 });
  const guessed = [...opened, ev(2, 'b', guess.type, guess.payload)];
  const guesserReveal = projectSignal(guessed, 'b', 7);
  check('guesser waiting on the reveal is told so', waitingLine(guesserReveal) === 'waiting for them to open their meaning', waitingLine(guesserReveal));
}

// ---- probeOffset wild sample ----------------------------------------------------
{
  const wild = { clientAt: 1000, storeAt: 1000 + 998049, receivedAt: 1002 };
  const good = (base) => ({ clientAt: base, storeAt: base + 105, receivedAt: base + 10 });
  const offset = probeOffset([wild, good(2000), good(3000)]);
  check('one wild probe sample does not beat consistent ones', Math.abs(offset - 100) <= 1, offset);
  const stepped = probeOffset([{ clientAt: 5000, storeAt: 5000 + 998049, receivedAt: 4000 }, good(6000)]);
  check('received-before-sent sample is rejected, not clamped to rtt 0', Math.abs(stepped - 100) <= 1, stepped);
}

// ---- upsert keeps old token only for the same seat ------------------------------
{
  const base = { code: 'ABCD', seat: 'a', cursor: 0, turn: null, game: 'signal', lastAt: 1, joinedAt: 1, token: 'tok-a' };
  let id = upsertRoom(newIdentity('T'), base);
  id = upsertRoom(id, { ...base, seat: 'b', token: undefined, lastAt: 2 });
  check('seat change does not keep the old seat token', id.rooms[0].token === undefined, id.rooms[0]);
  id = upsertRoom(id, { ...base, seat: 'b', token: 'tok-b', lastAt: 3 });
  id = upsertRoom(id, { ...base, seat: 'b', token: undefined, lastAt: 4 });
  check('same-seat patch without token keeps the credential', id.rooms[0].token === 'tok-b', id.rooms[0]);
}

// ---- Cascade junk fields ----------------------------------------------------------
{
  const seed = codeSeed('ABCD');
  const events = [
    ev(0, 'a', 'move', readySend().payload),
    ev(1, 'b', 'move', readySend().payload),
    ev(2, 'a', 'move', openSend(0).payload),
  ];
  const tap = tapSend(0, 1, events[2].at + 10);
  check('clean cascade tap validates', validateCascadeEvent(events, ev(3, 'a', tap.type, tap.payload, events[2].at + 20), seed));
  check('cascade tap with junk field refused', !validateCascadeEvent(events, ev(3, 'a', tap.type, { ...tap.payload, junk: 'x'.repeat(1000) }, events[2].at + 20), seed));
  const withTap = [...events, ev(3, 'a', tap.type, tap.payload, events[2].at + 20)];
  const reveal = revealSend('a', 0, 1, tap.payload.tappedAt);
  const late = events[2].at + 60_000;
  check('cascade reveal with junk field refused', !validateCascadeEvent(withTap, ev(4, 'a', reveal.type, { ...reveal.payload, junk: 1 }, late), seed));
}

// ---- resync: parallel pulls + multi-step turn (bundled session) -------------------
{
  const { build } = await import('esbuild');
  const { writeFileSync, mkdirSync } = await import('node:fs');
  const path = (await import('node:path')).default;
  const { pathToFileURL } = await import('node:url');
  const ROOT = path.resolve(import.meta.dirname, '..', '..');
  const OUT = join(tmpdir(), 'ember-test-bundle-overflow-rooms');
  mkdirSync(OUT, { recursive: true });
  const entryFile = join(OUT, 'entry.ts');
  writeFileSync(entryFile, [
    `export { setStore, setTransport, resyncRooms, getIdentity } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/session.ts'))};`,
    `export { saveIdentity, newIdentity } from ${JSON.stringify(path.join(ROOT, 'src/lib/net/identity.ts'))};`,
  ].join('\n'));
  await build({ entryPoints: [entryFile], bundle: true, format: 'esm', platform: 'neutral', write: true, outfile: join(OUT, 'session.mjs'), logLevel: 'silent', loader: { '.json': 'json' } });
  const S = await import(pathToFileURL(join(OUT, 'session.mjs')).href + '?v=' + Date.now());
  const map = new Map();
  const store = { get: async (k) => (map.has(k) ? map.get(k) : null), set: async (k, v) => { map.set(k, v); } };
  S.setStore(store);
  const rec = (code, over = {}) => ({ code, seat: 'a', cursor: 0, turn: null, game: 'signal', lastAt: 1, joinedAt: 1, token: 'tok', ...over });
  await S.saveIdentity(store, { ...S.newIdentity('T'), rooms: [rec('AAAA'), rec('BBBB'), rec('CCCC')] });
  let inflight = 0, maxInflight = 0;
  S.setTransport({
    create: async () => 'AAAA', join: async () => ({}), send: async () => ({ seq: 0, head: 0 }), subscribe: () => () => {},
    pull: async (code, seat, cursor) => {
      inflight++; maxInflight = Math.max(maxInflight, inflight);
      await new Promise((r) => setTimeout(r, 60));
      inflight--;
      // AAAA: psychic (seat a, us) gave dials but the secret never landed —
      // multi-step action half-done, still OUR move. Last-mover flip said b.
      const events = code === 'AAAA' && cursor === 0
        ? [ev(0, 'a', 'move', { round: 0, given: { heat: 8, pace: 2 } })]
        : [];
      return { code, game: 'signal', seats: { a: 'x', b: 'y' }, turn: null, version: 1, head: events.length, revealedSeats: [], events };
    },
  });
  const outcomes = await S.resyncRooms();
  check('resync pulls rooms in parallel, not 15s/room sequential', maxInflight >= 3, maxInflight);
  check('resync outcomes keep room order', outcomes.map((o) => o.code).join() === 'AAAA,BBBB,CCCC', outcomes);
  check('multi-step turn: given-only psychic still owes the secret', outcomes[0].turn === 'a', outcomes[0]);
}

// ---- malformed store files ---------------------------------------------------------
{
  const ROOT = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const port = await new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
  const store = mkdtempSync(join(tmpdir(), 'ember-overflow-store-'));
  const now = Date.now();
  const roomJson = (code, log = []) => JSON.stringify({ code, game: 'hot-cold', seats: {}, log, version: 1 });
  writeFileSync(join(store, 'CORRUPT.json'), '{broken');
  writeFileSync(join(store, 'BADLOG.json'), roomJson('BADLOG', [{ seq: 9, seat: 'x', type: 'move', at: now }]));
  writeFileSync(join(store, 'lower.json'), roomJson('lower', [{ seq: 0, seat: 'a', type: 'move', payload: {}, at: now }]));
  writeFileSync(join(store, 'ABCD.json.1234.abcd.tmp'), 'litter');
  const srv = spawn(process.execPath, ['--experimental-strip-types', '--no-warnings', join(ROOT, 'server/rooms.mjs')], {
    cwd: ROOT,
    env: { ...process.env, ROOM_PORT: String(port), ROOM_HOST: '127.0.0.1', ROOM_STORE: store, ROOM_RATE_LIMIT_PER_MIN: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let bootLog = '';
  srv.stdout.on('data', (d) => { bootLog += d; });
  srv.stderr.on('data', (d) => { bootLog += d; });
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) {
      try { const r = await fetch(`http://127.0.0.1:${port}/room/NOPE?seat=a`); up = r.status === 404; } catch { /* booting */ }
      if (!up) await new Promise((r) => setTimeout(r, 200));
    }
    check('store boots with malformed files present', up, bootLog.slice(0, 200));
    check('corrupt JSON file cleaned up at boot', !existsSync(join(store, 'CORRUPT.json')));
    check('malformed-log file cleaned up at boot', !existsSync(join(store, 'BADLOG.json')));
    check('stale .tmp litter cleaned up at boot', !existsSync(join(store, 'ABCD.json.1234.abcd.tmp')));
    check('lowercase room normalized to canonical file', existsSync(join(store, 'LOWER.json')) && !existsSync(join(store, 'lower.json')));
    const lower = await fetch(`http://127.0.0.1:${port}/room/lower?seat=a`);
    check('lowercase room is reachable (401 token, not 404)', lower.status === 401, lower.status);
  } finally {
    srv.kill();
    await new Promise((r) => setTimeout(r, 300));
  }
}

console.log(`\noverflow-rooms: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
