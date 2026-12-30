<script lang="ts">
  /**
   * DeckWatermark — each deck has a signature visual motif.
   * Rendered as a subtle background SVG behind the card content.
   * Opacity is low (0.04-0.08) so it reads as texture, not decoration.
   */
  import type { DeckId } from '../lib/schema';

  let { deck, mark = false }: { deck: DeckId; mark?: boolean } = $props();

  // Each deck gets a distinct geometric motif — thin strokes, currentColor
  // Partial, because the render already falls back to spark (`motifs[deck] ?? motifs.spark`) and because
  // 'custom' has no motif by design. Typed as a complete Record this was an error the type-check lane had
  // baselined; adding 'extreme' to the DeckId union only widened that error's message. Fixed at the source
  // on 2026-11-28 instead of re-baselining, so the baseline carries no permanent lie.
  const motifs: Partial<Record<DeckId, string>> = {
    // Spark: scattered starbursts — easy laughs, light touches
    spark: 'M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',

    // Closer: interlocking circles — connection, conversation
    closer: 'M8 12a4 4 0 1 1 8 0 4 4 0 1 1-8 0ZM12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z',

    // Slow Burn: flame wisps — sensual, building tension
    slowburn: 'M12 3c1 3-2 4.5-2 8a2 2 0 0 0 4 .2C14 8 16 9.5 15.5 13A4.5 4.5 0 0 1 6.6 12C6 7.5 10 6 12 3Z',

    // After Dark: crescent moon — explicit, invitation-only
    afterdark: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z',

    // Curious: question mark that doubles as a key — kink exploration
    curious: 'M9.5 9a2.5 2.5 0 1 1 4.5 1.5c-.5.5-2 1-2 2.5M12 17v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',

    // Inferno: abstract flame shards — all spice, no mercy
    inferno: 'M12 3c0 3-3 4-3 7M12 3c0 3 3 4 3 7M6 21c0-6 6-8 6-14 0 6 6 8 6 14M3 16c2-3 4-4 6-5M21 16c-2-3-4-4-6-5',

    // Extreme: a bolt — the deck begins where every other deck has stopped, at level 7
    extreme: 'M13 2 4 14h6l-1 8 9-12h-6l1-8Z',
  };
</script>

<!-- mark = the small sheet-head seal (v4 deck marks, fd57832); the integrate reconcile
     dropped the variant, so the head rendered a SECOND giant top-band watermark. -->
<svg class={mark ? 'deck-mark' : 'deck-watermark'} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={mark ? 1.4 : 0.5} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={motifs[deck] ?? motifs.spark} />
</svg>

<style>
  .deck-watermark {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: clamp(96px, 22%, 124px);
    /* 2026-11-30: raised from 0.04 so the motif can carry the card's mass. At 0.04 it was invisible
       on a phone and the lower half read as empty paper; the band above is the focal gesture.
       2026-12-13 (round-5 #16 / next-50 A13): confined to the top band — full-card inset put the
       glyph ring behind body text on art-less cards (measured wm bottom 428px below prompt top;
       a 38% band still ended 77px below the prompt top at 138px, because the elements above the
       prompt have px minimums — hence the px-capped clamp). The motif now textures header + art
       zone only; prompt text sits on clean ground. Measured by card-fit journey. */
    /* 2026-12-18 (pi-main): 0.05 measured ~1.08:1 against the card - invisible, the exact thing
       the 2026-11-30 comment said it was fixing. 0.10 is the smallest step that actually shows. */
    opacity: 0.10;
    pointer-events: none;
    z-index: 0;
  }
  .deck-mark {
    width: 22px; height: 22px; opacity: .92; color: var(--tint, var(--ember));
    pointer-events: none; flex: none;
  }
</style>