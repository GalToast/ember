/**
 * Storage-health flag (next-50 B5 + #19 follow-through).
 *
 * Own module (not game.svelte.ts) so strip-types unit tests can import it
 * without dragging game.svelte's extensionless import graph along — and so
 * any module with a night-adjacent write can report failure the same way.
 * A writable store, NOT $state: game.test.mjs bundles game.svelte.ts with
 * esbuild (no rune transform), where top-level $state is undefined.
 *
 * Failures are tracked PER KEY (100-bug #98): the old single bit was cleared
 * by any successful write — including unrelated keys and even reads — so the
 * "not saving" warning vanished while the night still was not persisting.
 * A success now clears only its own key's failure. Callers that do not name
 * a key share the default bucket, whose success clears only that bucket.
 * Reads must never report success here; a read failure may report false
 * under its key, cleared by the next successful write of that same key.
 */
import { writable } from 'svelte/store';

export interface StorageHealth {
  failed: boolean;
  /** Keys whose last write (or read) failed and has not since succeeded. */
  keys: string[];
}

const failedKeys = new Set<string>();

export const storageHealth = writable<StorageHealth>({ failed: false, keys: [] });

function publish(): void {
  storageHealth.set({ failed: failedKeys.size > 0, keys: [...failedKeys] });
}

export function noteStorageWrite(ok: boolean, key = 'storage'): void {
  if (ok) failedKeys.delete(key);
  else failedKeys.add(key);
  publish();
}

/** Test/reset hook: forget every tracked failure (e.g. after delete-all). */
export function resetStorageHealth(): void {
  failedKeys.clear();
  publish();
}
