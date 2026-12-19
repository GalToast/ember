<script lang="ts">
  import { dialogFocus } from '../lib/app-focus';

  let { onconfirm }: { onconfirm: () => void } = $props();
  let declined = $state(false);
</script>

<div class="age-gate" data-testid="age-gate" role="dialog" aria-modal="true" aria-labelledby="age-title">
  <div class="age-card" use:dialogFocus={{ close: () => {} }}>
    <p class="brand" aria-hidden="true">EMBER</p>
    <h1 id="age-title" class="display">Adults only.</h1>
    {#if declined}
      <p class="dim">Ember is for people 18 and over. Come back when you are 18+.</p>
      <button class="btn btn-ghost" data-testid="age-gate-reanswer" onclick={() => (declined = false)}>I am 18 or older</button>
    {:else}
      <p class="dim">Ember is an intimate game for adults. By continuing you confirm that you and anyone you play with are 18 or older.</p>
      <button class="btn btn-primary" data-testid="age-gate-confirm" onclick={onconfirm}>I am 18 or older</button>
      <button class="btn btn-ghost" data-testid="age-gate-decline" onclick={() => (declined = true)}>Not 18+</button>
    {/if}
  </div>
</div>

<style>
  .age-gate {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    place-items: center;
    padding: 24px;
    background:
      radial-gradient(ellipse at 70% 20%, rgba(255, 122, 61, 0.14), transparent 60%),
      radial-gradient(ellipse at 20% 85%, rgba(255, 82, 115, 0.12), transparent 60%),
      #0a0609;
  }
  .age-card {
    width: min(92vw, 420px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(24px, 5vmin, 40px);
    border-radius: var(--r-md, 20px);
    background: var(--glass, rgba(255, 255, 255, 0.04));
    border: 1px solid var(--edge, rgba(255, 255, 255, 0.1));
    text-align: center;
  }
  .brand {
    margin: 0;
    font: 700 12px/1 system-ui, sans-serif;
    letter-spacing: 0.32em;
    color: var(--ember, #ff7a3d);
  }
  h1 { margin: 0; font-size: clamp(28px, 7vmin, 40px); }
  p { margin: 0; line-height: 1.45; }
  .btn { min-height: 52px; }
</style>
