/**
 * Chunk-budget gate unit checks (top-25 #13) â€” pure measurement/budget logic.
 * Run: node --experimental-strip-types --no-warnings tests/chunk-budget.test.mjs
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { measureChunks, checkBudgets, measurePublic, checkPublicBudget, BUDGETS, APK_BUDGETS } from '../scripts/check-chunks.mjs';
import { mkdirSync } from 'node:fs';

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name); console.log('FAIL ' + name + (detail ? ` â€” ${detail}` : '')); }
}

// Tripwires as recorded in scripts/check-chunks.mjs (2026-12-25 ratchet:
// night-end UI measured index 201,027B / CSS 200,564B at c7f8ddc).
// Synced 2026-12-27 to scripts/check-chunks.mjs (index 209,400 from v4 card material;
// CSS 210,500 from the probe-verified v12 card-face port, measured 210,288B).
  ok('budgets are the recorded tripwires', BUDGETS.indexBytesMax === 266_200 && BUDGETS.totalJsBytesMax === 1_550_000 && BUDGETS.singleChunkBytesMax === 700_000 && BUDGETS.totalCssBytesMax === 259_300, JSON.stringify(BUDGETS));

const dir = mkdtempSync(path.join(tmpdir(), 'chunk-budget-'));
try {
  writeFileSync(path.join(dir, 'index-abc123.js'), 'x'.repeat(150_000));
  writeFileSync(path.join(dir, 'extreme-def456.js'), 'y'.repeat(590_000));
  writeFileSync(path.join(dir, 'spark-ghi789.js'), 'z'.repeat(10_000));
  writeFileSync(path.join(dir, 'notes.txt'), 'not js');
  writeFileSync(path.join(dir, 'style-abc.css'), 'c'.repeat(20_000));
  const m = measureChunks(dir);
  ok('measures index bytes', m.indexBytes === 150_000, String(m.indexBytes));
  ok('measures total JS', m.totalJsBytes === 750_000, String(m.totalJsBytes));
  ok('largest chunk identified', m.largest?.file === 'extreme-def456.js' && m.largest.bytes === 590_000);
  ok('within budgets passes', checkBudgets(m).length === 0, checkBudgets(m).join('; '));
  ok('measures total CSS bytes', m.totalCssBytes === 20_000, String(m.totalCssBytes));

  writeFileSync(path.join(dir, 'index-abc123.js'), 'x'.repeat(270_000)); // over the 264,000 overflow-integration cap
  const over = measureChunks(dir);
  const ff = checkBudgets(over);
  ok('oversized index trips the first-paint budget', ff.some((f) => f.includes('index chunk')), ff.join('; '));

  writeFileSync(path.join(dir, 'huge.js'), 'q'.repeat(800_000));
  const over2 = measureChunks(dir);
  ok('oversized single chunk trips', checkBudgets(over2).some((f) => f.includes('largest chunk')), checkBudgets(over2).join('; '));

  writeFileSync(path.join(dir, 'style-big.css'), 'd'.repeat(250_000));
  const overCss = measureChunks(dir);
  ok('oversized total CSS trips', checkBudgets(overCss).some((f) => f.includes('total CSS')), checkBudgets(overCss).join('; '));

  // APK mode: entry chunk carries the staged-art manifest (measured 287,042B
  // at 900 staged webp on 2026-12-20). PWA budget still rejects it; APK budget
  // accepts it, but the APK budget still catches a real first-paint regression.
  ok('APK budgets keep the PWA single-chunk and CSS caps',
    APK_BUDGETS.singleChunkBytesMax === BUDGETS.singleChunkBytesMax && APK_BUDGETS.totalCssBytesMax === BUDGETS.totalCssBytesMax,
    JSON.stringify(APK_BUDGETS));
  ok('APK budget is larger than PWA index budget', APK_BUDGETS.indexBytesMax > BUDGETS.indexBytesMax);
  const apkIndex = { indexBytes: 287_042, totalJsBytes: 1_466_510, totalCssBytes: 187_193, largest: { file: 'extreme-CYg9__qB.js', bytes: 312_118 }, files: [] };
  ok('287,042B APK index fails the PWA budget', checkBudgets(apkIndex).some((f) => f.includes('index chunk')), checkBudgets(apkIndex).join('; '));
  ok('287,042B APK index passes the APK budget', checkBudgets(apkIndex, APK_BUDGETS).length === 0, checkBudgets(apkIndex, APK_BUDGETS).join('; '));
  ok('APK budget still trips on an oversized index', checkBudgets({ ...apkIndex, indexBytes: APK_BUDGETS.indexBytesMax + 1 }, APK_BUDGETS).some((f) => f.includes('index chunk')));
  ok('APK budget still trips on oversized total JS', checkBudgets({ ...apkIndex, totalJsBytes: APK_BUDGETS.totalJsBytesMax + 1 }, APK_BUDGETS).some((f) => f.includes('total JS')));
} finally {
  rmSync(dir, { recursive: true, force: true });
}

// #93: public/ payload budget (unreferenced 9.1MB deck-faces-v3b shipped blind)
{
  const pub = mkdtempSync(path.join(tmpdir(), 'public-budget-'));
  try {
    mkdirSync(path.join(pub, 'art'), { recursive: true });
    writeFileSync(path.join(pub, 'art', 'a.webp'), 'x'.repeat(1000));
    writeFileSync(path.join(pub, 'icon.svg'), 'y'.repeat(100));
    const m = measurePublic(pub);
    ok('measurePublic totals nested files', m.totalBytes === 1100 && m.byEntry.art === 1000, JSON.stringify(m));
    ok('public within budget passes', checkPublicBudget(m).length === 0);
    const over = checkPublicBudget({ totalBytes: BUDGETS.publicBytesMax + 1, byEntry: { 'deck-faces-v3b': BUDGETS.publicBytesMax + 1 } });
    ok('oversized public payload trips and names the dir', over.length === 1 && over[0].includes('deck-faces-v3b'), over.join('; '));
    ok('real public/ is within budget', checkPublicBudget(measurePublic()).length === 0,
      JSON.stringify(measurePublic()));
    ok('deck-faces-v3b no longer ships from public/', !measurePublic().byEntry['deck-faces-v3b']);
  } finally { rmSync(pub, { recursive: true, force: true }); }
}

ok('missing dist is a clear failure, not a pass', checkBudgets(null).length === 1 && /missing/.test(checkBudgets(null)[0]));

console.log(fails.length === 0 ? `\nCHUNK BUDGET PASS (${pass} checks)` : `\nCHUNK BUDGET FAIL (${fails.length})`);
process.exit(fails.length === 0 ? 0 : 1);
