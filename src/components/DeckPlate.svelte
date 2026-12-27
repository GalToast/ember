<script lang="ts">
  /**
   * DeckPlate — the card's deck panel for art-less cards (card-face v4, r10).
   *
   * r9 (6.67/10) still drew Qwen4's top gap: "dead empty field / hollow mid-band"
   * and "top key glyph circle floats isolated, no material tie to lower panel".
   *
   * r10 composes ONE engraved object instead of three floating pieces:
   *  - a large faint deck-motif BACKDROP etched into the upper field (fills the void with intent)
   *  - a vertical SPINE + diamond tying seal -> masthead -> ember meter into one column
   *  - a continuous EMBER BAR (deck/heat tinted) as the single expressive heat read on the
   *    upper panel, matching CardMeta's 10-pip meter (no contradictory 5-dot encoding)
   *  - a heat-driven body bloom across the whole card so the surface visibly intensifies.
   *
   * Guardrail: pure function of (deck, level) — never cardId/seed/text. Motif is
   * DECK_MOTIFS (single shared source with the watermark). Static under reduced motion.
   */
  import type { DeckId } from '../lib/schema';
  import { DECK_META } from '../lib/game.svelte';
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, level = 3, deckLabel = '', compact = false }: { deck: DeckId; level?: number; deckLabel?: string; compact?: boolean } = $props();

  const lit = $derived(Math.max(0, Math.min(10, level)));
  const heatNorm = $derived(lit / 10);
  const motif = $derived(DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark);
  const name = $derived(deckLabel || (deck !== 'custom' ? DECK_META[deck].name : 'Custom'));
</script>

<div class="deck-plate" class:compact data-level={lit} style="--heat:{heatNorm}" aria-hidden="true">
  <div class="plate-panel">
    <svg class="plate-backdrop" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d={motif} />
    </svg>
    <div class="plate-seal">
      <svg class="plate-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={motif} />
      </svg>
    </div>
    <span class="plate-spine"></span>
    <span class="plate-diamond"></span>
    <span class="plate-name">{name}</span>
    <div class="plate-foot">
      <span class="plate-ember"></span>
    </div>
  </div>
</div>

