/**
 * Frame-timing statistics.
 *
 * Kept in its own module so the ARITHMETIC can be unit-tested even though the measurements
 * themselves vary run to run. A perf harness whose maths is untested is a harness that can report
 * a comfortable p95 by dropping frames on the floor.
 */

/** Nearest-rank percentile over an unsorted array of durations (ms). */
export function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

/**
 * Summarise rAF frame deltas.
 *
 * `budgetMs` is the per-frame budget (16.67 at 60Hz). A frame worth MORE than 2 budgets is counted
 * as a dropped frame: one frame late is a wobble, two is visible.
 */
export function summarize(deltas, budgetMs = 1000 / 60) {
  if (!Array.isArray(deltas) || deltas.length === 0) {
    return { frames: 0, p50: NaN, p95: NaN, p99: NaN, max: NaN, dropped: 0, droppedPct: NaN, worstPct: NaN };
  }
  const dropped = deltas.filter((d) => d > 2 * budgetMs).length;
  return {
    frames: deltas.length,
    p50: +percentile(deltas, 50).toFixed(2),
    p95: +percentile(deltas, 95).toFixed(2),
    p99: +percentile(deltas, 99).toFixed(2),
    max: +Math.max(...deltas).toFixed(2),
    dropped,
    droppedPct: +((dropped / deltas.length) * 100).toFixed(1),
    worstPct: +((deltas.filter((d) => d > budgetMs).length / deltas.length) * 100).toFixed(1),
  };
}

/**
 * Compare a measured run against its own animation-free baseline.
 *
 * Absolute frame times in headless Chromium are noisy and machine-dependent, so the verdict is
 * RELATIVE: how much worse is the band than the same screen with the animation switched off?
 */
export function compare(withArt, baseline) {
  const p95Delta = withArt.p95 - baseline.p95;
  const droppedDelta = withArt.droppedPct - baseline.droppedPct;
  return {
    p95Delta: +p95Delta.toFixed(2),
    droppedPctDelta: +droppedDelta.toFixed(1),
    // Both budgets must hold for a pass: the band may not add more than 4ms at p95, and may not add
    // more than 2 percentage points of dropped frames.
    pass: p95Delta <= 4 && droppedDelta <= 2,
  };
}
