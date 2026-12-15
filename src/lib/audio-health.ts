/**
 * Audio-health flag (B4 follow-through). Own module (not audio.svelte.ts)
 * so esbuild-bundled unit tests can import it without the Svelte rune
 * transform — the same reason storage-health.ts exists separately.
 * Mirrors storageHealth: a writable store, NOT $state.
 */
import { writable } from 'svelte/store';

export const audioHealth = writable<{ failed: boolean }>({ failed: false });

export function noteAudioStateChange(ok: boolean): void {
  audioHealth.set({ failed: !ok });
}
