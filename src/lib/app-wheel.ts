import { eligibleSegments, WHEEL_SEGMENTS, WHEEL_PROMISE, type WheelSegment } from './wheel';

/**
 * Pure display helpers for the naughty wheel (extracted from App.svelte, #17 slice).
 * The reducer still owns the pick; these only compute the visible pool / landed copy.
 */
export function wheelPoolFor(opts: {
  heatCeiling: number;
  adultUnlocked: boolean;
  live: boolean;
  decks?: string[];
  available?: { types: string[]; maxLevel: number };
  lastType?: string;
}): WheelSegment[] {
  const base = eligibleSegments({
    heatCeiling: opts.heatCeiling,
    adultUnlocked: opts.adultUnlocked,
    decks: opts.decks,
    available: opts.available,
    lastType: opts.lastType,
  });
  return base.filter((s) => opts.live || (s.id !== 'H11' && s.id !== 'H14'));
}

export function wheelSegmentFor(landedId: string | null | undefined): WheelSegment | null {
  if (!landedId) return null;
  return WHEEL_SEGMENTS.find((s) => s.id === landedId) ?? null;
}

export function wheelPromiseFor(landedId: string | null | undefined): string {
  const seg = wheelSegmentFor(landedId);
  return seg ? WHEEL_PROMISE[seg.id] : '';
}
