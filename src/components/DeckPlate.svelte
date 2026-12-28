<script lang="ts">
  /**
   * DeckPlate — baked physical deck-face plate for art-less cards (card-face r18).
   *
   * Artwork is a Blender-baked PBR render (scripts/render-deck-faces.py) of real
   * cardstock + beveled metallic-foil deck emblem + embossed frame, one plate per
   * deck in public/deck-faces/*.webp (13-22KB each). Baked lighting gives physical
   * weight that CSS gradients alone could not; HEAT stays LIVE as a pure (level)
   * emissive/bloom + 10-segment ember gauge layered over the baked plate.
   *
   * Guardrail: visuals are a pure function of (deck, level) — never cardId/seed/text.
   * Static under prefers-reduced-motion. Motif corresponds to DECK_MOTIFS[deck].
   */
  import type { DeckId } from '../lib/schema';
  import { DECK_META } from '../lib/game.svelte';

  let { deck, level = 3, deckLabel = '', compact = false }: { deck: DeckId; level?: number; deckLabel?: string; compact?: boolean } = $props();

  const lit = $derived(Math.max(0, Math.min(10, level)));
  const heatNorm = $derived(lit / 10);
  const plateSrc = $derived(`./deck-faces/${deck === 'custom' ? 'spark' : deck}.webp`);
  const name = $derived(deckLabel || (deck !== 'custom' ? DECK_META[deck].name : 'Custom'));
</script>

<div class="deck-plate" class:compact data-level={lit} style="--heat:{heatNorm}" aria-hidden="true">
  <div class="plate-panel">
    <img class="plate-art" src={plateSrc} alt="" aria-hidden="true" decoding="async" />
    <!-- Live heat bloom over the baked physical plate: pure (level), warm ember always. -->
    <div class="heat-wash"></div>
    <div class="plate-cartouche">
      <span class="cartouche-rule"></span>
      <span class="plate-name">{name}</span>
      <span class="cartouche-rule"></span>
    </div>
    <div class="heat-gauge">
      {#each Array(10) as _bar, i}<i class:on={i < lit} style="--i:{i}"></i>{/each}
    </div>
  </div>
</div>

<style>
  .deck-plate {
    position: absolute; inset: 0;
    overflow: hidden;
    pointer-events: none;
    -webkit-mask-image: none; mask-image: none;
    background:
      radial-gradient(96% 74% at 50% 22%,
        color-mix(in srgb, #ff8c46 calc(8% + var(--heat) * 52%), transparent), transparent 74%);
  }
  .plate-panel {
    position: absolute;
    top: 0; left: 0; right: 0;
    bottom: 33%;
    overflow: hidden;
    border-bottom: 2px solid color-mix(in srgb, #ff8c46 calc(40% + var(--heat) * 44%), transparent);
    box-shadow: 0 18px 42px -16px color-mix(in srgb, #ff8c46 calc(38% + var(--heat) * 44%), transparent);
  }
  .plate-art {
    position: absolute; inset: 0;
    width: 100%; height: 100%;
    object-fit: cover;
    display: block;
  }
  /* Live heat modulation: the baked foil/cardstock warms and glows with level. */
  .heat-wash {
    position: absolute; inset: 0;
    background:
      radial-gradient(86% 62% at 50% 36%,
        color-mix(in srgb, #ff8c46 calc(4% + var(--heat) * 42%), transparent), transparent 72%),
      radial-gradient(70% 40% at 50% 96%,
        color-mix(in srgb, #ff5a3c calc(4% + var(--heat) * 38%), transparent), transparent 76%);
    mix-blend-mode: screen;
    pointer-events: none;
  }
  /* Masthead sits inside the baked foil cartouche band (72%-84% of plate height). */
  .plate-cartouche {
    position: absolute;
    top: 73%; left: 8%; right: 8%;
    height: 11%;
    display: flex; align-items: center; justify-content: center; gap: 10px;
  }
  .cartouche-rule { width: clamp(12px, 4vmin, 26px); height: 1px; background: #ffd9a0; opacity: 0.85; }
  .plate-name {
    font-family: var(--font-display);
    font-style: italic;
    font-weight: 750;
    font-variation-settings: 'SOFT' 55, 'opsz' 72;
    font-size: clamp(15px, 4.6vmin, 24px);
    letter-spacing: 0.28em;
    text-transform: uppercase;
    color: #ffe6bf;
    padding-left: 0.28em;
    text-shadow: 0 0 calc(4px + var(--heat) * 14px) #ff8c46;
  }
  /* Warm ember 10-segment gauge just below the cartouche. */
  .heat-gauge {
    position: absolute;
    bottom: 5%; left: 50%;
    transform: translateX(-50%);
    display: flex; gap: clamp(3px, 0.9vmin, 5px);
  }
  .heat-gauge i {
    width: clamp(11px, 3.1vmin, 17px);
    height: clamp(6px, 1.6vmin, 9px);
    border-radius: 2px;
    background: rgba(255, 217, 160, 0.16);
    box-shadow: inset 0 0 0 1px rgba(255, 217, 160, 0.26);
  }
  .heat-gauge i.on {
    background: linear-gradient(180deg, #ffe0a8, #ff8c46 55%, #ff5a3c);
    box-shadow: 0 0 calc(5px + var(--heat) * 12px) #ff8c46;
  }

  .deck-plate.compact .plate-panel { bottom: 46%; }
  .deck-plate.compact .plate-name { font-size: 11px; letter-spacing: 0.24em; }
  .deck-plate.compact .heat-gauge i { width: 6px; height: 4px; }
</style>
