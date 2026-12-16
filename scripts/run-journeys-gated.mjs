/**
 * Gated journey runner — builds the app, starts a preview on a dedicated port, runs every
 * tests/*.journey.mjs against it, then stops the preview.
 *
 * WHY THIS EXISTS: scripts/run-journeys.mjs runs the journeys but expects a preview to be
 * ALREADY listening on :4173 — so "npm run test:journeys" is not reproducible on a clean
 * checkout, and a stale preview on :4173 would silently test an OLD build. This runner owns
 * the whole lifecycle and uses its own port (4179) so it can never collide with another
 * lane's dev/preview server.
 *
 * Run: node scripts/run-journeys-gated.mjs      (exit 0 = every suite green)
 */
import { spawn, spawnSync } from 'node:child_process';
import { GATED_PORT } from './ports.mjs';
import { readdirSync, existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = GATED_PORT;
const BASE = `http://127.0.0.1:${PORT}`;
// EMBER_JOURNEY_FILTER=<substring> runs only the matching suites (fast feedback while
// iterating on one suite). Unset = every suite.
const filter = process.env.EMBER_JOURNEY_FILTER || '';
const allFiles = readdirSync('tests').filter((f) => f.endsWith('.journey.mjs')).sort();
const files = filter ? allFiles.filter((f) => f.includes(filter)) : allFiles;
if (files.length === 0) {
  console.error(`[gated] no journey suite matches filter "${filter}"`);
  process.exit(1);
}

console.log(`[gated] ${files.length} journey suite(s) against ${BASE}`);

// 1. build — the journeys must test the CURRENT source, not a stale dist/.
const build = spawnSync('npm', ['run', 'build'], { stdio: 'inherit', shell: true, timeout: 300000 });
if (build.status !== 0) {
  console.error('[gated] BUILD FAILED — journeys not run');
  process.exit(1);
}

// 2. start OUR preview (vite directly, so the child we own is the server we can stop)
const viteBin = 'node_modules/vite/bin/vite.js';
if (!existsSync(viteBin)) {
  console.error(`[gated] ${viteBin} not found — run npm install`);
  process.exit(1);
}
const preview = spawn(process.execPath, [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let previewLog = '';
preview.stdout.on('data', (d) => { previewLog += d; });
preview.stderr.on('data', (d) => { previewLog += d; });

let previewUp = false;
for (let i = 0; i < 60; i++) {
  if (preview.exitCode !== null) break;
  try {
    const r = await fetch(BASE, { signal: AbortSignal.timeout(1200) });
    if (r.ok) { previewUp = true; break; }
  } catch { /* not up yet */ }
  await sleep(500);
}
if (!previewUp) {
  console.error(`[gated] preview never came up on ${BASE}\n${previewLog.slice(-800)}`);
  try { preview.kill(); } catch { /* already gone */ }
  process.exit(1);
}
console.log(`[gated] preview up on ${BASE}`);

// 3. run every suite
let failed = 0;
for (const f of files) {
  const r = spawnSync('node', [`tests/${f}`], {
    stdio: 'inherit',
    timeout: 300000,
    env: { ...process.env, BASE },
  });
  if (r.status !== 0) {
    console.error(`[gated] JOURNEY FAILED: ${f} (exit ${r.status})`);
    failed++;
    break;
  }
}

// 4. stop the preview we started (exact pid, never a broad process-name kill)
try { preview.kill(); } catch { /* already gone */ }
await sleep(300);

console.log(failed ? `\n[gated] ${failed} journey suite(s) FAILED` : `\n[gated] ALL ${files.length} JOURNEY SUITES PASS`);
process.exit(failed ? 1 : 0);
