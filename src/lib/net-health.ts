/**
 * Net/record health flag (B4 silent-catch sweep follow-through).
 *
 * Own module (not session.ts) so strip-types unit tests can import it
 * without dragging transport/session's import graph along — and so any
 * module with a net/record write can report failure the same way.
 * A writable store, NOT $state: tests bundle with esbuild (no rune transform),
 * where top-level $state is undefined.
 */
import { writable } from 'svelte/store';

export interface NetHealth {
  failed: boolean;
  /** Sources whose last operation failed and has not since succeeded. */
  sources: string[];
}

const failedSources = new Set<string>();

export const netHealth = writable<NetHealth>({ failed: false, sources: [] });

function publish(): void {
  netHealth.set({ failed: failedSources.size > 0, sources: [...failedSources] });
}

/**
 * Failures are tracked PER SOURCE (overflow: "netHealth cleared
 * serializers"): the old single bit was cleared by any success — including
 * a book/counters JSON.stringify succeeding — so a dead room transport
 * read healthy again because an unrelated serializer ran. A success now
 * clears only its own source's failure, mirroring storage-health's per-key
 * model. Callers that do not name a source share the default bucket.
 * Privacy diagnostics reads this store; it is not write-only.
 */
export function noteNetFailure(ok: boolean, source = 'net'): void {
  if (ok) failedSources.delete(source);
  else failedSources.add(source);
  publish();
}

/** Test/reset hook: forget every tracked failure. */
export function resetNetHealth(): void {
  failedSources.clear();
  publish();
}