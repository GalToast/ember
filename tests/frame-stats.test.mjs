/**
 * Self-test for scripts/lib/frame-stats.mjs.
 *
 * Frame timings cannot be asserted deterministically, but the arithmetic that decides PASS/FAIL can,
 * and that arithmetic is where a perf gate lies: an off-by-one in percentile, or a dropped-frame
 * threshold that rounds a bad run into a green one. These cases pin the maths, including the
 * boundaries, so the measurement script only has to measure.
 */
import { percentile, summarize, compare } from '../scripts/lib/frame-stats.mjs';

let failed = 0;
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`ok   ${name}`);
  else {
    failed++;
    console.log(`FAIL ${name}${detail ? ' — ' + detail : ''}`);
  }
};

// percentile: nearest-rank, inclusive, robust to unsorted input
ok('p50 of 1..10 is 5', percentile([1,2,3,4,5,6,7,8,9,10], 50) === 5);
ok('p95 of 1..10 is 10', percentile([1,2,3,4,5,6,7,8,9,10], 95) === 10);
ok('p0 is the minimum', percentile([5,1,9], 0) === 1);
ok('p100 is the maximum', percentile([5,1,9], 100) === 9);
ok('unsorted input is sorted first', percentile([10,1,5,3], 50) === 3);
ok('empty input is NaN, not 0', Number.isNaN(percentile([], 50)));

// summarize: the 2-budget dropped-frame rule
const steady = Array.from({ length: 100 }, () => 16);
const s1 = summarize(steady);
ok('steady 16ms run drops nothing', s1.dropped === 0 && s1.droppedPct === 0);
ok('steady run p95 is 16', s1.p95 === 16);

const oneLate = [...steady.slice(1), 20]; // 20ms: late, but under 2 budgets (33.3ms)
const s2 = summarize(oneLate);
ok('a 20ms frame is late but NOT dropped', s2.dropped === 0 && s2.worstPct > 0, `dropped=${s2.dropped} worst=${s2.worstPct}`);

const oneStall = [...steady.slice(1), 40]; // 40ms: over 2 budgets -> dropped
const s3 = summarize(oneStall);
ok('a 40ms frame IS dropped', s3.dropped === 1, `dropped=${s3.dropped}`);
ok('droppedPct is a percentage of frames', Math.abs(s3.droppedPct - 1) < 1e-9, String(s3.droppedPct));

ok('empty run reports NaN rather than a passing 0', Number.isNaN(summarize([]).p95));

// compare: relative verdict
const base = summarize(steady);
const good = compare(summarize(steady.map((d) => d + 1)), base);
ok('+1ms at p95 passes', good.pass === true, JSON.stringify(good));

const bad = compare(summarize(steady.map((d) => d + 8)), base);
ok('+8ms at p95 fails', bad.pass === false, JSON.stringify(bad));

const worse = compare(summarize([...steady.slice(0, 94), 40, 40, 40, 40, 40, 40]), base);
ok('extra dropped frames fail even when p95 shifts little', worse.pass === false, JSON.stringify(worse));

console.log(failed === 0 ? '\nFRAME-STATS SELF-TEST PASS' : `\n${failed} frame-stats check(s) FAILED`);
process.exit(failed === 0 ? 0 : 1);
