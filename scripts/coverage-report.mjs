#!/usr/bin/env node
/**
 * Unit-suite coverage report + floor gate (top-25 #21) — Node built-in V8
 * coverage, zero new deps.
 *
 * Why: "tests pass" was unquantified over 70+ src files. NODE_V8_COVERAGE
 * drops per-process JSON ranges; this merges them across suites and reports
 * LINE coverage for src/** files. Browser journey coverage is out of scope
 * (needs CDP plumbing) — this measures the unit suites' reach over the
 * pure-logic modules, which was the dark part.
 *
 *   node scripts/coverage-report.mjs            report over coverage/unit/*.json
 *   node scripts/coverage-report.mjs --run      run the unit runner first (coverage on)
 *   node scripts/coverage-report.mjs --write-baseline   record current total as the floor
 *   node scripts/coverage-report.mjs --dir DIR  read JSON from DIR instead
 *
 * Floor: if scripts/coverage-baseline.json exists, exit 1 when total line
 * coverage drops below baseline.floorPct. Raise the floor only upward.
 */
import { readdirSync, readFileSync, existsSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_DIR = path.join(ROOT, 'coverage/unit');
const BASELINE_PATH = path.join(ROOT, 'scripts/coverage-baseline.json');

function lineStarts(src) {
  const starts = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
  return starts;
}
function lineOf(starts, offset) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
  }
  return lo + 1;
}

/**
 * Merge V8 coverage JSON docs into per-url covered/seen line sets.
 * Ranges with count>0 mark covered; any range marks its lines seen.
 */
export function mergeCoverage(jsonDocs, readSource) {
  const byUrl = new Map();
  for (const doc of jsonDocs) {
    for (const script of doc.result ?? []) {
      const url = script.url ?? '';
      if (!byUrl.has(url)) byUrl.set(url, []);
      for (const fn of script.functions ?? []) for (const r of fn.ranges ?? []) byUrl.get(url).push(r);
    }
  }
  const out = new Map();
  for (const [url, ranges] of byUrl) {
    const src = readSource(url);
    if (src == null) continue;
    const starts = lineStarts(src);
    const covered = new Set();
    const seen = new Set();
    // Block coverage: dedupe ranges by (start,end) across processes; a block
    // is covered if ANY process counted it >0. Line coverage from V8 ranges
    // inflates (a function's root range spans its whole body) — blocks are
    // the honest metric; lines are reported as context only.
    const blocks = new Map();
    for (const r of ranges) {
      const key = `${r.startOffset}:${r.endOffset}`;
      const cur = blocks.get(key);
      blocks.set(key, { startOffset: r.startOffset, endOffset: r.endOffset, count: Math.max(cur?.count ?? 0, r.count) });
      const a = lineOf(starts, r.startOffset);
      const b = lineOf(starts, Math.max(r.startOffset, r.endOffset - 1));
      for (let ln = a; ln <= b; ln++) {
        seen.add(ln);
        if (r.count > 0) covered.add(ln);
      }
    }
    const blockList = [...blocks.values()];
    out.set(url, {
      covered, seen,
      blocksCovered: blockList.filter((r) => r.count > 0).length,
      blocksSeen: blockList.length,
    });
  }
  return out;
}

function urlToRel(url) {
  if (!url.startsWith('file:')) return null;
  let p;
  try { p = fileURLToPath(url); } catch { return null; }
  const rel = path.relative(ROOT, p);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}

export function summarize(merged) {
  const rows = [];
  let totCovered = 0, totSeen = 0, totBlocksCovered = 0, totBlocksSeen = 0;
  for (const [url, v] of merged) {
    const rel = urlToRel(url);
    if (!rel || !rel.startsWith('src/')) continue;
    const { covered, seen } = v;
    const pct = seen.size ? Math.round((1000 * covered.size) / seen.size) / 10 : 0;
    const blockPct = v.blocksSeen ? Math.round((1000 * v.blocksCovered) / v.blocksSeen) / 10 : 0;
    rows.push({ file: rel, covered: covered.size, seen: seen.size, pct, blocksCovered: v.blocksCovered ?? 0, blocksSeen: v.blocksSeen ?? 0, blockPct });
    totCovered += covered.size;
    totSeen += seen.size;
    totBlocksCovered += v.blocksCovered ?? 0;
    totBlocksSeen += v.blocksSeen ?? 0;
  }
  rows.sort((a, b) => a.blockPct - b.blockPct || b.blocksSeen - a.blocksSeen);
  return {
    rows,
    totalPct: totSeen ? Math.round((1000 * totCovered) / totSeen) / 10 : 0,
    blockPct: totBlocksSeen ? Math.round((1000 * totBlocksCovered) / totBlocksSeen) / 10 : 0,
    totCovered, totSeen, totBlocksCovered, totBlocksSeen,
  };
}

export function loadBaseline(p = BASELINE_PATH) {
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; }
}

