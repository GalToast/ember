/**
 * Recap math for the pause overlay ("tonight so far") and the finale.
 *
 * Pure functions only: no DOM, no state, no clock. The components own
 * rendering; this file owns the numbers so they can be tested headless.
 */

export interface ArcPoint {
  x: number;
  y: number;
  level: number;
}

export interface ArcGeometry {
  points: ArcPoint[];
  /** SVG path data: `M x,y L x,y …` (a single point is a move only). */
  path: string;
  /** highest / lowest heat actually drawn tonight */
  max: number;
  min: number;
}

const HEAT_MIN = 1;
const HEAT_MAX = 10;

/**
 * The night's heat sequence as SVG geometry. Levels <= 0 or non-finite are
 * dropped (an unresolved card id must not become a point at the floor).
 * One level yields a single dot; the caller draws a circle instead of a path.
 */
export function heatArc(levels: number[], opts: { width?: number; height?: number; pad?: number } = {}): ArcGeometry | null {
  const clean = levels.filter((l) => Number.isFinite(l) && l > 0);
  if (clean.length === 0) return null;
  const width = opts.width ?? 280;
  const height = opts.height ?? 44;
  const pad = opts.pad ?? 4;
  const x = (i: number) => (clean.length === 1 ? width / 2 : pad + (i / (clean.length - 1)) * (width - pad * 2));
  const y = (level: number) => height - pad - ((level - HEAT_MIN) / (HEAT_MAX - HEAT_MIN)) * (height - pad * 2);
  const points = clean.map((level, i) => ({ x: x(i), y: y(level), level }));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  return { points, path, max: Math.max(...clean), min: Math.min(...clean) };
}

export interface RecapStats {
  cards: number;
  skips: number;
  tokens: { a: number; b: number };
  turn: 'a' | 'b';
  /**
   * Per-seat split when the night records seat attribution. Null until then:
   * the UI shows the combined counts rather than a fabricated split
   * (review condition 1, design-night-recap slice 2). The night record keeps
   * only the CURRENT turn, not a history, so null is the honest value today.
   */
  split: { a: number; b: number } | null;
}

/** Counters for the recap line. Every field is clamped to a sane number: a
 *  persisted night from an older build can be missing fields, and the recap
 *  must never print NaN. */
export function recapStats(night: {
  count?: number;
  skips?: number;
  tokens?: { a?: number; b?: number };
  turn?: 'a' | 'b';
}): RecapStats {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
  return {
    cards: num(night.count),
    skips: num(night.skips),
    tokens: { a: num(night.tokens?.a), b: num(night.tokens?.b) },
    turn: night.turn === 'b' ? 'b' : 'a',
    split: null,
  };
}

export interface KeptChip {
  id: string;
  label: string;
}

/**
 * The kept-cards row: unique seen ids in draw order, labelled, capped to the
 * newest `cap`. A card that cannot be resolved is dropped rather than shown
 * as a raw id (ids are engine names, not something a couple should read).
 */
export function keptRow(seen: string[], labelOf: (id: string) => string | null, cap = 8, keeperId?: string | null): KeptChip[] {
  const out: KeptChip[] = [];
  const dedupe = new Set<string>();
  for (const id of seen) {
    if (dedupe.has(id)) continue;
    dedupe.add(id);
    const label = labelOf(id);
    if (label) out.push({ id, label });
  }
  const row = out.slice(-cap);
  // Overflow: a keeper picked early fell out of the newest-8 row, so the
  // finale's keeper line (looked up in this row) silently vanished on any
  // night longer than 8 cards. The keeper always keeps its chip.
  if (keeperId && !row.some((k) => k.id === keeperId)) {
    const keeper = out.find((k) => k.id === keeperId);
    if (keeper) return [...row.slice(1), keeper];
  }
  return row;
}

/**
 * Build counted sentences for the night's top outcomes (skipped/softened).
 * Returns an array of sentence strings like:
 *   "Skipped most often tonight: 3× Card Name, 2× Another Card"
 *   "Softened most often tonight: 1× Card Name"
 * Only includes entries with count > 0. Empty array if no outcomesTop.
 */
export function formatOutcomesSentences(
  outcomesTop: { skipped: Array<{ id: string; count: number }>; softened: Array<{ id: string; count: number }> } | undefined,
  labelOf: (id: string) => string | null
): string[] {
  if (!outcomesTop) return [];
  const sentences: string[] = [];
  if (outcomesTop.skipped.length > 0) {
    const parts = outcomesTop.skipped
      .map(({ id, count }) => {
        const label = labelOf(id);
        return label ? `${count}× ${label}` : null;
      })
      .filter((s): s is string => s !== null);
    if (parts.length > 0) {
      sentences.push(`Skipped most often tonight: ${parts.join(', ')}`);
    }
  }
  if (outcomesTop.softened.length > 0) {
    const parts = outcomesTop.softened
      .map(({ id, count }) => {
        const label = labelOf(id);
        return label ? `${count}× ${label}` : null;
      })
      .filter((s): s is string => s !== null);
    if (parts.length > 0) {
      sentences.push(`Softened most often tonight: ${parts.join(', ')}`);
    }
  }
  return sentences;
}

