/**
 * Pure helpers for the Privacy screen's export / import / delete operations
 * (fix200 #11/#13/#14/#15). Kept out of the .svelte component so the rules
 * are unit-testable without a DOM.
 */
import { isImportableKey } from './privacy-keys.ts';

/**
 * Cross-tab data epoch (#11). Delete-all / import in one tab used to be
 * undone by another tab still holding the old night in memory: its timer
 * called persistNight() and recreated ember.night seconds after the delete.
 * Every destructive/restorative operation bumps this opaque marker AFTER its
 * writes; a tab whose loaded epoch no longer matches storage must reload
 * from storage instead of persisting its stale in-memory state.
 *
 * The marker itself survives delete-all (it carries no personal data — just
 * a timestamp + random suffix) and is excluded from export/inventory.
 */
export const DATA_EPOCH_KEY = 'ember.data-epoch';

export interface EpochStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function getDataEpoch(store: EpochStore): string | null {
  try { return store.getItem(DATA_EPOCH_KEY); } catch { return null; }
}

/** Write a fresh epoch; returns it, or null if storage refused the write.
 *  A failed bump still protects other tabs: their loaded epoch no longer
 *  matches (delete-all removed the key, or the value differs). */
export function bumpDataEpoch(store: EpochStore): string | null {
  const next = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  try { store.setItem(DATA_EPOCH_KEY, next); return next; } catch { return null; }
}

/** True when another tab deleted/imported since `loaded` was captured. */
export function dataEpochStale(loaded: string | null, store: EpochStore): boolean {
  return getDataEpoch(store) !== loaded;
}

/**
 * Keys an export may carry (#14): exactly what import accepts. Exporting
 * everything ember.* made Ember's own export unimportable whenever a
 * transient/test key (ember.diag.probe, ember.focusCustom, the epoch
 * marker) was present. The age key is NOT exported either (fix300 #49):
 * age.ts promises the confirmation timestamp never leaves the device, and
 * import drops it anyway, so carrying it only leaked when this phone's
 * holder confirmed they are an adult.
 */
export function exportableData(entries: Record<string, string | null>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(entries)) {
    if (value === null) continue;
    if (isImportableKey(key)) out[key] = value;
  }
  return out;
}

/**
 * Install link (#15): origin + path only. Copying location.href leaked the
 * ?room=ABCD deep-link code (and any other query/hash state) to whoever
 * received the "install Ember" link.
 */
export function installLink(href: string): string {
  try {
    const u = new URL(href);
    return `${u.origin}${u.pathname}`;
  } catch {
    return href.split(/[?#]/)[0];
  }
}

/**
 * fetch with a hard deadline (#13). A room server that accepts the
 * connection and never answers used to hang export/delete forever — and
 * because local delete ran after the server loop, it blocked deleting the
 * data on the phone itself.
 */
export async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = 10_000,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
