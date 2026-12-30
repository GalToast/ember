/**
 * Coverage aggregator unit checks (top-25 #21): merge logic, floor ratchet,
 * summarize over synthetic V8 docs + temp sources. No real coverage needed.
 * Run: node --experimental-strip-types --no-warnings tests/coverage-report.test.mjs
 */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { mergeCoverage, summarize, checkFloor } from '../scripts/coverage-report.mjs';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

const root = mkdtempSync(path.join(tmpdir(), 'cov-'));
try {
  mkdirSync(path.join(root, 'src/lib'), { recursive: true });
  const srcA = 'line1\nline2\nline3\nline4\n';
  const srcB = 'alpha\nbeta\ngamma\n';
  writeFileSync(path.join(root, 'src/lib/a.ts'), srcA);
  writeFileSync(path.join(root, 'src/lib/b.ts'), srcB);
  const urlA = pathToFileURL(path.join(root, 'src/lib/a.ts')).href;
  const urlB = pathToFileURL(path.join(root, 'src/lib/b.ts')).href;

  // offsets are byte offsets into the source text
  const doc1 = { result: [
    { url: urlA, functions: [{ ranges: [
      { startOffset: 0, endOffset: srcA.length, count: 1 },
      { startOffset: 12, endOffset: 18, count: 0 }, // line3 (offset 12-17) seen, not covered — nested range can't un-cover; union wins
    ] }] },
    { url: urlB, functions: [{ ranges: [{ startOffset: 0, endOffset: 6, count: 0 }] }] },
    { url: 'node:internal/modules/cjs/loader', functions: [{ ranges: [{ startOffset: 0, endOffset: 100, count: 1 }] }] },
  ] };
  const doc2 = { result: [
    { url: urlB, functions: [{ ranges: [{ startOffset: 6, endOffset: srcB.length, count: 2 }] }] },
  ] };

  const merged = mergeCoverage([doc1, doc2], (url) => {
    if (url === urlA) return srcA;
    if (url === urlB) return srcB;
    return null;
  });
  const a = merged.get(urlA);
  const b = merged.get(urlB);
  ok('file A: all 4 lines seen', a?.seen.size === 4, JSON.stringify([...(a?.seen ?? [])]));
  ok('file A: outer range covers all lines (union semantics)', a?.covered.size === 4, JSON.stringify([...(a?.covered ?? [])]));
  ok('file B: cross-process merge covers lines 2-3', b?.covered.size === 2 && b?.seen.size === 3, JSON.stringify({ c: [...(b?.covered ?? [])], s: [...(b?.seen ?? [])] }));
  ok('file B blocks: 1 of 2 covered (count0 block stays seen-not-covered)', b?.blocksCovered === 1 && b?.blocksSeen === 2, JSON.stringify({ bc: b?.blocksCovered, bs: b?.blocksSeen }));
  ok('file A blocks: outer covered, nested count-0 block stays uncovered', a?.blocksSeen === 2 && a?.blocksCovered === 1, JSON.stringify({ bc: a?.blocksCovered, bs: a?.blocksSeen }));
  ok('non-file urls skipped by reader', merged.size === 2, String(merged.size));

  // summarize filters to src/** under ROOT — temp root differs from repo ROOT,
  // so summarize over the real repo ROOT here just proves no crash + shape.
  const s = summarize(merged);
  ok('summarize returns rows + totals shape', Array.isArray(s.rows) && typeof s.totalPct === 'number');

  // floor logic (pure)
  ok('no baseline → no failures', checkFloor(10, null).length === 0);
  ok('at floor passes', checkFloor(62.5, { floorPct: 62.5 }).length === 0);
  ok('below floor fails with guidance', checkFloor(62.4, { floorPct: 62.5 }).some((f) => /regressed/.test(f)));
  ok('above floor passes', checkFloor(90, { floorPct: 62.5 }).length === 0);

  // empty coverage must never read as 100% / floor pass
  const empty = summarize(new Map());
  ok('empty map summarizes to 0%, not 100%', empty.blockPct === 0 && empty.totalPct === 0 && empty.rows.length === 0);
  ok('empty blocks fail the floor', checkFloor(100, { floorPct: 50 }, { blocksSeen: 0 }).length > 0);
  ok('dark-file growth fails when baseline records darkCount',
    checkFloor(90, { floorPct: 50, darkCount: 3 }, { blocksSeen: 10, darkCount: 4 }).some((x) => /dark/.test(x)));
  ok('dark count at cap passes',
    checkFloor(90, { floorPct: 50, darkCount: 3 }, { blocksSeen: 10, darkCount: 3 }).length === 0);
} finally {
  rmSync(root, { recursive: true, force: true });
}

console.log(fails.length === 0 ? `\nCOVERAGE REPORT PASS (${pass} checks)` : `\nCOVERAGE REPORT FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
