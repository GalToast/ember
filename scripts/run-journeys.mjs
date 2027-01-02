/**
 * Run every tests/*.journey.mjs against a local preview; stop on first failure.
 *
 *   node scripts/run-journeys.mjs                    all suites
 *   node scripts/run-journeys.mjs --only=matrix      suites whose filename contains "matrix"
 *   node scripts/run-journeys.mjs --list             print the selection and exit (no browser)
 *   node scripts/run-journeys.mjs --list --only=a11y
 *   node scripts/run-journeys.mjs --shard=1/4        deterministic 1-of-4 slice (CI matrix)
 *   node scripts/run-journeys.mjs --check            orphan guard: journey suites on disk == docs/counts-registry.json tests.journey (no browser)
 *
 * `--only` exists because a full pass is ~4 minutes and debugging one suite meant paying for all 19.
 *
 * A filter that matches NOTHING is an error, not a pass. This is the failure mode that made three other
 * gates in this repo fake-green (a script reading a hardcoded directory, a lint scoped by a constant that
 * never carried the value): "0 suites ran" must never print as "ALL ... PASS". Exit 2 says so explicitly.
 *
 * Items 30-33 (journey-runner-hardening):
 *   30. Refuse dirty tree by default (--allow-dirty to override)
 *   31. --lane fast|slow|all  split suites into lanes
 *   32. Per-suite timeout (default 180s, --suite-timeout N)
 *   33. Reuse existing preview if verifiable (serving entry asset matches dist entry)
 */

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { PREVIEW_PORT } from './ports.mjs';

const args = process.argv.slice(2);
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice('--only='.length) : '';
const listOnly = args.includes('--list');

// Item 31: --lane flag for fast/slow split
const laneArg = args.find((a) => a.startsWith('--lane='));
const laneSpacedIdx = args.indexOf('--lane');
// 2026-12-18 (pi-main): also accept the spaced form `--lane fast` - it silently did nothing before.
const lane = laneArg ? laneArg.slice('--lane='.length) : (laneSpacedIdx >= 0 && args[laneSpacedIdx + 1] ? args[laneSpacedIdx + 1] : 'all');

// --shard=N/M (CI matrix): deterministic index slice over the sorted suite
// list; the M shards partition the selection (union == all, no overlap).
// Before this, the flag was silently ignored and every shard ran everything.
const shardArg = args.find((a) => a.startsWith('--shard='));
const shardSpacedIdx = args.indexOf('--shard');
const shardRaw = shardArg ? shardArg.slice('--shard='.length)
  : (shardSpacedIdx >= 0 ? args[shardSpacedIdx + 1] : null);
let shard = null;
if (shardRaw !== null && shardRaw !== undefined) {
  const m = /^(\d+)\/(\d+)$/.exec(shardRaw);
  if (!m || Number(m[2]) < 1 || Number(m[1]) < 1 || Number(m[1]) > Number(m[2])) {
    console.error(`invalid --shard=${shardRaw} (expected N/M with 1 <= N <= M)`);
    process.exit(2);
  }
  shard = { n: Number(m[1]), m: Number(m[2]) };
}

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
  // tests/net journeys run under rooms-qa (discovered there, #84); assert
  // the directory is non-empty so a moved/renamed suite can't vanish.
  const netJourneys = readdirSync('tests/net').filter((f) => f.endsWith('.journey.mjs'));
  if (netJourneys.length === 0) {
    console.error('FAIL no tests/net/*.journey.mjs found — rooms-qa would run nothing');
    process.exit(1);
  }
  console.log(`ok   journey suites match registry (${all.length}) + ${netJourneys.length} net journeys via rooms-qa discovery`);
  process.exit(0);
}

/** A suite that cannot run here may say so with exit code 3 ("precondition missing") instead of pretending to fail or
 * pretending to pass. That is the only way a suite may leave the pass/fail accounting: it is reported by name, it does
 * not silently disappear, and a suite that exits anything else is still a failure.
 */
const SKIP_CODE = 3;

