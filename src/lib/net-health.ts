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

export const netHealth = writable<{ failed: boolean }>({ failed: false });

export function noteNetFailure(ok: boolean): void {
  netHealth.set({ failed: !ok });
}