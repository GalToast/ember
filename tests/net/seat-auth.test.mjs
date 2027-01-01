/**
 * Seat-token auth over real HTTP (50-audit #2): knowing the four-letter room
 * code and choosing ?seat=<partner> must NOT read or impersonate that seat.
 * The store issues a per-seat token at join (sha256-hashed at rest, never in
 * any view) and requires it — header, or query for the SSE stream which
 * cannot set headers — on poll, stream, and event append.
 *
 * Spawns its own store on a free port with a temp ROOM_STORE.
 * Run: node --experimental-strip-types --no-warnings tests/net/seat-auth.test.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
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
const sha256 = (s) => createHash('sha256').update(String(s)).digest('hex');

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const storeDir = mkdtempSync(path.join(tmpdir(), 'ember-seat-auth-'));
// legacy room (pre-token persisted shape): seat a held by dev-a, one secret, no token hashes
const LEGACY_CODE = 'LG17';
writeFileSync(path.join(storeDir, `${LEGACY_CODE}.json`), JSON.stringify({
  code: LEGACY_CODE, game: 'signal', seats: { a: 'dev-a' }, turn: null, version: 2, revealedSeats: [],
  log: [{ seq: 0, seat: 'a', type: 'secret', payload: { target: 'LEGACY-SECRET' }, at: Date.now() }],
}), 'utf8');

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const child = spawn(process.execPath, ['server/rooms.mjs'], {
  cwd: ROOT,
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: storeDir },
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

try {
  // wait for listen
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try { await fetch(`${BASE}/room/ZZZZ`); up = true; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  check('store is listening', up, serverLog.slice(-200));

  // create + join: tokens issued, distinct, long
  const created = await post('/room', {});
  const code = created.body.code;
  check('room created', created.status === 201 && !!code, created.body);
  const ja = await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-a' });
  const jb = await post(`/room/${code}/join`, { seat: 'b', senderId: 'dev-b' });
  const tokA = ja.body.token;
  const tokB = jb.body.token;
  check('join a issues a token', ja.status === 200 && typeof tokA === 'string' && tokA.length >= 32, ja.body);
  check('join b issues a distinct token', jb.status === 200 && typeof tokB === 'string' && tokB !== tokA, jb.body);
  check('join view carries no token hashes', !JSON.stringify(ja.body.room ?? {}).includes(sha256(tokA ?? '')) && !('seatTokenHashes' in (ja.body.room ?? {})), ja.body.room);

  // secret from A with token
  const send = (senderId, seat, type, payload, token) =>
    post(`/room/${code}/events`, { senderId, event: { seq: -1, seat, type, payload, at: Date.now() } }, token);
  const s1 = await send('dev-a', 'a', 'secret', { target: 'THE ANSWER' }, tokA);
  check('authed secret send works', s1.status === 200, s1.body);

  // the vuln: ?seat= without (or with the wrong) credential
  check('poll with NO token is 401', (await get(`/room/${code}?seat=a&since=0`)).status === 401);
  check('poll seat=a with WRONG token is 401', (await get(`/room/${code}?seat=a&since=0`, 'not-the-token')).status === 401);
  check('poll seat=b with A token is 401 (partner-seat read denied)', (await get(`/room/${code}?seat=b&since=0`, tokA)).status === 401);
  check('poll seat=a with its token is 200', (await get(`/room/${code}?seat=a&since=0`, tokA)).status === 200);
  const viewB = await get(`/room/${code}?seat=b&since=0`, tokB);
  check('partner view still redacts the secret (authed)', viewB.status === 200 && !JSON.stringify(viewB.body).includes('THE ANSWER'), viewB.body);
  check('poll response leaks no token or hash', !JSON.stringify(viewB.body).includes(tokB) && !JSON.stringify(viewB.body).includes(sha256(tokB)));

  // events: no token 401; right token + wrong sender 409 (append rule intact)
  check('event without token is 401', (await send('dev-a', 'a', 'move', {}, undefined)).status === 401);
  check('event with other seat token is 401', (await send('dev-b', 'a', 'move', {}, tokB)).status === 401);
  check('event with seat token but wrong sender is 409', (await send('dev-b', 'a', 'move', {}, tokA)).status === 409);

  // reclaim: same sender needs the token; success ROTATES it
  check('reclaim without token is 401', (await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-a' })).status === 401);
  const rec = await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-a', token: tokA });
  check('reclaim with token rotates it', rec.status === 200 && typeof rec.body.token === 'string' && rec.body.token !== tokA, rec.body);
  check('old token is dead after rotation', (await get(`/room/${code}?seat=a&since=0`, tokA)).status === 401);
  check('new token works', (await get(`/room/${code}?seat=a&since=0`, rec.body.token)).status === 200);
  check('stranger cannot take held seat', (await post(`/room/${code}/join`, { seat: 'a', senderId: 'dev-c' })).status === 409);

  // stream: unauthenticated rejected, authed (query token — EventSource cannot header) opens
  const noTok = await fetch(`${BASE}/room/${code}/stream?seat=b`);
  check('stream without token is 401', noTok.status === 401);
  await noTok.body?.cancel().catch(() => {});
  const tokNow = rec.body.token;
  const streamRes = await fetch(`${BASE}/room/${code}/stream?seat=a&token=${encodeURIComponent(tokNow)}`);
  check('stream with token opens', streamRes.status === 200 && (streamRes.headers.get('content-type') || '').includes('text/event-stream'));
  const reader = streamRes.body.getReader();
  const first = await reader.read();
  check('stream sends ready frame', new TextDecoder().decode(first.value).includes('ready'));
  await reader.cancel().catch(() => {});

  // legacy migration: pre-token persisted seat released, log intact, fresh token on rejoin
  const legPoll = await get(`/room/${LEGACY_CODE}?seat=a&since=0`);
  check('legacy room poll without token is 401', legPoll.status === 401, legPoll.body);
  const legJoin = await post(`/room/${LEGACY_CODE}/join`, { seat: 'a', senderId: 'dev-a' });
  check('legacy seat can be reclaimed fresh (released on load)', legJoin.status === 200 && typeof legJoin.body.token === 'string', legJoin.body);
  const legView = await get(`/room/${LEGACY_CODE}?seat=a&since=0`, legJoin.body.token);
  check('legacy log survives migration', JSON.stringify(legView.body).includes('LEGACY-SECRET'), legView.body.events);

  // --- A2 re-seat token: cleared-storage recovery (D3, 2026-12-18) ---
  {
    const mintNoAuth = await post(`/room/${code}/reseat-mint`, { seat: 'a' });
    check('re-seat-mint without a seat token is 401', mintNoAuth.status === 401, mintNoAuth.body);
    const mintWrong = await post(`/room/${code}/reseat-mint`, { seat: 'a' }, 'not-the-token');
    check('re-seat-mint with a wrong token is 401', mintWrong.status === 401, mintWrong.body);
    const mintBadSeat = await post(`/room/${code}/reseat-mint`, { seat: 'x' }, tokNow);
    check('re-seat-mint with a bad seat is 400', mintBadSeat.status === 400, mintBadSeat.body);

    const mintRes = await post(`/room/${code}/reseat-mint`, { seat: 'a' }, tokNow);
    check('re-seat-mint with the current seat token is 200', mintRes.status === 200, mintRes.body);
    const reSeatToken = mintRes.body.token;
    check('mint receipt is { token } only (no PII or hashes)',
      Object.keys(mintRes.body).join(',') === 'token' && typeof reSeatToken === 'string' && reSeatToken.length >= 32,
      { keys: Object.keys(mintRes.body) });
    const storedRaw = readFileSync(path.join(storeDir, `${code}.json`), 'utf8');
    check('re-seat token is stored hash-only (no plaintext on disk)',
      !storedRaw.includes(reSeatToken) && storedRaw.includes(sha256(reSeatToken)),
      { hasPlaintext: storedRaw.includes(reSeatToken) });

    const viewWithOldToken = await get(`/room/${code}?seat=a&since=0`, tokNow);
    check('minting does not kill the current seat token', viewWithOldToken.status === 200, viewWithOldToken.body);
    check('poll response leaks no re-seat token or store',
      !JSON.stringify(viewWithOldToken.body).includes(reSeatToken) && !('reSeatTokens' in viewWithOldToken.body), viewWithOldToken.body);

    const claimRes = await post(`/room/${code}/reseat-claim`, { token: reSeatToken, senderId: 'dev-a-new' });
    check('re-seat-claim with a valid token is 200', claimRes.status === 200, claimRes.body);
    const newToken = claimRes.body.token;
    check('claim returns seat and a fresh regular token only',
      Object.keys(claimRes.body).sort().join(',') === 'seat,token' && claimRes.body.seat === 'a' &&
      typeof newToken === 'string' && newToken.length >= 32 && newToken !== tokNow && newToken !== reSeatToken,
      { keys: Object.keys(claimRes.body), seat: claimRes.body.seat });
    check('new seat token works for the seat view', (await get(`/room/${code}?seat=a&since=0`, newToken)).status === 200);
    check('old seat token is dead after re-seat claim', (await get(`/room/${code}?seat=a&since=0`, tokNow)).status === 401);

    // partner secret must not leak through export (it is a view, not a side door)
    const jb2 = await post(`/room/${code}/join`, { seat: 'b', senderId: 'dev-b' });
    const tokB = jb2.body.token ?? jb.body.token;
    const secretPost = await post(`/room/${code}/events`,
      { senderId: 'dev-b', event: { seat: 'b', type: 'secret', payload: { target: 'PARTNER-SECRET' } } }, tokB);
    check('partner secret event accepted', secretPost.status === 200, secretPost.body);
    const exp = await get(`/room/${code}/export?seat=a`, newToken);
    check('export redacts partner unrevealed secret',
      exp.status === 200 && !JSON.stringify(exp.body).includes('PARTNER-SECRET'), exp.body.room?.log);
    check('export strips seat-token hashes and re-seat tokens',
      exp.status === 200 && !('seatTokenHashes' in (exp.body.room ?? {})) && !('reSeatTokens' in (exp.body.room ?? {})),
      { keys: Object.keys(exp.body.room ?? {}) });

    const secondClaim = await post(`/room/${code}/reseat-claim`, { token: reSeatToken, senderId: 'dev-x-other' });
    check('re-seat token is single-use (second claim is 400)', secondClaim.status === 400, secondClaim.body);
    const bogusClaim = await post(`/room/${code}/reseat-claim`, { token: 'bogus-reseat-token', senderId: 'dev-x-other' });
    check('bogus re-seat token is 400', bogusClaim.status === 400, bogusClaim.body);
    const missingClaim = await post(`/room/${code}/reseat-claim`, { token: reSeatToken });
    check('re-seat-claim without senderId is 400', missingClaim.status === 400, missingClaim.body);
  }

} finally {
  child.kill('SIGTERM');
  await new Promise((r) => child.once('exit', r));
  check('store process stopped', child.exitCode !== null || child.killed);
  void existsSync(storeDir);
}

console.log(fail === 0 ? `\nSEAT-AUTH PASS (${pass} assertions)` : `\nSEAT-AUTH FAIL (${fail} failed, ${pass} passed)`);
process.exit(fail ? 1 : 0);