/**
 * Setup pool math (fix200 #9).
 *
 * draw() deals from the selected decks PLUS the couple's custom cards
 * (game.svelte.ts concats customCards unconditionally), so Setup's
 * zero-card and safeword-required math must use that same pool. The old
 * inline math was wrong in both directions:
 *  - `decks.includes('custom')` short-circuited zeroCards to false even
 *    when the custom deck was empty and every selected deck was exhausted
 *    at the ceiling (Start enabled into an instantly-ending night), and
 *  - safewordRequired only scanned selected decks, so a level>=7 custom
 *    card in the pool never raised the safeword prompt; it also ignored
 *    retired/struck cards, demanding a safeword for a pool that could
 *    never deal level 7+.
 *
 * Pure and dependency-free so unit tests can pin it directly.
 */
export interface PoolCard {
  id: string;
  level: number;
  tags?: string[];
}

export interface SetupPoolInput {
  /** selected deck ids ('custom' may appear; it has no loaded deck entry) */
  decks: string[];
  /** loaded deck cards by deck id; absent = not loaded yet (unknown, not empty) */
  loaded: Record<string, { cards: PoolCard[] } | undefined>;
  /** the couple's custom cards — always part of the draw pool */
  custom: PoolCard[];
  heatCeiling: number;
  retired: string[];
  strikeOut: string[];
  /** fix300 #5: without the opt-in, level>=4 custom cards are not in the
   *  pool draw() deals from, so they cannot rescue a zero-card setup.
   *  Absent = consent recorded (legacy callers/tests). */
  adultConsent?: boolean;
}

function eligible(c: PoolCard, ceiling: number, retired: Set<string>, struck: Set<string>): boolean {
  return c.level <= ceiling && !retired.has(c.id) && !c.tags?.some((t) => struck.has(t));
}

/** Every card tonight could actually deal, from loaded decks + custom. */
export function setupPoolCards(input: SetupPoolInput): PoolCard[] {
  const retired = new Set(input.retired);
  const struck = new Set(input.strikeOut);
  const fromDecks = input.decks.flatMap((id) => input.loaded[id]?.cards ?? []);
  const custom = input.adultConsent === false
    ? input.custom.filter((c) => c.level < 4)
    : input.custom;
  return [...fromDecks, ...custom].filter((c) => eligible(c, input.heatCeiling, retired, struck));
}

/**
 * True only when zero is KNOWN: every selected non-custom deck is loaded
 * and the real pool (decks + custom) has no eligible card. An unloaded
 * deck is unknown, not empty — unless a custom card already proves the
 * pool non-empty, in which case this is false regardless.
 */
export function setupZeroCards(input: SetupPoolInput): boolean {
  if (input.decks.length === 0) return false;
  if (setupPoolCards(input).length > 0) return false;
  const nonCustom = input.decks.filter((id) => id !== 'custom');
  return nonCustom.every((id) => Boolean(input.loaded[id]));
}

/**
 * Tonight can actually deal a level>=7 card (deck or custom, at/under the
 * ceiling, not retired, not struck) — the safeword prompt condition.
 */
export function setupSafewordRequired(input: SetupPoolInput, gate = 7): boolean {
  if (input.heatCeiling < gate) return false;
  return setupPoolCards(input).some((c) => c.level >= gate);
}
