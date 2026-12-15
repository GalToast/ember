<script lang="ts">
  /**
   * SetupInstallCard — the first-run install reminder inside Setup's safety
   * rails (extracted from Setup.svelte, App-extraction slice 2). Shows until
   * dismissed or installed; the button mirrors Privacy's rule — enabled only
   * by a genuine deferred prompt captured in main.ts, one-shot.
   */
  import { onMount } from 'svelte';

  let installDismissed = $state(localStorage.getItem('ember.install-card-dismissed') === '1');
  let cardInstalled = $state(!!window.__emberInstalled || window.matchMedia?.('(display-mode: standalone)').matches === true);
  let cardInstallReady = $state(!!window.__emberInstallPrompt);
  let cardInstallMsg = $state('');
  const showInstallCard = $derived(!installDismissed && !cardInstalled);
  onMount(() => {
    const onPrompt = () => { cardInstallReady = true; };
    const onInstalled = () => {
      cardInstalled = true;
      cardInstallReady = false;
      window.__emberInstallPrompt = null;
      try { localStorage.setItem('ember.install-card-dismissed', '1'); } catch { /* private mode */ }
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', onPrompt); window.removeEventListener('appinstalled', onInstalled); };
  });
  async function promptInstallCard() {
    const p = window.__emberInstallPrompt;
    if (!p || cardInstalled) return;
    await p.prompt();
    const choice = await p.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
    window.__emberInstallPrompt = null;
    cardInstallReady = false;
    cardInstallMsg = choice.outcome === 'accepted' ? 'Installing Ember…' : 'No problem — install any time from Privacy & data.';
  }
  function dismissInstallCard() {
    installDismissed = true;
    try { localStorage.setItem('ember.install-card-dismissed', '1'); } catch { /* private mode */ }
  }
</script>

{#if showInstallCard}
  <li data-testid="install-card"><strong>Take Ember with you.</strong> Installed, it opens like an app and plays offline — no account, nothing leaves this phone.
    <span class="ic-row">
      <button class="btn btn-primary" data-testid="install-card-btn" disabled={!cardInstallReady} onclick={promptInstallCard}>Add to home screen</button>
      <button class="btn btn-ghost" data-testid="install-card-dismiss" onclick={dismissInstallCard} aria-label="Dismiss install reminder">Not now</button>
    </span>
    {#if cardInstallMsg}<span class="ic-msg" role="status">{cardInstallMsg}</span>{/if}
  </li>
{/if}

<style>
  .ic-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 6px; }
  .ic-msg { display: block; margin-top: 4px; font-size: 12px; }
</style>
