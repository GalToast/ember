<script lang="ts">
  import App from './App.svelte';
  import RecoveryScreen from './components/RecoveryScreen.svelte';

  // App-level recovery (#21): a render/lifecycle error inside <App /> is caught by
  // the Svelte boundary, and uncaught window errors / promise rejections that escape
  // event handlers also surface the same recovery screen instead of a blank page.
  let fatal = $state<unknown>(null);

  $effect(() => {
    const onError = (event: ErrorEvent) => {
      if (event.error || event.message) fatal = event.error ?? new Error(event.message);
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
