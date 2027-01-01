<script lang="ts">
  import App from './App.svelte';
  import RecoveryScreen from './components/RecoveryScreen.svelte';

  // App-level recovery (#21): a render/lifecycle error inside <App /> is caught by
  // the Svelte boundary, and uncaught window errors / promise rejections that escape
  // event handlers also surface the same recovery screen instead of a blank page.
  let fatal = $state<unknown>(null);

  $effect(() => {
    const onError = (event: ErrorEvent) => {
      // A ResizeObserver loop notification is a benign browser warning (the observer
      // callbacks settled the layout one frame late), not an app crash. The browser
      // reports it as a window ErrorEvent with no `error` object, so without this
      // guard a normal dock reflow (e.g. opening the End-night confirm) replaced the
      // whole night with the recovery screen (consent-release journey, 2026-12-31).
      const msg = event.message || '';
      if (/ResizeObserver loop/i.test(msg)) return;
      if (event.error || msg) fatal = event.error ?? new Error(msg);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      fatal = event.reason ?? new Error('Unhandled promise rejection');
    };
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  });
</script>

{#if fatal}
  <RecoveryScreen error={fatal} />
{:else}
  <svelte:boundary>
    {#snippet failed(error)}
      <RecoveryScreen {error} />
    {/snippet}
    <App />
  </svelte:boundary>
{/if}
