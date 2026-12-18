/**
 * Screen wake-lock controller extracted from App.svelte (#17 slice 2).
 * Best-effort only: lock/unlock never throw (headless / unsupported browsers).
 */
export function createWakeLockController() {
  let lock: { release: () => Promise<void> } | null = null;
  return {
    async lock() {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        /* best effort */
      }
    },
    async unlock() {
      try { await lock?.release(); } catch { /* fine */ }
      lock = null;
    },
  };
}
