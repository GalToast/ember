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
 *
 * RECORDED-FAILURE SWEEP (Y3): runs ALL selected suites, records per-suite PASS/FAIL/TIMEOUT/skipped,
 * prints a summary table + slowest list, exits non-zero iff any failed. No sudden-death break.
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

// 3. run EVERY suite — recorded-failure sweep (no break on first failure)
/**
 * A suite that cannot run here may say so with exit code 3 ("precondition missing") instead of
 * pretending to fail or pretending to pass. That is the only way a suite may leave the pass/fail
 * accounting: it is reported by name, it does not silently disappear, and a suite that exits
 * anything else is still a failure. Mirrors scripts/run-journeys.mjs SKIP_CODE.
 */
const SKIP_CODE = 3;

/** Per-suite budget: a hung suite used to burn the hardcoded 5 minutes with no verdict of its own.
 *  Overridable for slow machines and quick probes; a timeout is reported DISTINCTLY from an
 *  assertion failure because the remedy is different (flake/hang vs product bug). Mirrors JOURNEY_TIMEOUT_MS.
 */
const SUITE_TIMEOUT_MS = Number(process.env.JOURNEY_TIMEOUT_MS || 300000);

const results = []; // { file, status: 'PASS'|'FAIL'|'TIMEOUT'|'SKIPPED', wall, signal }
const skipped = [];
const timeouts = [];
const failures = [];

for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync('node', [`tests/${f}`], {
    stdio: 'inherit',
    timeout: SUITE_TIMEOUT_MS,
    env: { ...process.env, BASE },
  });
  const wall = (Date.now() - t0) / 1000;

  const timedOut = Boolean(r.error && r.error.code === 'ETIMEDOUT') || r.signal === 'SIGTERM';
  if (timedOut) {
    console.error(`[gated] TIMEOUT after ${wall.toFixed(1)}s (budget ${SUITE_TIMEOUT_MS}ms): ${f}`);
    results.push({ file: f, status: 'TIMEOUT', wall, signal: r.signal });
    timeouts.push(f);
    continue;
  }

  if (r.status === SKIP_CODE) {
    console.log(`[gated] SKIPPED (precondition missing, exit 3): ${f}`);
    results.push({ file: f, status: 'SKIPPED', wall });
    skipped.push(f);
    continue;
  }

  if (r.status !== 0) {
    console.error(`[gated] FAILED: ${f} (exit ${r.status})`);
    results.push({ file: f, status: 'FAIL', wall, signal: r.signal });
    failures.push(f);
    continue;
  }

  console.log(`[gated] PASS: ${f} ${wall.toFixed(1)}s`);
  results.push({ file: f, status: 'PASS', wall });
}

// 4. stop the preview we started (exact pid, never a broad process-name kill)
try { preview.kill(); } catch { /* already gone */ }
await sleep(300);

// 5. summary table + slowest list
const passed = results.filter((r) => r.status === 'PASS').length;
const total = files.length;
const ran = total - skipped.length;
const anyFailed = failures.length > 0 || timeouts.length > 0;

console.log('\n=== JOURNEY SUMMARY ===');
console.log(`suites  : ${total}`);
console.log(`ran     : ${ran}`);
console.log(`PASS    : ${passed}`);
console.log(`FAIL    : ${failures.length}`);
console.log(`TIMEOUT : ${timeouts.length}`);
console.log(`SKIPPED : ${skipped.length}`);

if (skipped.length) {
  console.log('\nskipped (precondition missing):');
  for (const f of skipped) console.log(`  ${f}`);
}
if (failures.length) {
  console.log('\nfailed:');
  for (const f of failures) console.log(`  ${f}`);
}
if (timeouts.length) {
  console.log('\ntimed out:');
  for (const f of timeouts) console.log(`  ${f}`);
}

// Flake ledger input: the slowest suites are the ones that will flake first under load.
const slowest = [...results]
  .filter((r) => r.status === 'PASS' || r.status === 'FAIL' || r.status === 'TIMEOUT')
  .sort((a, b) => b.wall - a.wall)
  .slice(0, 5);
if (slowest.length) {
  console.log('\nslowest suites:');
  for (const s of slowest) console.log(`  ${s.file} ${s.wall.toFixed(1)}s`);
}

// Final verdict line — compatible with harness-uniform contract format:
// "<SCOPE> PASS|FAIL — ran/total in Xs [HEAD anchor]"
const totalWall = results.reduce((sum, r) => sum + r.wall, 0);
const repoHead = (() => {
  const sha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  return sha.status === 0 ? String(sha.stdout).trim() : null;
})();
const anchor = repoHead ? `[HEAD ${repoHead}]` : '[HEAD unknown]';

if (!anyFailed && ran === 0) {
  console.error(`\n[gated] ALL ${total} journey suite(s) were precondition-skipped — nothing ran, refusing PASS.`);
  console.log(`\njourneys FAIL — 0/${total} in ${totalWall.toFixed(1)}s ${anchor}`);
  process.exit(1);
} else if (anyFailed) {
  console.log(`\njourneys FAIL — ${ran}/${total} in ${totalWall.toFixed(1)}s ${anchor}`);
  process.exit(1);
} else {
  console.log(`\njourneys PASS — ${ran}/${total} in ${totalWall.toFixed(1)}s ${anchor}`);
  process.exit(0);
}