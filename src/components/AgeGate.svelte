<script lang="ts">
  import { dialogFocus } from '../lib/app-focus';
  import EmberBackdrop from './EmberBackdrop.svelte';

  let { onconfirm }: { onconfirm: () => void } = $props();
  let declined = $state(false);
  let declinedEl = $state<HTMLElement | null>(null);
  let titleEl = $state<HTMLElement | null>(null);
  // fix300 #58: swapping confirm/decline for the declined message (or back)
  // unmounted the focused button and stranded focus on <body> with nothing
  // announced. Land focus on the new state's heading/message instead — which
  // also means a stray Enter after re-answering cannot confirm the gate.
  function decline() {
    declined = true;
    requestAnimationFrame(() => declinedEl?.focus({ preventScroll: true }));
  }
  function reanswer() {
    declined = false;
    requestAnimationFrame(() => titleEl?.focus({ preventScroll: true }));
  }
</script>

<div class="age-gate" data-testid="age-gate" role="dialog" aria-modal="true" aria-labelledby="age-title">
  <EmberBackdrop strength={0.64} />
  <div class="mood" aria-hidden="true"><span></span><span></span></div>
  <!-- juice: slow ember sparks drift up through the gate — ambient life, not content. -->
  <div class="embers" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
  <!-- fix300 #58: initial focus is the title, not the confirm button — a stray
     Enter/Space on arrival must not confirm age. Tab reaches confirm first. -->
  <div class="age-card" use:dialogFocus={{ close: () => {}, initial: '#age-title' }}>
    <svg class="mark" viewBox="0 0 40 48" aria-hidden="true">
      <defs>
        <linearGradient id="emberGrad" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stop-color="var(--ember)" />
          <stop offset="1" stop-color="var(--ember-soft)" />
        </linearGradient>
      </defs>
      <path class="flame-outer" d="M20 2c6 9 14 14 14 24a14 14 0 0 1-28 0C6 16 14 11 20 2z" fill="none" stroke="url(#emberGrad)" stroke-width="1.6" />
      <path class="flame-inner" d="M20 18c3 4 6 6 6 11a6 6 0 0 1-12 0c0-5 3-7 6-11z" fill="url(#emberGrad)" opacity="0.9" />
    </svg>
    <p class="brand" aria-hidden="true">EMBER</p>
    <p class="tagline" aria-hidden="true">Get close.</p>
    <div class="rule" aria-hidden="true"><span></span></div>
    <h1 id="age-title" class="display" tabindex="-1" bind:this={titleEl}>Adults only.</h1>
    {#if declined}
      <p class="dim" tabindex="-1" bind:this={declinedEl}>Ember is for people 18 and over. Come back when you are 18+.</p>
      <button class="btn btn-ghost" data-testid="age-gate-reanswer" onclick={reanswer}>I am 18 or older</button>
    {:else}
      <p class="dim">Ember is an intimate game for adults. By continuing you confirm that you and anyone you play with are 18 or older.</p>
      <button class="btn age-primary" data-testid="age-gate-confirm" onclick={onconfirm}>I am 18 or older</button>
      <button class="age-decline" data-testid="age-gate-decline" onclick={decline}>Not 18+</button>
      <p class="peek" aria-hidden="true">8 decks · 1,820 cards · two players · no account</p>
    {/if}
  </div>
</div>

<style>
  .age-gate {
    position: fixed;
    inset: 0;
    z-index: 200;
    display: grid;
    place-items: safe center; overflow-y: auto;
    padding: clamp(16px, 4vmin, 32px);
    /* r29: the gate is a fixed overlay, so it carries its own copy of the app tabletop
       (same felt stack as the app.css #app felt rule) instead of the bare navy --bg. */
    background:
      url('../textures/paper-fiber.webp') center / 192px 192px,
      url('../textures/paper-tooth.webp') center / 512px 512px,
      url('../textures/felt-espresso.webp') center / 256px 256px,
      var(--felt-base);
    background-blend-mode: overlay, soft-light, normal;
  }
  /* 2026-12-20: mood without content - two card silhouettes, nothing explicit. */
  .mood {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }
  .mood span {
    position: absolute;
    width: 220px;
    height: 308px;
    border-radius: 18px;
    border: 1px solid color-mix(in srgb, var(--gold) 12%, transparent);
    background: color-mix(in srgb, var(--gold) 4%, var(--bg));
    box-shadow: 0 30px 80px color-mix(in srgb, var(--bg) 60%, transparent);
  }
  .mood span:first-child { left: calc(50% - 460px); top: calc(50% - 240px); transform: rotate(-10deg); }
  .mood span:last-child  { left: calc(50% + 240px);  top: calc(50% - 130px); transform: rotate(9deg); }
  /* keep a scaled mood on phones instead of dropping it */
  @media (max-width: 700px) {
    .mood span { width: 150px; height: 210px; opacity: 0.7; }
    .mood span:first-child { left: -58px; top: 8%; }
    .mood span:last-child { left: auto; right: -58px; top: 62%; }
  }
  .age-card {
    position: relative;
    overflow: hidden;
    width: min(92vw, 460px);
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: clamp(24px, 5vmin, 40px);
    border-radius: var(--r-surface);
    /* juice: warm depth instead of a flat slab — an ember wash from the top over a
       warm charcoal gradient, so the card feels like lit stock, not a dark box. */
    background:
      radial-gradient(140% 70% at 50% -18%, color-mix(in srgb, var(--ember) 16%, #1d1108), transparent 62%),
      linear-gradient(180deg, #1d1209, #150d08);
    border: 1px solid color-mix(in srgb, var(--ember) 34%, var(--edge));
    box-shadow:0 20px 50px #0009, 0 0 60px color-mix(in srgb, var(--ember) 12%, transparent);
    text-align: center;
  }
  /* Tall phones: the card owns the screen instead of floating over a void. */
  /* Grade 2026-12-31: 600px card centred in an 844px phone left an empty
     bottom third of backdrop; 664px (near splash's 640) balances it. */
  @media (min-height: 700px) { .age-card { min-height: min(664px, calc(100dvh - 64px)); justify-content:space-evenly; } }
  /* card identity: inset hairline, ember wash from the top, fine grain */
  .age-card::before {
    content: '';
    position: absolute;
    inset: 6px;
    border: 1px solid color-mix(in srgb, var(--ember) 14%, transparent);
    border-radius: calc(var(--r-surface) - 6px);
    pointer-events: none;
  }
  .age-card::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    background:
      radial-gradient(120% 60% at 50% -10%, color-mix(in srgb, var(--ember) 10%, transparent), transparent 60%);
  }
  /* juice: the flame is the brand moment — a hero emblem with a warm double glow
     and a slow flicker, so the gate opens on a living ember, not a static icon. */
  .mark {
    width: 52px;
    height: 62px;
    margin: 0 auto -6px;
    filter: drop-shadow(0 0 16px color-mix(in srgb, var(--ember) 55%, transparent)) drop-shadow(0 0 42px color-mix(in srgb, var(--ember) 26%, transparent));
    animation: ember-flicker 3.4s ease-in-out infinite;
  }
  @keyframes ember-flicker {
    0%, 100% { filter: drop-shadow(0 0 16px color-mix(in srgb, var(--ember) 55%, transparent)) drop-shadow(0 0 42px color-mix(in srgb, var(--ember) 26%, transparent)); transform: scale(1); }
    50% { filter: drop-shadow(0 0 24px color-mix(in srgb, var(--ember) 72%, transparent)) drop-shadow(0 0 56px color-mix(in srgb, var(--ember) 36%, transparent)); transform: scale(1.05); }
  }
  @media (prefers-reduced-motion: reduce) { .mark { animation: none; } }
  .brand {
    margin: 0;
    font: 700 12px/1 system-ui, sans-serif;
    letter-spacing: 0.32em;
    color: var(--ember);
  }
  h1 { margin: 0; font-size: clamp(26px, 6vmin, 36px); }
  p { margin: 0; line-height: 1.4; font-family: var(--font-display, Georgia, serif); }
  /* 2026-12-20 entry pass: tagline is the tone-setter (D7/D9), the gate copy
     stays exactly as approved (0667 item 2) and the CTA joins the serif identity
     instead of reading as a generic gradient capsule. */
  .tagline {
    font-family: var(--font-display, Georgia, serif);
    font-style: italic;
    font-size: clamp(25px, 5.8vmin, 34px);
    color: var(--ink);
    opacity: 0.95;
    text-shadow: 0 0 24px color-mix(in srgb, var(--ember) 22%, transparent);
  }
  .age-primary {
    min-height: 52px;
    width: 100%;
    border: 1px solid color-mix(in srgb, var(--ember) 70%, transparent);
    border-radius: 999px;
    /* juice: a warm lit-ember CTA with a soft halo, not a flat gradient capsule. */
    background: linear-gradient(180deg, color-mix(in srgb, var(--ember) 94%, #ff9a5c), color-mix(in srgb, var(--ember) 82%, #8a2e08));
    color: var(--bg);
    font: 600 17px var(--font-display, Georgia, serif); letter-spacing: .02em;
    box-shadow: inset 0 2px 0 rgba(255, 235, 205, 0.35), inset 0 -3px 0 rgba(60, 20, 5, 0.45), 0 6px 22px rgba(0, 0, 0, 0.5), 0 0 28px color-mix(in srgb, var(--ember) 32%, transparent);
  }
  /* editorial separator: hairline rules meeting a small ember diamond */
  .rule {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 2px 12px;
  }
  .rule::before,
  .rule::after {
    content: '';
    flex: 1;
    height: 1px;
    background: color-mix(in srgb, var(--gold) 26%, transparent);
  }
  .rule span {
    width: 6px;
    height: 6px;
    transform: rotate(45deg);
    background: var(--ember);
    opacity: 0.85;
  }
  /* juice: ember sparks rising through the backdrop. */
  .embers { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
  .embers span {
    position: absolute; bottom: -10px; border-radius: 50%;
    background: radial-gradient(circle, color-mix(in srgb, var(--ember) 92%, #ffd9a0), color-mix(in srgb, var(--ember) 30%, transparent));
    filter: blur(0.5px); opacity: 0;
    animation: ember-rise 8s linear infinite;
  }
  .embers span:nth-child(1) { left: 10%; width: 4px; height: 4px; animation-delay: 0s;   animation-duration: 9s; }
  .embers span:nth-child(2) { left: 26%; width: 3px; height: 3px; animation-delay: 2.2s; animation-duration: 7.5s; }
  .embers span:nth-child(3) { left: 44%; width: 5px; height: 5px; animation-delay: 4.1s; animation-duration: 10s; }
  .embers span:nth-child(4) { left: 62%; width: 3px; height: 3px; animation-delay: 1.3s; animation-duration: 8s; }
  .embers span:nth-child(5) { left: 78%; width: 4px; height: 4px; animation-delay: 5.4s; animation-duration: 9.5s; }
  .embers span:nth-child(6) { left: 88%; width: 3px; height: 3px; animation-delay: 3.2s; animation-duration: 7s; }
  .embers span:nth-child(7) { left: 34%; width: 4px; height: 4px; animation-delay: 6.3s; animation-duration: 10.5s; }
  .embers span:nth-child(8) { left: 54%; width: 3px; height: 3px; animation-delay: 7.1s; animation-duration: 8.5s; }
  @keyframes ember-rise {
    0%   { transform: translateY(0) translateX(0) scale(1); opacity: 0; }
    10%  { opacity: 0.85; }
    55%  { opacity: 0.6; }
    100% { transform: translateY(-94vh) translateX(14px) scale(0.35); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) { .embers { display: none; } }
  /* a slow ember breath on the mood shapes - still under reduced motion */
  @media (prefers-reduced-motion: no-preference) {
    .mood span { animation: ember-breath 9s ease-in-out infinite alternate; }
    .mood span:last-child { animation-delay: -4.5s; }
  }
  @keyframes ember-breath {
    from { opacity: 0.65; }
    to   { opacity: 1; }
  }
  /* the button is auto-focused by dialogFocus: make the ring deliberate, not a
     yellow double border */
  .age-primary:focus-visible {
    /* was var(--ink) = near-white: on first run the a11y focus lands here and the white ring
       read as a sticker around the orange pill (device p09, 2026-12-25). Ember-soft keeps the
       ring visible on the dark card and on-brand. */
    outline: 2px solid var(--ember-soft);
    outline-offset: 3px;
  }
  .age-decline {
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink-dim);
    font: inherit;
    font-size: 14px;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  .peek { align-self: center; padding: 7px 12px; border: 0; border-radius: 3px 5px 3px 4px; background: var(--shell-stock);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--gold) 18%, transparent), inset 0 1px 0 color-mix(in srgb, var(--gold) 16%, transparent);
    font-size: 11.5px; letter-spacing: 0.01em; color: var(--ink-dim); }
</style>