/** If the build on disk is bound to a room store and that store is not answering, every room journey will fail on a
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

// Item 30: Refuse to run on a dirty tree by default
// if git status --porcelain is non-empty, print the count and EXIT 2 unless --allow-dirty is passed
const dirty = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
const dirtyCount = dirty.status === 0 ? (dirty.stdout || '').split('\n').filter(Boolean).length : 0;
// --list grades nothing, and --allow-stale is the explicit escape hatch for
// testing a bundle that is not this tree — neither may be blocked by a dirty
// tree (the unit chain runs journey-runner-filter during development, when
// the tree is dirty by definition).
if (dirtyCount > 0 && !listOnly && !args.includes('--allow-dirty') && !args.includes('--allow-stale')) {
  console.error(`JOURNEY REFUSED: ${dirtyCount} dirty file(s) — commit or pass --allow-dirty to run anyway.`);
  process.exit(2);
}

// Item 31: Lane classification after dirty check
// Classification: use measured runtime if available (from prior run timings), else name heuristics
// Name heuristic: alphabetical midpoint split — first half = fast, second half = slow
function classifyLanes(suiteFilenames) {
  // Try prior-run timings first (from PI env)
  const priorTimingsJSON = process.env.PI_JOURNEY_TIMESTAMPS;
  let priorTimings = null;
  if (priorTimingsJSON) {
    try { priorTimings = JSON.parse(priorTimingsJSON); } catch { priorTimings = null; }
  }
  if (priorTimings && priorTimings.length > 0) {
    const avgTime = priorTimings.reduce((sum, t) => sum + t.wall, 0) / priorTimings.length;
    return suiteFilenames.map((f) => {
      const t = priorTimings.find((t) => t.f === f);
      return t ? (t.wall > avgTime ? 'slow' : 'fast') : 'fast';
    });
  }
  // Name heuristic: alphabetical midpoint split
  const sorted = [...suiteFilenames].sort();
  const midpoint = Math.floor(sorted.length / 2);
  const fastSet = new Set(sorted.slice(0, midpoint));
  return suiteFilenames.map((f) => fastSet.has(f) ? 'fast' : 'slow');
}
const laneLabels = classifyLanes(files);
// Keep only suites matching the requested lane; fall through if --lane all
const laneKeep = (lane) => {
  if (lane === 'all') return files;
  return files.filter((f, i) => laneLabels[i] === lane);
};
const laneFilteredFiles = laneKeep(lane);
if (laneFilteredFiles.length === 0) {
  console.error(`--lane ${lane} produces no suites. Available: ${all.join(', ')}`);
  process.exit(2);
}
// When --only is used, also ensure lane-filtered files match
if (only && !laneFilteredFiles.some((f) => f.includes(only))) {
  console.error(`--lane ${lane} conflicts with --only=${only}`);
  process.exit(2);
}
// Replace files with lane-filtered version
files = laneFilteredFiles;

// Shard slice last, over the final selection order.
if (shard) {
  files = files.filter((_, i) => i % shard.m === shard.n - 1);
  if (files.length === 0) {
    console.error(`--shard=${shard.n}/${shard.m} selects no suites`);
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

/** The suites run against `dist/`, not against the working tree. A green that names the repo HEAD while the preview serves a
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
const BASE_URL = process.env.BASE || `http://127.0.0.1:${PREVIEW_PORT}`;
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
  // 2026-12-29 (pi-main, task 478): write-build-info.mjs emits commit/dirty_files/entry, NOT
  // head/dirty/js — the old keys made the anchor print "dist from ? js=?" and left dist.js
  // undefined, which silently disabled the stale-preview refusal below. Accept both shapes.
  const head = dist.head ?? dist.commit ?? '?';
  const dirtyN = dist.dirty ?? dist.dirty_files;
  const jsName = dist.js ?? dist.entry ?? '?';
  const built = `dist from ${head}${dirtyN != null ? `+${dirtyN}dirty` : ''} js=${jsName}`;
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

// Item 33: Reuse a verifiable existing preview
// If 4173 already answers AND serves an asset name equal to dist's entry asset, reuse it instead of refusing.
// Otherwise keep today's refusal/start behavior.
if (!listOnly && !args.includes('--allow-stale')) {
  const buildEntryAsset = dist ? dist.entry : null;
  const isVerifiableReuse = servedBundle && buildEntryAsset && servedBundle === buildEntryAsset;
  if (!servedBundle) {
    if (!isVerifiableReuse) {
      console.error(`JOURNEY REFUSED: no preview answering at ${BASE_URL} — start one (npm run build && npm run preview) or set BASE.`);
      process.exit(2);
    }
  } else if ((dist?.js ?? dist?.entry) && servedBundle !== (dist.js ?? dist.entry)) {
    if (!isVerifiableReuse) {
      console.error(`JOURNEY REFUSED: ${BASE_URL} is serving ${servedBundle}, dist was built as ${dist.js ?? dist.entry} — stale preview would test the wrong bundle. Rebuild + restart the preview (node scripts/preview.mjs); pass --allow-stale only when testing a foreign bundle on purpose.`);
      process.exit(2);
    }
  }
}

if (listOnly) {
  console.log(anchor);
  for (const f of files) console.log(f);
  console.log(`${files.length} of ${all.length} suite(s) selected${only ? ` (--only=${only})` : ''}${shard ? ` (--shard=${shard.n}/${shard.m})` : ''}`);
  process.exit(0);
}

// Item 32: Per-suite timeout (default 180s, --suite-timeout N)
// Overrideable via env: SUITE_TIMEOUT_MS or JOURNEY_TIMEOUT_MS
const SUITE_TIMEOUT_MS = Number(process.env.SUITE_TIMEOUT_MS || process.env.JOURNEY_TIMEOUT_MS || 180000);

let failed = 0;
const skipped = [];
const timings = [];
const timeouts = [];

for (const f of files) {
  const t0 = Date.now();
  const r = spawnSync('node', [`tests/${f}`], { stdio: 'inherit', timeout: SUITE_TIMEOUT_MS });
  const wall = (Date.now() - t0) / 1000;
  timings.push({ f, wall });
  if (r.status === SKIP_CODE) {
    skipped.push(f);
    continue;
  }
  const timedOut = Boolean(r.error && r.error.code === 'ETIMEDOUT') || r.signal === 'SIGTERM';
  if (timedOut) {
    console.error(`JOURNEY TIMEOUT after ${wall.toFixed(1)}s (budget ${SUITE_TIMEOUT_MS}ms): ${f}`);
    timeouts.push(f);
    failed++;
    continue; // continue with rest instead of break
  }
  if (r.status !== 0) {
    console.error(`JOURNEY FAILED: ${f}`);
    failed++;
    // N-sweep (2027-01-01): JOURNEYS_KEEP_GOING=1 runs every suite and reports
    // the full red set (a sweep needs the whole ledger, not the first red);
    // default stays fail-fast.
    if (process.env.JOURNEYS_KEEP_GOING === '1') continue;
    break;
  }
  console.log(`  ✓ ${f} ${wall.toFixed(1)}s`);
}
// Flake ledger input: the slowest suites are the ones that will flake first under load.
const slowest = [...timings].sort((a, b) => b.wall - a.wall).slice(0, 5);
if (slowest.length) console.log(`\nslowest suites: ${slowest.map((t) => `${t.f} ${t.wall.toFixed(0)}s`).join(' · ')}`);
const ran = files.length - skipped.length;
for (const f of skipped) console.log(`skipped (precondition missing): ${f}`);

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
  console.error(`\n!! THE SERVED BUNDLE CHANGED DURING THIS RUN: ${servedBundle} -> ${servedAtEnd}`);
  console.error('   Suites did not all test the same build, so this result cannot be read as one verdict.');
}
// 2026-12-28 (pi-main, journey-runner-filter pin): an explicit --only that ends up 100%
// precondition-skipped ran NOTHING. Printing 'ALL 0 SELECTED ... PASS' is the exact
// false-green critique C3 forbids - explicit selection must be named loud and must
// never hide a total skip inside an ALL-PASS summary.
if (ran === 0) {
  console.error(`\n${skipped.length} selected journey suite(s)${only ? ` (--only=${only})` : ''} were ALL precondition-skipped - nothing ran, so there is no evidence; refusing to report PASS. Start the suite's required preview and re-run.`);
  process.exit(1);
}
console.log(
  failed
    ? `\n${failed} of ${files.length} selected journey suite(s) FAILED${timeouts.length ? ' (TIMEOUT — not an assertion verdict)' : ''}  [${anchor}]`
    : `\nALL ${ran}${only ? ` SELECTED (--only=${only})` : ''} JOURNEY SUITES PASS${skipped.length ? ` (${skipped.length} skipped: precondition missing)` : ''}  [${anchor}]`,
);
process.exit(failed || bundleSwapped ? 1 : 0);