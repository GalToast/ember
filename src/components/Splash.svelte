<script lang="ts">
  import Icon from './Icon.svelte';
  let { onBegin }: { onBegin: () => void } = $props();
  // Sample-card taste (splash-first reorder): one warm-up flip before any setup,
  // so the contract is demonstrated before names are invested — not just stated.
  let sampleFlipped = $state(false);
</script>

<div class="wrap pop">
  <div class="glass splash">
    <Icon name="heart" size={44} />
    <h1 class="display">Get close.</h1>
    <p>
      This game is played in close contact — ideally <em>cuddled or spooned</em>.
      The phone is the deck; the TV is the stage; the two of you are the whole point.
      Every card is an invitation. Skipping is always free. Ending warm is the only rule.
    </p>
    <button class="sample" type="button" data-testid="splash-sample" aria-pressed={sampleFlipped} onclick={() => (sampleFlipped = true)}>
      {#if sampleFlipped}
        <span class="sample-text">Hold hands for one full breath, then tell each other one good thing about today.</span>
        <span class="sample-note">That is a card. Skipping any card is always free.</span>
      {:else}
        <span class="sample-text">A taste — tap to turn this card over</span>
      {/if}
    </button>
    <button class="btn btn-primary" onclick={onBegin} data-testid="begin">We're ready</button>
  </div>
</div>

<style>
  .wrap {
    flex: 1;
    display: grid;
    place-items: safe center;
    padding: clamp(20px, 4vmin, 48px);
    z-index: 1;
    overflow-y: auto;
    min-height: 0;
  }
  /* Short landscape viewports (780x360): the sample card must not push the primary
     action out of reach — body is fixed-height, so an overflowing centered splash
     clipped the button entirely (tap-targets gate, 2026-12-11). Compact + scroll. */
  @media (max-height: 500px) {
    .splash { padding: 16px 24px; gap: 10px; }
    .sample { min-height: 64px; padding: 10px 18px; }
    h2, h1 { font-size: clamp(24px, 5vmin, 34px); }
  }
  .splash {
    width: min(92vw, 640px);
    padding: clamp(28px, 5vmin, 56px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(14px, 2.6vmin, 24px);
    text-align: center;
  }
  .splash > :global(svg) { color: var(--ember); filter: drop-shadow(0 0 18px rgba(255, 122, 61, 0.5)); animation: splash-breathe 7s ease-in-out infinite; }
  @keyframes splash-breathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }
  h1, h2 { font-size: clamp(30px, 6vmin, 56px); }
  p {
    font-size: clamp(16px, 2.3vmin, 22px);
    line-height: 1.55;
    color: var(--ink-dim);
    max-width: 46ch;
    text-wrap: balance;
  }
  p em { color: var(--ember-soft); font-style: normal; font-weight: 700; }

  .sample {
    width: min(78vw, 380px); min-height: 92px; padding: 18px 22px;
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
    border-radius: var(--r-md); background: var(--glass); border: 1px solid var(--edge-strong);
    color: var(--ink); cursor: pointer; touch-action: manipulation;
  }
  .sample-text { font-size: clamp(15px, 2.2vmin, 19px); line-height: 1.45; }
  .sample-note { font-size: clamp(12px, 1.7vmin, 14px); color: var(--ember-soft); }
  .btn-primary:hover { transform: translateY(-1px); box-shadow: 0 14px 44px rgba(255, 82, 115, 0.45); }
  .btn-primary:active { transform: scale(0.96); }
  /**
   * Reduced motion (2026-11-25): the 1px hover lift is a MOTION effect, and under
   * prefers-reduced-motion it caused a real interaction bug rather than merely ignoring the setting:
   * the lift moved the button out from under the pointer, which un-hovered it, which dropped it back
   * under the pointer, every frame — an oscillation that made 'We're ready' fail to receive a stable
   * click in the wheel journey. Hover state keeps the shadow (a static cue); the geometry never moves.
   */
  @media (prefers-reduced-motion: reduce) {
    .btn-primary:hover { transform: none; }
    .btn-primary:active { transform: none; }
  }
</style>
