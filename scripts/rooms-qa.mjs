#!/usr/bin/env node
/**
 * The two-phone gate, as one command.
 *
 * The three two-phone journeys need two things the ordinary journeys do not: a RUNNING STORE and a build made with
 * VITE_ROOMS_URL pointing at it. Without both, the app falls back to loopback, each browser context gets its own
 * private room table, and the journeys "pass" while testing nothing about the wire — which is exactly the false green
 * this script exists to prevent.
 *
 *   node scripts/rooms-qa.mjs                 # use an already-running store, current build
 *   node scripts/rooms-qa.mjs --build         # rebuild with VITE_ROOMS_URL first
 *   node scripts/rooms-qa.mjs --spawn-store   # start a private store on a temp dir, kill it at the end
 */
import { spawn, spawnSync } from 'node:child_process';
import { CANONICAL_VAPID } from './verify-live.mjs';
import { STORE_PORT, storeUrl, previewBase } from './ports.mjs';

/**
 * The head this run measured, printed with the verdict.
 *
 * Three times in one night a green was read against a head it had already left. Every green should carry its own
 * anchor, computed at run time so it cannot go stale the way a hand-written note does.
 */
const gitHead = () => {
  try {
    const head = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).stdout.trim();
    const dirty = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout
      .split(String.fromCharCode(10))
      .filter(Boolean).length;
    return dirty ? `${head} (${dirty} dirty files)` : head;
  } catch {
    return 'unknown (not a git checkout?)';
  }
};
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = new Set(process.argv.slice(2));
const PORT = STORE_PORT;
const STORE_URL = storeUrl();
const BASE = previewBase();

const JOURNEYS = [
  'tests/net/two-phones.journey.mjs',
  'tests/net/cascade-two-phones.journey.mjs',
  'tests/net/pulse-two-phones.journey.mjs',
  'tests/net/hot-cold-two-phones.journey.mjs',
  'tests/net/trade-two-phones.journey.mjs',
  'tests/net/blind-draw-two-phones.journey.mjs',
  'tests/net/room-link-join.journey.mjs',
  'tests/net/room-tap-floors.journey.mjs',
  'tests/net/rooms-double-submit.journey.mjs',
  'tests/net/rooms-push-fetch-timeout.journey.mjs',
];

const alive = async (url) => {
  try {
    const r = await fetch(`${url}/room/AAAA?seat=a`, { signal: AbortSignal.timeout(3000) });
    return r.status === 404 || r.status === 400; // a live store answers "no such room"
  } catch {
    return false;
  }
};

const started = Date.now();
let storeProcess = null;
let storeDir = null;
let previewProcess = null;

// On Windows the preview is spawned through a shell (`npx ...`, shell:true), so
// child.kill() only kills the shell and leaves the vite node process listening.
// /T on OUR OWN spawned child pid takes its tree down — nothing else.
const killTree = (child) => {
  if (!child || child.killed) return;
  try {
    if (process.platform === 'win32' && child.pid) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      child.kill();
    }
  } catch {
    /* already gone */
  }
};

const cleanup = () => {
  killTree(previewProcess);
  killTree(storeProcess);
  if (storeDir) {
    try {
      rmSync(storeDir, { recursive: true, force: true });
    } catch {
      /* best effort */
    }
  }
};
process.on('exit', cleanup);
process.on('SIGINT', () => {
  cleanup();
  process.exit(130);
});

// ---- 1. the store -------------------------------------------------------------------------
if (args.has('--spawn-store')) {
  storeDir = mkdtempSync(join(tmpdir(), 'ember-rooms-qa-'));
  console.log(`starting a private store on :${PORT} (data in ${storeDir})`);
  const t0 = Date.now();
  storeProcess = spawn(process.execPath, ['server/rooms.mjs'], {
    env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: storeDir },
    stdio: 'ignore',
    detached: false,
  });
  for (let i = 0; i < 40; i++) {
    if (await alive(STORE_URL)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  // v3 #31: startup latency is emitted and bounded — a slow store start used to
  // burn silently inside the poll loop (CI's version burned the full 30 s).
  const startupMs = Date.now() - t0;
  console.log(`store answering after ${startupMs} ms`);
  if (startupMs >= 5000) {
    console.error(`  FAIL: store startup ${startupMs} ms >= 5000 ms budget — investigate before trusting timings below.`);
    cleanup();
    process.exit(1);
  }
}

if (!(await alive(STORE_URL))) {
  console.error(`\n  FAIL: no store answering at ${STORE_URL}`);
  console.error('  start one with:  npm run rooms        (or pass --spawn-store)\n');
  process.exit(1);
}
console.log(`store ok at ${STORE_URL}`);

/**
 * Served-vs-dist provenance (2026-12-14 audit #13/#48: the foreign-preview trap).
 * Fetching BASE and finding *some* answer is not enough: a stale preview from
 * another worktree claiming the port grades every journey against the wrong
 * build (cost three lanes a day of false reds). Compare the bundle name in the
 * served HTML against dist/assets/index-*.js and refuse to run if they differ.
 */
const indexIn = (dir) => {
  try {
    return readdirSync(dir).find((f) => /^index-[A-Za-z0-9_-]+\.js$/.test(f)) ?? null;
  } catch {
    return null;
  }
};
const servedIndex = async () => {
  try {
    const html = await (await fetch(BASE)).text();
    return (html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) || [])[1] ?? null;
  } catch {
    return null;
  }
};
const assertServedIsDist = async () => {
  const dist = indexIn('dist/assets');
  if (!dist) return; // no local dist (testing a foreign bundle on purpose) — nothing to compare
  const served = await servedIndex();
  if (served !== dist) {
    console.error(`
  FAIL: ${BASE} serves ${served ?? 'no index bundle'} but dist/assets is ${dist}.
  A foreign or stale preview is answering that port — every journey would grade the wrong build.
  Stop it, or point BASE at a free port:  BASE=http://127.0.0.1:<port> node scripts/rooms-qa.mjs ...`);
    cleanup();
    process.exit(1);
  }
};

