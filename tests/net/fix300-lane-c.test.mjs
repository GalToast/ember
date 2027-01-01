/**
 * fix300 lane C (2026-12-30 third-hundred bugs #1, #11-13, #96-100):
 * rooms server/net — Host crash, realtime resubscribe after token rotation,
 * push TTL/presence/meaningful-only, GET/SSE caps, unilateral reset +
 * Tower replay bound, malformed pull/cursor/join-timeout, loopback listener
 * isolation + live references, boot TTL tiers / reseat mint bound / version
 * bumps, text/plain cross-origin + token-in-query.
 */
import { spawn } from 'node:child_process';
import { createServer, connect } from 'node:net';
import { mkdtempSync, existsSync, readFileSync, writeFileSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loopbackTransport, httpTransport, RoomClient } from '../../src/lib/net/transport.ts';
import { validateGameEvent } from '../../src/lib/net/validate.ts';
import { createRoom, join as joinSeat } from '../../src/lib/net/room.ts';
import { acceptedRoomLog, replayAsync, validateRoomTowerMove } from '../../src/lib/minigames/tower-async.ts';
import { replay } from '../../src/lib/minigames/tower-room.ts';

let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ROOT = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
async function waitTcp(port) {
  for (let i = 0; i < 60; i++) {
    const ok = await new Promise((resolve) => {
      const c = connect(port, '127.0.0.1');
      c.once('connect', () => { c.end(); resolve(true); });
      c.once('error', () => resolve(false));
    });
    if (ok) return true;
    await sleep(100);
  }
  return false;
}
function bootServer(env, extraArgs = []) {
  return (async () => {
    const port = await freePort();
    const store = env.ROOM_STORE ?? mkdtempSync(join(tmpdir(), 'ember-fix300-'));
    const proc = spawn(process.execPath, [...extraArgs, join(ROOT, 'server/rooms.mjs')], {
      cwd: ROOT,
      env: { ...process.env, ROOM_PORT: String(port), ROOM_HOST: '127.0.0.1', ROOM_STORE: store, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    proc.stdout.on('data', (d) => { log += d; });
    proc.stderr.on('data', (d) => { log += d; });
    const up = await waitTcp(port);
    return { port, store, proc, base: `http://127.0.0.1:${port}`, up, log: () => log };
  })();
}
async function stopServer(srv) {
  srv.proc.kill();
  await Promise.race([new Promise((r) => srv.proc.once('exit', r)), sleep(2000)]);
}
const post = (base, path, body, token) => fetch(`${base}${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { 'x-room-token': token } : {}) },
  body: JSON.stringify(body),
});

// ---- #96 unilateral reset: mid-game refused, over-run allowed, generic kept ----
{
  const seated = (game, log) => ({ ...joinSeat(joinSeat(createRoom('ABCD', game), 'a', 'alice').room, 'b', 'bob').room, log });
  const secret = [{ seq: 0, seat: 'a', type: 'secret', payload: { round: 0 }, at: 0 }];
  check('#96 signal mid-game reset refused (both seats)',
    !validateGameEvent(seated('signal', secret), 'a', 'reset', {}, 1).ok &&
    !validateGameEvent(seated('signal', secret), 'b', 'reset', {}, 1).ok);
  check('#96 trade mid-game reset refused',
    !validateGameEvent(seated('trade', secret), 'b', 'reset', {}, 1).ok);
  check('#96 tower mid-game reset refused',
    !validateGameEvent(seated('tower-async', [{ seq: 0, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: 'init', seed: 7 } } }, at: 0 }]), 'b', 'reset', {}, 1).ok);
  check('#96 unknown-game reset refused',
    !validateGameEvent(seated('unknown-x', secret), 'a', 'reset', {}, 1).ok);
  check('#96 generic room reset still legal',
    validateGameEvent(seated('unknown', [{ seq: 0, seat: 'a', type: 'move', payload: {}, at: 0 }]), 'b', 'reset', {}, 1).ok === true);
  const pulseLog = [{ seq: 0, seat: 'a', type: 'move', payload: { kind: 'start' }, at: 1000 }];
  check('#96 pulse reset refused during run',
    !validateGameEvent(seated('pulse', pulseLog), 'b', 'reset', {}, 2000).ok);
  check('#96 pulse reset allowed once run is over (abandoned/result)',
    validateGameEvent(seated('pulse', pulseLog), 'b', 'reset', {}, 1000 + 10 * 60 * 1000).ok === true);
  check('#96 reset on empty log still coalesces',
    validateGameEvent(seated('signal', []), 'a', 'reset', {}, 0).noop === true);
}

// ---- #96 Tower replay bound: incremental accepted log + segment validation ----
{
  // 20k-event room history across many redeal segments: validation must
  // touch only the last segment, not replay the whole log per candidate.
  const events = [];
  let seq = 0;
  const push = (seat, ev) => events.push({ seq: seq++, seat, type: 'move', payload: { tower: { by: seat, ev } }, at: seq });
  push('a', { type: 'init', seed: 7 });
  for (let seg = 0; seg < 2000; seg++) {
    for (let i = 0; i < 9; i++) push('a', { type: i % 2 ? 'resume' : 'pause' });
    push('a', { type: 'redeal', seed: 100 + seg });
  }
  const t0 = Date.now();
  const ok = validateRoomTowerMove(events, 'a', { type: 'pause' });
  const ms = Date.now() - t0;
  check('#96 tower candidate validation bounded on 20k history', ok === true && ms < 500, { ok, ms, n: events.length });

  // acceptedRoomLog is O(n) over 20k events. Pause/resume cycling no
  // longer fills the segment (fix300 #14): only init+pause+resume accept,
  // every later pause (no real move since resume) is refused.
  const spam = [{ seq: 0, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: 'init', seed: 7 } } }, at: 0 }];
  for (let i = 1; i < 20000; i++) {
    spam.push({ seq: i, seat: 'a', type: 'move', payload: { tower: { by: 'a', ev: { type: i % 2 ? 'pause' : 'resume' } } }, at: i });
  }
  const t1 = Date.now();
  const accepted = acceptedRoomLog(spam);
  check('#96/#14 acceptedRoomLog incremental (20k events, pause-cycle refused)',
    accepted.length === 3 && Date.now() - t1 < 2000, { len: accepted.length, ms: Date.now() - t1 });
  // Bounded replayAsync agrees with naive full replay on a redealt log.
  const log = acceptedRoomLog(events.slice(0, 30));
  check('#96 bounded replayAsync matches full replay',
    JSON.stringify(replayAsync(log)) === JSON.stringify(replay(log.map((m) => m.ev))));
}

// ---- #98 loopback: listener isolation + no live references ----
{
  const t = loopbackTransport();
  const code = await t.create('unknown', 'alice');
  const joined = await t.join(code, 'b', 'bob');
  joined.seats.a = 'mallory';
  joined.log.push({ seq: 99, seat: 'a', type: 'move', payload: {}, at: 0 });
  const got = t.get(code);
  got.seats.b = 'mallory';
  check('#98 join/get return clones, store uncorrupted',
    t.get(code).seats.a === 'alice' && t.get(code).seats.b === 'bob' && t.get(code).log.length === 0,
    t.get(code).seats);
  const payload = { n: 1 };
  await t.send(code, 'alice', { seq: -1, seat: 'a', type: 'move', payload, at: 0 });
  payload.n = 999;
  const pull = await t.pull(code, 'a', 0);
  pull.events[0].payload.n = 555;
  pull.seats.a = 'mallory';
  const pull2 = await t.pull(code, 'a', 0);
  check('#98 send/pull payloads and seats are clones',
    pull2.events[0].payload.n === 1 && pull2.seats.a === 'alice', pull2.events[0]);
  let second = 0;
  t.subscribe(code, 'a', () => { throw new Error('listener boom'); });
  t.subscribe(code, 'a', () => { second++; });
  let reported = 'ok';
  try {
    await t.send(code, 'alice', { seq: -1, seat: 'a', type: 'move', payload: { n: 2 }, at: 0 });
  } catch (e) { reported = String(e.message); }
  check('#98 throwing listener neither skips others nor fails committed send',
    reported === 'ok' && second === 1 && t.get(code).log.length === 2, { reported, second });
  let calls = 0;
  const fn = () => { calls++; };
  const un1 = t.subscribe(code, 'a', fn);
  t.subscribe(code, 'a', fn);
  un1();
  await t.send(code, 'alice', { seq: -1, seat: 'a', type: 'move', payload: { n: 3 }, at: 0 });
  check('#98 double-subscribe same fn: one unsubscribe leaves the other', calls === 1, calls);
}

// ---- #97 malformed pull / cursor gaps do not brick the client ----
{
  const good = (cursor) => ({
    code: 'ABCD', game: 'unknown', seats: { a: 'alice', b: 'bob' }, turn: null,
    version: 2, head: 2, revealedSeats: [],
    events: [
      { seq: 0, seat: 'a', type: 'move', payload: {}, at: 1 },
      { seq: 1, seat: 'b', type: 'move', payload: {}, at: 2 },
    ].filter((e) => e.seq >= cursor),
  });
  let mode = 'malformed';
  const transport = {
    create: async () => 'ABCD', join: async () => ({}), send: async () => ({ seq: 0, head: 1 }),
    subscribe: () => () => {},
    pull: async (_c, _s, cursor) => {
      if (mode === 'malformed') return { code: 'ABCD', game: 'x', seats: {}, turn: null, version: 0, head: 0, revealedSeats: [] };
      if (mode === 'gap' && cursor > 0) return { ...good(cursor), events: [], head: 5 };
      if (mode === 'gap') return { ...good(0), head: 2 };
      return good(cursor);
    },
  };
  const client = new RoomClient(transport, 'ABCD', 'a', 'alice');
  const fresh1 = await client.catchUp();
  check('#97 malformed pull: no throw, error noted, nothing consumed',
    fresh1.length === 0 && /malformed/.test(client.lastError ?? '') && client.head === 0,
    { lastError: client.lastError });
  mode = 'good';
  const fresh2 = await client.catchUp();
  check('#97 client recovers on next good pull (not bricked hydrated)',
    fresh2.length === 2 && client.head === 2 && client.events.length === 2, { fresh2: fresh2.length });
  mode = 'gap';
  const fresh3 = await client.catchUp();
  check('#97 gapped pull does not advance cursor past unseen events',
    fresh3.length === 0 && client.position.cursor === 2, client.position);
}

// ---- #97 join timeout: late token captured, seat not bricked ----
{
  const captured = [];
  const t = httpTransport({
    baseUrl: 'http://store.test',
    timeoutMs: 20,
    onToken: (code, seat, token) => captured.push([code, seat, token]),
    fetch: async () => {
      await sleep(80);
      return { ok: true, status: 200, json: async () => ({ seat: 'a', token: 'late-token', room: { code: 'ABCD' } }) };
    },
  });
  const outcome = await t.join('ABCD', 'a', 'alice').then(() => 'joined', (e) => String(e.message));
  check('#97 join still times out for the caller', /timed out/.test(outcome), outcome);
  await sleep(150);
  check('#97 late join token captured via onToken',
    captured.some(([c, s, tok]) => c === 'ABCD' && s === 'a' && tok === 'late-token'), captured);
}

// ---- #11 realtime resubscribe after error with the rotated token ----
{
  let currentToken = 'token-1';
  const urls = [];
  const sources = [];
  const t = httpTransport({
    baseUrl: 'http://store.test',
    tokenFor: () => currentToken,
    fetch: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    eventSource: (url) => {
      urls.push(url);
      const es = {
        closed: false, listeners: {},
        addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); },
        close() { this.closed = true; },
        fire(type) { for (const fn of this.listeners[type] ?? []) fn(); },
      };
      sources.push(es);
      return es;
    },
  });
  let news = 0;
  const unsub = t.subscribe('ABCD', 'a', () => { news++; });
  check('#11 initial stream carries current token', urls.length === 1 && urls[0].includes('token=token-1'), urls);
  sources[0].fire('ready');
  // Token rotates; store prunes the old stream -> error event.
  currentToken = 'token-2';
  sources[0].fire('error');
  await sleep(1300);
  check('#11 resubscribes after prune with rotated token',
    urls.length === 2 && urls[1].includes('token=token-2'), urls);
  sources[1].fire('change');
  check('#11 resubscribed stream delivers news', news === 2, news);
  unsub();
  sources[1].fire('error');
  await sleep(1200);
  check('#11 no resubscribe after unsubscribe', urls.length === 2, urls);
}

// ---- server: #1 host, #100 content-type/token-query, #97 cursor, #13 SSE cap,
//      #99 reseat bound + version bumps, #12 push ----
{
  const pushDir = mkdtempSync(join(tmpdir(), 'ember-fix300-push-'));
  const pushLog = join(pushDir, 'push.jsonl');
  const stub = join(pushDir, 'web-push-stub.mjs');
  writeFileSync(stub, `
import { appendFileSync } from 'node:fs';
export default {
  setVapidDetails() {},
  async sendNotification(sub, payload, opts) {
    appendFileSync(process.env.PUSH_LOG, JSON.stringify({ endpoint: sub.endpoint, opts }) + '\\n');
    if (sub.endpoint.includes('hang')) return new Promise(() => {});
    if (sub.endpoint.includes('gone')) { const e = new Error('gone'); e.statusCode = 410; throw e; }
    return { statusCode: 201 };
  },
};
`);
  const loader = join(pushDir, 'loader.mjs');
  writeFileSync(loader, `
export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'web-push') return { url: ${JSON.stringify(pathToFileURL(stub).href)}, shortCircuit: true };
  return nextResolve(specifier, context);
}
`);
  const srv = await bootServer({
    ROOM_RATE_LIMIT_PER_MIN: '0',
    ROOM_SSE_MAX_PER_SEAT: '2',
    ROOM_PUSH_TIMEOUT_MS: '300',
    VAPID_PUBLIC_KEY: 'BPubKey',
    VAPID_PRIVATE_KEY: 'fakePrivateKeyForTestOnly',
    PUSH_LOG: pushLog,
  }, ['--experimental-loader', pathToFileURL(loader).href]);
  try {
    check('#1 server boots', srv.up, srv.log());
    // #1 bad Host header must not crash the store.
    await new Promise((resolve) => {
      const c = connect(srv.port, '127.0.0.1', () => {
        c.write('GET /room/AAAA?seat=a HTTP/1.1\r\nHost: [::1\r\nConnection: close\r\n\r\n');
      });
      c.on('data', () => {});
      c.on('close', resolve);
      c.on('error', resolve);
      setTimeout(resolve, 2000).unref();
    });
    await sleep(200);
    const alive = await fetch(`${srv.base}/room/AAAA?seat=a`).catch(() => null);
    check('#1 bad Host header: store still alive', alive?.status === 404, alive?.status);

    // #100 text/plain simple request refused; JSON works.
    const plain = await fetch(`${srv.base}/room`, {
      method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ game: 'unknown', senderId: 'alice' }),
    });
    check('#100 text/plain create refused 415', plain.status === 415, plain.status);
    const created = await (await post(srv.base, '/room', { game: 'unknown', senderId: 'alice' })).json();
    const code = created.code;
    const aTok = created.token;
    const bJoin = await (await post(srv.base, `/room/${code}/join`, { seat: 'b', senderId: 'bob' })).json();
    const bTok = bJoin.token;
    check('#100 json create/join work', Boolean(code && aTok && bTok));

    // #100 token in query refused off-stream; header works; stream query works.
    const qPull = await fetch(`${srv.base}/room/${code}?seat=a&token=${aTok}`);
    check('#100 ?token= pull refused', qPull.status === 401, qPull.status);
    const hPull = await fetch(`${srv.base}/room/${code}?seat=a`, { headers: { 'x-room-token': aTok } });
    check('#100 header-token pull works', hPull.status === 200, hPull.status);
    const version0 = (await hPull.json()).version;

    // #97 fractional/negative cursor refused, not silently skipping.
    const frac = await fetch(`${srv.base}/room/${code}?seat=a&since=0.5`, { headers: { 'x-room-token': aTok } });
    const neg = await fetch(`${srv.base}/room/${code}?seat=a&since=-1`, { headers: { 'x-room-token': aTok } });
    check('#97 fractional/negative since refused 400', frac.status === 400 && neg.status === 400,
      { frac: frac.status, neg: neg.status });

    // #99 join rotation bumps version.
    const rotated = await (await post(srv.base, `/room/${code}/join`, { seat: 'a', senderId: 'alice', token: aTok })).json();
    const aTok2 = rotated.token;
    const pullAfterRotate = await (await fetch(`${srv.base}/room/${code}?seat=a`, { headers: { 'x-room-token': aTok2 } })).json();
    check('#99 token rotation bumps version', pullAfterRotate.version > version0,
      { version0, after: pullAfterRotate.version });

    // #99 reseat mint bounded per seat; oldest revoked; version bumps.
    const minted = [];
    for (let i = 0; i < 5; i++) {
      const m = await (await post(srv.base, `/room/${code}/reseat-mint`, { seat: 'b' }, aTok2)).json();
      minted.push(m.token);
    }
    const roomFile = JSON.parse(readFileSync(join(srv.store, `${code}.json`), 'utf8'));
    const pending = Object.keys(roomFile.reSeatTokens ?? {}).length;
    check('#99 reseat pending bounded (<=3 after 5 mints)', pending <= 3, pending);
    const claimOld = await post(srv.base, `/room/${code}/reseat-claim`, { token: minted[0], senderId: 'bob2' });
    check('#99 oldest reseat token revoked', claimOld.status === 400, claimOld.status);
    const versionBeforeClaim = (await (await fetch(`${srv.base}/room/${code}?seat=a`, { headers: { 'x-room-token': aTok2 } })).json()).version;
    check('#99 minting bumped version', versionBeforeClaim > pullAfterRotate.version,
      { before: pullAfterRotate.version, afterMints: versionBeforeClaim });
    const claimNew = await (await post(srv.base, `/room/${code}/reseat-claim`, { token: minted[4], senderId: 'bob2' })).json();
    check('#99 newest reseat token still claims', Boolean(claimNew.token), claimNew);
    const bTok2 = claimNew.token;

    // #13 SSE per-seat cap.
    const ctrls = [];
    const openStream = async (seat, tok) => {
      const ctrl = new AbortController();
      ctrls.push(ctrl);
      return fetch(`${srv.base}/room/${code}/stream?seat=${seat}&token=${tok}`, { signal: ctrl.signal }).catch((e) => e);
    };
    const s1 = await openStream('a', aTok2);
    const s2 = await openStream('a', aTok2);
    const s3 = await openStream('a', aTok2);
    check('#13 SSE streams open under cap (query token allowed on stream)',
      s1.status === 200 && s2.status === 200, { s1: s1.status, s2: s2.status });
    check('#13 SSE per-seat cap refuses excess 429', s3.status === 429, s3.status);
    for (const c of ctrls) c.abort();
    await sleep(200);

    // #12 push: meaningful + TTL; tap-kind skipped; presence skips; hang
    // does not delay others; gone pruned.
    const sub = (endpoint) => ({ endpoint, keys: { p256dh: 'BPub', auth: 'auth' } });
    await post(srv.base, `/room/${code}/subscribe`, { seat: 'b', senderId: 'bob2', subscription: sub('https://push.example/good') }, bTok2);
    await post(srv.base, `/room/${code}/events`, { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { n: 1 } } }, aTok2);
    await sleep(400);
    let pushes = existsSync(pushLog) ? readFileSync(pushLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    check('#12 meaningful event pushes with bounded TTL',
      pushes.length === 1 && pushes[0].opts?.TTL > 0 && pushes[0].opts.TTL <= 7 * 24 * 3600, pushes);
    await post(srv.base, `/room/${code}/events`, { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { kind: 'tap' } } }, aTok2);
    await sleep(300);
    pushes = readFileSync(pushLog, 'utf8').trim().split('\n').filter(Boolean);
    check('#12 realtime tap does not push', pushes.length === 1, pushes.length);
    // Presence: b holds a live stream.
    const bCtrl = new AbortController();
    const bStream = await fetch(`${srv.base}/room/${code}/stream?seat=b&token=${bTok2}`, { signal: bCtrl.signal });
    check('#12 presence stream opens', bStream.status === 200, bStream.status);
    await post(srv.base, `/room/${code}/events`, { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { n: 2 } } }, aTok2);
    await sleep(300);
    pushes = readFileSync(pushLog, 'utf8').trim().split('\n').filter(Boolean);
    check('#12 no push while other seat present on stream', pushes.length === 1, pushes.length);
    bCtrl.abort();
    await sleep(200);
    // Hung + gone endpoints alongside the good one.
    await post(srv.base, `/room/${code}/subscribe`, { seat: 'b', senderId: 'bob2', subscription: sub('https://push.example/hang') }, bTok2);
    await post(srv.base, `/room/${code}/subscribe`, { seat: 'b', senderId: 'bob2', subscription: sub('https://push.example/gone') }, bTok2);
    await post(srv.base, `/room/${code}/events`, { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { n: 3 } } }, aTok2);
    await sleep(600);
    pushes = readFileSync(pushLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const goodCount = pushes.filter((x) => x.endpoint.endsWith('/good')).length;
    check('#12 hung endpoint does not delay other devices', goodCount === 2, pushes.map((x) => x.endpoint));
    const afterFile = JSON.parse(readFileSync(join(srv.store, `${code}.json`), 'utf8'));
    const endpoints = (afterFile.subscriptions?.b ?? []).map((x) => x.endpoint);
    check('#12 gone (410) subscription pruned', !endpoints.some((e) => e.endsWith('/gone')), endpoints);
  } finally {
    await stopServer(srv);
  }
}

// ---- #13 GET rate cap ----
{
  const srv = await bootServer({ ROOM_RATE_LIMIT_PER_MIN: '0', ROOM_GET_LIMIT_PER_MIN: '5' });
  try {
    let statuses = [];
    for (let i = 0; i < 8; i++) {
      const r = await fetch(`${srv.base}/room/AAAA?seat=a`);
      statuses.push(r.status);
    }
    check('#13 GETs rate-capped per IP', statuses.slice(0, 5).every((s) => s === 404) && statuses.slice(5).every((s) => s === 429), statuses);
  } finally {
    await stopServer(srv);
  }
}

// ---- #99 boot sweep honours tiered TTLs ----
{
  const store = mkdtempSync(join(tmpdir(), 'ember-fix300-boot-'));
  const now = Date.now();
  const DAY = 24 * 3600 * 1000;
  const write = (code, room, ageMs) => {
    const f = join(store, `${code}.json`);
    writeFileSync(f, JSON.stringify(room));
    const t = new Date(now - ageMs);
    utimesSync(f, t, t);
  };
  // Empty (unseated) 2d old: EMPTY_TTL is 1h -> swept at boot.
  write('EMPTY1', { code: 'EMPTY1', game: 'signal', seats: {}, log: [], version: 0, revealedSeats: [] }, 2 * DAY);
  // Seated, never played, 10d old: NO_LOG_TTL is 7d -> swept at boot.
  write('SEATED', { code: 'SEATED', game: 'signal', seats: { a: 'alice' }, log: [], version: 1, revealedSeats: [], seatTokenHashes: { a: 'x' } }, 10 * DAY);
  // Played 10d ago: full TTL 30d -> survives.
  write('PLAYED', {
    code: 'PLAYED', game: 'signal', seats: { a: 'alice' }, version: 2, revealedSeats: [], seatTokenHashes: { a: 'x' },
    log: [{ seq: 0, seat: 'a', type: 'secret', payload: { round: 0 }, at: now - 10 * DAY }],
  }, 10 * DAY);
  const srv = await bootServer({ ROOM_STORE: store, ROOM_RATE_LIMIT_PER_MIN: '0' });
  try {
    check('#99 boot sweep removes tier-expired empty room', !existsSync(join(store, 'EMPTY1.json')));
    check('#99 boot sweep removes tier-expired seated-unplayed room', !existsSync(join(store, 'SEATED.json')));
    check('#99 boot sweep keeps played room inside full TTL', existsSync(join(store, 'PLAYED.json')));
  } finally {
    await stopServer(srv);
  }
}

console.log(fail === 0 ? `\nFIX300 LANE C PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exitCode = fail === 0 ? 0 : 1;
