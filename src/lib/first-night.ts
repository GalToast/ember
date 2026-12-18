/**
 * First-night path (D6) — pure, rune-free helpers.
 *
 * D6: a couple's first night opens on ONE card at their OWN ceiling ("gentle" only
 * when the ceiling itself is gentle), suggests Cascade as the first minigame (the
 * one that already fires the D2 award and plays on one device), and ends through
 * the anchor closing ritual (D5) into the finale.
 *
 * SINGLE SOURCE OF TRUTH: the deck data lives in content/decks/*.json and the game
 * roster in content/games.json; these helpers only read structural shapes handed in
 * by the caller, so they stay dependency-free and unit-testable.
 */

/** Cascade is the first minigame of the first-night path. */
export const FIRST_NIGHT_GAME = 'cascade';

export interface FirstNightCardLike {
  id: string;
  level?: number;
  tags?: string[];
}

export interface FirstNightPickOpts {
  struck?: readonly string[];
  retired?: readonly string[];
  seen?: readonly string[];
}

/** True when the couple has never completed a night (no entries in persisted.nights). */
export function isFirstNight(persisted: { nights?: unknown } | null | undefined): boolean {
  const nights = (persisted as { nights?: unknown } | null | undefined)?.nights;
  return !Array.isArray(nights) || nights.length === 0;
}

/** Match game.svelte.ts clampLevel: finite levels clamp to the 1..10 heat scale. */
export function clampHeat(level: unknown): number {
  const n = Number(level);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(10, Math.round(n)));
}

/**
 * The highest card level available at or under the couple's ceiling (after struck
 * tags, retired ids and cards already in `seen`). This becomes draw()'s `minLevel`
 * for the first card, so the card lands ON the couple's ceiling when the decks
 * hold one there, and on the highest level the decks do hold otherwise. Returns
 * undefined when no card fits.
 */
export function firstNightMinLevel(
  cards: readonly FirstNightCardLike[],
  ceiling: number,
  opts?: FirstNightPickOpts,
): number | undefined {
  const struck = new Set(opts?.struck ?? []);
  const retired = new Set(opts?.retired ?? []);
  const seen = new Set(opts?.seen ?? []);
  const top = clampHeat(ceiling);
  let best: number | undefined;
  for (const c of cards) {
    if (!c || typeof c.id !== 'string' || retired.has(c.id) || seen.has(c.id)) continue;
    if (c.tags?.some((t) => struck.has(t))) continue;
    const lv = clampHeat(c.level);
    if (lv > top) continue;
    if (best === undefined || lv > best) best = lv;
  }
  return best;
}

/** Draw options for the first-night card, or undefined when the pool has no fit. */
export function firstNightDrawOpts(
  cards: readonly FirstNightCardLike[],
  ceiling: number,
  opts?: FirstNightPickOpts,
): { minLevel: number } | undefined {
  const minLevel = firstNightMinLevel(cards, ceiling, opts);
  return minLevel === undefined ? undefined : { minLevel };
}

/**
 * The first-night suggestion for a roster, or null. The hub never re-orders its
 * roster; it only marks this one tile. Only a registered minigame qualifies.
 */
export function firstNightSuggestion(
  rows: readonly { id: string; kind?: string }[],
  firstNight: boolean,
): string | null {
  if (!firstNight) return null;
  return rows.some((g) => g.id === FIRST_NIGHT_GAME && g.kind === 'minigame')
    ? FIRST_NIGHT_GAME
    : null;
}
