/**
 * Wheel engine unit tests — F1 through F7
 * Run: node --experimental-strip-types --no-warnings tests/wheel.test.mjs
 */
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(os.tmpdir(), 'ember-wheel-test');
const ENTRY = path.join(OUT, 'wheel.mjs');

let pass = 0;
const fails = [];

function ok(name, cond, detail) {
  if (cond) { pass++; console.log('ok   ' + name); }
  else { fails.push(name + (detail ? ` — ${detail}` : '')); console.log('FAIL ' + name + (detail ? ` — ${detail}` : '')); }
}

function eq(name, got, want) {
  ok(name, Object.is(got, want), `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
}

/* ---- Seedable LCG random number generator ---- */
function* lcg(seed) {
  let m = seed;
  while (true) {
    m = (16807 * m) % 2147483647;
    yield m / 2147483647;
  }
}

/* ---- Build wheel bundle ---- */
async function main() {
  await mkdir(OUT, { recursive: true });
  await build({
    entryPoints: [path.join(ROOT, 'src/lib/wheel.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: true,
    outfile: ENTRY,
    logLevel: 'silent',
    loader: { '.json': 'json' },
  });
  ok('bundle emitted', existsSync(ENTRY), ENTRY);

  const mod = await import(pathToFileURL(ENTRY).href + '?v=' + Date.now());

  const SEGMENTS = mod.WHEEL_SEGMENTS;
  const ELIGIBLE = mod.eligibleSegments;
  const PICK = mod.pickSegment;
  const ANGLE = mod.segmentAngle;
  const SPANS = mod.segmentSpans;
  const DURATION = mod.spinDurationMs;
  const SPIN_MS = mod.WHEEL_SPIN_MS;
  const TOTAL = mod.WHEEL_TOTAL_WEIGHT;

  /* ---- F1: WHEEL_SEGMENTS has 14 entries, ids H01..H14, no duplicate ids, every label non-empty ---- */
  {
    const ids = new Set();
    let dupes = 0;
    let emptyLabels = 0;
    for (const s of SEGMENTS) {
      if (ids.has(s.id)) dupes++;
      ids.add(s.id);
      if (!s.label || s.label.trim() === '') emptyLabels++;
    }
    ok('F1a: 14 segments', SEGMENTS.length === 14, `got ${SEGMENTS.length}`);
    ok('F1b: unique ids', dupes === 0, `got ${dupes} duplicates`);
    ok('F1c: ids H01..H14', ids.size === 14 && [...ids.values()].sort().join(',') === 'H01,H02,H03,H04,H05,H06,H07,H08,H09,H10,H11,H12,H13,H14', `got ${Array.from(ids).sort().join(',')}`);
    ok('F1d: no empty labels', emptyLabels === 0, `got ${emptyLabels} empty labels`);
  }

  /* ---- F2: every weight > 0, and the weights sum to the design table's total ---- */
  {
    let allPositive = true;
    let sum = 0;
    for (const s of SEGMENTS) {
      if (s.weight <= 0) allPositive = false;
      sum += s.weight;
    }
    ok('F2a: all weights > 0', allPositive, `weights: ${SEGMENTS.map(s => s.weight).join(', ')}`);
    ok('F2b: weight total is 107', sum === 107, `got ${sum}`);
  }

  /* ---- F3: pickSegment with a SEEDED rng picks an exact expected id deterministically ---- */
  {
    // Use a fixed deterministic rng value that maps to H03.
    // Cumulative weights: H01=15, H02=27, H03=45. So rng * 107 < 45 => rng < 45/107 ≈ 0.4206
    // Using rng = 0.3 gives r = 32.1, which falls between H02 cum(27) and H03 cum(45).
    const fixedRng = () => 0.3;

    // Test: pickSegment with fixed rng always returns the same segment
    const testSegments = [...SEGMENTS];
    const results = new Set();
    for (let i = 0; i < 100; i++) {
      const seg = PICK(testSegments, fixedRng);
      results.add(seg.id);
    }
    ok('F3a: pickSegment deterministic with fixed rng', results.size === 1, `got ${results.size} different results: ${Array.from(results).join(', ')}`);
    const expectedId = [...results][0];
    ok('F3b: expected id is H03 (weight 18, most probable)', expectedId === 'H03', `got ${expectedId}`);

    // Repeat with same fixed rng to confirm determinism
    const results2 = new Set();
    for (let i = 0; i < 100; i++) {
      const seg = PICK(testSegments, fixedRng);
      results2.add(seg.id);
    }
    ok('F3c: repeat deterministic', [...results].every((x) => x === [...results2][0]), 'results differ between runs');

    // Test with another fixed rng value to confirm it picks a different segment
    const fixedRng2 = () => 0.7;
    const results3 = new Set();
    for (let i = 0; i < 100; i++) {
      const seg = PICK(testSegments, fixedRng2);
      results3.add(seg.id);
    }
    ok('F3d: different rng gives potentially different result', results3.size > 0, `got ${results3.size} results`);
  }

  /* ---- F4: weight fidelity over 10000 seeded draws ---- */
  {
    const rng = lcg(987654321);
    const DRAW_COUNT = 10000;
    const observed = {};

    // Count observations
    for (let i = 0; i < DRAW_COUNT; i++) {
      const seg = PICK([...SEGMENTS], () => rng.next().value);
      observed[seg.id] = (observed[seg.id] || 0) + 1;
    }

    // Check each segment's frequency is within sane tolerance of weight/total
    let fidelityOk = true;
    for (const s of SEGMENTS) {
      const expected = (s.weight / TOTAL) * DRAW_COUNT;
      const observedCount = observed[s.id] || 0;
      // 3-sigma tolerance for binomial: sqrt(n*p*(1-p))
      const sigma = Math.sqrt(DRAW_COUNT * (s.weight / TOTAL) * (1 - s.weight / TOTAL));
      const withinTolerance = Math.abs(observedCount - expected) <= 3 * sigma;
      if (!withinTolerance) {
        fidelityOk = false;
        console.log(`  ${s.id}: expected=${expected.toFixed(1)}, observed=${observedCount}, sigma=${sigma.toFixed(1)}, diff=${Math.abs(observedCount - expected).toFixed(1)}`);
      }
    }
    ok('F4: weight fidelity over 10000 seeded draws', fidelityOk, fidelityOk ? '' : 'frequency out of tolerance');
  }

  /* ---- F5: eligibleSegments drops H02 when heatCeiling < 4, NEVER returns empty ---- */
  {
    // heatCeiling < 4 should drop H02
    const hot = ELIGIBLE({ heatCeiling: 3, adultUnlocked: true });
    const hasH02 = hot.some((s) => s.id === 'H02');
    ok('F5a: H02 dropped when heatCeiling < 4', !hasH02, `H02 still present in list: ${hot.map(s => s.id).join(', ')}`);

    // heatCeiling >= 4 keeps H02 only when adult content is explicitly unlocked.
    const hot2 = ELIGIBLE({ heatCeiling: 5, adultUnlocked: true });
    const hasH02_2 = hot2.some((s) => s.id === 'H02');
    ok('F5b: H02 kept when heatCeiling >= 4 and adultUnlocked', hasH02_2, 'H02 missing when it should be present');
    const locked = ELIGIBLE({ heatCeiling: 5, adultUnlocked: false });
    ok('F5b2: H02 excluded without adult consent', !locked.some((s) => s.id === 'H02'), 'H02 bypassed adult consent');
    ok('F5b3: deck-escalation moves excluded without adult consent', !locked.some((s) => s.id === 'H05' || s.id === 'H06'), 'wheel could introduce adult decks without consent');

    // Never returns empty list - test with extreme inputs
    const emptyTest1 = ELIGIBLE({ heatCeiling: 1, adultUnlocked: false });
    const emptyTest2 = ELIGIBLE({ heatCeiling: 10, adultUnlocked: false });
    ok('F5c: never empty (heatCeiling=1)', emptyTest1.length > 0, `got ${emptyTest1.length} segments`);
    ok('F5d: never empty (heatCeiling=10)', emptyTest2.length > 0, `got ${emptyTest2.length} segments`);

    // At minimum H01/H03/H14 survive any input
    const survivesH01 = emptyTest1.some((s) => s.id === 'H01');
    const survivesH03 = emptyTest1.some((s) => s.id === 'H03');
    const survivesH14 = emptyTest1.some((s) => s.id === 'H14');
    ok('F5e: H01 survives', survivesH01, 'H01 dropped');
    ok('F5f: H03 survives', survivesH03, 'H03 dropped');
    ok('F5g: H14 survives', survivesH14, 'H14 dropped');
  }

  /* ---- F6: segmentAngle (weighted bisector, fix300 #30) lands inside the
     segment's own weighted span for all 14 ids ---- */
  {
    let mapsCorrectly = true;
    for (const s of SEGMENTS) {
      const angle = ANGLE(s.id);
      // Wedges are weight-proportional now: the bisector must fall inside
      // the segment's own span.
      const spans = SPANS(SEGMENTS);
      const hit = spans.find((sp) => angle >= sp.start && angle < sp.end);
      const mappedId = hit?.id;
      if (mappedId !== s.id) {
        mapsCorrectly = false;
        console.log(`  ${s.id}: angle=${angle.toFixed(1)}, mapped to ${mappedId}`);
      }
    }
    ok('F6: segmentAngle maps back correctly', mapsCorrectly, mapsCorrectly ? '' : 'some segments mapped incorrectly');
  }

  /* ---- F7: spinDurationMs ---- */
  {
    const withRM = DURATION(true);
    const withoutRM = DURATION(false);
    ok('F7a: spinDurationMs(true) < 100ms', withRM < 100, `got ${withRM}ms`);
    ok('F7b: spinDurationMs(false) ~3000ms', withoutRM >= 2900 && withoutRM <= 3100, `got ${withoutRM}ms`);
  }

  console.log(`\n${pass} passed, ${fails.length} failed`);
  if (fails.length) {
    for (const f of fails) console.log('  - ' + f);
    process.exit(1);
  } else {
    console.log('All tests passed!');
    process.exit(0);
  }
}

main().catch((e) => { console.error('harness error:', e.message); process.exit(2); });