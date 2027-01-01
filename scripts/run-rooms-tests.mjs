#!/usr/bin/env node
/**
 * Rooms/net test runner (#84).
 *
 * `test:rooms` used to be a hardcoded `&&` chain in package.json. Five
 * suites (cascade-room, pulse-room, room-redaction-fuzz, room-reset,
 * rooms.server) existed on disk and ran NOWHERE — adding a suite meant
 * editing a JSON string, which is exactly how they were orphaned.
 *
 * Here the suite list is DISCOVERED: every tests/net/*.test.mjs runs, so a
 * new suite is covered by construction. rooms.server.test.mjs needs a live
 * store over HTTP; this runner spawns one on a free port with a temp store
 * dir (never the repo's .rooms) and points ROOM_URL at it, so the server
 * suite is part of the gate instead of a manual ritual.
 *
 *   node scripts/run-rooms-tests.mjs          run all discovered suites
 *   node scripts/run-rooms-tests.mjs --list   print the discovered list
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STRIP = ['--experimental-strip-types', '--no-warnings'];

export function discoverRoomsTests(root = ROOT) {
  return readdirSync(path.join(root, 'tests', 'net'))
    .filter((f) => f.endsWith('.test.mjs'))
    .sort()
    .map((f) => `tests/net/${f}`);
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const suites = discoverRoomsTests();
  if (process.argv.includes('--list')) {
    for (const s of suites) console.log(s);
    console.log(`# ${suites.length} rooms suite(s) discovered`);
    process.exit(0);
  }
  if (suites.length === 0) {
    console.error('FAIL: no tests/net/*.test.mjs discovered — refusing a green run of nothing');
    process.exit(1);
  }

  // Free port for the throwaway store (rooms.server.test.mjs talks HTTP).
  const port = await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
  const storeDir = mkdtempSync(path.join(tmpdir(), 'ember-rooms-store-'));
  const store = spawn(process.execPath, [...STRIP, 'server/rooms.mjs'], {
    cwd: ROOT,
    env: {
      ...process.env,
      ROOM_PORT: String(port),
      ROOM_HOST: '127.0.0.1',
      ROOM_STORE: storeDir,
      ROOM_RATE_LIMIT_PER_MIN: '0',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let storeLog = '';
  store.stdout.on('data', (d) => { storeLog += d; });
  store.stderr.on('data', (d) => { storeLog += d; });

  const cleanup = () => {
    try { store.kill(); } catch { /* already gone */ }
    rmSync(storeDir, { recursive: true, force: true });
  };

  // Wait until the store answers (a missing room 404s with "no such room").
  const base = `http://127.0.0.1:${port}`;
  let up = false;
  for (let i = 0; i < 50 && !up; i++) {
    try {
      const r = await fetch(`${base}/room/AAAA?seat=a`);
      up = (await r.text()).includes('no such room');
    } catch { /* not yet */ }
    if (!up) await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) {
    console.error(`FAIL: room store never answered on ${base}\n${storeLog}`);
    cleanup();
    process.exit(1);
  }

  let ran = 0;
  for (const suite of suites) {
    const t0 = Date.now();
    const run = spawnSync(process.execPath, [...STRIP, suite], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, ROOM_URL: base },
    });
    ran++;
    if (run.status !== 0) {
      console.error(`\nROOMS RUN FAIL — ${ran - 1}/${suites.length} passed, ${suite} exited ${run.status}`);
      cleanup();
      process.exit(run.status ?? 1);
    }
    console.log(`  ✓ ${suite} ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
  cleanup();
  console.log(`\nALL ROOMS SUITES PASS — ${suites.length}/${suites.length}`);
}
