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
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = new Set(process.argv.slice(2));
const PORT = Number(process.env.ROOM_PORT ?? 8891);
const STORE_URL = process.env.ROOMS_URL ?? `http://127.0.0.1:${PORT}`;
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';

const JOURNEYS = [
  'tests/net/two-phones.journey.mjs',
  'tests/net/hot-cold-two-phones.journey.mjs',
  'tests/net/trade-two-phones.journey.mjs',
  'tests/net/blind-draw-two-phones.journey.mjs',
  'tests/net/room-link-join.journey.mjs',
  'tests/net/room-tap-floors.journey.mjs',
];

const alive = async (url) => {
  try {
    const r = await fetch(`${url}/room/AAAA?seat=a`, { signal: AbortSignal.timeout(3000) });
    return r.status === 404 || r.status === 400; // a live store answers "no such room"
  } catch {
    return false;
  }
};

let storeProcess = null;
let storeDir = null;
let previewProcess = null;

const cleanup = () => {
  if (previewProcess && !previewProcess.killed) {
    try {
      previewProcess.kill();
    } catch {
      /* already gone */
    }
  }
  if (storeProcess && !storeProcess.killed) {
    try {
      storeProcess.kill();
    } catch {
      /* already gone */
    }
  }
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
  storeProcess = spawn(process.execPath, ['server/rooms.mjs'], {
    env: { ...process.env, ROOM_PORT: String(PORT), ROOM_STORE: storeDir },
    stdio: 'ignore',
    detached: false,
  });
  for (let i = 0; i < 40; i++) {
    if (await alive(STORE_URL)) break;
    await new Promise((r) => setTimeout(r, 250));
  }
}

if (!(await alive(STORE_URL))) {
  console.error(`\n  FAIL: no store answering at ${STORE_URL}`);
  console.error('  start one with:  npm run rooms        (or pass --spawn-store)\n');
  process.exit(1);
}
console.log(`store ok at ${STORE_URL}`);

// ---- 2. the build (optional) ---------------------------------------------------------------
if (args.has('--build')) {
  console.log('building with VITE_ROOMS_URL...');
  const built = spawnSync('npm', ['run', 'build'], {
    env: { ...process.env, VITE_ROOMS_URL: STORE_URL },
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

  // nothing serving? start a preview ourselves rather than telling the operator to open another shell
  const serving = await fetch(BASE).then((r) => r.ok).catch(() => false);
  if (!serving) {
    console.log(`starting a preview on ${BASE}`);
    previewProcess = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', '4173'], {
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
console.log(`\n${failed.length ? `ROOMS QA FAIL (${failed.length} of ${results.length})` : `ROOMS QA PASS (${results.length} journeys)`}  [HEAD ${anchor}]`);
// The spawned store (and preview) are live child handles: the event loop never
// drains on its own, so the cleanup wired to 'exit' would never fire and
// --spawn-store runs hung forever after printing the verdict, leaking the store.
// Clean up explicitly here, then set the exit code and let the process end.
cleanup();
process.exitCode = failed.length ? 1 : 0;
