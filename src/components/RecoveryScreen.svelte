<script lang="ts">
  import { clearNight } from '../lib/game.svelte';

  let { error = null }: { error?: unknown } = $props();
  let status = $state('');

  const detail = $derived(error instanceof Error ? error.message : error ? String(error) : 'Unknown error');

  function reload() {
    location.reload();
  }

  function exportData() {
    try {
      const data: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('ember.') || key.startsWith('ember:'))) data[key] = localStorage.getItem(key) ?? '';
      }
      // version+data make this file importable by Privacy > Import everything;
      // app/localStorage stay for older builds, which accept the recovery shape.
      const payload = {
        app: 'ember',
        version: 1,
        exportedAt: new Date().toISOString(),
        note: 'Local phone data only (localStorage keys starting ember.). Rooms stored on a server are not included. Re-import via Privacy > Import everything.',
        data,
        localStorage: data,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'ember-recovery-data.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      status = 'Saved ember-recovery-data.json to this phone.';
    } catch (e) {
      status = `Could not export (${e instanceof Error ? e.message : 'storage unavailable'}).`;
    }
  }

  function clearCurrentNight() {
    try { clearNight(); } catch { /* best effort; reload still gets back to a clean screen */ }
    location.reload();
  }
</script>

<div class="recovery" data-testid="recovery-screen" role="alert" aria-labelledby="recovery-title">
  <div class="card">
    <p class="eyebrow">Ember hit a snag</p>
    <h1 id="recovery-title">Something broke mid-night.</h1>
    <p class="copy">Your saved cards, settings and night are still on this phone. Nothing was sent anywhere. Try a reload first — or export your data or clear the in-progress night.</p>
    <p class="detail" data-testid="recovery-detail">{detail}</p>
    <div class="actions">
      <button class="recovery-btn primary" type="button" data-testid="recovery-reload" onclick={reload}>Reload Ember</button>
      <button class="recovery-btn" type="button" data-testid="recovery-export" onclick={exportData}>Export my data</button>
      <button class="recovery-btn danger" type="button" data-testid="recovery-clear-night" onclick={clearCurrentNight}>Clear current night</button>
    </div>
    {#if status}<p class="status" data-testid="recovery-status" role="status" aria-live="polite">{status}</p>{/if}
    <p class="fine">“Clear current night” removes the saved in-progress night (including the current card) on this phone and restarts at setup.</p>
  </div>
</div>

<style>
  .recovery {
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: 20px;
    background: radial-gradient(120% 100% at 50% 0%, var(--bg-2), var(--bg) 70%);
    color: var(--ink);
  }
  .card {
    width: min(100%, 480px);
    padding: 28px 22px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    text-align: center;
    background: var(--glass);
    border: 1px solid var(--edge);
    border-radius: var(--r-lg);
  }
  .eyebrow { margin: 0; font-size: 12px; letter-spacing: 0.2em; text-transform: uppercase; color: var(--ember-soft); }
  h1 { margin: 0; font-size: clamp(22px, 4.5vmin, 30px); line-height: 1.15; }
  .copy { margin: 0; opacity: 0.86; font-size: 15px; line-height: 1.5; }
  .detail {
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--r-sm);
    background: var(--glass-strong);
    border: 1px solid var(--edge);
    color: var(--bad);
    font-size: 12px;
    line-height: 1.45;
    word-break: break-word;
  }
  .actions { display: flex; flex-direction: column; gap: 10px; margin-top: 4px; }
  .recovery-btn {
    min-height: 48px;
    border-radius: var(--r-pill);
    border: 1px solid var(--edge);
    background: var(--glass);
    color: var(--ink);
    font: inherit;
    font-weight: 600;
    font-size: 15px;
    cursor: pointer;
  }
  .recovery-btn.primary {
    background: linear-gradient(135deg, var(--ember) -10%, var(--p2) 70%, var(--p2-deep) 140%);
    color: var(--ink);
    border-color: transparent;
  }
  .recovery-btn.danger { color: var(--bad); }
  .recovery-btn:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .status { margin: 0; font-size: 13px; color: var(--good); }
  .fine { margin: 0; color: var(--ink-dim); font-size: 12px; line-height: 1.45; }
  @media (prefers-reduced-motion: reduce) { .recovery-btn { transition: none; } }
</style>
