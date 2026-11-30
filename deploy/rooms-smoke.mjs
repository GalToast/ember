#!/usr/bin/env node
/**
 * Is the deployed store healthy? Run this against any host before pointing a build at it.
 *
 * Checks the three things that actually break a deployment: the service answers, a room can be created, and a
 * secret never crosses to the other seat. That last one is the whole reason the server exists, so it is checked on
 * every deploy rather than trusted.
 */
const BASE = (process.env.ROOMS_URL ?? process.argv[2] ?? 'http://127.0.0.1:8891').replace(/\/$/, '');
const post = async (p, body) => {
  const r = await fetch(`${BASE}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};
let fail = 0;
const ok = (name, cond, detail) => { console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && detail !== undefined ? ' — ' + JSON.stringify(detail) : ''}`); if (!cond) fail++; };

const created = await post('/room', { game: 'smoke' });
ok('the store creates a room', created.status === 201 && /^[A-Z2-9]{4}$/.test(created.body.code ?? ''), created);
const code = created.body.code;

await post(`/room/${code}/join`, { seat: 'a', senderId: 'smoke-a' });
await post(`/room/${code}/join`, { seat: 'b', senderId: 'smoke-b' });
const secret = await post(`/room/${code}/events`, { senderId: 'smoke-a', event: { seq: -1, seat: 'a', type: 'secret', payload: { target: 'SMOKE-SECRET' }, at: Date.now() } });
ok('a secret can be appended', secret.status === 200, secret);

const viewB = await (await fetch(`${BASE}/room/${code}?seat=b&since=0`)).json();
ok('THE OTHER SEAT IS NOT SENT THE PAYLOAD', !JSON.stringify(viewB).includes('SMOKE-SECRET'), viewB.events?.[0]);
ok('the envelope survives so the partner knows something happened', viewB.events?.[0]?.type === 'secret', viewB.events?.[0]);

const viewA = await (await fetch(`${BASE}/room/${code}?seat=a&since=0`)).json();
ok('the author can read their own secret', viewA.events?.[0]?.payload?.target === 'SMOKE-SECRET', viewA.events?.[0]);

const bad = await post(`/room/${code}/events`, { senderId: 'smoke-b', event: { seq: -1, seat: 'a', type: 'move', payload: {}, at: Date.now() } });
ok('a device cannot move for the other seat', bad.status === 409, bad);

console.log(fail ? `\n  SMOKE FAILED (${fail})` : '\n  STORE SMOKE PASS');
/*
 * Set the exit code, then WAIT.
 *
 * `process.exit()` here kills the process while undici's keep-alive sockets are still closing, and libuv asserts
 * (`!(handle->flags & UV_HANDLE_CLOSING)`), which corrupts the exit code to 127 on Windows — measured twice. A smoke
 * test that passes and then exits 127 is worse than none: 127 reads as "command not found" in most scripts.
 */
process.exitCode = fail ? 1 : 0;
await new Promise((resolve) => setTimeout(resolve, 250));
