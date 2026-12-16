<script lang="ts">
  import Icon from './Icon.svelte';
  import type { HeatLevel } from '../lib/schema';

  // Extracted from Setup.svelte (#19 slice 5, boundary by fanout2-setup5 W-A):
  // the heat-warning panel. Verbatim markup/CSS/action; all values are
  // read-only props (Setup owns warn/extremeVibe/mindfuckVibe state).
  let {
    warn,
    mindfuckVibe,
    extremeVibe,
    ceilingRaised,
    heatCeiling,
  }: {
    warn: boolean;
    mindfuckVibe: boolean;
    extremeVibe: boolean;
    ceilingRaised: boolean;
    heatCeiling: HeatLevel;
  } = $props();

  function warnReveal(node: HTMLElement) {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

</script>

{#if warn}
  <div class="warning pop" data-testid="inferno-warning" use:warnReveal>
    <Icon name="warning" size={18} />
    <div><strong>{mindfuckVibe ? "Mindfuck is the whole deck — every card is level 8 to 10." : extremeVibe ? "Extreme is the whole deck — every card is level 7 to 10." : "Inferno is the whole deck, filtered by your heat ceiling."}</strong>{#if ceilingRaised}<span class="dim"> Your heat ceiling was raised to {heatCeiling} to match — change it any time in the matrix below.</span>{/if}</div>
  </div>
{/if}

<style>
  /* inside the Inferno warning the reason is a full-width row directly above the button */

  .warning {
    width: min(92vw, 560px);
    display: flex; align-items: center; gap: 14px; padding: 18px 20px; border-radius: var(--r-md);
    background: linear-gradient(135deg, rgba(179, 69, 31, 0.24), rgba(143, 29, 58, 0.24));
    border: 1px solid rgba(255, 122, 61, 0.55);
    box-shadow: 0 0 30px rgba(179, 69, 31, 0.14), inset 0 1px 0 rgba(255, 122, 61, 0.3); flex-wrap: wrap;
  }
  .warning > :global(svg) { color: var(--ember-soft); flex: none; }
  .warning div { flex: 1; display: flex; flex-direction: column; gap: 8px; font-size: clamp(13px, 1.7vmin, 15px); }
  .warning strong { color: var(--ember-soft); }
</style>
