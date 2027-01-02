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
        node.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      });
    }

</script>

{#if warn}
  <div class="warning pop" data-testid="inferno-warning" role="alert" use:warnReveal>
    <span class="warn-mark"><Icon name="warning" size={20} /></span>
    <div><span class="warn-kicker">Heat warning</span><strong>{mindfuckVibe ? "Mindfuck is the whole deck — every card is level 8 to 10." : extremeVibe ? "Extreme is the whole deck — every card is level 7 to 10." : "Inferno is the whole deck, filtered by your heat ceiling."}</strong></div>
  </div>
{/if}

<style>
  .warning{width:min(92vw,560px);display:flex;align-items:center;gap:14px;padding:16px 18px;
    border-radius:var(--r-surface);border:1px solid rgba(255,122,61,.55);
    background:linear-gradient(135deg,rgba(179,69,31,.24),rgba(143,29,58,.24)),var(--shell-stock);
    box-shadow:inset 0 1px 0 rgba(255,196,107,.28),inset 3px 0 0 var(--ember)}
  /* 44px medallion: the warning glyph gets a real presence, not a floating 18px icon. */
  .warn-mark{width:44px;height:44px;flex:none;display:grid;place-items:center;border-radius:50%;color:var(--ember-soft);
    border:1px solid rgba(255,122,61,.6);
    background:color-mix(in srgb, var(--ember) 16%, transparent)}
  .warning div{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
  .warn-kicker{font-size:11px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:var(--ember-soft)}
  .warning strong{color:var(--ink);font-size:15px;font-weight:650;line-height:1.45}
  @media (prefers-reduced-motion:reduce){.warning{animation:none}}
  /* Landscape grid: own "warn warn" row, compact so the fold survives. */
  @media (max-height:480px) and (min-width:640px){
    .warning{grid-area:warn;width:100%;max-width:100%;padding:7px 12px;gap:10px}
    .warning strong{font-size:12.5px;line-height:1.35}
  }
</style>
