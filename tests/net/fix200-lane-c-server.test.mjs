/**
 * fix200 lane C (2026-12-30 bugs #16-31), server half:
 *  #16 slow-body cannot lock a room, #17 evicted seat SSE closed,
 *  #18 create reserves creator seat, #19 reset spam coalesces,
 *  #20 periodic sweep + creation caps, #21 re-seat cannot take both seats,
 *  #22 unknown game/type rejected, #31 route suffix confusion 404s.
 * Spawns server/rooms.mjs on scratch ports/stores.
 */
import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0;
let fail = 0;
const check = (n, ok, d) => {
  ok ? pass++ : fail++;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

async function boot(env = {}) {
  const port = await freePort();
  const store = mkdtempSync(path.join(tmpdir(), 'ember-fix200c-'));
  const child = spawn(process.execPath, ['server/rooms.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env, ROOM_PORT: String(port), ROOM_HOST: '127.0.0.1', ROOM_STORE: store,
      ROOM_RATE_LIMIT_PER_MIN: '0', ROOM_CREATE_LIMIT_PER_MIN: '0', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100 && !log.includes('listening'); i++) await sleep(50);
  if (!log.includes('listening')) throw new Error(`server did not boot: ${log}`);
  const req = async (method, p, body, token) => {
    const r = await fetch(base + p, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { 'x-room-token': token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, body: await r.json().catch(() => ({})) };
  };
  return { child, base, store, req, port };
}

const main = await boot({ ROOM_BODY_TIMEOUT_MS: '500', ROOM_EMPTY_TTL_MS: '400', ROOM_SWEEP_MS: '100' });
try {
  const { req, base, store } = main;

  // ---- #18 create reserves the creator seat atomically ---------------------
  const created = await req('POST', '/room', { game: 'signal', senderId: 'creator' });
  check('#18 create returns code + reserved seat + token',
    created.status === 201 && created.body.seat === 'a' && Boolean(created.body.token), created);
  const code = created.body.code;
  const attacker = await req('POST', `/room/${code}/join`, { seat: 'a', senderId: 'attacker' });
  check('#18 attacker joining seat a before creator follow-up gets 409', attacker.status === 409, attacker);
  const creatorJoin = await req('POST', `/room/${code}/join`, { seat: 'a', senderId: 'creator', token: created.body.token });
  check('#18 creator follow-up join rotates and succeeds', creatorJoin.status === 200 && Boolean(creatorJoin.body.token), creatorJoin);
  const partner = await req('POST', `/room/${code}/join`, { seat: 'b', senderId: 'partner' });
  check('#18 partner still takes seat b', partner.status === 200, partner);

  // ---- #31 route suffix confusion ------------------------------------------
  const suffixJoin = await req('POST', `/room/${code}/join/extra`, { seat: 'a', senderId: 'creator', token: creatorJoin.body.token });
  check('#31 POST join/extra is 404, not a token rotation', suffixJoin.status === 404, suffixJoin);
  const stillValid = await req('GET', `/room/${code}?seat=a`, undefined, creatorJoin.body.token);
  check('#31 creator token unrotated by suffix join', stillValid.status === 200, stillValid.status);
  const suffixEvents = await req('POST', `/room/${code}/events/extra`,
    { senderId: 'creator', event: { seat: 'a', type: 'reset', payload: {} } }, creatorJoin.body.token);
  check('#31 POST events/extra is 404', suffixEvents.status === 404, suffixEvents);
  check('#31 GET unknown action is 404', (await req('GET', `/room/${code}/bogus?seat=a`, undefined, creatorJoin.body.token)).status === 404);

  // ---- #22 unknown game / bogus type ---------------------------------------
  check('#22 create with unknown game is 400', (await req('POST', '/room', { game: 'unknown-x', senderId: 'x' })).status === 400);
  const generic = await req('POST', '/room', { game: 'unknown', senderId: 'alice' });
  const gcode = generic.body.code;
  const gtoken = generic.body.token;
  const gbob = await req('POST', `/room/${gcode}/join`, { seat: 'b', senderId: 'bob' });
  const bogus = await req('POST', `/room/${gcode}/events`,
    { senderId: 'alice', event: { seat: 'a', type: 'bogus-type', payload: {} } }, gtoken);
  check('#22 bogus event type is 409, not appended', bogus.status === 409, bogus);

  // ---- #19 reset spam coalesces --------------------------------------------
  let noopCount = 0;
  for (let i = 0; i < 20; i++) {
    const r = await req('POST', `/room/${gcode}/events`,
      { senderId: 'alice', event: { seat: 'a', type: 'reset', payload: { junk: 'x'.repeat(500) } } }, gtoken);
    if (r.status === 200 && r.body.noop && r.body.head === 0) noopCount++;
  }
  check('#19 20 solo resets all coalesce, head stays 0', noopCount === 20, noopCount);
  const move = await req('POST', `/room/${gcode}/events`,
    { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { n: 1 } } }, gtoken);
  check('#19 a real move still lands', move.status === 200 && move.body.head === 1, move);
  const reset1 = await req('POST', `/room/${gcode}/events`,
    { senderId: 'bob', event: { seat: 'b', type: 'reset', payload: {} } }, gbob.body.token);
  check('#19 reset with live events appends one marker', reset1.status === 200 && reset1.body.head === 2 && !reset1.body.noop, reset1);
  const reset2 = await req('POST', `/room/${gcode}/events`,
    { senderId: 'alice', event: { seat: 'a', type: 'reset', payload: {} } }, gtoken);
  check('#19 immediate re-reset coalesces', reset2.body.noop === true && reset2.body.head === 2, reset2);

  // ---- #16 unauthenticated slow body cannot lock the room ------------------
  const slowBody = JSON.stringify({ senderId: 'mallory', event: { seat: 'a', type: 'move', payload: { n: 'slow' } } });
  let slowResolve;
  const slowDone = new Promise((r) => { slowResolve = r; });
  const slowReq = request(`${base}/room/${gcode}/events`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
  }, (res) => {
    let data = '';
    res.on('data', (c) => { data += c; });
    res.on('end', () => slowResolve({ status: res.statusCode, body: data }));
  });
  slowReq.on('error', (e) => slowResolve({ status: 0, body: String(e.message) }));
  slowReq.write(slowBody.slice(0, 10)); // then trickle: never finish promptly
  await sleep(100);
  const legit = await Promise.race([
    req('POST', `/room/${gcode}/events`, { senderId: 'alice', event: { seat: 'a', type: 'move', payload: { n: 2 } } }, gtoken),
    sleep(2000).then(() => ({ status: 'HUNG' })),
  ]);
  check('#16 legitimate move lands while slow body is in flight', legit.status === 200, legit);
  const slow = await Promise.race([slowDone, sleep(3000).then(() => ({ status: 'HUNG' }))]);
  check('#16 slow body is cut off with 408 at the deadline', slow.status === 408, slow);
  slowReq.destroy();

  // ---- #21 re-seat claim cannot give one sender both seats -----------------
  const mint = await req('POST', `/room/${gcode}/reseat-mint`, { seat: 'a' }, gbob.body.token);
  check('#21 mint for seat a by seat b holder', mint.status === 200 && Boolean(mint.body.token), mint);
  const claimBoth = await req('POST', `/room/${gcode}/reseat-claim`, { token: mint.body.token, senderId: 'bob' });
  check('#21 bob (holding b) cannot also claim a', claimBoth.status === 400, claimBoth);
  const claimNew = await req('POST', `/room/${gcode}/reseat-claim`, { token: mint.body.token, senderId: 'alice-2' });
  check('#21 failed claim did not consume the token; alice-2 claims a',
    claimNew.status === 200 && claimNew.body.seat === 'a' && Boolean(claimNew.body.token), claimNew);
  const viewB = await req('GET', `/room/${gcode}?seat=b`, undefined, gbob.body.token);
  check('#21 seats are distinct senders', viewB.body.seats?.a === 'alice-2' && viewB.body.seats?.b === 'bob', viewB.body.seats);

  // ---- #17 evicted seat SSE stream is closed on re-seat --------------------
  const stream = await fetch(`${base}/room/${gcode}/stream?seat=a`, { headers: { 'x-room-token': claimNew.body.token } });
  check('#17 stream opens for current seat a holder', stream.status === 200, stream.status);
  const reader = stream.body.getReader();
  const first = await reader.read();
  check('#17 stream ready event received', new TextDecoder().decode(first.value).includes('ready'));
  const streamEnded = (async () => {
    for (;;) {
      const { done } = await reader.read();
      if (done) return true;
    }
  })();
  const mint2 = await req('POST', `/room/${gcode}/reseat-mint`, { seat: 'a' }, gbob.body.token);
  const claim3 = await req('POST', `/room/${gcode}/reseat-claim`, { token: mint2.body.token, senderId: 'alice-3' });
  check('#17 re-seat to alice-3 succeeds', claim3.status === 200, claim3);
  const ended = await Promise.race([streamEnded, sleep(2500).then(() => false)]);
  check('#17 evicted seat stream closed, not left live', ended === true);
  check('#17 evicted token pull is 401', (await req('GET', `/room/${gcode}?seat=a`, undefined, claimNew.body.token)).status === 401);
  check('#17 new holder pull is 200', (await req('GET', `/room/${gcode}?seat=a`, undefined, claim3.body.token)).status === 200);

  // ---- #20 periodic sweep expires unseated rooms without a restart ---------
  const abandoned = await req('POST', '/room', { game: 'signal' }); // no senderId: unseated
  check('#20 unseated room created (legacy path)', abandoned.status === 201, abandoned);
  check('#20 unseated room file exists before sweep', existsSync(path.join(store, `${abandoned.body.code}.json`)));
  await sleep(900); // EMPTY_TTL 400ms + sweep every 100ms
  check('#20 unseated room swept while server runs (404, no restart)',
    (await req('GET', `/room/${abandoned.body.code}?seat=a`)).status === 404);
  check('#20 swept room file removed', !existsSync(path.join(store, `${abandoned.body.code}.json`)));
  check('#20 seated played room survives the sweep',
    (await req('GET', `/room/${gcode}?seat=b`, undefined, gbob.body.token)).status === 200);
} finally {
  main.child.kill('SIGTERM');
}

// ---- #20 creation caps: max rooms + per-IP create rate ---------------------
{
  const capped = await boot({ ROOM_MAX_ROOMS: '2' });
  try {
    check('#20 create 1 under cap', (await capped.req('POST', '/room', { game: 'signal', senderId: 'a1' })).status === 201);
    check('#20 create 2 under cap', (await capped.req('POST', '/room', { game: 'signal', senderId: 'a2' })).status === 201);
    check('#20 create past MAX_ROOMS is 503', (await capped.req('POST', '/room', { game: 'signal', senderId: 'a3' })).status === 503);
  } finally {
    capped.child.kill('SIGTERM');
  }
  const rated = await boot({ ROOM_CREATE_LIMIT_PER_MIN: '2' });
  try {
    await rated.req('POST', '/room', { game: 'signal', senderId: 'r1' });
    await rated.req('POST', '/room', { game: 'signal', senderId: 'r2' });
    check('#20 creation rate limit is stricter than write limit',
      (await rated.req('POST', '/room', { game: 'signal', senderId: 'r3' })).status === 429);
  } finally {
    rated.child.kill('SIGTERM');
  }
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
