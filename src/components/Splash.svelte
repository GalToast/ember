<script lang="ts">
  import Icon from './Icon.svelte';
  import EmberBackdrop from './EmberBackdrop.svelte';
  let { onBegin }: { onBegin: () => void } = $props();
  // Sample-card taste (splash-first reorder): one warm-up flip before any setup,
  // so the contract is demonstrated before names are invested — not just stated.
  let sampleFlipped = $state(false);
</script>

<div class="wrap pop">
  <EmberBackdrop strength={0.56} />
  <div class="glass splash">
    <Icon name="heart" size={44} />
      <h1 class="display">Get close.</h1>
    <p>
      This game is played in close contact — ideally <em>cuddled or spooned</em>.
      The phone is the deck; fullscreen gives you a stage; the two of you are the whole point.
      Every card is an invitation. Skipping is always free. Ending warm is the only rule.
    </p>
    <button class="sample" class:flipped={sampleFlipped} type="button" data-testid="splash-sample" aria-pressed={sampleFlipped} onclick={() => (sampleFlipped = true)}>
      <span class="sample-meta" aria-hidden="true"><Icon name="heart" size={13} /> Spark · heat 1 of 10</span>
      {#if sampleFlipped}
        <span class="sample-text">Hold hands for one full breath, then tell each other one good thing about today.</span>
        <span class="sample-note">That is a card. Skipping any card is always free.</span>
      {:else}
        <span class="sample-text">A taste — tap to turn this card over</span>
      {/if}
    </button>
    <!-- premium flourish: jeweller hairline + diamond (was a wavy SVG) -->
    <div class="thread" aria-hidden="true"><span class="thread-diamond"></span></div>
    <button class="btn btn-primary ember-cta" onclick={onBegin} data-testid="begin">We're ready</button>
  </div>
</div>

<style>
  .wrap {
    position: relative;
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
  }
  .splash {
    background:#120b0d;
    position: relative; z-index: 2;
    width: min(92vw, 640px);
    padding: clamp(28px, 5vmin, 56px);
    display: flex;
    flex-direction: column;
    align-items:center; justify-content:space-evenly;
    gap: clamp(14px, 2.6vmin, 24px);
    text-align: center; border-radius: var(--r-surface);
    border: 1px solid color-mix(in srgb, var(--ember) 28%, var(--edge));
    box-shadow:0 20px 50px #0009;
  }
  @media (min-height: 700px) { .splash { min-height: min(640px, calc(100dvh - 64px)); } }
  .splash > :global(svg) { color: var(--ember); filter: drop-shadow(0 0 18px color-mix(in srgb, var(--ember) 50%, transparent)); animation: breathe 7s ease-in-out infinite; }
  @keyframes breathe { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.05); } }
  p {
    font-family: var(--font-display, Georgia, serif);
    font-size: clamp(16px, 2.3vmin, 22px);
    line-height: 1.55;
    color: var(--ink);
    max-width: 46ch;
  }
  p em { color: var(--ember-soft); font-style: normal; font-weight: 700; }

  /* 2026-12-20: the entry reads as one system - the sample card gets the same
     inset hairline as the gate card, and the CTA joins the serif voice. */
  .sample {
    position: relative;
    width: min(82vw, 380px); min-height: 138px; padding: 18px 22px;
    background: radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--deck-spark) 14%, transparent), transparent 70%), #1a110a;
    display: flex; flex-direction: column; align-items:center; justify-content:space-evenly; gap: 8px;
    border-radius: var(--r-md); border: 1px solid rgba(255, 196, 107, 0.14); /* opaque matte cardstock, de-glassed */
    color: var(--ink); cursor: pointer; touch-action: manipulation;
    transition:transform .18s ease;
  }
  .sample:hover, .sample:focus-visible { transform: translateY(-2px); border-color: color-mix(in srgb, var(--ember) 45%, transparent); }
  .sample::before {
    content: '';
    position: absolute;
    inset: 5px;
    border: 1px solid color-mix(in srgb, var(--ember) 14%, transparent);
    border-radius: calc(var(--r-md) - 5px);
    pointer-events: none;
  }
  .ember-cta {
    font-family: var(--font-display, Georgia, serif);
    font-weight: 600;
    letter-spacing: 0.02em;
    font-size: 17px;
    min-height: 54px; width: min(100%, 380px);
    padding: 0 34px;
    border: 1px solid color-mix(in srgb, var(--ember) 70%, transparent);
    border-radius: 999px;
    background: color-mix(in srgb, var(--ember) 86%, var(--bg));
    color: var(--bg);
    /* emboss press-mark */
    box-shadow: inset 0 2px 0 rgba(255, 235, 205, 0.28), inset 0 -3px 0 rgba(60, 20, 5, 0.4), 0 6px 18px rgba(0, 0, 0, 0.45);
  }
  .ember-cta:hover { background: var(--ember); }
  .sample-meta{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--deck-spark)}
  .sample-text { font-family:var(--font-display); font-size: clamp(16px, 2.4vmin, 20px); line-height: 1.4; }
  /* 2026-12-20: the taste-card actually turns over instead of swapping text */
  .sample.flipped .sample-text { animation: flip-in 0.5s ease; }
  @keyframes flip-in {
    from { transform: rotateY(90deg); opacity: 0; }
    to   { transform: rotateY(0deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .sample.flipped .sample-text { animation: none; }
  }
  .sample-note { font-size: clamp(12px, 1.7vmin, 14px); color: var(--ember-soft); }
  .thread { position: relative; width: min(72%, 340px); height: 1px; pointer-events: none;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--p1) 75%, transparent) 18%, color-mix(in srgb, var(--ember-soft) 90%, transparent) 50%, color-mix(in srgb, var(--p2) 75%, transparent) 82%, transparent);
    box-shadow: 0 0 10px color-mix(in srgb, var(--ember) 45%, transparent); }
  .thread::before { content: ''; position: absolute; inset: -1px 0;
    background: linear-gradient(90deg, transparent, #fff6e8 50%, transparent) -30% 0 / 22% 100% no-repeat;
    animation: thread-sweep 6s ease-in-out infinite; opacity: 0.85; }
  @keyframes thread-sweep { 0% { background-position: -30% 0; } 55%, 100% { background-position: 130% 0; } }
  .thread-diamond { position: absolute; left: 50%; top: 50%; width: 7px; height: 7px;
    transform: translate(-50%, -50%) rotate(45deg);
    background: linear-gradient(135deg, #fff3d6, var(--ember-soft) 55%, var(--ember));
    box-shadow: 0 0 12px color-mix(in srgb, var(--ember) 80%, transparent), inset 0 0 2px rgba(255,255,255,0.9); }
  @media (prefers-reduced-motion: reduce) { .thread::before { animation: none; opacity: 0; } }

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
