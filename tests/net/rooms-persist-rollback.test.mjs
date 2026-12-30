/**
 * Persist-failure rollback over real HTTP (audit bug 4).
 *
 * The store used to mutate the live room and `rooms.set` it BEFORE
 * `await persist(...)`, so a persist failure answered 400 while the mutation
 * stayed applied: a failed join still held the seat, a failed event still
 * landed in the log, and a failed token rotation locked out the holder who
 * never received the fresh token. Handlers now build the next state on a
 * clone and commit only after persist succeeds.
 *
 * Fault injection: swap the store directory for a plain file mid-run, so
 * persist's mkdir throws (EEXIST) — the same throw path as a full disk or IO
 * error, and it works even when the test runs as root (chmod would not).
 * GETs keep working throughout: they read the last committed state.
 *
 * Spawns its own store on a free port with a temp ROOM_STORE.
 * Run: node --experimental-strip-types --no-warnings tests/net/rooms-persist-rollback.test.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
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

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const storeDir = mkdtempSync(path.join(tmpdir(), 'ember-persist-rollback-'));
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const child = spawn(process.execPath, ['server/rooms.mjs'], {
  cwd: ROOT,
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: storeDir, ROOM_RATE_LIMIT_PER_MIN: '0' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
child.stdout.on('data', (d) => { serverLog += d; });
child.stderr.on('data', (d) => { serverLog += d; });

const post = async (p, body, token) => {
  const r = await fetch(BASE + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { 'x-room-token': token } : {}) },
    body: JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
const get = async (p, token) => {
  const r = await fetch(BASE + p, { headers: token ? { 'x-room-token': token } : {} });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

// Break/restore persistence without touching the running process's memory.
let broken = false;
const breakPersist = () => {
  renameSync(storeDir, `${storeDir}.bak`);
  writeFileSync(storeDir, 'not a directory', 'utf8');
  broken = true;
};
const restorePersist = () => {
  if (!broken) return;
  unlinkSync(storeDir);
  renameSync(`${storeDir}.bak`, storeDir);
  broken = false;
};

try {
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { await fetch(`${BASE}/room/ZZZZ`); up = true; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  check('store is listening', up, serverLog.slice(-200));

  // ---- baseline committed state -------------------------------------------------
  const code = (await post('/room', {})).body.code;
  const ja = await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-a' });
  const jb = await post(`/room/${code}/join`, { seat: 'b', senderId: 'dev-b' });
  const tokA = ja.body.token;
  const tokB = jb.body.token;
  check('baseline joins issue tokens', ja.status === 200 && jb.status === 200 && !!tokA && !!tokB);
  const send = (senderId, seat, payload, token) =>
    post(`/room/${code}/events`, { senderId, event: { seq: -1, seat, type: 'move', payload, at: Date.now() } }, token);
  const e1 = await send('dev-a', 'a', { n: 1 }, tokA);
  check('baseline event lands', e1.status === 200 && e1.body.head === 1, e1.body);
  const mint = await post(`/room/${code}/reseat-mint`, { seat: 'a' }, tokA);
  const reseatTok = mint.body.token;
  check('baseline re-seat mint works', mint.status === 200 && !!reseatTok, mint.body);

  // second room with seat b still free, for the failed-join checks
  const code2 = (await post('/room', {})).body.code;
  const j2a = await post(`/room/${code2}/join`, { seat: 'a', senderId: 'dev-a2' });
  check('second room seat a joined, b free', j2a.status === 200, j2a.body);

  // ---- persistence breaks: every mutation must fail AND not apply ---------------
  breakPersist();

  const cFail = await post('/room', {});
  check('create with broken persist is 400', cFail.status === 400 && !cFail.body.code, cFail.body);

  const joinFail = await post(`/room/${code2}/join`, { seat: 'b', senderId: 'dev-b2' });
  check('join with broken persist is 400', joinFail.status === 400, joinFail.body);
  const joinThird = await post(`/room/${code2}/join`, { seat: 'b', senderId: 'dev-c2' });
  check('failed join did not hold the seat (third party gets 400, not 409-taken)',
    joinThird.status === 400, joinThird.body);

  const reclaimFail = await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-a', token: tokA });
  check('reclaim/rotation with broken persist is 400', reclaimFail.status === 400, reclaimFail.body);
  const pollOld = await get(`/room/${code}?seat=a&since=0`, tokA);
  check('holder is NOT locked out: pre-rotation token still works',
    pollOld.status === 200, pollOld.body);

  const eventFail = await send('dev-a', 'a', { n: 2 }, tokA);
  check('event with broken persist is 400', eventFail.status === 400, eventFail.body);
  const pollAfter = await get(`/room/${code}?seat=a&since=0`, tokA);
  check('failed event did not land in the log',
    pollAfter.status === 200 && pollAfter.body.head === 1 &&
    !JSON.stringify(pollAfter.body.events).includes('"n":2'),
    { head: pollAfter.body.head, events: pollAfter.body.events });

  const mintFail = await post(`/room/${code}/reseat-mint`, { seat: 'a' }, tokA);
  check('re-seat mint with broken persist is 400', mintFail.status === 400, mintFail.body);

  const claimFail = await post(`/room/${code}/reseat-claim`, { token: reseatTok, senderId: 'dev-a-new' });
  check('re-seat claim with broken persist is 400', claimFail.status === 400, claimFail.body);
  check('failed claim did not rotate the seat (old token still works)',
    (await get(`/room/${code}?seat=a&since=0`, tokA)).status === 200);

  const subFail = await post(`/room/${code}/subscribe`, {
    seat: 'a', senderId: 'dev-a',
    subscription: { endpoint: 'https://push.example/x', keys: { p256dh: 'k', auth: 'a' } },
  }, tokA);
  check('subscribe with broken persist is 400', subFail.status === 400, subFail.body);

  // ---- persistence restored: retries land exactly once ---------------------------
  restorePersist();

  const joinRetry = await post(`/room/${code2}/join`, { seat: 'b', senderId: 'dev-c2' });
  check('seat b was free: a different sender joins after restore',
    joinRetry.status === 200 && joinRetry.body.room.seats.b === 'dev-c2', joinRetry.body);

  const eventRetry = await send('dev-a', 'a', { n: 2 }, tokA);
  check('event retry lands once at the next seq',
    eventRetry.status === 200 && eventRetry.body.seq === 1 && eventRetry.body.head === 2, eventRetry.body);

  const claimRetry = await post(`/room/${code}/reseat-claim`, { token: reseatTok, senderId: 'dev-a-new' });
  check('re-seat token was not consumed by the failed claim',
    claimRetry.status === 200 && !!claimRetry.body.token, claimRetry.body);
  check('old token dies only after the successful claim',
    (await get(`/room/${code}?seat=a&since=0`, tokA)).status === 401 &&
    (await get(`/room/${code}?seat=a&since=0`, claimRetry.body.token)).status === 200);

  const reclaim = await post(`/room/${code}/join`, { seat: 'b', senderId: 'dev-b', token: tokB });
  check('normal rotation still works after restore',
    reclaim.status === 200 && reclaim.body.token !== tokB, reclaim.body);
  check('rotated-out token is dead, fresh token works',
    (await get(`/room/${code}?seat=b&since=0`, tokB)).status === 401 &&
    (await get(`/room/${code}?seat=b&since=0`, reclaim.body.token)).status === 200);

  const sub = await post(`/room/${code}/subscribe`, {
    seat: 'b', senderId: 'dev-b',
    subscription: { endpoint: 'https://push.example/x', keys: { p256dh: 'k', auth: 'a' } },
  }, reclaim.body.token);
  check('subscribe works after restore', sub.status === 200, sub.body);

  const cOk = await post('/room', {});
  check('create works after restore', cOk.status === 201 && !!cOk.body.code, cOk.body);
} finally {
  restorePersist();
  child.kill('SIGTERM');
  await new Promise((r) => child.once('exit', r));
  check('store process stopped', child.exitCode !== null || child.killed);
}

console.log(fail === 0 ? `\nPERSIST-ROLLBACK PASS (${pass} assertions)` : `\nPERSIST-ROLLBACK FAIL (${fail} failed, ${pass} passed)`);
process.exit(fail ? 1 : 0);
