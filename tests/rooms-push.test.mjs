/**
 * Rooms push-subscription tests (top50-v2 #49 foundations).
 *
 * Spine: a seat can register a Web Push subscription (token-checked), it
 * persists in the room file, it NEVER leaks through a room view or the
 * export, and unsubscribe removes it. Sending is a no-op without VAPID env
 * (this boot has none) — appends must still succeed.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let pass = 0;
let fail = 0;
const check = (name, ok, detail) => {
  if (ok) { pass++; console.log(`  ok  ${name}`); }
  else { fail++; console.log(`FAIL  ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ''}`); }
};

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();
const STORE = mkdtempSync(join(tmpdir(), 'ember-rooms-push-'));
const BASE = `http://127.0.0.1:${PORT}`;
const proc = spawn(process.execPath, ['server/rooms.mjs'], {
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_HOST: '127.0.0.1', ROOM_STORE: STORE },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const waitForServer = async () => {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`${BASE}/room/ZZZZ?seat=a`); if (r.status) return true; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};
const SUB = { endpoint: 'https://push.example/abc', keys: { p256dh: 'BPubKey', auth: 'authsecret' } };

try {
  check('server boots', await waitForServer());
  const created = await (await fetch(`${BASE}/room`, { method: 'POST', body: '{}' })).json();
  const code = created.code;
  const a = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', body: JSON.stringify({ seat: 'a', senderId: 'phone-a' }) })).json();
  const b = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', body: JSON.stringify({ seat: 'b', senderId: 'phone-b' }) })).json();
  check('both seats joined', Boolean(a.token && b.token));

  const noTok = await fetch(`${BASE}/room/${code}/subscribe`, { method: 'POST', body: JSON.stringify({ seat: 'a', senderId: 'phone-a', subscription: SUB }) });
  check('subscribe refused without token', noTok.status === 401, noTok.status);

  const sub = await fetch(`${BASE}/room/${code}/subscribe`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-room-token': a.token },
    body: JSON.stringify({ seat: 'a', senderId: 'phone-a', subscription: SUB }),
  });
  check('subscribe accepted with token', sub.status === 200, sub.status);

  const file = JSON.parse(readFileSync(join(STORE, `${code}.json`), 'utf8'));
  check('subscription persisted in room file', file.subscriptions?.a?.some((s) => s.endpoint === SUB.endpoint));

  // Views must never leak subscriptions (pull + export).
  const pull = await (await fetch(`${BASE}/room/${code}?seat=a`, { headers: { 'x-room-token': a.token } })).json();
  check('pull view has no subscriptions key', !('subscriptions' in pull), Object.keys(pull));
  const exp = await (await fetch(`${BASE}/room/${code}/export?seat=a`, { headers: { 'x-room-token': a.token } })).json();
  check('export has no subscriptions', !('subscriptions' in (exp.room || {})), Object.keys(exp.room || {}));

  // Event append still works (send path is no-op without VAPID).
  const ev = await fetch(`${BASE}/room/${code}/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-room-token': b.token },
    body: JSON.stringify({ senderId: 'phone-b', event: { seat: 'b', type: 'say', payload: { text: 'hi' } } }),
  });
  check('event append works with subscription present', ev.status === 200, ev.status);

  // Re-subscribe same endpoint dedupes.
  await fetch(`${BASE}/room/${code}/subscribe`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-room-token': a.token },
    body: JSON.stringify({ seat: 'a', senderId: 'phone-a', subscription: SUB }),
  });
  const file2 = JSON.parse(readFileSync(join(STORE, `${code}.json`), 'utf8'));
  check('re-subscribe dedupes by endpoint', file2.subscriptions.a.length === 1, file2.subscriptions.a.length);

  // Unsubscribe with wrong seat token refused; right token removes.
  const wrong = await fetch(`${BASE}/room/${code}/unsubscribe`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-room-token': b.token },
    body: JSON.stringify({ seat: 'a', senderId: 'phone-b', endpoint: SUB.endpoint }),
  });
  check('unsubscribe for other seat refused', wrong.status === 401, wrong.status);
  const un = await fetch(`${BASE}/room/${code}/unsubscribe`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-room-token': a.token },
    body: JSON.stringify({ seat: 'a', senderId: 'phone-a', endpoint: SUB.endpoint }),
  });
  check('unsubscribe accepted', un.status === 200, un.status);
  const file3 = JSON.parse(readFileSync(join(STORE, `${code}.json`), 'utf8'));
  check('subscription removed from persisted room', (file3.subscriptions?.a ?? []).length === 0);
} finally {
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    proc.kill();
    setTimeout(resolve, 3000).unref();
  });
}
console.log(fail === 0 ? `\nROOMS PUSH PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exitCode = fail === 0 ? 0 : 1;
