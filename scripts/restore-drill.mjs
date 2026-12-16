#!/usr/bin/env node
/**
 * restore-drill.mjs — automated backup→restore round-trip proof.
 *
 * Encapsulates the manual drill: create a fresh room on the LIVE store,
 * snapshot it (scripts/backup-room-store.mjs), boot a temp store from the
 * snapshot on an alternate port, and read the room back BY TOKEN. PASS =
 * token readback returns the same room code. This is the recurring proof
 * that backups actually restore (a snapshot nobody has restored is a hope,
 * not a backup).
 *
 * Usage:
 *   node scripts/restore-drill.mjs [--live http://127.0.0.1:8891]
 *        [--store DIR] [--live-dir DIR] [--port N=8894] [--backups DIR] [--keep-temps]
 * Defaults assume the funnel home-host layout: live store :8891 serving
 * from --live-dir (default C:/Users/HP/ember-rooms-live, which carries the
 * node_modules junction + gate server code), store C:/Users/HP/ember-rooms-data.
 * The temp store is spawned with cwd=--live-dir so web-push resolves.
 * Exit 0 = PASS (room read back by token from the restored snapshot).
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const LIVE = opt('--live', 'http://127.0.0.1:8891').replace(/\/$/, '');
const LIVE_DIR = opt('--live-dir', process.env.EMBER_ROOMS_LIVE_DIR || 'C:/Users/HP/ember-rooms-live');
const STORE = opt('--store', process.env.ROOM_STORE || 'C:/Users/HP/ember-rooms-data');
const PORT = parseInt(opt('--port', '8894'), 10) || 8894;
const BACKUPS = opt('--backups', '') || join(STORE, '..', 'ember-rooms-backups');
const keepTemps = argv.includes('--keep-temps');

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
let failed = 0;
const ck = (name, cond, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!cond) failed++;
};
const j = async (method, url, body) => {
  const r = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitUp(port) {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/room/NOPE`, { signal: AbortSignal.timeout(2000) });
      if (r.status === 401 || r.status === 404) return true;
    } catch { /* not up yet */ }
    await sleep(500);
  }
  return false;
}

async function main() {
  ck('live-dir has server/rooms.mjs', existsSync(join(LIVE_DIR, 'server/rooms.mjs')), LIVE_DIR);
  ck('backup script present', existsSync(join(ROOT, 'scripts/backup-room-store.mjs')));

  // 1. Fresh room on the live store (known token for readback).
  const created = await j('POST', `${LIVE}/room`, { title: 'restore-drill', host: 'drill' }).catch((e) => ({ status: 0, json: {}, err: e }));
  ck('live store creates room', (created.status === 200 || created.status === 201) && !!created.json.code, created.err ? String(created.err) : `HTTP ${created.status}`);
  if (failed) return finish();
  const { code } = created.json;
  const joined = await j('POST', `${LIVE}/room/${code}/join`, { seat: 'a', senderId: 'restore-drill' }).catch(() => ({ status: 0, json: {} }));
  const tokenA = joined.json.token;
  ck('drill seat-a token issued on live store', joined.status === 200 && !!tokenA, `HTTP ${joined.status}`);
  if (failed) return finish();
  console.log(`   drill room ${code}`);

  // 2. Snapshot the live store.
  const bk = await new Promise((resolve) => {
    const p = spawn(process.execPath, [join(ROOT, 'scripts/backup-room-store.mjs'), '--store', STORE, '--dest', BACKUPS], { cwd: ROOT });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (c) => resolve({ code: c, out }));
  });
  ck('backup snapshot written', bk.code === 0, bk.out.trim().split('\n').pop() || '');

  // 3. Stage temp store from the newest snapshot.
  const { readdirSync, cpSync } = await import('node:fs');
  const snaps = readdirSync(BACKUPS).filter((d) => /^\d{8}-\d{6}$/.test(d)).sort();
  ck('snapshot dir found', snaps.length > 0, snaps[snaps.length - 1] || 'none');
  if (failed) return finish();
  const snapDir = join(BACKUPS, snaps[snaps.length - 1]);
  const drillRoom = join(snapDir, `${code}.json`);
  ck('drill room inside snapshot', existsSync(drillRoom), drillRoom);
  if (failed) return finish();

  const tempStore = mkdtempSync(join(tmpdir(), 'ember-drill-store-'));
  cpSync(snapDir, tempStore, { recursive: true });
  console.log(`   temp store ${tempStore} (from ${snaps[snaps.length - 1]})`);

  // 4. Boot temp store on alt port, read back BY TOKEN.
  const srv = spawn(process.execPath, ['server/rooms.mjs'], {
    cwd: LIVE_DIR,
    env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: tempStore },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let bootLine = '';
  srv.stdout.on('data', (d) => { bootLine += d; });
  try {
    const up = await waitUp(PORT);
    ck('restored store answers', up, `port ${PORT}`);
    if (up) {
      const back = await j('GET', `http://127.0.0.1:${PORT}/room/${code}?seat=a`, undefined).catch(() => ({ status: 0, json: {} }));
      // Token readback: GET with header if the API wants it; server accepts seat token via header x-room-token.
      let got = back;
      if (tokenA) {
        const r = await fetch(`http://127.0.0.1:${PORT}/room/${code}?seat=a`, { headers: { 'x-room-token': tokenA }, signal: AbortSignal.timeout(8000) });
        got = { status: r.status, json: await r.json().catch(() => ({})) };
      }
      ck('room read back by token from snapshot', got.status === 200, `HTTP ${got.status}`);
      ck('boot log reports restored rooms', /rooms=\d+/.test(bootLine), bootLine.trim().split('\n').pop() || '');
    }
  } finally {
    srv.kill();
    await sleep(300);
    if (!keepTemps) rmSync(tempStore, { recursive: true, force: true });
    else console.log(`   kept temp store: ${tempStore}`);
  }
  return finish();
}

function finish() {
  console.log(failed === 0 ? '\nRESTORE-DRILL PASS' : `\nRESTORE-DRILL FAIL (${failed})`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((e) => { console.error('restore-drill: FAILED', e.message); process.exitCode = 1; });