/** Floor check on BLOCK coverage (the honest metric): returns failure strings. */
export function checkFloor(blockPct, baseline, { blocksSeen = null, darkCount = null } = {}) {
  const fails = [];
  if (blocksSeen === 0) {
    fails.push('no src/** coverage data at all (empty coverage map) — refusing to report a floor pass on zero evidence');
  }
  if (baseline && typeof baseline.floorPct === 'number' && blocksSeen !== 0 && blockPct < baseline.floorPct) {
    fails.push(`block coverage regressed: ${blockPct}% < baseline floor ${baseline.floorPct}% (raise the floor in scripts/coverage-baseline.json only by landing MORE coverage, never by lowering it)`);
  }
  // Dark files (never loaded by any unit suite) are excluded from the block
  // denominator, so the % can rise while whole files go dark. Ratchet their
  // count when the baseline records one (--write-baseline records it).
  if (baseline && typeof baseline.darkCount === 'number' && darkCount !== null && darkCount > baseline.darkCount) {
    fails.push(`dark src files increased: ${darkCount} > baseline ${baseline.darkCount} (files no unit suite loads are outside the coverage denominator)`);
  }
  return fails;
}

export function srcFilesOnDisk(root = ROOT) {
  const out = [];
  const walk = (dir, rel) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r);
      else if (/\.(ts|svelte)$/.test(e.name)) out.push(r);
    }
  };
  walk(path.join(root, 'src'), 'src');
  return out.sort();
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const args = process.argv.slice(2);
  let unitRunFailed = false;
  const dirArg = args.indexOf('--dir');
  const dir = dirArg >= 0 ? path.resolve(ROOT, args[dirArg + 1]) : DEFAULT_DIR;

  if (args.includes('--run')) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    const run = spawnSync(process.execPath, ['scripts/run-unit-tests.mjs'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, NODE_V8_COVERAGE: dir },
    });
    if (run.status !== 0) {
      console.error(`unit run failed (exit ${run.status}) — coverage from a failing suite cannot pass the floor`);
      unitRunFailed = true;
    }
  }

  if (!existsSync(dir)) {
    console.error(`no coverage JSON at ${dir} — run with --run first`);
    process.exit(1);
  }
  const docs = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => {
    try { return JSON.parse(readFileSync(path.join(dir, f), 'utf8')); } catch { return null; }
  }).filter(Boolean);

  const merged = mergeCoverage(docs, (url) => {
    try { return readFileSync(fileURLToPath(url), 'utf8'); } catch { return null; }
  });
  const { rows, totalPct, blockPct, totCovered, totSeen, totBlocksCovered, totBlocksSeen } = summarize(merged);
  const coveredFiles = new Set(rows.map((r) => r.file));
  const dark = srcFilesOnDisk().filter((f) => !coveredFiles.has(f));

  console.log(`unit-suite BLOCK coverage (src/**): ${blockPct}% (${totBlocksCovered}/${totBlocksSeen} blocks) · line coverage ${totalPct}% (${totCovered}/${totSeen} seen lines, inflated by V8 function ranges)`);
  for (const r of rows) console.log(`  ${String(r.blockPct).padStart(5)}%blk ${r.blocksCovered}/${r.blocksSeen}  ${String(r.pct).padStart(5)}%ln  ${r.file}`);
  if (dark.length) {
    console.log(`\nnever loaded by any unit suite (${dark.length}):`);
    for (const f of dark) console.log(`  ${f}`);
  }

  if (rows.length === 0 || totBlocksSeen === 0) {
    console.error('FAIL no src/** coverage data (empty coverage map) — a floor pass on zero evidence is a lie; run with --run');
    process.exit(1);
  }
  const baseline = loadBaseline();
  if (args.includes('--write-baseline')) {
    if (unitRunFailed) {
      console.error('refusing to write a coverage baseline from a failing unit run');
      process.exit(1);
    }
    const prev = baseline?.floorPct ?? 0;
    const floor = Math.max(prev, blockPct);
    const darkCap = Math.min(baseline?.darkCount ?? dark.length, dark.length);
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ floorPct: floor, darkCount: darkCap, note: 'Raise floorPct only, never lower; darkCount only down. BLOCK coverage of src/** seen blocks, measured by scripts/coverage-report.mjs --run (unit suites). Line % is context only (V8 function ranges inflate it).' }, null, 2)}\n`);
    console.log(`\nbaseline written: floorPct=${floor}% (was ${prev}%), darkCount=${darkCap}`);
    process.exit(0);
  }
  const fails = checkFloor(blockPct, baseline, { blocksSeen: totBlocksSeen, darkCount: dark.length });
  if (unitRunFailed) fails.push('unit suite failed during --run; partial coverage cannot pass');
  for (const f of fails) console.error(`FAIL ${f}`);
  process.exit(fails.length ? 1 : 0);
}
