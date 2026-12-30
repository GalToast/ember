#!/usr/bin/env node
/**
 * journey-env.mjs — task 478: the journey environment matrix, in one reversible script.
 *
 * WHY: a full journey run cannot be clean until EVERY port convention the journeys use
 * has a preview answering. ports.mjs is the single registry:
 *
 *   PREVIEW_PORT 4173   shared main preview (most journeys)
 *   STORE_PORT  8891    rooms store (server/rooms.mjs) — room / two-phone journeys
 *   ISOLATION_PORTS      per-suite dedicated previews (dialog-focus 4181, tower-rooms 5223, …)
 *
 * Isolation suites default to their OWN port (`process.env.BASE || ':<port>'`) and
 * run-journeys.mjs spawns each suite with `node tests/<f>` and NO BASE override — so an
 * isolation suite hits its registered port whether or not anything is listening there.
 * That is exactly run 12's lone real failure (tower-rooms: connection refused :5223) and
 * its skips (no store / no art precondition). This script removes the whole class: it
 * builds once (ROOM-BOUND, so room journeys wire to the store instead of falling back to
 * loopback and dying "no such room"), starts the store + main preview + every isolation
 * preview, waits until each answers, prints the matrix, then drives one full run-journeys
 * pass and tears everything down.
 *
 * REVERSIBLE BY CONSTRUCTION: only pids THIS script spawned are ever killed (taskkill
 * /PID /T on win32, child.kill elsewhere). Never a broad process-name kill. A manifest
 * records what was started so an interrupted run can still be cleaned with --down.
 *
 * Usage:
 *   node scripts/journey-env.mjs --run [--allow-dirty] [--only=<filter>] [--skip-build]
 *       build (room-bound) + start every server + matrix + one full run-journeys pass + verdict + teardown
 *   node scripts/journey-env.mjs --status
 *       probe + print the matrix, start NOTHING (safe any time)
 *   node scripts/journey-env.mjs --down
 *       tear down whatever a previous --up left behind (reads the manifest)
 *   node scripts/journey-env.mjs --up [--skip-build]
 *       build + start + matrix, leave running, write the manifest (then --down to clean)
 *
 * Exit codes: 0 clean · 1 environment failure (a server never answered) · 2 journey failure ·
 *             3 build failure · 4 usage.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PREVIEW_PORT, STORE_PORT, ISOLATION_PORTS, storeUrl } from './ports.mjs';
import { CANONICAL_VAPID } from './verify-live.mjs';

const args = new Set(process.argv.slice(2));
const argOf = (flag, dflt) => {
  const hit = process.argv.find((a) => a.startsWith(`${flag}=`));
  return hit ? hit.slice(flag.length + 1) : dflt;
};
const has = (flag) => args.has(flag);

const STORE_URL = storeUrl();                       // http://127.0.0.1:8891
const MAIN_BASE = `http://127.0.0.1:${PREVIEW_PORT}`; // http://127.0.0.1:4173
const VITE_BIN = 'node_modules/vite/bin/vite.js';
const MANIFEST = process.env.JOURNEY_ENV_MANIFEST || join(tmpdir(), 'ember-journey-env.json');

// ---- the matrix definition ---------------------------------------------------------------
const isoPorts = [...new Set(Object.values(ISOLATION_PORTS))].sort((a, b) => a - b);
const portToSuites = new Map();
for (const [suite, port] of Object.entries(ISOLATION_PORTS)) {
  const name = suite.replace(/^tests\//, '').replace(/^scripts\//, '').replace(/\.journey\.mjs$/, '').replace(/\.mjs$/, '');
  if (!portToSuites.has(port)) portToSuites.set(port, []);
  portToSuites.get(port).push(name);
}

// ---- helpers ------------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A live rooms store answers an unknown-room probe with 404/400 (rooms-qa.mjs's contract). */
const storeAlive = async (url) => {
  try {
    const r = await fetch(`${url}/room/AAAA?seat=a`, { signal: AbortSignal.timeout(2500) });
    return r.status === 404 || r.status === 400;
  } catch { return false; }
};

/** A live preview answers GET / with 2xx. */
const previewAlive = async (url) => {
  try {
    const r = await fetch(`${url}/`, { signal: AbortSignal.timeout(2500) });
    return r.ok;
  } catch { return false; }
};

/** Kill ONLY a child this script spawned (win32: take its tree down by exact pid). */
const killTree = (child) => {
  if (!child || child.killed || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill();
    }
  } catch { /* already gone */ }
};

