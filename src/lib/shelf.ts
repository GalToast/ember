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

import { noteStorageWrite } from './storage-health.ts';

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
/** Scars kept per night (100-bug #35): the pile used to concat forever, so a
 *  long-lived shelf eventually blew the quota and saves diverged silently.
 *  A tower holds at most a few dozen blocks; 60 scars is generous. */
export const FALL_PILE_CAP = 60;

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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Finite, non-negative count or 0 — Infinity/NaN/strings never survive (#92). */
function count(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(100000, Math.max(0, Math.floor(v))) : 0;
}

function seatCounts(v: unknown): { a: number; b: number } {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  return { a: count(o.a), b: count(o.b) };
}

function sanitizeFallPile(v: unknown): FallenBlock[] {
  if (!Array.isArray(v)) return [];
  const out: FallenBlock[] = [];
  for (const b of v) {
    if (!b || typeof b !== 'object') continue;
    const o = b as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id) continue;
    const heat = typeof o.heat === 'number' && Number.isFinite(o.heat)
      ? Math.min(10, Math.max(0, o.heat)) : 0;
    out.push({ id: o.id.slice(0, 80), heat });
  }
  return out.slice(-FALL_PILE_CAP);
}

/**
 * One untrusted entry -> clean ShelfEntry or null. Deep, not shallow (#92):
 * the old check let steady:{} / string counts / Infinity through, which
 * turned into NaN or string-concat on the next upsert and dropped the
 * entry on resave. Every numeric field is rebuilt finite here.
 */
function sanitizeEntry(x: unknown): ShelfEntry | null {
  if (!x || typeof x !== 'object') return null;
  const e = x as Record<string, unknown>;
  if (typeof e.date !== 'string' || !DATE_RE.test(e.date)) return null;
  return {
    date: e.date,
    heightReached: count(e.heightReached),
    collapses: count(e.collapses),
    fallPile: sanitizeFallPile(e.fallPile),
    steady: seatCounts(e.steady),
    cool: seatCounts(e.cool),
    summit: e.summit === true,
    rebuilds: count(e.rebuilds),
    played: e.played === true,
  };
}

/** Merge two entries for the same date (duplicate dates must not double-apply on upsert). */
function mergeEntries(a: ShelfEntry, b: ShelfEntry): ShelfEntry {
  return {
    date: a.date,
    heightReached: Math.max(a.heightReached, b.heightReached),
    collapses: a.collapses + b.collapses,
    fallPile: [...a.fallPile, ...b.fallPile].slice(-FALL_PILE_CAP),
    steady: { a: a.steady.a + b.steady.a, b: a.steady.b + b.steady.b },
    cool: { a: a.cool.a + b.cool.a, b: a.cool.b + b.cool.b },
    summit: a.summit || b.summit,
    rebuilds: a.rebuilds + b.rebuilds,
    played: a.played || b.played,
  };
}

/** Parse; corrupt or wrong-version input yields a fresh empty shelf. */
export function parseShelf(raw: string | null): Shelf {
  if (!raw) return { version: 1, entries: [] };
  try {
    const parsed = JSON.parse(raw) as { version?: number; entries?: unknown };
    if (parsed.version !== 1 || !Array.isArray(parsed.entries)) return { version: 1, entries: [] };
    const byDate = new Map<string, ShelfEntry>();
    for (const rawEntry of parsed.entries) {
      const entry = sanitizeEntry(rawEntry);
      if (!entry) continue;
      const prev = byDate.get(entry.date);
      byDate.set(entry.date, prev ? mergeEntries(prev, entry) : entry);
    }
    // Date-ascending before pruning, so prune drops the OLDEST tail — an
    // unsorted stored shelf used to lose its most recent nights (#92).
    const entries = [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    return { version: 1, entries: pruneShelf(entries) };
  } catch {
    return { version: 1, entries: [] };
  }
}

export function serializeShelf(shelf: Shelf): string {
  return JSON.stringify(shelf);
}

/** Drop oldest tail beyond cap; the first entry (keepsake) is never dropped. */
export function pruneShelf(entries: ShelfEntry[]): ShelfEntry[] {
  // Sort first: keepsake = earliest date, tail = newest — never trust the
  // caller's order to already be ascending (#92).
  const sorted = [...entries].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (sorted.length <= SHELF_CAP) return sorted;
  return [sorted[0], ...sorted.slice(sorted.length - (SHELF_CAP - 1))];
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
    heightReached: Math.max(base.heightReached, count(facts.heightReached)),
    collapses: base.collapses + count(facts.collapses),
    fallPile: [...base.fallPile, ...sanitizeFallPile(facts.fallPile)].slice(-FALL_PILE_CAP),
    steady: {
      a: base.steady.a + count(facts.steady?.a),
      b: base.steady.b + count(facts.steady?.b),
    },
    cool: {
      a: base.cool.a + count(facts.cool?.a),
      b: base.cool.b + count(facts.cool?.b),
    },
    summit: base.summit || (facts.summit ?? false),
    rebuilds: base.rebuilds + count(facts.rebuilds),
    played: true,
  };
  const entries = existing
    ? shelf.entries.filter((e, i, arr) => e.date !== date || arr.findIndex((x) => x.date === date) === i)
        .map((e) => (e.date === date ? merged : e))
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
    noteStorageWrite(true, SHELF_KEY);
    return true;
  } catch {
    // 100-bug #35: callers ignored the boolean and nothing else reported the
    // failure, so the shelf silently diverged from storage. Report it under
    // the shelf's own key (#98) whether or not the caller checks.
    noteStorageWrite(false, SHELF_KEY);
    return false;
  }
}
