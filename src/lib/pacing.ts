/**
 * Night pacing — the climb.
 *
 * Fred 2026-12-30: "shouldn't we pace the cards so people don't cum from the
 * first draw?" Before this, draw() dealt uniformly from everything at or
 * under the ceiling, so an All-Cards night at ceiling 10 could open on a
 * level-10 reserve card (252 of 1820 cards) and the heat slider only
 * decided what was *allowed*, never what the night *felt* like.
 *
 * The model: the ceiling is where the night is headed, not where it starts.
 * The dealable cap starts gentle (level 3) and climbs to the ceiling over
 * ~14 draws on a smoothstep, and no single step jumps more than 2 levels
 * past the last card dealt. The cap is a preference, never a wall: draw()
 * applies it only when it leaves a non-empty pool, so a single-deck
 * Extreme night (min level 7) still deals — choosing that deck IS the
 * pacing decision. Explicit asks (the wheel's hottest-card minLevel) skip
 * pacing entirely: a deliberate request outranks the climb.
 *
 * Pure and dependency-free so unit tests can pin the curve directly.
 */

/** First cards of the night never exceed this level when the pool allows. */
export const PACE_START_LEVEL = 3;
/** Draws to climb from the start level to the ceiling. */
export const PACE_RAMP_DRAWS = 14;
/** Largest level jump allowed from one dealt card to the next. */
export const PACE_MAX_STEP = 2;

const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));

/**
 * Highest level the next draw should deal, given how many cards have been
 * dealt tonight (drawIndex), the couple's ceiling, and the last level dealt.
 * Always within [1, ceiling]; equals the ceiling once the ramp completes.
 */
export function paceCap(drawIndex: number, ceiling: number, lastLevel?: number): number {
  const ceil = clamp(Math.round(ceiling), 1, 10);
  const start = Math.min(ceil, PACE_START_LEVEL);
  if (ceil <= start) return ceil;
  const t = clamp(drawIndex / PACE_RAMP_DRAWS, 0, 1);
  const eased = t * t * (3 - 2 * t); // smoothstep: gentle start, gentle arrival
  let cap = Math.round(start + (ceil - start) * eased);
  if (typeof lastLevel === 'number' && Number.isFinite(lastLevel)) {
    // Step cap with an escape: a pool with nothing between (Spark+Extreme)
    // would otherwise trap the night at last+2 forever, since every dealt
    // card stays low. The allowance widens as the night goes on, so the
    // jump still arrives gradually instead of never.
    const escape = Math.floor(Math.max(0, drawIndex - PACE_RAMP_DRAWS / 2) / 3);
    cap = Math.min(cap, clamp(Math.round(lastLevel), 1, 10) + PACE_MAX_STEP + escape);
  }
  return clamp(cap, 1, ceil);
}

/** One-line description of the climb for setup surfaces. */
export function paceLine(ceiling: number): string {
  const ceil = clamp(Math.round(ceiling), 1, 10);
  if (ceil <= PACE_START_LEVEL) return `every card at level ${ceil} or under`;
  return `starts gentle, climbs to ${ceil} over the first ${PACE_RAMP_DRAWS} cards`;
}
