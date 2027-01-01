/**
 * Rooms TTL boot-sweep pin (support #7): expired room FILES are deleted at
 * boot (not merely skipped), staleness = last log entry `at` for played
 * rooms, file mtime for empty-log rooms. Corrupt files never stop the boot.
 *
 * Semantics doc: docs/rooms-ttl.md. Restore interaction (drill-proven):
 * a plain `cp` refreshes mtime, so restored EMPTY-log rooms gain a fresh
 * 30d while logged rooms still expire by last-move time; `cp -p` preserves
 * both. Restoring an old backup therefore silently drops played rooms
 * older than TTL — pin that here instead of rediscovering it per incident.
 *
 * Hermetic: spawns server/rooms.mjs on ROOM_PORT=8899 with a temp store
 * and ROOM_TTL_MS=1d. Run: node --experimental-strip-types --no-warnings
 * tests/net/rooms-ttl-sweep.test.mjs
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdtempSync, writeFileSync, utimesSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
  });
}

const PORT = Number(process.env.ROOM_TEST_PORT) || await freePort();
const DAY = 86400000;
let pass = 0, fail = 0;
const check = (n, ok, d) => { ok ? pass++ : fail++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${n}${!ok && d !== undefined ? ' — ' + JSON.stringify(d) : ''}`); };

const store = mkdtempSync(join(tmpdir(), 'ember-ttl-'));
const now = Date.now();
const room = (code, log) => ({ code, game: 'hot-cold', seats: {}, log, version: 1 });
writeFileSync(join(store, 'OLDLOG.json'), JSON.stringify(room('OLDLOG', [{ seq: 0, seat: 'a', type: 'move', payload: {}, at: now - 10 * DAY }])));
writeFileSync(join(store, 'OLDEMPTY.json'), JSON.stringify(room('OLDEMPTY', [])));
utimesSync(join(store, 'OLDEMPTY.json'), new Date(now - 10 * DAY), new Date(now - 10 * DAY));
writeFileSync(join(store, 'FRESH.json'), JSON.stringify(room('FRESH', [{ seq: 0, seat: 'a', type: 'move', payload: {}, at: now }])));
writeFileSync(join(store, 'CORRUPT.json'), '{broken json');

const srv = spawn(process.execPath, [join(ROOT, 'server/rooms.mjs')], {
  cwd: ROOT,
  env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: store, ROOM_TTL_MS: String(DAY) },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let bootLog = '';
srv.stdout.on('data', (d) => { bootLog += d; });
srv.stderr.on('data', (d) => { bootLog += d; });

async function waitUp() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/room/NOPE`, { signal: AbortSignal.timeout(2000) });
      if (r.status === 404 || r.status === 401) return true;
    } catch { /* booting */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

try {
  const up = await waitUp();
  check('store boots despite corrupt file', up, bootLog.slice(0, 200));
  check('expired LOGGED room file deleted at boot', !existsSync(join(store, 'OLDLOG.json')));
  check('expired EMPTY room (old mtime) file deleted at boot', !existsSync(join(store, 'OLDEMPTY.json')));
  check('fresh room file survives', existsSync(join(store, 'FRESH.json')));
  check('corrupt file cleaned up at boot (overflow: malformed store files)', !existsSync(join(store, 'CORRUPT.json')));
  check('boot sweep reported', /boot sweep removed 2/.test(bootLog), bootLog.trim().split('\n').pop());
  const fresh = await fetch(`http://127.0.0.1:${PORT}/room/FRESH?seat=a`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  check('fresh room served (401 without token, not 404)', !!fresh && fresh.status === 401, fresh?.status);
} finally {
  srv.kill();
  await new Promise((r) => setTimeout(r, 300));
}

console.log(`rooms-ttl-sweep: ${pass} ok, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
