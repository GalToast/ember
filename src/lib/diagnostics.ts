/**
 * Diagnostics failure counter (top50-v2 #13 slice).
 *
 * Own module (not game.svelte.ts) for the same reason as storage-health:
 * strip-types unit tests import it without the extensionless graph, and any
 * module can report a swallowed failure the same way. Counts only — never
 * messages, never card text. The human privacy screen hides diagnostics;
 * failureTotal() remains the single source for tests and future actionable surfaces.
 */
import { writable, get } from 'svelte/store';

export const failures = writable<Record<string, number>>({});

/** Record one swallowed failure under a domain ('audio', 'net', ...). */
export function noteFailure(domain: string): void {
  failures.update((m) => ({ ...m, [domain]: (m[domain] ?? 0) + 1 }));
}

/** Total failures across all domains (0 = nothing to surface). */
export function failureTotal(): number {
  return Object.values(get(failures)).reduce((n, c) => n + c, 0);
}