const gitHead = () => {
  try {
    const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    const dirty = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout
      .split('\n').filter(Boolean).length;
    return dirty ? `${head} (${dirty} dirty)` : head;
  } catch { return 'unknown'; }
};

// ---- the spawned-process registry ----------------------------------------------------------
const spawned = [];          // { kind, port, url, child }
let storeDir = null;

const writeManifest = () => {
  try {
    writeFileSync(MANIFEST, JSON.stringify({
      head: gitHead(), startedAt: new Date().toISOString(), storeDir,
      servers: spawned.map((s) => ({ kind: s.kind, port: s.port, url: s.url, pid: s.child?.pid ?? null })),
    }, null, 2));
  } catch { /* best effort */ }
};

const teardown = () => {
  for (const s of spawned) killTree(s.child);
  spawned.length = 0;
  if (storeDir) { try { rmSync(storeDir, { recursive: true, force: true }); } catch { /* best effort */ } storeDir = null; }
  try { rmSync(MANIFEST, { force: true }); } catch { /* best effort */ }
};

// ---- build --------------------------------------------------------------------------------
const build = () => {
  if (has('--skip-build')) { console.log('build: --skip-build, using existing dist/'); return true; }
  if (!existsSync(VITE_BIN)) { console.error(`build: ${VITE_BIN} missing — run npm install first`); return false; }
  console.log(`build: room-bound (VITE_ROOMS_URL=${STORE_URL}) …`);
  const t0 = Date.now();
  const built = spawnSync('npm', ['run', 'build'], {
    // VITE_ROOMS_URL is inlined at build time; without it the app falls back to loopback
    // and every room journey fails "no such room" even with a healthy store (rooms-qa #13/#48).
    // VITE_VAPID_PUBLIC is the canonical push key — without it Rooms.svelte hides the push
    // surface and the push journeys crash on a missing toggle (verify-live.mjs).
    env: { ...process.env, VITE_ROOMS_URL: STORE_URL, VITE_VAPID_PUBLIC: process.env.VITE_VAPID_PUBLIC ?? CANONICAL_VAPID },
    stdio: ['ignore', 'pipe', 'pipe'], shell: true, encoding: 'utf8',
  });
  const ms = ((Date.now() - t0) / 1000).toFixed(1);
  if (built.status !== 0) {
    console.error(`build: FAILED (exit ${built.status}) after ${ms}s`);
    console.error((built.stderr || built.stdout || '').slice(-1200));
    return false;
  }
  const prov = (built.stdout || '').split('\n').filter((l) => /provenance|built in/i.test(l)).pop();
  console.log(`build: ok in ${ms}s${prov ? ` — ${prov.trim()}` : ''}`);
  return true;
};

// ---- start one server ---------------------------------------------------------------------
const waitAlive = async (check, url, label, budgetMs = 20000) => {
  const t0 = Date.now();
  for (let i = 0; i < budgetMs / 250; i++) {
    if (await check(url)) { const ms = Date.now() - t0; console.log(`  ✓ ${label} answering after ${ms} ms`); return true; }
    await sleep(250);
  }
  console.error(`  ✗ ${label} NEVER answered at ${url} within ${budgetMs} ms`);
  return false;
};

const startStore = async () => {
  storeDir = mkdtempSync(join(tmpdir(), 'ember-journey-env-'));
  const child = spawn(process.execPath, ['server/rooms.mjs'], {
    env: { ...process.env, ROOM_PORT: String(STORE_PORT), ROOM_STORE: storeDir },
    stdio: 'ignore', detached: false,
  });
  const rec = { kind: 'store', port: STORE_PORT, url: STORE_URL, child };
  spawned.push(rec);
  console.log(`store: starting on :${STORE_PORT} (data in ${storeDir})`);
  return waitAlive(storeAlive, STORE_URL, `store :${STORE_PORT}`, 15000);
};

const startPreview = async (port, label) => {
  if (!existsSync(VITE_BIN)) return false;
  const child = spawn(process.execPath, [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    stdio: 'ignore', detached: false,
  });
  const url = `http://127.0.0.1:${port}`;
  spawned.push({ kind: 'preview', port, url, child });
  return waitAlive(previewAlive, url, label, 20000);
};

