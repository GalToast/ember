/**
 * Rooms server hardening (100-bug audit #9/#10/#20/#69).
 *
 *  #9  DELETE answered 200 even when neither the tombstone marker nor the
 *      unlink landed — the room resurrected on restart. Now: 500 + rollback.
 *  #10 loadAll resurrected tombstoned rooms from backup-copy files, and a
 *      malformed `{"code":"WXYZ"}` loaded, occupied the code, and could
 *      never be joined or deleted. Now: shape+filename checked, dead files
 *      removed at boot.
 *  #20 An oversized body destroyed the socket with no answer. Now: 413 JSON.
 *  #69 senderId / push-subscription fields were unbounded and persisted.
 *
 * Spawns its own store on a free port with a seeded temp ROOM_STORE.
 * Run: node --experimental-strip-types --no-warnings tests/net/rooms-server-hardening.test.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync, renameSync, writeFileSync, unlinkSync } from 'node:fs';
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

const storeDir = mkdtempSync(path.join(tmpdir(), 'ember-rooms-hardening-'));
const validRoom = (code) => ({
  code, game: 'signal', seats: {}, turn: null, log: [], version: 0,
  revealedSeats: [], seatTokenHashes: {}, reSeatTokens: {},
});
// Seed BEFORE boot: a tombstoned room + a backup copy of it, a malformed
// room, and one honest room that must still load.
writeFileSync(path.join(storeDir, 'ABCD.deleted'), String(Date.now()));
writeFileSync(path.join(storeDir, 'ABCD.json'), JSON.stringify(validRoom('ABCD')));
writeFileSync(path.join(storeDir, 'ABCD-copy.json'), JSON.stringify(validRoom('ABCD')));
writeFileSync(path.join(storeDir, 'WXYZ.json'), JSON.stringify({ code: 'WXYZ' }));
writeFileSync(path.join(storeDir, 'PQRS.json'), JSON.stringify(validRoom('PQRS')));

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

const req = async (method, p, body, token) => {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { 'x-room-token': token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

// Break/restore persistence the persist-rollback way: swap the store dir for
// a plain file so marker write + unlink both fail (works even as root).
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
  for (let i = 0; i < 100 && !serverLog.includes('listening'); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  check('server booted', serverLog.includes('listening'), serverLog);

  // ---- #10: tombstone/backup/malformed handling at boot -------------------
  check('tombstoned room file removed at boot', !existsSync(path.join(storeDir, 'ABCD.json')));
  check('backup-copy file removed at boot (no resurrection)', !existsSync(path.join(storeDir, 'ABCD-copy.json')));
  check('malformed room file removed at boot (code freed)', !existsSync(path.join(storeDir, 'WXYZ.json')));
  check('tombstoned room is gone over HTTP', (await req('GET', '/room/ABCD?seat=a')).status === 404);
  check('malformed room is gone over HTTP, not 401-forever', (await req('GET', '/room/WXYZ?seat=a')).status === 404);
  const seeded = await req('POST', '/room/PQRS/join', { seat: 'a', senderId: 'phone-a' });
  check('an honest seeded room still loads and joins', seeded.status === 200 && Boolean(seeded.body.token), seeded);

  // ---- #69: bounds on senderId / push fields ------------------------------
  const bigSender = await req('POST', '/room/PQRS/join', { seat: 'b', senderId: 'x'.repeat(60_000) });
  check('60k-char senderId refused', bigSender.status === 400, bigSender.status);
  const token = seeded.body.token;
  const junkSub = await req('POST', '/room/PQRS/subscribe', {
    seat: 'a', senderId: 'phone-a',
    subscription: { endpoint: 'https://push.example/' + 'x'.repeat(20_000), keys: { p256dh: 'k'.repeat(20_000), auth: 'a'.repeat(20_000) } },
  }, token);
  check('junk-sized push subscription refused', junkSub.status === 400, junkSub.status);
  const goodSub = await req('POST', '/room/PQRS/subscribe', {
    seat: 'a', senderId: 'phone-a',
    subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) } },
  }, token);
  check('a real-sized push subscription is accepted', goodSub.status === 200, goodSub);

  // ---- #20: oversized body gets a graceful 413, socket intact -------------
  const bigEvent = await req('POST', '/room/PQRS/events', {
    senderId: 'phone-a',
    event: { seat: 'a', type: 'move', payload: { blob: 'x'.repeat(200_000) } },
  }, token);
  check('oversized event body answered 413 JSON, not a reset socket',
    bigEvent.status === 413 && /too large/.test(bigEvent.body.error ?? ''), bigEvent);
  const bigCreate = await req('POST', '/room', { game: 'x'.repeat(200_000) });
  check('oversized create body answered 413, not silently created', bigCreate.status === 413, bigCreate);
  check('server still healthy after oversized bodies',
    (await req('GET', '/room/PQRS?seat=a', undefined, token)).status === 200);

  // ---- #9: DELETE must not lie when it cannot be made durable ------------
  breakPersist();
  const failedDelete = await req('DELETE', '/room/PQRS?seat=a', undefined, token);
  check('undurable DELETE answers 500, not a lying 200', failedDelete.status === 500, failedDelete);
  const stillThere = await req('GET', '/room/PQRS?seat=a', undefined, token);
  check('room rolled back in memory after failed DELETE', stillThere.status === 200, stillThere.status);
  restorePersist();
  const goodDelete = await req('DELETE', '/room/PQRS?seat=a', undefined, token);
  check('DELETE succeeds once persistence is back', goodDelete.status === 200, goodDelete);
  check('deleted room is gone', (await req('GET', '/room/PQRS?seat=a', undefined, token)).status === 404);
  check('tombstone marker persisted', existsSync(path.join(storeDir, 'PQRS.deleted')));
} finally {
  restorePersist();
  child.kill('SIGTERM');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
