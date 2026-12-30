/**
 * Room store concurrency tests — per-room mutex + delete tombstone.
 *
 * Spine: two phones tapping at the same moment must both land (distinct seqs,
 * no lost move), and a deleted room must stay deleted — no in-flight persist,
 * late event, open SSE stream, or restart may resurrect it.
 *
 * Boots server/rooms.mjs on a scratch port + scratch store, exercises the
 * real HTTP surface, exits 1 on any failure.
 */

import { spawn } from 'node:child_process';
import { createServer, request } from 'node:http';
import { mkdtempSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) {
    pass++;
    console.log(`  ok  ${name}`);
  } else {
    fail++;
    console.log(`FAIL  ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`);
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();
const STORE = mkdtempSync(join(tmpdir(), 'ember-rooms-mutex-'));
const BASE = `http://127.0.0.1:${PORT}`;

let proc = null;
async function boot() {
  proc = spawn(process.execPath, ['server/rooms.mjs'], {
    env: { ...process.env, ROOM_PORT: String(PORT), ROOM_HOST: '127.0.0.1', ROOM_STORE: STORE, ROOM_RATE_LIMIT_PER_MIN: '0', ROOM_CREATE_LIMIT_PER_MIN: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/room/ZZZZ?seat=a`);
      if (r.status) return true;
    } catch { /* not up yet */ }
    await sleep(100);
  }
  return false;
}
async function stop() {
  if (!proc) return;
  const p = proc;
  proc = null;
  await new Promise((resolve) => {
    p.once('exit', resolve);
    p.kill();
    setTimeout(resolve, 3000).unref();
  });
}
const post = (path, body, token) => fetch(`${BASE}${path}`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', ...(token ? { 'x-room-token': token } : {}) },
  body: JSON.stringify(body),
});
const event = (code, seat, token, n) => post(
  `/room/${code}/events`,
  { senderId: `phone-${seat}`, event: { seat, type: 'move', payload: { n } } },
  token,
);

try {
  check('server boots', await boot());

  const { code } = await (await post('/room', { game: 'unknown' })).json();
  const a = await (await post(`/room/${code}/join`, { seat: 'a', senderId: 'phone-a' })).json();
  const b = await (await post(`/room/${code}/join`, { seat: 'b', senderId: 'phone-b' })).json();
  check('both seats seated', Boolean(a.token && b.token));

  // 20 simultaneous moves from both phones: every one lands, seqs distinct.
  const before = await (await fetch(`${BASE}/room/${code}?seat=a`, { headers: { 'x-room-token': a.token } })).json();
  const results = await Promise.all(Array.from({ length: 20 }, (_, n) =>
    event(code, n % 2 ? 'b' : 'a', n % 2 ? b.token : a.token, n).then(async (r) => ({ status: r.status, body: await r.json() }))));
  check('all 20 concurrent events accepted', results.every((r) => r.status === 200), results.map((r) => r.status));
  const seqs = results.map((r) => r.body.seq);
  check('concurrent seqs are distinct', new Set(seqs).size === 20, seqs);
  const after = await (await fetch(`${BASE}/room/${code}?seat=a`, { headers: { 'x-room-token': a.token } })).json();
  check('head advanced by exactly 20 (no lost move)', after.head === before.head + 20, { before: before.head, after: after.head });
  const landed = new Set(after.events.map((e) => e.payload?.n).filter((n) => n !== undefined));
  check('every concurrent payload is in the log', landed.size === 20, [...landed]);

  // A slow body must NOT hold the room (2026-12-30 #16): bodies are read
  // before the room lock, so a second move sent complete while the first
  // body is still arriving lands immediately; the slow move lands after it
  // completes. An unauthenticated slow-trickle previously locked the room
  // indefinitely.
  const slowBody = JSON.stringify({ senderId: 'phone-a', event: { seat: 'a', type: 'move', payload: { n: 'slow' } } });
  let slowResolve;
  const slowDone = new Promise((r) => { slowResolve = r; });
  const slowReq = request(`${BASE}/room/${code}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-room-token': a.token },
  }, (res) => {
    let data = '';
    res.on('data', (c) => { data += c; });
    res.on('end', () => slowResolve({ status: res.statusCode, body: JSON.parse(data) }));
  });
  slowReq.write(slowBody.slice(0, 10));
  await sleep(200);
  let secondSettled = false;
  const second = event(code, 'b', b.token, 'second').then(async (r) => {
    secondSettled = true;
    return { status: r.status, body: await r.json() };
  });
  await sleep(200);
  check('second move lands while the first body is still in flight', secondSettled);
  slowReq.end(slowBody.slice(10));
  const [slow, secondRes] = await Promise.all([slowDone, second]);
  check('both moves land, distinct seqs, complete request first', slow.status === 200 && secondRes.status === 200 && secondRes.body.seq < slow.body.seq,
    { slow: slow.body, second: secondRes.body });

  // Two phones racing for the same free seat: exactly one wins.
  const { code: code2 } = await (await post('/room', { game: 'unknown' })).json();
  const joins = await Promise.all([
    post(`/room/${code2}/join`, { seat: 'a', senderId: 'racer-1' }),
    post(`/room/${code2}/join`, { seat: 'a', senderId: 'racer-2' }),
  ]);
  const joinStatuses = joins.map((r) => r.status).sort();
  check('seat race has exactly one winner', joinStatuses[0] === 200 && joinStatuses[1] === 409, joinStatuses);

  // Delete: open SSE stream is told and closed, file gone, marker left,
  // and nothing afterwards (event/join/view) can bring the room back.
  const stream = await fetch(`${BASE}/room/${code}/stream?seat=a`, { headers: { 'x-room-token': a.token } });
  check('stream opens', stream.status === 200, stream.status);
  const reader = stream.body.getReader();
  const decoder = new TextDecoder();
  let streamText = '';
  const streamEnded = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return true;
      streamText += decoder.decode(value, { stream: true });
    }
  })();
  const del = await fetch(`${BASE}/room/${code}?seat=a`, { method: 'DELETE', headers: { 'x-room-token': a.token } });
  check('delete accepted', del.status === 200, del.status);
  const ended = await Promise.race([streamEnded, sleep(2000).then(() => false)]);
  check('delete closes the SSE stream', ended === true);
  check('stream was told the room is deleted', streamText.includes('"deleted":true'), streamText);
  check('room file gone, tombstone marker left',
    !existsSync(join(STORE, `${code}.json`)) && existsSync(join(STORE, `${code}.deleted`)));
  check('event after delete is 404', (await event(code, 'a', a.token, 'ghost')).status === 404);
  check('join after delete is 404',
    (await post(`/room/${code}/join`, { seat: 'a', senderId: 'ghost' })).status === 404);
  await sleep(300);
  check('no late persist resurrects the room file', !existsSync(join(STORE, `${code}.json`)));

  // Restart: even a room file a crash left beside the marker stays dead.
  await stop();
  writeFileSync(join(STORE, `${code}.json`), JSON.stringify({ code, game: 'mutex-test', seats: {}, log: [], version: 0 }));
  check('server reboots on the same store', await boot());
  const view = await fetch(`${BASE}/room/${code}?seat=a`, { headers: { 'x-room-token': a.token } });
  check('tombstoned room stays gone after restart', view.status === 404, view.status);
  check('crash-left room file swept on boot', !existsSync(join(STORE, `${code}.json`)));
  check('surviving room still loads after restart',
    existsSync(join(STORE, `${code2}.json`)));
} finally {
  await stop();
}

console.log(fail === 0 ? `\nROOMS MUTEX+TOMBSTONE PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exitCode = fail === 0 ? 0 : 1;