<style>
  .deck-plate {
    position: absolute; inset: 0;
    overflow: hidden;
    pointer-events: none;
    -webkit-mask-image: none; mask-image: none;
    /* Heat-driven bloom over the whole card body: level 1..10 visibly warms the surface. */
    background:
      radial-gradient(96% 72% at 50% 22%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(10% + var(--heat) * 48%), transparent), transparent 74%),
      radial-gradient(68% 42% at 50% 100%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(6% + var(--heat) * 30%), transparent), transparent 76%);
  }
  .plate-panel {
    position: absolute;
    top: 0; left: 0; right: 0;
    bottom: 36%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: clamp(7px, 1.7vmin, 13px);
    overflow: hidden;
    background:
      radial-gradient(84% 90% at 50% 8%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(16% + var(--heat) * 44%), transparent), transparent 78%),
      repeating-linear-gradient(112deg, rgba(255, 255, 255, 0.028) 0 2px, transparent 2px 7px),
      var(--paper, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(38% + var(--heat) * 40%), transparent);
    box-shadow:
      0 16px 38px -18px color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 44%), transparent),
      inset 0 0 calc(30px + var(--heat) * 56px) color-mix(in srgb, var(--tint, var(--ember)) calc(12% + var(--heat) * 34%), transparent);
  }
  /* Large bold engraved deck motif filling the upper field — no bare halo around the
     seal. Pure (deck, level), never seed/card text. */
  .plate-backdrop {
    position: absolute;
    top: 50%; left: 50%;
    width: clamp(196px, 50vmin, 270px);
    height: clamp(196px, 50vmin, 270px);
    transform: translate(-50%, -54%);
    color: color-mix(in srgb, var(--tint, var(--ember)) calc(52% + var(--heat) * 32%), transparent);
    opacity: calc(0.36 + var(--heat) * 0.22);
    filter: drop-shadow(0 0 calc(8px + var(--heat) * 22px) color-mix(in srgb, var(--tint, var(--ember)) 58%, transparent));
    pointer-events: none;
  }
  /* Signature seal: the deck motif as an engraved medallion, not a generic icon. */
  .plate-seal {
    position: relative;
    display: grid;
    place-items: center;
    width: clamp(92px, 24vmin, 124px);
    height: clamp(92px, 24vmin, 124px);
    border-radius: 50%;
    border: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(52% + var(--heat) * 40%), transparent);
    background: radial-gradient(circle at 50% 38%,
      color-mix(in srgb, var(--tint, var(--ember)) calc(20% + var(--heat) * 38%), transparent), rgba(12, 8, 10, 0.42) 76%);
    box-shadow:
      0 0 calc(8px + var(--heat) * 26px) color-mix(in srgb, var(--tint, var(--ember)) calc(30% + var(--heat) * 44%), transparent),
      inset 0 0 0 4px color-mix(in srgb, var(--tint, var(--ember)) 12%, transparent);
  }
  .plate-mark {
    width: 62%;
    height: 62%;
    color: color-mix(in srgb, var(--tint, var(--ember)) 94%, #ffd9a0);
    filter: drop-shadow(0 0 calc(4px + var(--heat) * 18px) color-mix(in srgb, var(--tint, var(--ember)) calc(52% + var(--heat) * 44%), transparent));
  }
  /* Ornamental spine + diamond: ties seal, masthead and heat bar into one crafted object. */
  .plate-spine {
    width: 1px;
    height: clamp(14px, 3.4vmin, 24px);
    background: linear-gradient(180deg,
      color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 40%), transparent),
      color-mix(in srgb, var(--tint, var(--ember)) 82%, #ffd9a0));
  }
  .plate-diamond {
    width: 6px; height: 6px;
    transform: rotate(45deg);
    background: color-mix(in srgb, var(--tint, var(--ember)) 88%, #ffd9a0);
    box-shadow: 0 0 calc(4px + var(--heat) * 8px) color-mix(in srgb, var(--tint, var(--ember)) 75%, transparent);
  }
  .plate-name {
    font-family: var(--font-display);
    font-style: italic;
    font-variation-settings: 'SOFT' 55, 'opsz' 72;
    font-size: clamp(16px, 4.8vmin, 25px);
    font-weight: 700;
    letter-spacing: 0.3em;
    text-transform: uppercase;
    color: color-mix(in srgb, var(--tint, var(--ember-soft)) 86%, #ffd9a0);
    padding-left: 0.3em;
    text-shadow: 0 0 calc(4px + var(--heat) * 14px) color-mix(in srgb, var(--tint, var(--ember)) calc(30% + var(--heat) * 40%), transparent);
  }
  .plate-foot { width: 100%; margin-top: clamp(4px, 1.2vmin, 10px); }
  /* Continuous ember meter: length + glow scale with heat, one expressive heat read
     that agrees with CardMeta's 10 pips (never a second contradictory dot count). */
  .plate-ember {
    display: block;
    width: calc(20% + var(--heat) * 80%);
    height: 3px;
    margin: 0 auto;
    border-radius: 999px;
    background: linear-gradient(90deg,
      color-mix(in srgb, var(--tint, var(--ember)) 38%, transparent),
      color-mix(in srgb, var(--tint, var(--ember)) 96%, #ffd9a0));
    box-shadow: 0 0 calc(6px + var(--heat) * 16px) color-mix(in srgb, var(--tint, var(--ember)) calc(48% + var(--heat) * 48%), transparent);
  }

  .deck-plate.compact .plate-panel { bottom: 46%; gap: 4px; }
  .deck-plate.compact .plate-backdrop { width: 70px; height: 70px; }
  .deck-plate.compact .plate-seal { width: 40px; height: 40px; }
  .deck-plate.compact .plate-spine, .deck-plate.compact .plate-diamond { display: none; }
  .deck-plate.compact .plate-name { font-size: 11px; letter-spacing: 0.26em; }
  .deck-plate.compact .plate-ember { height: 2px; }
</style>
