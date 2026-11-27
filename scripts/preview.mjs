#!/usr/bin/env node
/**
 * One preview, and prove it is fresh.
 *
 * WHY: on 2026-11-27 housekeeping swept 105 stale `vite preview` processes. A large share were mine —
 * I started a preview per verification run and rarely stopped one. That is a resource leak, but the
 * worse half is the failure mode it hides: a preview serving a dist built BEFORE the commit under test
 * reports a green that says nothing about the code, and I have been bitten by exactly that twice
 * (a "1 suite failed / 16 passed" run against a stale dist, and an APK install of a stale binary).
 *
 * So this helper does two things and no more:
 *   1. REUSE: if the port is already listening, use it. Do not start a second preview.
 *   2. PROVE FRESHNESS — and the meaningful definition of that is BUILD PROVENANCE, not served-vs-dist.
 *      Measured 2026-11-27: `vite preview` serves from disk, so it picks up a rebuild immediately and
 *      served-vs-dist NEVER differs. The staleness that actually bites is dist built from a DIFFERENT
 *      COMMIT. So `npm run build` now records dist/.build-info.json (HEAD + bundle names) through a
 *      postbuild hook, and this helper compares that recorded HEAD with the current one.
 *
 * Usage:
 *   node scripts/preview.mjs --port 4195            # reuse or start, then verify
 *   node scripts/preview.mjs --port 4195 --check    # verify only, never start
 *   node scripts/preview.mjs --port 4195 --stop     # stop the preview on that port (exact pid)
 */
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';

const RECORD = process.argv.includes('--record');
const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const PORT = Number(argOf('--port', '4195'));
const CHECK_ONLY = process.argv.includes('--check');
const STOP = process.argv.includes('--stop');

const distAssets = () => {
  if (!existsSync('dist/assets')) return null;
  const files = readdirSync('dist/assets');
  return {
    js: files.filter((f) => f.endsWith('.js')).sort().pop() ?? null,
    css: files.filter((f) => f.endsWith('.css')).sort().pop() ?? null,
  };
};

const listening = () =>
  new Promise((resolve) => {
    const sock = net.connect({ port: PORT, host: '127.0.0.1' }, () => {
      sock.end();
      resolve(true);
    });
    sock.on('error', () => resolve(false));
    sock.setTimeout(700, () => {
      sock.destroy();
      resolve(false);
    });
  });

const servedIndex = async () => {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return { status: res.status };
    return { status: res.status, body: await res.text() };
  } catch (e) {
    return { status: 0, error: String(e.message || e) };
  }
};

const stopOnPort = async () => {
  // exact-pid stop only, matched by command line, never by name
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command',
      `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*vite*preview*--port ${PORT}*' } | ForEach-Object { $_.ProcessId }`,
    ], { encoding: 'utf8' });
    const pids = out.split(/\s+/).filter(Boolean);
    if (pids.length === 0) {
      console.log(`preview: nothing on :${PORT} to stop`);
      return;
    }
    for (const pid of pids) {
      execFileSync('taskkill', ['/PID', pid, '/F']);
      console.log(`preview: stopped pid ${pid} (:${PORT})`);
    }
  } catch (e) {
    console.log(`preview: stop failed — ${String(e.message || e).slice(0, 100)}`);
  }
};

const headSha = () => {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
};

const readBuildInfo = () => {
  const p = 'dist/.build-info.json';
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

if (RECORD) {
  const assets = distAssets();
  const info = { head: headSha(), builtAt: new Date().toISOString(), js: assets?.js ?? null, css: assets?.css ?? null };
  writeFileSync('dist/.build-info.json', JSON.stringify(info, null, 2));
  console.log(`preview: recorded build provenance head=${info.head} js=${info.js}`);
  process.exit(0);
}

if (STOP) {
  await stopOnPort();
  process.exit(0);
}

const want = distAssets();
let up = await listening();

if (!up && CHECK_ONLY) {
  console.error(`preview: :${PORT} is not listening (--check given, not starting one)`);
  process.exit(2);
}

if (!up) {
  console.log(`preview: starting one on :${PORT}`);
  // Spawn vite's own entry point rather than through npx: npx adds an intermediate node process, and
  // 'exactly one preview' should mean exactly one pid that --stop can target.
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await listening()) {
      up = true;
      break;
    }
  }
  if (!up) {
    console.error(`preview: failed to come up on :${PORT} within 20s`);
    process.exit(3);
  }
  console.log(`preview: up on :${PORT} (pid ${child.pid}, detached — stop with --stop)`);
} else {
  console.log(`preview: reusing the preview already on :${PORT}`);
}

const served = await servedIndex();
if (served.status !== 200) {
  console.error(`preview: :${PORT} answered http ${served.status}${served.error ? ' — ' + served.error : ''}`);
  process.exit(4);
}

// Which asset is it actually serving? That is the only honest freshness check.
const servedJs = (served.body.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? null;
const servedCss = (served.body.match(/assets\/(index-[A-Za-z0-9_-]+\.css)/) ?? [])[1] ?? null;
console.log(`preview: serving js=${servedJs ?? 'n/a'} css=${servedCss ?? 'n/a'}`);
console.log(`preview: dist has js=${want?.js ?? 'n/a'} css=${want?.css ?? 'n/a'}`);

if (!want) {
  console.log('preview: no dist/ to compare against — build first');
  process.exit(5);
}
const info = readBuildInfo();
const now = headSha();
if (!info) {
  console.error('preview: NO BUILD PROVENANCE (dist/.build-info.json missing) — the build predates the postbuild hook, so nothing can say which commit this dist came from. Rebuild.');
  process.exit(7);
}
if (info.head !== now) {
  console.error(`preview: STALE BUILD — dist was built at ${info.head}, HEAD is ${now}. Rebuild before trusting any gate result.`);
  process.exit(6);
}
console.log(`preview: provenance ok — dist built at ${info.head} (current HEAD)`);

if (servedJs !== want.js) {
  console.error('preview: STALE — the served bundle is not the one in dist/. Rebuild and restart, or every gate you run is about different code.');
  process.exit(6);
}
console.log('preview: FRESH — served bundle matches dist/');
