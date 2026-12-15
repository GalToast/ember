<script lang="ts">
  /**
   * SetupHeader — Setup's brand/title/teach block + contract strip
   * (extracted from Setup.svelte, App-extraction slice 3). Pure
   * presentation: the teach line hides when a night can be resumed,
   * and the prefetch badge reads the prefetch store directly.
   */
  import Icon from './Icon.svelte';
  import { prefetchState, prefetchBadgeLabel } from '../lib/pwa/prefetch.svelte';

  let { resumeLabel = '' }: { resumeLabel?: string } = $props();
</script>

<header>
  <div class="brand" aria-label="Ember"><Icon name="heart" size={24} /> Ember</div>
  <h1 class="display">Played best <em>tangled up</em> together.</h1>
  <!-- UX pass 2026-12-15: the second tagline ("Cuddle in, get comfortable…") was cut — the
       teach-line below already says what the screen is for; one line per idea. -->
  <!-- ITEM 1: one plain line that teaches the game. MEASURED: the app has NO session
       length and no timer (no duration anywhere in src), so this line states the four real
       steps and claims no duration. -->
  {#if !resumeLabel}
    <p class="teach" data-testid="teach-line">Two names, pick a vibe, draw cards together — stop whenever you want.</p>
  {/if}
  {#if prefetchState.status !== 'idle'}
    <p class="dim tiny" data-testid="night-ready-badge" aria-live="polite">{prefetchBadgeLabel(prefetchState.status)}</p>
  {/if}
</header>
<p class="contract-strip" data-testid="contract-strip">Skipping is always free — ending warm is the only rule.</p>

<style>
  header { text-align: center; max-width: 640px; display: flex; flex-direction: column; gap: 12px; }
  .brand {
    display: inline-flex; align-items: center; gap: 9px; justify-content: center;
    font-family: var(--font-ui);
    font-weight: 700; letter-spacing: 0.3em; text-transform: uppercase; font-size: 12px; color: var(--ember-soft);
  }
  /* eccentric touch: the brand heart breathes with ember light */
  .brand :global(svg) { animation: emberBreathe 3s ease-in-out infinite; }
  @keyframes emberBreathe {
    0%, 100% { filter: drop-shadow(0 0 6px rgba(255, 122, 61, 0.4)); }
    50% { filter: drop-shadow(0 0 14px rgba(255, 122, 61, 0.7)); }
  }
  h1 { font-size: clamp(30px, 6vmin, 58px); }
  h1 em {
    font-style: italic;
    font-variation-settings: 'SOFT' 80, 'WONK' 1;
    background: linear-gradient(120deg, var(--p1) 10%, var(--p2) 90%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  header p { font-size: clamp(14px, 1.9vmin, 17px); line-height: 1.55; max-width: 42ch; margin-inline: auto; }
  /* ITEM 1: the one plain teaching line. */
  .teach { font-size: clamp(13.5px, 1.8vmin, 16px); font-weight: 600; color: var(--ink); max-width: 48ch; margin-inline: auto; }
  .contract-strip { font-size: clamp(12.5px, 1.7vmin, 15px); font-weight: 600; color: var(--ember-soft); text-align: center; margin: 0; }

  /* Landscape phones (<=460px tall): no brand, no teach/contract — the fold budget
     belongs to the vibe row and the CTA (rules that lived in Setup's media block). */
  @media (max-height: 460px) {
    .brand { display: none; }
    h1 { font-size: clamp(17px, 3.4vmin, 24px); }
    header, .teach { gap: 2px; }
    .teach, .contract-strip { display: none; }
  }

  /* Short screens (moved from Setup's 660px block): the onboarding line and the
     oversized headline yield; the brand shrinks. */
  @media (max-height: 660px) {
    .teach { display: none; }
    h1 { font-size: 19px; margin: 4px 0 0; }
    .brand { font-size: 10.5px; }
  }

  /* Landscape two-column grid (moved from Setup): the teach line yields there too. */
  @media (max-height: 480px) and (min-width: 640px) {
    .teach { display: none; }
  }
</style>
