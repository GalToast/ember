/**
 * Run every tests/*.journey.mjs against a local preview; stop on first failure.
 *
 *   node scripts/run-journeys.mjs                    all suites
 *   node scripts/run-journeys.mjs --only=matrix      suites whose filename contains "matrix"
*   node scripts/run-journeys.mjs --shard=1/4        deterministic slice (index % 4 === 0); CI runs 4 in parallel
 *   node scripts/run-journeys.mjs --list             print the selection and exit (no browser)
 *   node scripts/run-journeys.mjs --list --only=a11y
 *   node scripts/run-journeys.mjs --check            orphan guard: journey suites on disk == docs/counts-registry.json tests.journey (no browser)
 *
 * `--only` exists because a full pass is ~4 minutes and debugging one suite meant paying for all 19.
 *
 * A filter that matches NOTHING is an error, not a pass. This is the failure mode that made three other
 * gates in this repo fake-green (a script reading a hardcoded directory, a lint scoped by a constant that
 * never carried the value): "0 suites ran" must never print as "ALL ... PASS". Exit 2 says so explicitly.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { previewBase } from './ports.mjs';

const args = process.argv.slice(2);
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : '';
const listOnly = args.includes('--list');

const all = readdirSync('tests')
  .filter((f) => f.endsWith('.journey.mjs'))
  .sort();

// --check: journey suites are auto-discovered, so a deleted suite vanishes silently from the count.
// Compare what's on disk against the canonical registry (regenerate: node scripts/count-registry.mjs).
// Exit 1 on drift; EMBER_COUNTS_REGISTRY lets a test point this at a fixture.
if (args.includes('--check')) {
  let registry;
  try {
    registry = JSON.parse(readFileSync(process.env.EMBER_COUNTS_REGISTRY || 'docs/counts-registry.json', 'utf8'));
  } catch (e) {
    console.error(`--check: cannot read counts registry: ${e.message}`);
    process.exit(1);
  }
  const registered = registry?.tests?.journey;
  if (typeof registered !== 'number') {
    console.error('--check: docs/counts-registry.json has no tests.journey number');
    process.exit(1);
  }
  if (registered !== all.length) {
    console.error(`FAIL journey suite drift: ${all.length} on disk vs ${registered} in docs/counts-registry.json — regenerate with \`node scripts/count-registry.mjs\``);
    process.exit(1);
  }
  console.log(`ok   journey suites match registry (${all.length})`);
  process.exit(0);
}

/**
 * A suite that cannot run here may say so with exit code 3 ("precondition missing") instead of pretending to fail or
 * pretending to pass. That is the only way a suite may leave the pass/fail accounting: it is reported by name, it does
 * not silently disappear, and a suite that exits anything else is still a failure.
 */
const SKIP_CODE = 3;

/**
 * If the build on disk is bound to a room store and that store is not answering, every room journey will fail on a
 * 30-second element timeout — which reads exactly like a product bug. It is not: the suite cannot reach the wire.
 * Measured on 2026-12-01 while a sweep reported "creating a room opens it — timeout" against a store that was simply
 * not running. Say so once, up front, and exit 3 instead of letting four suites each spend their timeout finding out.
 */
const ROOMS_URL = process.env.ROOMS_URL || 'http://127.0.0.1:8891';

function buildIsRoomBound() {
  try {
    const files = readdirSync('dist/assets').filter((f) => f.endsWith('.js'));
    const host = new URL(ROOMS_URL).host;
    return files.some((f) => readFileSync(`dist/assets/${f}`, 'utf8').includes(host));
  } catch {
    return false;
  }
}

async function storeAnswers(url) {
  try {
    const r = await fetch(`${url}/room/AAAA?seat=a`, { signal: AbortSignal.timeout(3000) });
    return r.status === 404 || r.status === 400; // a live store says "no such room"
  } catch {
    return false;
  }
}

if (!listOnly && buildIsRoomBound() && !(await storeAnswers(ROOMS_URL))) {
  console.error(`room store at ${ROOMS_URL} is not answering, and this build is bound to it.`);
  console.error('  the room journeys cannot test the wire, so they would fail on element timeouts, not on the product');
  console.error(`  start one:  node scripts/rooms-qa.mjs --spawn-store    (or run against a live store with ROOMS_URL=…)`);
  console.error('  or rebuild the preview without VITE_ROOMS_URL if you only need the single-device suites');
  process.exit(SKIP_CODE);
}
let files = only ? all.filter((f) => f.includes(only)) : all;

if (only && files.length === 0) {
  console.error(`no journey suite matches --only=${only}`);
  console.error(`available: ${all.join(', ')}`);
  process.exit(2);
}

