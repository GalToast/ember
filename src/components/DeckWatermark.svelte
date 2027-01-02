<script lang="ts">
  /**
   * DeckWatermark — each deck has a signature visual motif.
   * Rendered as a subtle background SVG behind the card content.
   * Opacity is low (0.04-0.08) so it reads as texture, not decoration.
   */
  import type { DeckId } from '../lib/schema';
  // r13: import the single source of motifs instead of carrying a divergent local copy —
  // the local map was MISSING mindfuck, so every mindfuck card's sheet-head seal fell back
  // to spark's starburst and read as a neon loading spinner (jury x3).
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, mark = false }: { deck: DeckId; mark?: boolean } = $props();

  // Each deck gets a distinct geometric motif — thin strokes, currentColor
  // Partial, because the render already falls back to spark (`motifs[deck] ?? motifs.spark`) and because
  // 'custom' has no motif by design. Typed as a complete Record this was an error the type-check lane had
  // baselined; adding 'extreme' to the DeckId union only widened that error's message. Fixed at the source
  // on 2026-11-28 instead of re-baselining, so the baseline carries no permanent lie.
</script>

<!-- mark = the small sheet-head seal (v4 deck marks, fd57832); the integrate reconcile
     dropped the variant, so the head rendered a SECOND giant top-band watermark. -->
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
    /* 2026-12-18 (pi-main): 0.05 measured ~1.08:1 against the card - invisible, the exact thing
       the 2026-11-30 comment said it was fixing. 0.10 is the smallest step that actually shows. */
    /* r13b: jurors read the big raw-tint ring as a "synthetic digital pulse / spinner".
       Dyed like the deck-mark + ink-press wobble: it stamps like the plate art now. */
    opacity: 0.10;
    color: var(--tint-dye, var(--tint, var(--ember)));
    filter: url(#ink-press);
    pointer-events: none;
    z-index: 0;
  }
  .deck-mark {
    width: 22px; height: 22px; color: var(--tint-dye, var(--tint, var(--ember)));
    /* r13c: this sheet-head seal sits ON the card's top edge, where nothing else stamps —
       jurors read it as a stray neon "loading ring / digital pulse" (x3). It is INK, not
       chrome: die into the stock like the hairline (no ink-press glow chain), heavily
       ink-stained toward the ground.
       r13d: the magenta dye still reads as NEON against the plum plate (jury x2 "neon
       purple wheel"). Bleach it toward the ivory ink the plate-name uses: a pale foil
       ghost on the stock, barely there — a printer's chip mark, not a UI element. */
    opacity: 0.38;
    color: color-mix(in srgb, var(--tint-dye, var(--tint, var(--ember))) 30%, #f3e3c2);
    filter: url(#ink-press) drop-shadow(0 1px 0 rgba(255, 228, 176, 0.14)) drop-shadow(0 -1px 0 rgba(0, 0, 0, 0.65));
    pointer-events: none; flex: none;
  }
</style>