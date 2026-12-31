#!/usr/bin/env node
/**
 * One preview, and prove it is fresh.
 *
 * WHY: on 2026-11-27 housekeeping swept 105 stale `vite preview` processes and a large share were mine —
 * I started a preview per verification run and rarely stopped one. The worse half is the failure mode it
 * hides: a preview serving a dist built from code that is not the code under test reports a green that
 * says nothing. So this helper does three things:
 *
 *   1. REUSE   if the port is already listening, use it; never start a second preview.
 *   2. RECORD  `npm run build` (postbuild) writes dist/.build-info.json: HEAD, dirty count, bundle names.
 *   3. PROVE   before any gate, compare that recorded state with the current one. A build made from a
 *              dirty tree cannot be called fresh — the bundle contains uncommitted work, whoever's it is.
 *              That exact case happened on 2026-11-28: this guard said FRESH while another lane had ten
 *              uncommitted files in the tree, because it only compared HEAD.
 *
 * Meaured fact worth keeping: `vite preview` serves from disk, so it picks up a rebuild immediately —
 * served-vs-dist never differs and proves nothing on its own. Provenance is the check that matters; the
 * served-vs-dist comparison is kept only as a second signal.
 *
 * Usage:
 *   node scripts/preview.mjs --port 4195                  # reuse or start, then verify
 *   node scripts/preview.mjs --port 4195 --check          # verify only, never start
 *   node scripts/preview.mjs --port 4195 --check --allow-dirty
 *   node scripts/preview.mjs --port 4195 --stop           # stop the preview on that port (exact pids)
 *   node scripts/preview.mjs --record                     # used by the package.json postbuild hook
 *
 * Exit codes: 0 fresh · 2 not listening (--check) · 3 start failed · 4 http error · 5 no dist ·
 *             6 dist from a different commit · 7 no provenance · 8 built from a dirty tree.
 */
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';
import net from 'node:net';

const NEWLINE = String.fromCharCode(10);
const argOf = (flag, dflt) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : process.argv[i + 1];
};
const has = (flag) => process.argv.includes(flag);

const PORT = Number(argOf('--port', '4195'));
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.error(`preview: --port ${JSON.stringify(argOf('--port', '4195'))} is not a port in 1..65535`);
  process.exit(2);
}
const CHECK_ONLY = has('--check');
const STOP = has('--stop');
const RECORD = has('--record');
const ALLOW_DIRTY = has('--allow-dirty');
const BUILD_INFO = 'dist/.build-info.json';

const distAssets = () => {
  if (!existsSync('dist/assets')) return null;
  const files = readdirSync('dist/assets');
  // Entry chunk = the one dist/index.html actually loads. (Was: alphabetically-last
  // .js — silently wrong since per-deck chunks landed: it recorded spark-*.js.)
  let entryJs = null;
  let entryCss = null;
  try {
    const html = readFileSync('dist/index.html', 'utf8');
    entryJs = (html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? null;
    entryCss = (html.match(/assets\/(index-[A-Za-z0-9_-]+\.css)/) ?? [])[1] ?? null;
  } catch { /* fall through to alphabetic fallback */ }
  return {
    js: entryJs ?? files.filter((f) => f.startsWith('index-') && f.endsWith('.js')).sort().pop() ?? null,
    css: entryCss ?? files.filter((f) => f.endsWith('.css')).sort().pop() ?? null,
  };
};

const git = (args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
};
const headSha = () => git(['rev-parse', '--short', 'HEAD']);
const dirtyCount = () => {
  const out = git(['status', '--porcelain']);
  if (out === null) return -1;
  return out.split(NEWLINE).filter(Boolean).length;
};

const readBuildInfo = () => {
  if (!existsSync(BUILD_INFO)) return null;
  try {
    return JSON.parse(readFileSync(BUILD_INFO, 'utf8'));
  } catch {
    return null;
  }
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
  // exact-pid stop only, matched by command line, never by name.
  // Returns true only when the port is actually free afterwards: the old
  // Windows-only version caught every failure, printed it, and exited 0,
  // so callers believed a stale preview was gone when it was still serving.
  if (process.platform !== 'win32') {
    try {
      const { readdirSync: rd, readFileSync: rf } = await import('node:fs');
      const pids = [];
      for (const entry of rd('/proc')) {
        if (!/^\d+$/.test(entry) || Number(entry) === process.pid) continue;
        let cmd = '';
        try { cmd = rf(`/proc/${entry}/cmdline`, 'utf8').split('\0').join(' '); } catch { continue; }
        if (/vite/.test(cmd) && /preview/.test(cmd) && new RegExp(`--port[= ]${PORT}(\\s|$)`).test(cmd)) pids.push(Number(entry));
      }
      if (pids.length === 0) {
        if (await listening()) {
          console.error(`preview: something listens on :${PORT} but no vite preview pid matched — not stopping a stranger`);
          return false;
        }
        console.log(`preview: nothing on :${PORT} to stop`);
        return true;
      }
      for (const pid of pids) { process.kill(pid, 'SIGTERM'); console.log(`preview: stopped pid ${pid} (:${PORT})`); }
      for (let i = 0; i < 20 && (await listening()); i++) await new Promise((r) => setTimeout(r, 250));
      if (await listening()) { console.error(`preview: :${PORT} still listening after stop`); return false; }
      return true;
    } catch (e) {
      console.error(`preview: stop failed — ${String(e.message || e).slice(0, 100)}`);
      return false;
    }
  }
  try {
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*vite*preview*--port ${PORT}*' } | ForEach-Object { $_.ProcessId }`,
      ],
      { encoding: 'utf8' },
    );
    const pids = out.split(/\s+/).filter(Boolean);
    if (pids.length === 0) {
      console.log(`preview: nothing on :${PORT} to stop`);
      return true;
    }
    for (const pid of pids) {
      execFileSync('taskkill', ['/PID', pid, '/F']);
      console.log(`preview: stopped pid ${pid} (:${PORT})`);
    }
    return true;
  } catch (e) {
    console.error(`preview: stop failed — ${String(e.message || e).slice(0, 100)}`);
    return false;
  }
};

