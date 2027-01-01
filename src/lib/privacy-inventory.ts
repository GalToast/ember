/**
 * Pure storage-key inventory for Privacy center (#40).
 * Lists which `ember.*` localStorage keys are present by human category —
 * never reads or displays stored values. Room rows/tokens are local; server
 * rooms live on VITE_ROOMS_URL when configured.
 */
export type InventoryCategoryId = 'night' | 'preferences' | 'identity' | 'counters' | 'other';

export interface InventoryItem { key: string; category: InventoryCategoryId }
export interface InventoryRow { id: InventoryCategoryId; label: string; keys: string[]; count: number }

const CATEGORY_ORDER: InventoryCategoryId[] = ['night', 'preferences', 'identity', 'counters', 'other'];
const LABELS: Record<InventoryCategoryId, string> = {
  night: 'Night, cards & seeds',
  preferences: 'Settings & preferences',
  identity: 'Rooms & this phone’s seat tokens',
  counters: 'Local counters & coach flags',
  other: 'Other Ember data',
};

/** Map one ember.* key to its category. */
export function categorizeEmberKey(key: string): InventoryCategoryId {
  if (/^ember\.(night|v1|seen\.v1|focusCustom|custom|seeds|book|practice\.v1|shelf\.v1)$/.test(key)) return 'night';
  if (/^ember\.(muted|secure|install-card-dismissed|themes)$/.test(key)) return 'preferences';
  if (/^ember\.(identity\.v1|loopback\.rooms\.v1)$/.test(key)) return 'identity';
  if (/^ember\.(counters|coach\..*)$/.test(key)) return 'counters';
  return 'other';
}

/** Scan live localStorage for ember.* keys (never returns values). */
export function scanEmberInventory(): InventoryItem[] {
  const items: InventoryItem[] = [];
  try {
    if (typeof localStorage === 'undefined') return items;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      // diag.probe is transient; data-epoch is the opaque cross-tab marker
      // (privacy-ops.ts) that survives delete-all — neither is user data.
      if (!key || !(key.startsWith('ember.') || key.startsWith('ember:')) || key === 'ember.diag.probe' || key === 'ember.data-epoch') continue;
      items.push({ key, category: categorizeEmberKey(key) });
    }
  } catch {
    /* private mode / blocked storage: empty inventory is honest */
  }
  return items.sort((a, b) => a.key.localeCompare(b.key));
}

/** Group present keys into stable, labelled rows. */
export function summarizeInventory(items: InventoryItem[]): InventoryRow[] {
  return CATEGORY_ORDER.map((id) => {
    const keys = items.filter((i) => i.category === id).map((i) => i.key).sort();
    return { id, label: LABELS[id], keys, count: keys.length };
  }).filter((row) => row.count > 0);
}
