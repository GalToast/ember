/**
 * scripts/journey-one.mjs
 *
 * Run ONE journey file against a local vite preview, ergonomically.
 *
 *   npm run journey -- trade          resolves tests/trade.journey.mjs
 *   npm run journey -- tests/foo.journey.mjs   explicit path
 *   npm run journey -- trade --build  force a fresh vite build first
 *
 * Steps:
 *   1. resolve the journey file (tests/<name>.journey.mjs by default)
 *   2. build if dist is missing or --build (node node_modules/vite/bin/vite.js build)
 *   3. pick an ephemeral free port (node:net listen(0) on 127.0.0.1, then close)
 *   4. spawn `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port <port>`
 *   5. poll http://127.0.0.1:<port>/ until HTTP 200 (<= 30 s)
 *   6. spawn `node tests/<file>` with BASE=http://127.0.0.1:<port>/, stdio inherited
 *   7. kill the preview child in finally (taskkill /PID <pid> /T /F on Windows)
 *   8. exit with the test's exit code
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync } from 'node:fs';

const ROOT = process.cwd();
const VITE_BIN = 'node_modules/vite/bin/vite.js';
const TESTS_DIR = 'tests';
const PORT_POLL_MS = 200;
const PORT_POLL_TIMEOUT_MS = Number(process.env.JOURNEY_PREVIEW_TIMEOUT_MS || 30000);

function parseArgs(argv) {
  const build = argv.includes('--build');
  const name = argv.find((a) => !a.startsWith('--'));
  return { build, name };
}

function resolveJourney(name) {
  if (!name) throw new Error('no journey given: `npm run journey -- trade` or `npm run journey -- tests/foo.journey.mjs`');
  const p = name.endsWith('.mjs') || name.includes('/') || name.includes('\\') ? name : `${TESTS_DIR}/${name}.journey.mjs`;
  if (existsSync(p)) return p;
  const alt = `${TESTS_DIR}/${p}`;
  if (existsSync(alt)) return alt;
  throw new Error(`journey file not found: ${p} (looked in cwd and ${TESTS_DIR}/)`);
}

function freePort() {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.unref();
    s.listen(0, '127.0.0.1', (err) => {
      if (err) return reject(err);
      const port = s.address().port;
      s.close((closeErr) => {
        if (closeErr) return reject(closeErr);
        resolve(port);
      });
    });
  });
}

async function waitForHttp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) return;
    } catch { /* not up yet */ }
    if (Date.now() >= deadline) throw new Error(`preview did not answer on port ${port} within ${timeoutMs / 1000}s`);
    // AWAIT the poll: an un-awaited setTimeout made this return after the first
    // failed attempt, running the journey against a preview that was not listening
    // yet (measured twice 2026-12-22: ERR_CONNECTION_REFUSED).
    await new Promise((resolve) => setTimeout(resolve, PORT_POLL_MS));
  }
}

function killPreview(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { encoding: 'utf8' });
  } else {
    try { process.kill(pid, 'SIGKILL'); } catch { /* gone already */ }
  }
}

const isMain = (() => {
  try { return import.meta.url === new URL(`file://${process.argv[1].replace(/\\/g, '/')}`).href; } catch { return false; }
})();

if (isMain) {
  const t0 = Date.now();
  const args = process.argv.slice(2);
  const { build, name } = parseArgs(args);
  let preview = null;
  try {
    const journey = resolveJourney(name);
    if (build || !existsSync('dist')) {
      console.log(`journey-one: ${!existsSync('dist') ? 'dist missing' : '--build'} -> ${VITE_BIN} build`);
      const buildRes = spawnSync(process.execPath, [VITE_BIN, 'build'], { stdio: 'inherit', cwd: ROOT, encoding: 'utf8' });
      if (buildRes.status !== 0) {
        console.error(`journey-one: build failed (exit ${buildRes.status})`);
        process.exit(buildRes.status === null ? 1 : buildRes.status);
      }
    }
    const port = await freePort();
    console.log(`journey-one: preview on http://127.0.0.1:${port}/`);
    preview = spawn(process.execPath, [VITE_BIN, 'preview', '--host', '127.0.0.1', '--port', String(port)], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env },
    });
    preview.on('error', (err) => console.error(`journey-one: preview spawn error: ${err.message}`));
    preview.on('exit', (code, sig) => console.log(`journey-one: preview exited ${code ?? sig}`));
    await waitForHttp(port, PORT_POLL_TIMEOUT_MS);
    console.log(`journey-one: running ${journey} (BASE=http://127.0.0.1:${port}/)`);
    const test = spawn(process.execPath, [journey], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, BASE: `http://127.0.0.1:${port}/` },
    });
    const code = await new Promise((resolve) => {
      test.on('exit', (c, s) => resolve(c === null ? (s === 'SIGKILL' ? 137 : 1) : c));
    });
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log(`journey-one: ${journey} exit ${code} in ${elapsed}s`);
    // Set the exit code instead of calling process.exit(): process.exit skips `finally`, which
    // leaked the preview server (and its port) after every journey.
    process.exitCode = code === 0 ? 0 : code === 3 ? 3 : 1;
  } catch (err) {
    console.error(`journey-one: ${err.message}`);
    process.exitCode = 1; // not process.exit(): finally must still kill the preview
  } finally {
    if (preview) killPreview(preview.pid);
  }
}
