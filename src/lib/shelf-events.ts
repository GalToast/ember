/**
 * Shelf events (P2) — TowerPull outcomes -> shelf upserts (spec §2.4).
 *
 * Pure mapping: the component emits typed events at engine transitions;
 * `applyShelfEvent` folds one event into the shelf via upsertEntry merge
 * semantics. Persistence (load/save) stays in shelf.ts glue; this module
 * never touches storage, so it is fully node-testable.
 */
import { upsertEntry, type Shelf, type FallenBlock } from './shelf.ts';

export type Seat = 'a' | 'b';

export type ShelfEvent =
  | { t: 'placement'; height: number }
  | { t: 'collapse'; fallen: FallenBlock[] }
  | { t: 'steady'; by: Seat }
  | { t: 'cool'; by: Seat }
  | { t: 'summit' }
  | { t: 'rebuild' };

/** Local calendar date 'YYYY-MM-DD' (component-local, matches NightLog.date). */
export function todayKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function applyShelfEvent(shelf: Shelf, date: string, ev: ShelfEvent): Shelf {
  switch (ev.t) {
    case 'placement':
      return upsertEntry(shelf, date, { heightReached: ev.height });
    case 'collapse':
      return upsertEntry(shelf, date, { collapses: 1, fallPile: ev.fallen });
    case 'steady':
      return upsertEntry(shelf, date, {
        steady: ev.by === 'a' ? { a: 1, b: 0 } : { a: 0, b: 1 },
      });
    case 'cool':
      return upsertEntry(shelf, date, {
        cool: ev.by === 'a' ? { a: 1, b: 0 } : { a: 0, b: 1 },
      });
    case 'summit':
      return upsertEntry(shelf, date, { summit: true });
    case 'rebuild':
      return upsertEntry(shelf, date, { rebuilds: 1 });
    default:
      return shelf;
  }
}
