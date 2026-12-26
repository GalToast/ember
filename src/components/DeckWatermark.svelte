<script lang="ts">
  /**
   * DeckWatermark — each deck has a signature visual motif.
   * Rendered as a subtle background SVG behind the card content.
   * Opacity is low (0.04-0.08) so it reads as texture, not decoration.
   */
  import type { DeckId } from '../lib/schema';

  // Motif vocabulary lives in src/lib/deck-motifs.ts (card-face v4) � the single source
  // shared with DeckPlate, so the "keep in sync" rule is an import, not a comment. The curious
  // motif draws a key (bow + stem + teeth), not a bare "?" placeholder glyph.
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, mark = false }: { deck: DeckId; mark?: boolean } = $props();

</script>

<svg class={mark ? 'deck-mark' : 'deck-watermark'} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={mark ? 1.4 : 0.5} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark} />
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
    opacity: 0.05;
    pointer-events: none;
    z-index: 0;
  }
  .deck-mark {
    width: 22px; height: 22px; opacity: .92; color: var(--tint, var(--ember));
  }
</style>