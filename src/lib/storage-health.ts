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
  /**
   * Overflow (storage-health stale/trivia warning): a failed TRIVIA key
   * (mute flag, coach dismissal, counters…) used to raise the same
   * "not saving — the night ends when you close the tab" alarm as a failed
   * night write, and stayed raised until that exact key happened to be
   * rewritten. `critical` is true only when a key the couple would grieve
   * is failing; trivia failures stay visible in `keys` for Privacy's softer
   * line but never claim the night is not saving.
   */
  critical: boolean;
  criticalKeys: string[];
  triviaKeys: string[];
}

/** Keys whose loss is a shrug, not a lost night. Prefixes end in '.'/':'. */
const TRIVIA_KEYS = new Set([
  'ember.muted', 'ember.secure', 'ember.diag.probe', 'ember.counters',
  'ember.install-card-dismissed', 'ember.installed', 'ember.themes',
  'ember:card-fit', 'ember:hardware-back', 'ember:pwa-art-files',
  'ember:room-closed', 'ember:cascade:record', 'ember:signal:run',
  'ember:life:carry',
]);
const TRIVIA_PREFIXES = ['ember.coach.'];

export function isTriviaStorageKey(key: string): boolean {
  return TRIVIA_KEYS.has(key) || TRIVIA_PREFIXES.some((p) => key.startsWith(p));
}

const failedKeys = new Set<string>();

export const storageHealth = writable<StorageHealth>({
  failed: false, keys: [], critical: false, criticalKeys: [], triviaKeys: [],
});

function publish(): void {
  const keys = [...failedKeys];
  const triviaKeys = keys.filter(isTriviaStorageKey);
  const criticalKeys = keys.filter((k) => !isTriviaStorageKey(k));
  storageHealth.set({
    failed: keys.length > 0, keys,
    critical: criticalKeys.length > 0, criticalKeys, triviaKeys,
  });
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
