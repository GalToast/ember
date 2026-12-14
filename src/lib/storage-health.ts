/**
 * Storage-health flag (next-50 B5 + #19 follow-through).
 *
 * Own module (not game.svelte.ts) so strip-types unit tests can import it
 * without dragging game.svelte's extensionless import graph along — and so
 * any module with a night-adjacent write can report failure the same way.
 * A writable store, NOT $state: game.test.mjs bundles game.svelte.ts with
 * esbuild (no rune transform), where top-level $state is undefined.
 */
import { writable } from 'svelte/store';

export const storageHealth = writable<{ failed: boolean }>({ failed: false });

export function noteStorageWrite(ok: boolean): void {
  storageHealth.set({ failed: !ok });
}