// --shard=N/M (1-based, deterministic): CI runs M parallel jobs, each takes every M-th suite
// (index % M === N-1). The union of all shards is the full selection; like --only, a shard that
// selects nothing is an error (exit 2), never a pass.
const shardArg = args.find((a) => a.startsWith('--shard='));
let shard = null;
if (shardArg) {
  const m = /^(\d+)\/(\d+)$/.exec(shardArg.slice('--shard='.length));
  const n = m ? Number(m[1]) : 0;
  const total = m ? Number(m[2]) : 0;
  if (!m || n < 1 || total < 1 || n > total) {
    console.error(`--shard expects N/M with 1 <= N <= M (got "${shardArg.slice('--shard='.length)}")`);
    process.exit(2);
  }
  shard = { n, total };
  files = files.filter((_, i) => i % total === n - 1);
  if (files.length === 0) {
    console.error(`--shard=${n}/${total} selected no suites (${all.length} on disk, ${only ? `only=${only}` : 'no filter'})`);
    process.exit(2);
  }
}

// A green suite is a claim about a commit. Print the anchor with the result, so the next lane does not have to
// work out which tree "ALL ... PASS" referred to — three times on 2026-11-30 a claim was read against a head it
// had already left behind.
const repoHead = (() => {
  const sha = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' });
  return sha.status === 0 ? String(sha.stdout).trim() : null;
})();

/**
 * The suites run against `dist/`, not against the working tree. A green that names the repo HEAD while the preview serves a
 * bundle built from some other commit is a claim about code nobody ran — the same class of error as quoting a HEAD that has
 * already moved. So print the bundle's own provenance beside the repo's, and say plainly when they disagree.
 */
const dist = (() => {
  try {
    return JSON.parse(readFileSync('dist/.build-info.json', 'utf8'));
  } catch {
    return null;
  }
})();

/**
 * The provenance anchor had a hole a worker found on 2026-12-01: it reads THIS worktree's dist, but the suites hit a SHARED
 * preview on :4173, which may be serving somebody else's bundle. A run can therefore claim "dist from <this tree>" while the
 * browser loaded a different build — the exact false-green the anchor exists to prevent. So ask the server what it is
 * actually serving and compare that with what we built.
 */
const BASE_URL = previewBase();
const servedBundle = listOnly
  ? null
  : await (async () => {
      try {
        const r = await fetch(BASE_URL, { signal: AbortSignal.timeout(3000) });
        const html = await r.text();
        const m = html.match(/index-[A-Za-z0-9_-]+\.js/);
        return m ? m[0] : null;
      } catch {
        return null;
      }
    })();

const anchor = (() => {
  const dirty = spawnSync('git', ['status', '--short'], { encoding: 'utf8' });
  const n = dirty.status === 0 ? (dirty.stdout || '').split('\n').filter(Boolean).length : -1;
  const repo = repoHead ? `HEAD ${repoHead}${n >= 0 ? ` (${n} dirty file${n === 1 ? '' : 's'})` : ''}` : 'HEAD unknown';
  if (!dist) return `${repo} · dist provenance unknown (no dist/.build-info.json)`;
  const built = `dist from ${dist.head ?? '?'}${dist.dirty != null ? `+${dist.dirty}dirty` : ''} js=${dist.js ?? '?'}`;
  const headMismatch = repoHead && dist.head && dist.head !== repoHead ? '  !! DIST IS NOT THIS HEAD' : '';
  const serving = listOnly
    ? ''
    : servedBundle && dist.js && servedBundle !== dist.js
      ? `  !! ${BASE_URL} IS SERVING ${servedBundle}, NOT ${dist.js}`
      : servedBundle
        ? ''
        : `  (could not read ${BASE_URL} — serving bundle unknown)`;
  return `${repo} · ${built}${headMismatch}${serving}`;
})();

// Preview-trust gate (round-4 #19): on the DEFAULT preview, a serving mismatch or an
// unreadable preview means every suite would test the wrong bundle — the false-green
// class measured twice on 2026-12-11. Refuse to run; the remedy is printed. An explicit
// BASE (device/rooms targets) keeps the warn-only behavior: that bundle is intent.
if (!listOnly && !args.includes('--allow-stale')) {
  if (!servedBundle) {
    console.error(`JOURNEY REFUSED: no preview answering at ${BASE_URL} — start one (npm run build && npm run preview) or set BASE.`);
    process.exit(2);
  }
  if (dist?.js && servedBundle !== dist.js) {
    console.error(`JOURNEY REFUSED: ${BASE_URL} is serving ${servedBundle}, dist was built as ${dist.js} — stale preview would test the wrong bundle. Rebuild + restart the preview (node scripts/preview.mjs); pass --allow-stale only when testing a foreign bundle on purpose.`);
    process.exit(2);
  }
}

