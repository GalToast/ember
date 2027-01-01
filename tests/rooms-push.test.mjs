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
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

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
  const created = await (await fetch(`${BASE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
  const code = created.code;
  const a = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'a', senderId: 'phone-a' }) })).json();
  const b = await (await fetch(`${BASE}/room/${code}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'b', senderId: 'phone-b' }) })).json();
  check('both seats joined', Boolean(a.token && b.token));

  const noTok = await fetch(`${BASE}/room/${code}/subscribe`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'a', senderId: 'phone-a', subscription: SUB }) });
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
    body: JSON.stringify({ senderId: 'phone-b', event: { seat: 'b', type: 'move', payload: { text: 'hi' } } }),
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
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    proc.kill();
    setTimeout(resolve, 3000).unref();
  });
}

// VAPID configured but the web-push module unavailable (bare checkout / no
// node_modules): the server must still boot, keep storing subscriptions, and
// append events — pings just are not transmitted, logged once rather than
// faked. A second, VAPID-flavoured boot pins that no-op (top50-v2 #49 /
// R5 #38: never leave a dormant path that claims to send).
{
  const PORT2 = await freePort();
  const STORE2 = mkdtempSync(join(tmpdir(), 'ember-rooms-push-vapid-'));
  const LOADER2 = join(STORE2, 'no-web-push-loader.mjs');
  writeFileSync(LOADER2, `export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'web-push') throw new Error('web-push intentionally unavailable');
  return nextResolve(specifier, context);
}
`);
  const proc2 = spawn(process.execPath, ['--experimental-loader', pathToFileURL(LOADER2).href, 'server/rooms.mjs'], {
    env: {
      ...process.env,
      ROOM_PORT: String(PORT2), ROOM_HOST: '127.0.0.1', ROOM_STORE: STORE2,
      VAPID_PUBLIC_KEY: 'BPubKey', VAPID_PRIVATE_KEY: 'f8akePrivateKeyForTestOnly', VAPID_SUBJECT: 'mailto:test@example.com',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log2 = '';
  proc2.stdout.on('data', (d) => { log2 += d; });
  proc2.stderr.on('data', (d) => { log2 += d; });
  try {
    check('server boots with VAPID keys set', await (async () => {
      for (let i = 0; i < 50; i++) {
        try { const r = await fetch(`http://127.0.0.1:${PORT2}/room/ZZZZ?seat=a`); if (r.status) return true; } catch { /* not up */ }
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    })());
    const created2 = await (await fetch(`http://127.0.0.1:${PORT2}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    const a2 = await (await fetch(`http://127.0.0.1:${PORT2}/room/${created2.code}/join`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'a', senderId: 'phone-a' }),
    })).json();
    const b2 = await (await fetch(`http://127.0.0.1:${PORT2}/room/${created2.code}/join`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seat: 'b', senderId: 'phone-b' }),
    })).json();
    const sub2 = await fetch(`http://127.0.0.1:${PORT2}/room/${created2.code}/subscribe`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-room-token': a2.token },
      body: JSON.stringify({ seat: 'a', senderId: 'phone-a', subscription: SUB }),
    });
    check('subscribe still accepted with VAPID set', sub2.status === 200, sub2.status);
    const ev2 = await fetch(`http://127.0.0.1:${PORT2}/room/${created2.code}/events`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-room-token': b2.token },
      body: JSON.stringify({ senderId: 'phone-b', event: { seat: 'b', type: 'move', payload: { text: 'hi' } } }),
    });
    check('event append works while send path is a no-op', ev2.status === 200, ev2.status);
    for (let i = 0; i < 20 && !/VAPID keys are set but web-push is unavailable/.test(log2); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    check('missing web-push logs one-time warning', /VAPID keys are set but web-push is unavailable/.test(log2), log2.slice(0, 240));
  } finally {
    await new Promise((resolve) => {
      proc2.once('exit', resolve);
      proc2.kill();
      setTimeout(resolve, 3000).unref();
    });
  }
}

console.log(fail === 0 ? `\nROOMS PUSH PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exitCode = fail === 0 ? 0 : 1;