// ---- 2. the build (optional) ---------------------------------------------------------------
if (args.has('--build')) {
  console.log('building with VITE_ROOMS_URL...');
  const built = spawnSync('npm', ['run', 'build'], {
    // VITE_VAPID_PUBLIC is the canonical PUBLIC key (verify-live.mjs). Without it
    // Rooms.svelte hides the whole push surface, and push journeys crash on a
    // missing toggle instead of testing the wire.
    env: { ...process.env, VITE_ROOMS_URL: STORE_URL, VITE_VAPID_PUBLIC: process.env.VITE_VAPID_PUBLIC ?? CANONICAL_VAPID },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
    encoding: 'utf8',
  });
  const provenance = (built.stdout || '').split('\n').filter((l) => l.includes('provenance')).pop();
  if (built.status !== 0) {
    console.error(`\n  FAIL: build exited ${built.status}`);
    console.error((built.stderr || built.stdout || '').slice(-800));
    process.exit(1);
  }
  console.log(`  ${provenance?.trim() ?? 'built'}`);
} else {
  /**
   * THE BUILD ITSELF MUST BE WIRED TO THE STORE.
   *
   * Checking only that a store answers is not enough, and this cost a debugging round: with a plain `npm run build`
   * the app falls back to loopback, so both browsers keep their own private room tables, the store sits healthy and
   * unused, and the journeys fail with "no such room". VITE_ROOMS_URL is inlined at build time, so the only honest
   * check is to look for it in the shipped bundle.
   */
  const { readdirSync, readFileSync, existsSync } = await import('node:fs');
  const assets = existsSync('dist/assets') ? readdirSync('dist/assets').filter((f) => f.endsWith('.js')) : [];
  const host = new URL(STORE_URL).host;
  const wired = assets.some((f) => readFileSync(`dist/assets/${f}`, 'utf8').includes(host));
  if (!wired) {
    console.error(`
  FAIL: dist/ was built WITHOUT VITE_ROOMS_URL=${STORE_URL}`);
    console.error('  The app would use loopback, so the journeys would test nothing about the wire.');
    console.error('  Re-run with:  node scripts/rooms-qa.mjs --build');
    process.exit(1);
  }
  console.log(`build is wired to ${host}`);
}

// nothing serving? start a preview ourselves rather than telling the operator to open another shell.
// Runs for --build AND non-build: after a fresh build nothing is serving yet, and
// the old placement (inside the no-build branch only) left --build grading a
// dead port — or worse, whichever stale preview happened to hold it.
{
  const serving = await fetch(BASE).then((r) => r.ok).catch(() => false);
  if (!serving) {
    // --strictPort: without it vite silently SHIFTS to the next free port when
    // the requested one is taken, leaving BASE occupied by whatever else was
    // there — the foreign-preview trap, and vite's own default hides it.
    const baseUrl = new URL(BASE);
    console.log(`starting a preview on ${BASE}`);
    previewProcess = spawn('npx', ['vite', 'preview', '--host', baseUrl.hostname, '--port', baseUrl.port || '4173', '--strictPort'], {
      stdio: 'ignore',
      shell: true,
      detached: false,
    });
    let up = false;
    for (let ci = 0; ci < 40; ci++) {
      await new Promise((r) => setTimeout(r, 250));
      up = await fetch(BASE).then((r) => r.ok).catch(() => false);
      if (up) break;
    }
    if (!up) {
      console.error(`
  FAIL: could not start a preview on ${BASE}
`);
      cleanup();
      process.exit(1);
    }
  }
}

// Refuse to grade a foreign bundle on the shared port (works for --build and
// already-running previews alike).
await assertServedIsDist();

// ---- 3. the journeys -----------------------------------------------------------------------
const results = [];
const anchor = gitHead();
console.log(`HEAD ${anchor}`);
for (const file of JOURNEYS) {
  process.stdout.write(`\n${file}\n`);
  const run = spawnSync(process.execPath, [file], {
    env: { ...process.env, BASE, ROOMS_URL: STORE_URL },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    timeout: 300_000,
  });
  const out = `${run.stdout || ''}${run.stderr || ''}`;
  const line = out.split('\n').filter((l) => /PASS|FAIL/.test(l)).pop();
  const ok = run.status === 0;
  results.push({ file, ok, line: (line ?? '').trim() });
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${(line ?? '(no summary line)').trim()}`);
}

const failed = results.filter((r) => !r.ok);
const totalSecs = ((Date.now() - started) / 1000).toFixed(1);
const passed = results.length - failed.length;
console.log(`\n${failed.length ? `ROOMS QA FAIL — ${passed}/${results.length} in ${totalSecs}s` : `ROOMS QA PASS — ${results.length}/${results.length} in ${totalSecs}s`} [HEAD ${anchor}]`);
// The spawned store (and preview) are live child handles: the event loop never
// drains on its own, so the cleanup wired to 'exit' would never fire and
// --spawn-store runs hung forever after printing the verdict, leaking the store.
// Clean up explicitly here, then set the exit code and let the process end.
cleanup();
process.exitCode = failed.length ? 1 : 0;
