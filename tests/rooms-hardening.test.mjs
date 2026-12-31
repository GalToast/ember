/**
 * Rooms store hardening tests (roadmap Phase 1.1): per-IP rate limit on write
 * endpoints + boot TTL sweep (expired room FILES deleted, not just skipped).
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, writeFileSync, existsSync } from 'node:fs';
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
const STORE = mkdtempSync(join(tmpdir(), 'ember-rooms-harden-'));
const BASE = `http://127.0.0.1:${PORT}`;

// Seed one expired room file (last log entry 31 days ago; TTL default 30d).
const expired = {
  code: 'OLD1', game: 'signal', seats: { a: 'dev-old' }, turn: 'b',
  log: [{ seq: 0, seat: 'a', type: 'say', payload: { text: 'ancient' }, at: Date.now() - 31 * 24 * 3600 * 1000, senderId: 'dev-old' }],
  version: 1, revealedSeats: [], seatTokenHashes: {},
};
writeFileSync(join(STORE, 'OLD1.json'), JSON.stringify(expired));
// And one fresh room file that must survive.
const fresh = {
  code: 'NEW1', game: 'signal', seats: { a: 'dev-new' }, turn: 'b',
  log: [{ seq: 0, seat: 'a', type: 'say', payload: { text: 'hi' }, at: Date.now() - 1000, senderId: 'dev-new' }],
  version: 1, revealedSeats: [], seatTokenHashes: {},
};
writeFileSync(join(STORE, 'NEW1.json'), JSON.stringify(fresh));

const proc = spawn(process.execPath, ['server/rooms.mjs'], {
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_HOST: '127.0.0.1', ROOM_STORE: STORE, ROOM_RATE_LIMIT_PER_MIN: '5' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let bootLog = '';
proc.stdout.on('data', (d) => { bootLog += d; });
const waitForServer = async () => {
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`${BASE}/room/NEW1?seat=a`); if (r.status) return true; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
};

try {
  check('server boots', await waitForServer());
  check('boot sweep deleted expired room file', !existsSync(join(STORE, 'OLD1.json')));
  check('fresh room file survives boot sweep', existsSync(join(STORE, 'NEW1.json')));
  check('boot sweep logged', /boot sweep removed 1/.test(bootLog), bootLog.slice(0, 120));

  // Rate limit: 5 POSTs allowed, 6th is 429 (limit=5/min/IP).
  let statuses = [];
  for (let i = 0; i < 7; i++) {
    const r = await fetch(`${BASE}/room`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    statuses.push(r.status);
  }
  check('first 5 POSTs allowed', statuses.slice(0, 5).every((s) => s === 201), statuses);
  check('6th+ POSTs rate-limited 429', statuses.slice(5).every((s) => s === 429), statuses);

  // GETs are not rate-limited by the write limiter.
  const g = await fetch(`${BASE}/room/ZZZZ?seat=a`);
  check('GET not rate-limited', g.status === 404, g.status);

  // #7 residual: DELETE + export attempts share the write window (counter is
  // already over the limit from the POST loop above) — token guessing throttled.
  const del = await fetch(`${BASE}/room/NEW1?seat=a`, { method: 'DELETE' });
  check('DELETE rate-limited (429 before token check)', del.status === 429, del.status);
  const exp = await fetch(`${BASE}/room/NEW1/export?seat=a`);
  check('export rate-limited (429 before token check)', exp.status === 429, exp.status);
} finally {
  await new Promise((resolve) => {
    proc.once('exit', resolve);
    proc.kill();
    setTimeout(resolve, 3000).unref();
  });
}
console.log(fail === 0 ? `\nROOMS HARDENING PASS (${pass} checks)` : `\n${fail} FAILED of ${pass + fail}`);
process.exitCode = fail === 0 ? 0 : 1;