// ---------------------------------------------------------------- record (postbuild)

if (RECORD) {
  const assets = distAssets();
  // Merge, never clobber: write-build-info.mjs records the same file in the
  // same postbuild; overwriting destroyed its fields (and vice versa).
  const existing = readBuildInfo() ?? {};
  const info = {
    ...existing,
    head: headSha(),
    dirty: dirtyCount(),
    builtAt: new Date().toISOString(),
    js: assets?.js ?? null,
    css: assets?.css ?? null,
    entry: existing.entry ?? assets?.js ?? null,
  };
  writeFileSync(BUILD_INFO, `${JSON.stringify(info, null, 2)}${NEWLINE}`);
  console.log(
    `preview: recorded build provenance head=${info.head} dirty=${info.dirty} js=${info.js}` +
      (info.dirty > 0 ? '  (dirty tree — this bundle contains uncommitted work)' : ''),
  );
  process.exit(0);
}

// ---------------------------------------------------------------- stop

if (STOP) {
  process.exit((await stopOnPort()) ? 0 : 1);
}

// ---------------------------------------------------------------- reuse or start

const want = distAssets();
let up = await listening();

if (!up && CHECK_ONLY) {
  console.error(`preview: :${PORT} is not listening (--check given, not starting one)`);
  process.exit(2);
}

if (!up) {
  console.log(`preview: starting one on :${PORT}`);
  // Spawn vite's own entry point rather than through npx: npx adds an intermediate node process, and
  // "exactly one preview" should mean exactly one pid that --stop can target.
  const child = spawn(
    process.execPath,
    ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { detached: true, stdio: 'ignore' },
  );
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

// ---------------------------------------------------------------- prove

const served = await servedIndex();
if (served.status !== 200) {
  console.error(`preview: :${PORT} answered http ${served.status}${served.error ? ` — ${served.error}` : ''}`);
  process.exit(4);
}

if (!want) {
  console.error('preview: no dist/ to compare against — build first');
  process.exit(5);
}

const servedJs = (served.body.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) ?? [])[1] ?? null;
const servedCss = (served.body.match(/assets\/(index-[A-Za-z0-9_-]+\.css)/) ?? [])[1] ?? null;
console.log(`preview: serving js=${servedJs ?? 'n/a'} css=${servedCss ?? 'n/a'}`);
console.log(`preview: dist has js=${want.js ?? 'n/a'} css=${want.css ?? 'n/a'}`);

const info = readBuildInfo();
const nowHead = headSha();
const nowDirty = dirtyCount();

if (!info) {
  console.error(
    'preview: NO BUILD PROVENANCE (dist/.build-info.json missing) — nothing can say which commit this dist came from. Rebuild.',
  );
  process.exit(7);
}
if (info.dirty === undefined) {
  console.error('preview: provenance predates the dirty check — rebuild to record it');
  process.exit(7);
}
if (info.head !== nowHead) {
  console.error(
    `preview: STALE BUILD — dist was built at ${info.head}, HEAD is ${nowHead}. Rebuild before trusting any gate result.`,
  );
  process.exit(6);
}
// #87: recorded dirtiness counts even when the tree is clean NOW. A bundle
// built from a dirty tree and then committed/cleaned was accepted as fresh
// provenance for HEAD, though its bytes may contain work HEAD never had.
if (typeof info.dirty !== 'number' || info.dirty < 0) {
  console.error('preview: provenance dirty count is unreadable (git failed at build time) — rebuild to record it');
  process.exit(7);
}
if (info.dirty > 0 && !ALLOW_DIRTY) {
  console.error(
    `preview: BUILT FROM A DIRTY TREE — dist/.build-info.json recorded dirty=${info.dirty} at build time ` +
      `(tree is ${nowDirty === 0 ? 'clean now' : `dirty (${nowDirty}) now`}). The bundle may contain uncommitted ` +
      'work HEAD does not have. Rebuild from a clean tree, or --allow-dirty if that is intentional.',
  );
  process.exit(8);
}
if (nowDirty > 0 && !ALLOW_DIRTY) {
  console.error(
    `preview: DIRTY TREE — ${nowDirty} changed path(s) right now (build recorded ${info.dirty} at build time). ` +
      'A green gate then describes uncommitted work, not the commit. Use --allow-dirty if that is intentional.',
  );
  process.exit(8);
}
if (servedCss !== want.css) {
  console.error(
    `preview: STALE CSS — served css=${servedCss ?? 'n/a'} but dist has css=${want.css ?? 'n/a'}. ` +
    'A CSS-only rebuild was never checked, so gates graded the old stylesheet as fresh.',
  );
  process.exit(6);
}
if (servedJs !== want.js) {
  console.error(
    'preview: STALE — the served bundle is not the one in dist/. Rebuild and restart, or every gate you run is about different code.',
  );
  process.exit(6);
}

console.log(
  `preview: provenance ok — dist built at ${info.head} (current HEAD), tree ${nowDirty === 0 ? 'clean' : `dirty (${nowDirty}, allowed)`}`,
);
console.log('preview: FRESH — served bundle matches dist/');
