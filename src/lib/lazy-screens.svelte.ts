import type { Component } from 'svelte';

/**
 * Lazy secondary-screen registry (extracted from App.svelte, #17 slice).
 * Bundle A-slice: secondary screens load on first visit instead of riding the
 * first-paint chunk. Eager path stays Mesh/Setup/Splash/Card/Icon in App.
 */
export type LazyKey = 'agegate' | 'splash' | 'browse' | 'custom' | 'private' | 'celebrate' | 'seed' | 'games' | 'shoot' | 'closer' | 'wheel' | 'privacy' | 'record' | 'pause';

export const LAZY_LOADERS: Record<LazyKey, () => Promise<{ default: Component<any> }>> = {
  // First screen on a fresh install, never shown again once the age is confirmed.
  agegate: () => import('../components/AgeGate.svelte'),
  // First-run intro; once a night exists the splash is skipped forever.
  splash: () => import('../components/Splash.svelte'),
  browse: () => import('../components/Browse.svelte'),
  custom: () => import('../components/CustomDeck.svelte'),
  private: () => import('../components/PrivateCard.svelte'),
  celebrate: () => import('../components/Celebration.svelte'),
  seed: () => import('../components/SeedSetup.svelte'),
  games: () => import('../components/GamesHub.svelte'),
  shoot: () => import('../components/Shoot.svelte'),
  closer: () => import('../components/Closer.svelte'),
  wheel: () => import('../components/Wheel.svelte'),
  privacy: () => import('../components/Privacy.svelte'),
  record: () => import('../components/Kept.svelte'),
  // Overlay shown only mid-play (pause menu) — rides a lazy chunk like the
  // secondary screens instead of the first-paint entry chunk.
  pause: () => import('../components/PauseOverlay.svelte'),
};

export const lazyComp = $state<Partial<Record<LazyKey, Component<any>>>>({});
export const lazyLoading = $state<Partial<Record<LazyKey, boolean>>>({});
export const lazyError = $state<Partial<Record<LazyKey, boolean>>>({});

export async function loadLazy(key: LazyKey) {
  if (lazyComp[key] || lazyLoading[key]) return;
  lazyLoading[key] = true;
  lazyError[key] = false;
  // One failed chunk fetch (deploy race, offline blip) used to brick the
  // screen on "Warming up…" forever: callers are effects keyed on screen,
  // which never re-fire while you sit there. Retry with backoff, then
  // surface lazyError so the fallback can offer a tap-to-retry.
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      lazyComp[key] = (await LAZY_LOADERS[key]()).default;
      lazyLoading[key] = false;
      return;
    } catch {
      if (attempt < 3) await new Promise((r) => setTimeout(r, 400 * 3 ** attempt));
    }
  }
  lazyError[key] = true;
  lazyLoading[key] = false;
}
