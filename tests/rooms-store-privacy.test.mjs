/**
 * Rooms store privacy tests — the server-held half of the privacy promise.
 *
 * Spine: what the store holds for a room must be deletable and exportable by
 * the couple themselves, and neither is possible without the seat token.
 *
 * Boots server/rooms.mjs on a scratch port + scratch store, exercises the
 * real HTTP surface, exits 1 on any failure.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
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

// 8795 is the documented dev PHP API port (`php -S 127.0.0.1:8795 -t .`;
// Vite proxies /api* there). Never hardcode it: a lane with PHP on that port
// makes waitForServer() see a PHP 404 as "server boots", then POSTs would hit
// PHP ('Not found: /room') -> JSON.parse SyntaxError + Node crash. Bind an
// ephemeral port (or ROOM_TEST_PORT when set explicitly) instead.
async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}
const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();
const STORE = mkdtempSync(join(tmpdir(), 'ember-rooms-privacy-'));
const BASE = `http://127.0.0.1:${PORT}`;

const proc = spawn(process.execPath, ['server/rooms.mjs'], {
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_HOST: '127.0.0.1', ROOM_STORE: STORE },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const waitForServer = async () => {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${BASE}/room/ZZZZ?seat=a`);
      if (r.status) return true;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

try {
  check('server boots', await waitForServer());

  // create + seat both players
  const created = await (await fetch(`${BASE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  const code = created.code;
  check('room created', /^[A-Z2-9]{4}$/.test(code), code);
  const a = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'a', senderId: 'phone-a' }) })).json();
  const b = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'b', senderId: 'phone-b' }) })).json();
  check('both seats get tokens', Boolean(a.token && b.token));

  // one event so the log is non-empty
  const ev = await fetch(`${BASE}/room/${code}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-room-token': a.token },
    body: JSON.stringify({ senderId: 'phone-a', event: { seat: 'a', type: 'move', payload: { text: 'hello' } } }),
  });
  check('event accepted', ev.status === 200, ev.status);

  // export without token is refused
  const noTok = await fetch(`${BASE}/room/${code}/export?seat=a`);
  check('export refused without token', noTok.status === 401, noTok.status);

  // export with token returns the full record, no token hashes
  const exported = await fetch(`${BASE}/room/${code}/export?seat=b`, { headers: { 'x-room-token': b.token } });
  const body = await exported.json();
  check('export allowed with token', exported.status === 200, exported.status);
  check('export holds the event log', body.room?.log?.some((e) => e.payload?.text === 'hello'));
  check('export never leaks token hashes', body.room && !('seatTokenHashes' in body.room));

  // delete without token is refused
  const delNo = await fetch(`${BASE}/room/${code}?seat=a`, { method: 'DELETE' });
  check('delete refused without token', delNo.status === 401, delNo.status);

  // delete with token removes map entry AND the persisted file
  const fileBefore = existsSync(join(STORE, `${code}.json`));
  const del = await fetch(`${BASE}/room/${code}?seat=a`, { method: 'DELETE', headers: { 'x-room-token': a.token } });
  const delBody = await del.json();
  check('delete allowed with token', del.status === 200 && delBody.deleted === true, delBody);
  check('store file existed before delete', fileBefore);
  check('store file gone after delete', !existsSync(join(STORE, `${code}.json`)));
  const after = await fetch(`${BASE}/room/${code}?seat=a`, { headers: { 'x-room-token': a.token } });
  check('room is gone', after.status === 404, after.status);

  // a second room survives a delete of the first (delete is scoped)
  const r2 = await (await fetch(`${BASE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  const survives = existsSync(join(STORE, `${r2.code}.json`));
  check('other rooms untouched', survives, readdirSync(STORE));

  // token from a deleted room is useless on a new room with the same code impossible (random), so just:
  const forged = await fetch(`${BASE}/room/${r2.code}?seat=a`, { method: 'DELETE', headers: { 'x-room-token': a.token } });
  check('old token does not delete another room', forged.status === 401, forged.status);
} finally {
  // wait for the child to actually exit so its teardown cannot race our exit code
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    proc.kill();
    setTimeout(resolve, 3000).unref();
  });
}

console.log(fail === 0 ? `\nROOMS STORE PRIVACY PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
// exitCode, not exit(): process.exit() with undici keep-alive handles open trips a
// libuv teardown assertion on Windows (the RC127 class). Let the loop drain.
process.exitCode = fail === 0 ? 0 : 1;