if (listOnly) {
  console.log(anchor);
  for (const f of files) console.log(f);
  console.log(`${files.length} of ${all.length} suite(s) selected${only ? ` (--only=${only})` : ''}${shard ? ` (--shard=${shard.n}/${shard.total})` : ''}`);
  process.exit(0);
}

const started = Date.now();
let failed = 0;
const skipped = [];
const loudSkips = []; // explicitly-selected suites that skipped: a silent skip here is a false green
const timings = [];
const timeouts = [];
/** Per-suite budget (B8, next-50): a hung suite used to burn the hardcoded 5 minutes
 *  with no verdict of its own. Overridable for slow machines and quick probes; a
 *  timeout is reported DISTINCTLY from an assertion failure because the remedy is
 *  different (flake/hang vs product bug). */
const SUITE_TIMEOUT_MS = Number(process.env.JOURNEY_TIMEOUT_MS || 300000);
for (const f of files) {
  const t0 = Date.now();
  // Pass BASE explicitly: a child that fell back to the default port hit a stale
  // preview and rendered a blank page (a11y, 2026-12-23). BASE wins over PREVIEW_PORT.
  const r = spawnSync('node', [`tests/${f}`], { stdio: 'inherit', timeout: SUITE_TIMEOUT_MS, env: { ...process.env, BASE: BASE_URL } });
  const wall = (Date.now() - t0) / 1000;
  timings.push({ f, wall });
  if (r.status === SKIP_CODE) {
    skipped.push(f);
    if (only) {
      // Explicit selection + precondition skip = the operator asked for THIS suite
      // and got nothing. Counting it under a PASS summary is the fake-green class
      // this runner exists to prevent — fail loud, name the remedy (suite headers
      // document their exact required preview/port command).
      loudSkips.push(f);
      console.error(`JOURNEY REFUSED: ${f} skipped (precondition missing, exit 3) but was EXPLICITLY selected via --only=${only} — refusing to let a silent skip pass. Run it properly per the suite header (required preview/port).`);
    }
    continue;
  }
  const timedOut = Boolean(r.error && r.error.code === 'ETIMEDOUT') || r.signal === 'SIGTERM';
  if (timedOut) {
    console.error(`JOURNEY TIMEOUT after ${wall.toFixed(1)}s (budget ${SUITE_TIMEOUT_MS}ms): ${f}`);
    timeouts.push(f);
    failed++;
    break;
  }
  if (r.status !== 0) {
    console.error(`JOURNEY FAILED: ${f}`);
    failed++;
    break;
  }
  console.log(`  ✓ ${f} ${wall.toFixed(1)}s`);
}
// Flake ledger input: the slowest suites are the ones that will flake first under load.
const slowest = [...timings].sort((a, b) => b.wall - a.wall).slice(0, 5);
if (slowest.length) console.log(`\nslowest suites: ${slowest.map((t) => `${t.f} ${t.wall.toFixed(0)}s`).join(' · ')}`);
const ran = files.length - skipped.length;
for (const f of skipped) console.log(`skipped (precondition missing): ${f}`);
if (loudSkips.length) failed += loudSkips.length;

// A sweep is only evidence about a bundle if it tested the SAME bundle throughout. Another lane rebuilding dist mid-run
// swaps every subsequent suite onto code nobody declared — measured 2026-12-01: a 30-suite run started on
// index-BN5hOJLN.js and the tree was rebuilt underneath it (its one failure passed on the next bundle).
const servedAtEnd = listOnly
  ? null
  : await (async () => {
      try {
        const r = await fetch(BASE_URL, { signal: AbortSignal.timeout(3000) });
        const m = (await r.text()).match(/index-[A-Za-z0-9_-]+\.js/);
        return m ? m[0] : null;
      } catch {
        return null;
      }
    })();
const bundleSwapped = servedBundle && servedAtEnd && servedBundle !== servedAtEnd;
if (bundleSwapped) {
  console.error(`
!! THE SERVED BUNDLE CHANGED DURING THIS RUN: ${servedBundle} -> ${servedAtEnd}`);
  console.error('   Suites did not all test the same build, so this result cannot be read as one verdict.');
}
const totalSecs = ((Date.now() - started) / 1000).toFixed(1);
const scope = only ? 'ALL SELECTED JOURNEY SUITES' : 'ALL JOURNEY SUITES';
console.log(
  failed
    ? `\nJOURNEY RUN FAIL — ${ran}/${files.length} in ${totalSecs}s${timeouts.length ? ' (TIMEOUT — not an assertion verdict)' : ''} at ${files[ran]} [${anchor}]`
    : `\n${scope} PASS — ${ran}/${files.length} in ${totalSecs}s${skipped.length ? ` (${skipped.length} skipped: precondition missing)` : ''} [${anchor}]`,
);
process.exit(failed || bundleSwapped ? 1 : 0);
