/**
 * Screen wake-lock controller extracted from App.svelte (#17 slice 2).
 * Best-effort only: lock/unlock never throw (headless / unsupported browsers).
 * One owned sentinel (audit #29): repeat lock() dedupes instead of leaking
 * the overwritten sentinel, hiding auto-releases so we re-acquire on
 * visible while wanted, and a request resolving after unlock releases itself.
 */
type Sentinel = { release: () => Promise<void>; addEventListener?: (t: 'release', cb: () => void) => void };

export function createWakeLockController() {
  let lock: Sentinel | null = null;
  let pending: Promise<void> | null = null;
  let wanted = false;
  const onVisibility = () => { if (wanted && !document.hidden && !lock) void request(); };
  function request(): Promise<void> {
    if (lock) return Promise.resolve();
    pending ??= (async () => {
      try {
        const s = (await navigator.wakeLock.request('screen')) as Sentinel;
        if (!wanted) { try { await s.release(); } catch { /* already released */ } return; }
        lock = s;
        s.addEventListener?.('release', () => { if (lock === s) lock = null; });
      } catch { /* benign: wake lock unsupported/denied — screen may sleep, night unaffected */ }
      finally { pending = null; }
    })();
    return pending;
  }
  return {
    async lock() {
      wanted = true;
      document.addEventListener('visibilitychange', onVisibility);
      await request();
    },
    async unlock() {
      wanted = false;
      document.removeEventListener('visibilitychange', onVisibility);
      const held = lock;
      lock = null;
      try { await held?.release(); } catch { /* already released/denied */ }
    },
  };
}
