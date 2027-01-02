import { loadDeck, DECKS, type DeckId } from '../game.svelte';

/**
 * Offline prefetch (spec: design-offline-prefetch.md, approved-with-conditions).
 *
 * Speculative deck warming ONLY: play-time loads are user-intent awaits in App
 * and are never gated by this module. The guards below decide whether warming
 * may happen at all — data-saver connections and near-quota storage skip it,
 * and the badge then says so honestly instead of implying offline readiness.
 *
 * Readiness is verified against the CURRENT build's chunk URLs: a deck counts
 * as ready only when a Cache Storage entry exists for the exact hashed URL the
 * running build fetched (captured from Resource Timing). A stale chunk from a
 * previous deploy therefore can never false-positive the night-ready badge.
 */
export type PrefetchStatus = 'idle' | 'warming' | 'ready' | 'online-only';

export const prefetchState = $state<{ status: PrefetchStatus; readyDecks: DeckId[] }>({
  status: 'idle',
  readyDecks: [],
});

const QUOTA_LIMIT = 0.8;

/** Exported so the secondary-screen idle preload (flicker fix) can honor the same
 *  network guards — a saveData user must not get speculative downloads at all,
 *  not even of screen chunks (they load on tap, which is user intent). */
export function connectionBlocks(): boolean {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (!c) return false;
  if (c.saveData) return true;
  return c.effectiveType === 'slow-2g' || c.effectiveType === '2g';
}

/** May speculative warming run at all? (saveData / slow connection / quota / no Cache API) */
export async function prefetchGuardsAllow(): Promise<boolean> {
  return !connectionBlocks() && !(await quotaBlocks()) && 'caches' in window;
}

async function quotaBlocks(): Promise<boolean> {
  try {
    if (!navigator.storage?.estimate) return false;
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return quota > 0 && usage / quota > QUOTA_LIMIT;
  } catch {
    return false; // prefetch quota check fallback: gracefully degrade if storage API unavailable
    /* navigator.storage.estimate unavailable — best-effort probe, benign */
    return false;
  }
}

function idleScheduled(fn: () => void): void {
  const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
    .requestIdleCallback;
  if (ric) ric(fn, { timeout: 2500 });
  else window.setTimeout(fn, 1200);
}

/**
 * Is this deck's CURRENT-build chunk in Cache Storage?
 * Two current-build-safe sources, in order:
 * 1. Resource-Timing URLs fetched this session (any time — App's boot preload
 *    may fetch before this module runs) verified via caches.match on the
 *    exact hashed URL.
 * 2. A Cache Storage key matching `/assets/<deck>-<hash>.js`. Surviving caches
 *    belong to the running build (activate purges previous builds' caches),
 *    so a match cannot be a stale previous-deploy chunk.
 */
async function deckChunkCached(id: DeckId): Promise<boolean> {
  if (!('caches' in window)) return false;
  if (typeof performance !== 'undefined') {
    for (const e of performance.getEntriesByType('resource')) {
      const path = new URL(e.name).pathname;
      if ((path.includes(`/${id}-`) || path.includes(`/${id}.`)) && (await caches.match(e.name))) return true;
    }
  }
  for (const name of await caches.keys()) {
    const cache = await caches.open(name);
    for (const req of await cache.keys()) {
      const path = new URL(req.url).pathname;
      if (path.includes(`/assets/${id}-`) && path.endsWith('.js')) return true;
    }
  }
  return false;
}

let inflightKey = '';
let inflight: Promise<PrefetchStatus> | null = null;

/**
 * Warm the given (already settled) deck selection during idle. Resolves with
 * the resulting status; concurrent calls for the same selection share one run.
 * `onDeckLoaded` fires per deck so Setup can refresh its deck-derived counts.
 */
export function schedulePrefetchDecks(ids: DeckId[], onDeckLoaded?: () => void): Promise<PrefetchStatus> {
  const wanted = [...new Set(ids)].filter((id) => id !== 'custom');
  const key = wanted.join(',');
  if (!key) return Promise.resolve('idle');
  if (inflight && inflightKey === key) return inflight;
  inflightKey = key;
  inflight = (async (): Promise<PrefetchStatus> => {
    if (connectionBlocks() || (await quotaBlocks()) || !('caches' in window)) {
      prefetchState.status = 'online-only';
      prefetchState.readyDecks = [];
      return 'online-only';
    }
    prefetchState.status = 'warming';
    // Parallel per deck: the SW stores each fetch asynchronously, and a serial
    // cache-poll per deck would strand the badge in 'warming' for seconds.
    const warmOne = async (id: DeckId): Promise<boolean> => {
      if (!DECKS[id]) {
        await loadDeck(id);
        onDeckLoaded?.();
      }
      // The SW stores the fetch asynchronously; poll briefly for the entry.
      let cached = await deckChunkCached(id);
      for (let i = 0; i < 10 && !cached; i++) {
        await new Promise((r) => setTimeout(r, 300));
        cached = await deckChunkCached(id);
      }
      return cached;
    };
    const results = await Promise.all(wanted.map((id) => warmOne(id)));
    const ready = wanted.filter((_, i) => results[i]);
    prefetchState.readyDecks = ready;
    prefetchState.status = ready.length === wanted.length ? 'ready' : 'warming';
    return prefetchState.status;
  })().finally(() => {
    inflight = null;
    inflightKey = '';
  });
  return inflight;
}

/** Idle-deferred variant: the settled-selection trigger Setup actually calls. */
export function schedulePrefetchDecksIdle(ids: DeckId[], onDeckLoaded?: () => void): void {
  idleScheduled(() => {
    void schedulePrefetchDecks(ids, onDeckLoaded);
  });
}

export function prefetchBadgeLabel(status: PrefetchStatus): string {
  switch (status) {
    case 'ready':
      return 'Night-ready ✓';
    case 'warming':
      return 'Warming up…';
    case 'online-only':
      return 'Online-only decks';
    default:
      return '';
  }
}
