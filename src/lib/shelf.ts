/**
 * The Shelf — per-night tower record store (spec: C:/tmp/tower-shelf-spec.md).
 *
 * Counts only, never verdicts (D1 rails): height reached, collapses, steady/
 * cool spends per seat, summit flag, rebuilds, plus the fall pile (block ids
 * + heat — the only content, required to render the scars). Bounded at
 * SHELF_CAP entries, oldest tail dropped, FIRST entry never dropped (the
 * first-night keepsake). Pure parse/serialize; storage glue is thin and
 * guarded for non-browser runtimes. Corrupt input -> fresh shelf, never throws.
 */

export interface FallenBlock {
  id: string;
  heat: number;
}

export interface ShelfEntry {
  date: string; // 'YYYY-MM-DD'
  heightReached: number;
  collapses: number;
  fallPile: FallenBlock[];
  steady: { a: number; b: number };
  cool: { a: number; b: number };
  summit: boolean;
  rebuilds: number;
  played: boolean;
}

export interface Shelf {
  version: 1;
  entries: ShelfEntry[];
}

export const SHELF_CAP = 24;
export const SHELF_KEY = 'ember.shelf.v1';

export function emptyEntry(date: string): ShelfEntry {
  return {
    date,
    heightReached: 0,
    collapses: 0,
    fallPile: [],
    steady: { a: 0, b: 0 },
    cool: { a: 0, b: 0 },
    summit: false,
    rebuilds: 0,
    played: false,
  };
}

function isEntry(x: unknown): x is ShelfEntry {
  if (!x || typeof x !== 'object') return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.date === 'string' &&
    typeof e.heightReached === 'number' &&
    typeof e.collapses === 'number' &&
    Array.isArray(e.fallPile) &&
    typeof e.steady === 'object' && e.steady !== null &&
    typeof e.cool === 'object' && e.cool !== null &&
    typeof e.summit === 'boolean' &&
    typeof e.rebuilds === 'number' &&
    typeof e.played === 'boolean'
  );
}

/** Parse; corrupt or wrong-version input yields a fresh empty shelf. */
export function parseShelf(raw: string | null): Shelf {
  if (!raw) return { version: 1, entries: [] };
  try {
    const parsed = JSON.parse(raw) as { version?: number; entries?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return { version: 1, entries: [] };
    return { version: 1, entries: parsed.entries.filter(isEntry) };
  } catch {
    return { version: 1, entries: [] };
  }
}

export function serializeShelf(shelf: Shelf): string {
  return JSON.stringify(shelf);
}

/** Drop oldest tail beyond cap; the first entry (keepsake) is never dropped. */
export function pruneShelf(entries: ShelfEntry[]): ShelfEntry[] {
  if (entries.length <= SHELF_CAP) return entries;
  return [entries[0], ...entries.slice(entries.length - (SHELF_CAP - 1))];
}

/**
 * Merge a night's observed tower facts into the shelf (spec §2.3):
 * heightReached = max, collapses/steady/cool/rebuilds +=, fallPile concat
 * in fall order, summit = OR, played = true. Entries stay date-ascending.
 */
export function upsertEntry(
  shelf: Shelf,
  date: string,
  facts: Partial<Omit<ShelfEntry, 'date'>>,
): Shelf {
  const existing = shelf.entries.find((e) => e.date === date);
  const base = existing ?? emptyEntry(date);
  const merged: ShelfEntry = {
    ...base,
    heightReached: Math.max(base.heightReached, facts.heightReached ?? 0),
    collapses: base.collapses + (facts.collapses ?? 0),
    fallPile: [...base.fallPile, ...(facts.fallPile ?? [])],
    steady: {
      a: base.steady.a + (facts.steady?.a ?? 0),
      b: base.steady.b + (facts.steady?.b ?? 0),
    },
    cool: {
      a: base.cool.a + (facts.cool?.a ?? 0),
      b: base.cool.b + (facts.cool?.b ?? 0),
    },
    summit: base.summit || (facts.summit ?? false),
    rebuilds: base.rebuilds + (facts.rebuilds ?? 0),
    played: true,
  };
  const entries = existing
    ? shelf.entries.map((e) => (e.date === date ? merged : e))
    : [...shelf.entries.filter((e) => e.date < date), merged, ...shelf.entries.filter((e) => e.date > date)];
  return { version: 1, entries: pruneShelf(entries) };
}

/** Seed one zeroed entry per historical night (played: false — no tower ran). */
export function migrateNights(nights: { date: string }[]): Shelf {
  const entries = nights
    .map((n) => n.date)
    .filter((d, i, arr) => arr.indexOf(d) === i)
    .sort()
    .map((date) => emptyEntry(date));
  return { version: 1, entries: pruneShelf(entries) };
}

// ---- thin storage glue (guarded; pure functions above are the contract) ----

export function loadShelfFromStorage(): Shelf {
  try {
    if (typeof localStorage === 'undefined') return { version: 1, entries: [] };
    return parseShelf(localStorage.getItem(SHELF_KEY));
  } catch {
    return { version: 1, entries: [] };
  }
}

export function saveShelfToStorage(shelf: Shelf): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(SHELF_KEY, serializeShelf(shelf));
    return true;
  } catch {
    return false;
  }
}
