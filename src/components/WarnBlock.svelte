<script lang="ts">
  import Icon from './Icon.svelte';

  // Extracted from Setup.svelte (#19 slice 5, boundary by fanout2-setup5 W-A):
  // the heat-warning panel. Verbatim markup/CSS/action; all values are
  // read-only props (Setup owns warn/extremeVibe/mindfuckVibe state).
  let {
    warn,
    mindfuckVibe,
    extremeVibe,
  }: {
    warn: boolean;
    mindfuckVibe: boolean;
    extremeVibe: boolean;
  } = $props();

  function warnReveal(node: HTMLElement) {
      // Only scroll when the warning is not already on screen: in the landscape grid it has its
      // own row beside the CTA and is visible, and centring it there scrolled the header and the
      // heat rail half out of the column (27px partial scroll, S22 follow-up).
      requestAnimationFrame(() => {
        const r = node.getBoundingClientRect();
        if (r.top >= 0 && r.bottom <= window.innerHeight) return;
        node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
    }

</script>

{#if warn}
  <div class="warning pop" data-testid="inferno-warning" use:warnReveal>
    <Icon name="warning" size={18} />
    <div><strong>{mindfuckVibe ? "Mindfuck is the whole deck — every card is level 8 to 10." : extremeVibe ? "Extreme is the whole deck — every card is level 7 to 10." : "Inferno is the whole deck, filtered by your heat ceiling."}</strong></div>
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
  /* Landscape grid: the warning has a named row of its own ("warn warn") instead of falling into
     an implicit auto-placed row below the fold, and stays compact so the fold survives. */
  @media (max-height: 480px) and (min-width: 640px) {
    .warning { grid-area: warn; width: 100%; max-width: 100%; padding: 8px 12px; gap: 10px; }
    .warning div { font-size: 12px; gap: 2px; }
  }
</style>
