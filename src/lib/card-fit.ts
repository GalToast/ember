/**
 * Runtime card-fit DECISION logic, extracted from Card.svelte (next-50 #22)
 * so the shrink loop is unit-testable without a DOM.
 *
 * The component owns everything DOM: reading scroll/client heights at a given
 * --fit scale and writing the property back. This module owns only the
 * arithmetic: start at 1, shrink in 4% steps until neither panel overflows
 * by more than the tolerance, never below the floor, bounded iterations.
 * Behavior is byte-identical to the inline loop it replaced (2026-12-14).
 *
 * Why measure at all: the size envelope is a character count, not a
 * measurement — variable fonts wrap differently per device (S23 slowburn-006
 * clipped on-device while passing headless). See Card.svelte effect comment.
 */

export type FitMeasurer = (scale: number) => { textOver: number; speakOver: number; sheetOver?: number };

export const FIT_STEP = 0.04;
export const FIT_TOLERANCE_PX = 2;
export const FIT_MAX_STEPS = 12;

/** Small-height phones get a lower floor: the card is shorter, so type must give more.
 *  Staged-art cards get the low floor at any height (S23 frame 2026-12-15): the art
 *  band takes ~26% of the card before text starts, and at font_scale 1.3 the 0.68
 *  floor still left long extreme prompts clipped above the safeword strip. */
export function fitFloorForHeight(innerHeightPx: number, hasArt = false): number {
  // 600, not 500 (2026-12-22 UI audit): at 320x568 the card hit the 0.68 floor with a long
  // prompt still clipped, leaving hidden scroll as the only way to read a sentence. One more
  // shrink notch is preferable to a mid-sentence cut; the scroll fallback still exists below.
  return hasArt || innerHeightPx < 700 ? 0.54 : 0.68;
}

/**
 * Walk scales 1, 1-step, 1-2*step, … calling `measure(k)` at each applied
 * scale (the caller sets --fit=k before measuring), stopping at the first
 * scale where both overflows are within tolerance, or at the floor.
 * Returns the final scale applied.
 */
export function computeFitScale(measure: FitMeasurer, floor: number): number {
  let k = 1;
  for (let i = 0; i < FIT_MAX_STEPS; i++) {
    const { textOver, speakOver, sheetOver = 0 } = measure(k);
    if (textOver <= FIT_TOLERANCE_PX && speakOver <= FIT_TOLERANCE_PX && sheetOver <= FIT_TOLERANCE_PX) return k;
    if (k - FIT_STEP < floor) return floor;
    k -= FIT_STEP;
  }
  return k;
}
