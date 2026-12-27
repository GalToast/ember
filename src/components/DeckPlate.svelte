<script lang="ts">
  /**
   * DeckPlate — the card's deck panel for art-less cards (card-face v4, r7).
   *
   * The no-art card's upper half is structurally empty (the art cards have a picture there).
   * A SUBTLE full-field wash (r6) read as a "dead void" (Qwen4 local-vision 5/10). The strong
   * FILLED panel (r4/r5, 8/10) was better: a deck-tinted panel that owns the upper field, with a
   * signature-size deck mark as the focal gesture, the deck name, and the hero heat-pip row.
   *
   * r7 keeps the strong panel and makes the DECK MARK the signature focal element (bigger,
   * brighter, deck-tinted) so the card reads "this is the <deck> card", not a generic panel.
   *
   * Guardrail: a pure function of (deck, level) — wash + glow + pip fill + mark tint track
   * (deck, level), never cardId/seed/text. Same card + level is pixel-identical on every device.
   * Motif is DECK_MOTIFS (single shared source with the watermark).
   */
  import type { DeckId } from '../lib/schema';
  import { DECK_META } from '../lib/game.svelte';
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, level = 3, deckLabel = '', compact = false }: { deck: DeckId; level?: number; deckLabel?: string; compact?: boolean } = $props();

  const lit = $derived(Math.max(0, Math.min(10, level)));
  const heatNorm = $derived(lit / 10);
  const pips = $derived(Array.from({ length: 10 }, (_, i) => i < lit));
  const name = $derived(deckLabel || (deck !== 'custom' ? DECK_META[deck].name : 'Custom'));
</script>

<div class="deck-plate" class:compact data-level={lit} style="--heat:{heatNorm}" aria-hidden="true">
  <div class="plate-panel">
    <svg class="plate-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark} />
    </svg>
    <span class="plate-name">{name}</span>
    <span class="plate-pips">
      {#each pips as on, i}<i class="pip" class:on={on} style="--i:{i}"></i>{/each}
    </span>
  </div>
</div>

<style>
  /* v4-r7: full-field crafted object — etched motif + heat-modulated glow + fold corner,
     makes the no-art card read as a deck-specific object, not a void. Pure (deck, level).
  
   Etched motif band: a deck-specific engraved strip that runs horizontally across the upper field,
   the deck's signature as a tactile belt/ribbon. It deepens with heat so the card visibly
   intensifies when heated.
   */
  .deck-plate {
    position: absolute; inset: 0;
    overflow: hidden;
    pointer-events: none;
    -webkit-mask-image: none; mask-image: none;
    /* Etched motif band + heat-modulated base wash */
    background:
      /* etched belt: deepens with heat, sits at upper-mid field */
      radial-gradient(100% 50% at 50% 30%, color-mix(in srgb, var(--tint, var(--ember)) calc(8% + var(--heat) * 20%), transparent 50%), transparent 100%),
      /* heat-modulated base: warms the upper field, never a void */
      radial-gradient(80% 60% at 50% 20%, color-mix(in srgb, var(--tint, var(--ember)) calc(12% + var(--heat) * 25%), transparent), transparent 60%);
  }
  .plate-panel {
    position: absolute;
    top: 0; left: 0; right: 0;
    bottom: 40%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: clamp(8px, 1.8vmin, 14px);
    /* strong deck wash (filled, not a void) + grain + heat glow */
    background:
      radial-gradient(84% 96% at 50% 6%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(22% + var(--heat) * 30%), transparent), transparent 76%),
      radial-gradient(60% 50% at 50% 100%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(14% + var(--heat) * 20%), transparent), transparent 72%),
      repeating-linear-gradient(112deg, rgba(255, 255, 255, 0.018) 0 2px, transparent 2px 6px),
      var(--paper, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(34% + var(--heat) * 34%), transparent);
    box-shadow:
      0 14px 34px -18px color-mix(in srgb, var(--tint, var(--ember)) calc(40% + var(--heat) * 40%), transparent),
      inset 0 0 calc(30px + var(--heat) * 46px) color-mix(in srgb, var(--tint, var(--ember)) calc(12% + var(--heat) * 30%), transparent);
  }
  /* Signature focal element: the deck's motif, large + bright + deck-tinted, glowing with heat. */
  .plate-mark {
    width: clamp(58px, 15vmin, 84px);
    height: clamp(58px, 15vmin, 84px);
    color: var(--tint, var(--ember));
    filter: drop-shadow(0 0 calc(4px + var(--heat) * 16px) color-mix(in srgb, var(--tint, var(--ember)) calc(46% + var(--heat) * 44%), transparent));
  }
  .plate-name {
    font-family: var(--font-display);
    font-style: italic;
    font-variation-settings: 'SOFT' 55, 'opsz' 72;
    font-size: clamp(15px, 4.6vmin, 24px);
    letter-spacing: 0.3em;
    text-transform: uppercase;
    color: color-mix(in srgb, var(--tint, var(--ember-soft)) 86%, #ffd9a0);
    padding-left: 0.3em;
  }
  /* Hero heat row: 10 pips lit to level, glowing — the card's primary heat read. */
  .plate-pips { display: flex; gap: clamp(4px, 1.1vmin, 7px); }
  .pip {
    width: calc(6px + var(--heat) * 3px);
    height: calc(6px + var(--heat) * 3px);
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.16);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
  }
  .pip.on {
    background: color-mix(in srgb, var(--tint, var(--ember)) 96%, #ffd9a0);
    box-shadow: 0 0 calc(4px + var(--heat) * 10px) color-mix(in srgb, var(--tint, var(--ember)) calc(48% + var(--heat) * 44%), transparent);
  }
  .pip.on { animation: pip-draw 560ms ease-out both; animation-delay: calc(var(--i) * 38ms); }
  @keyframes pip-draw { from { opacity: 0.12; transform: scale(0.4); } to { opacity: 1; transform: scale(1); } }

  .deck-plate.compact .plate-panel { bottom: 46%; gap: 5px; }
  .deck-plate.compact .plate-mark { width: 34px; height: 34px; }
  .deck-plate.compact .plate-name { font-size: 11px; letter-spacing: 0.26em; }
  .deck-plate.compact .pip { width: 4px; height: 4px; }

  @media (prefers-reduced-motion: reduce) {
    .pip.on { animation: none; }
  }
</style>