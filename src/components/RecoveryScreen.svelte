<script lang="ts">
  import { clearNight } from '../lib/game.svelte';
  import { exportableData } from '../lib/privacy-ops';

  let { error = null }: { error?: unknown } = $props();
  let status = $state('');

  const detail = $derived(error instanceof Error ? error.message : error ? String(error) : 'Unknown error');

  function reload() {
    location.reload();
  }

  function exportData() {
    try {
      // fix300 #44: export only what Privacy import accepts. The raw dump
      // swept up ember.data-epoch / ember.diag.probe / ember.focusCustom,
      // and parseImportPayload rejected the whole recovery file for them —
      // the last-resort backup was unimportable exactly when it was needed.
      // (exportableData also keeps the age timestamp on-device, #49.)
      const raw: Record<string, string | null> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (key.startsWith('ember.') || key.startsWith('ember:'))) raw[key] = localStorage.getItem(key);
      }
      const data = exportableData(raw);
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
  <div class="card glass enter">
    <p class="eyebrow">Ember hit a snag</p>
    <h1 class="display" id="recovery-title">Something broke mid-night.</h1>
    <p class="copy">Your saved cards, settings and night are still on this phone. Nothing was sent anywhere. Try a reload first — or export your data or clear the in-progress night.</p>
    <p class="detail" data-testid="recovery-detail">{detail}</p>
    <div class="actions">
      <button class="btn btn-primary" type="button" data-testid="recovery-reload" onclick={reload}>Reload Ember</button>
      <button class="btn btn-ghost" type="button" data-testid="recovery-export" onclick={exportData}>Export my data</button>
      <button class="btn btn-ghost danger" type="button" data-testid="recovery-clear-night" onclick={clearCurrentNight}>Clear current night</button>
    </div>
    {#if status}<p class="status" data-testid="recovery-status" role="status" aria-live="polite">{status}</p>{/if}
    <p class="fine">“Clear current night” removes the saved in-progress night (including the current card) on this phone and restarts at setup.</p>
  </div>
</div>

<style>
  /* Setup language: ember crown over dark felt, matte-stock card (.glass),
     display face, the one CTA face + carved ghosts (.btn*) — all global,
     reused not re-declared. Reduced motion: app.css kills .enter + the
     button squash. safe-center + own scroll: a long error can never push
     the actions off the top of a 390x844 screen. */
  .recovery { min-height: 100dvh; display: grid; place-items: safe center; overflow-y: auto;
    padding: calc(var(--safe-top) + 16px) 18px 24px; color: var(--ink);
    background: radial-gradient(95% 52% at 50% -6%, color-mix(in srgb, var(--ember) 13%, transparent), transparent 66%), var(--bg-2); }
  .card { position: relative; width: min(100%, 480px); padding: 28px 22px;
    display: flex; flex-direction: column; gap: 12px; text-align: center;
    border-color: color-mix(in srgb, var(--ember) 28%, var(--edge)); box-shadow: var(--shadow-float); }
  .card::before { content: ''; position: absolute; top: -4px; left: 50%; width: 7px; height: 7px;
    transform: translateX(-50%) rotate(45deg); background: var(--ember-soft); }
  .eyebrow { font-size: 11px; font-weight: 800; letter-spacing: .2em; text-transform: uppercase; color: var(--ember-soft); }
  h1 { font-size: 30px; }
  .copy { opacity: .86; font-size: 15px; line-height: 1.55; }
  /* capped + wrapped: a stack-length error scrolls in its well, actions stay put */
  .detail { max-height: 118px; overflow-y: auto; padding: 10px 12px; text-align: left;
    border-radius: var(--r-sm); background: var(--panel-tint); border: 1px solid var(--edge);
    color: var(--bad); font-size: 12.5px; line-height: 1.45; overflow-wrap: anywhere; }
  .actions { display: flex; flex-direction: column; gap: 10px; }
  .actions .btn { width: 100%; }
  /* destructive action sits apart from the safe pair, bad-tinted rim */
  .danger { margin-top: 6px; color: var(--bad);
    border-color: color-mix(in srgb, var(--bad) 35%, var(--edge)); }
  .status { font-size: 13px; color: var(--good); }
  .fine { color: var(--ink-dim); font-size: 12px; }
</style>