// ---- the matrix ---------------------------------------------------------------------------
const printMatrix = async () => {
  const rows = [];
  rows.push({ port: STORE_PORT, role: 'rooms store', suites: ['(room / two-phone journeys)'], up: await storeAlive(STORE_URL) });
  rows.push({ port: PREVIEW_PORT, role: 'main preview', suites: ['(most journeys)'], up: await previewAlive(MAIN_BASE) });
  for (const port of isoPorts) {
    rows.push({ port, role: 'isolation preview', suites: portToSuites.get(port) ?? [], up: await previewAlive(`http://127.0.0.1:${port}`) });
  }
  console.log('\n=== journey environment matrix ===');
  const wPort = Math.max(...rows.map((r) => String(r.port).length));
  for (const r of rows) {
    const s = r.up ? 'UP  ' : 'DOWN';
    const suites = r.suites.length ? `  ← ${r.suites.join(', ')}` : '';
    console.log(`  [${s}] :${String(r.port).padEnd(wPort)}  ${r.role}${suites}`);
  }
  const down = rows.filter((r) => !r.up);
  console.log(`  ——— ${rows.length - down.length}/${rows.length} answering${down.length ? ` · DOWN: ${down.map((r) => r.port).join(', ')}` : ''}`);
  return down.length === 0;
};

// ---- modes --------------------------------------------------------------------------------
const modeStatus = async () => {
  console.log(`journey-env --status @ ${gitHead()}`);
  const ok = await printMatrix();
  process.exit(ok ? 0 : 1);
};

const modeDown = () => {
  let man = null;
  try { man = JSON.parse(readFileSync(MANIFEST, 'utf8')); } catch { /* no manifest */ }
  if (!man || !man.servers?.length) { console.log(`journey-env --down: nothing recorded in ${MANIFEST}`); process.exit(0); }
  console.log(`journey-env --down: killing ${man.servers.length} recorded pid(s) from ${man.startedAt}`);
  for (const s of man.servers) {
    if (!s.pid) continue;
    try {
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(s.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch { /* best effort */ }
  }
  if (man.storeDir) { try { rmSync(man.storeDir, { recursive: true, force: true }); } catch { /* best effort */ } }
  try { rmSync(MANIFEST, { force: true }); } catch { /* best effort */ }
  console.log('journey-env --down: done');
  process.exit(0);
};

const bringUp = async () => {
  if (!build()) return false;
  console.log(`\nbringing up the journey environment @ ${gitHead()}`);
  let ok = true;
  ok = (await startStore()) && ok;
  ok = (await startPreview(PREVIEW_PORT, `main preview :${PREVIEW_PORT}`)) && ok;
  // isolation previews: start all, report any that fail (a missing one = its suite connection-refuses)
  for (const port of isoPorts) {
    const label = `isolation :${port} (${(portToSuites.get(port) ?? []).join(',')})`;
    const up = await startPreview(port, label);
    ok = up && ok;
  }
  writeManifest();
  return ok;
};

const modeRun = async () => {
  process.on('exit', teardown);
  process.on('SIGINT', () => { teardown(); process.exit(130); });
  const up = await bringUp();
  const matrixOk = await printMatrix();
  if (!up || !matrixOk) {
    console.error('\njourney-env: environment INCOMPLETE — not running journeys against a dead matrix.');
    console.error('  (a DOWN port above is a suite that would connection-refuse; fix the server, re-run)');
    teardown();
    process.exit(1);
  }
  console.log('\n=== one full run-journeys pass ===');
  const runArgs = ['scripts/run-journeys.mjs'];
  const only = argOf('--only', '');
  if (only) runArgs.push(`--only=${only}`);
  if (has('--allow-dirty')) runArgs.push('--allow-dirty');
  const rc = spawnSync(process.execPath, runArgs, { stdio: 'inherit', encoding: 'utf8' }).status;
  console.log(`\njourney-env: run-journeys exit ${rc} @ ${gitHead()}`);
  teardown();
  process.exit(rc === 0 ? 0 : 2);
};

const modeUp = async () => {
  process.on('SIGINT', () => { teardown(); process.exit(130); });
  const up = await bringUp();
  await printMatrix();
  if (!up) { console.error('\njourney-env --up: environment INCOMPLETE'); teardown(); process.exit(1); }
  console.log(`\njourney-env --up: environment left RUNNING. manifest: ${MANIFEST}`);
  console.log(`  run journeys:  node scripts/run-journeys.mjs ${has('--allow-dirty') ? '--allow-dirty' : ''}`.trim());
  console.log(`  tear down:     node scripts/journey-env.mjs --down`);
  // keep the process (and its attached children) alive until Ctrl-C / --down
  await new Promise(() => {});
};

// ---- dispatch -----------------------------------------------------------------------------
if (has('--status')) await modeStatus();
else if (has('--down')) modeDown();
else if (has('--up')) await modeUp();
else if (has('--run')) await modeRun();
else {
  console.error('journey-env: choose a mode — --run | --up | --status | --down');
  process.exit(4);
}