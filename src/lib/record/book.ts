/**
 * Record book — shared record for a night, games, and life.
 *
 * Entry = { at: number; kind: 'night' | 'game' | 'life'; title: string;
 *   counts: Record<string, number>; note?: string }
 *
 * Book = Entry[]  (chronological, stable order for equal timestamps)
 *
 * HARD RAIL: no compatibility score, no percentage, no comparison between couples.
 * Counts and dates only. Never write a 'score' field.
 */
import { noteNetFailure } from '../net-health.ts';

/** One entry in the shared record. */
export type Entry = {
  at: number
  kind: 'night' | 'game' | 'life'
  title: string
  counts: Record<string, number>
  note?: string
}

/** A chronological book of entries. */
export type Book = Entry[]

/**
 * Storage-quota doctrine (support #3): the book is the one unbounded-growth
 * localStorage key (ember.seen.v1/recent already rides RECENT_CAP). At
 * ~300B/entry serialized, BOOK_CAP=2000 keeps the blob ≲600KB — far under
 * the ~5MB origin quota — while holding ~5 years of nightly + game entries.
 * Trimming drops the OLDEST entries (chronological tail survives).
 */
export const BOOK_CAP = 2000;

/** Append an entry to a book — never mutates the input. Caps at BOOK_CAP (tail kept). */
export function append(book: Book, entry: Entry): Book {
  const next = [...book, entry]
  return next.length > BOOK_CAP ? next.slice(next.length - BOOK_CAP) : next
}

/** Merge multiple sources into one chronological book with stable order. */
export function merge(sources: {
  nights?: Entry[]
  games?: Entry[]
  lives?: Entry[]
}): Book {
  const all: Entry[] = []
  if (sources.nights) all.push(...sources.nights)
  if (sources.games) all.push(...sources.games)
  if (sources.lives) all.push(...sources.lives)
  // Stable sort by `at` timestamp (JS sort is stable per spec)
  return all.sort((a, b) => a.at - b.at)
}

/** Summarize a book: count, group by kind, first/last timestamps. */
export function summarize(book: Book): {
  entries: number
  byKind: Record<string, number>
  firstAt: number | null
  lastAt: number | null
} {
  const total = book.length
  const byKind: Record<string, number> = { night: 0, game: 0, life: 0 }
  let firstAt: number | null = null
  let lastAt: number | null = null

  for (const entry of book) {
    byKind[entry.kind] = (byKind[entry.kind] || 0) + 1
    if (firstAt === null || entry.at < firstAt) {
      firstAt = entry.at
    }
    if (lastAt === null || entry.at > lastAt) {
      lastAt = entry.at
    }
  }

  return { entries: total, byKind, firstAt, lastAt }
}

/** Amend an entry at the given index — attach a dated note, never removes or rewrites counts. */
export function amend(book: Book, index: number, note: string): Book {
  // NOTE: `index` is the POSITION in the book, not a timestamp. The original parameter was named
  // `at`, which reads as a moment in time; a caller passed Date.now() and the amend silently did
  // nothing because the value was out of range. Renamed so the next caller cannot make that mistake.
  if (index < 0 || index >= book.length) {
    return book
  }
  const copy = [...book]
  const entry = copy[index]
  // attach a dated note; preserve original counts
  copy[index] = {
    ...entry,
    note: `${new Date(entry.at).toISOString()}: ${note}`,
  }
  return copy
}

/** Serialize a book to a JSON string — never throws. */
export function serialize(book: Book): string {
  try {
    const s = JSON.stringify(book)
    noteNetFailure(true)
    return s
  } catch {
    noteNetFailure(false)
    return '[]'; // JSON serialize fallback: never throws, returns '[]' on corruption
  }
}

/** Parse a raw string into a Book — tolerant of garbage, never throws. */
export function parse(raw: string | null): Book {
  if (raw === null || raw === undefined || typeof raw !== 'string') {
    return []
  }
  try {
    const result = JSON.parse(raw)
    // coerce to Book (array); if not an array, return empty.
    // Oversized stored blobs (pre-cap writes) trim to the newest BOOK_CAP on
    // load so the next serialize shrinks the key back under quota.
    return Array.isArray(result)
      ? (result.length > BOOK_CAP ? result.slice(result.length - BOOK_CAP) : result)
      : []
  } catch {
    return []; // JSON parse fallback: tolerant of garbage, never throws
    /* corrupt blob — read fallback, benign */
    return []
  }
}