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
        /* benign: wake lock unsupported/denied — screen may sleep, night unaffected */
      }
    },
    async unlock() {
      try { await lock?.release(); } catch { /* benign cleanup: lock already released/denied */ }
      lock = null;
    },
  };
}
