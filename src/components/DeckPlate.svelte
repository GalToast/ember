<script lang="ts">
  /**
   * DeckPlate — printed deck face for art-less cards (card-face r15).
   *
   * r14 (6/10) proved the guilloché + gold edge gives object weight, but thin line
   * motifs on a dark ground vanished at 334px and deck-tinted heat read as "cool blue".
   * r15 goes BOLD:
   *  - solid deck-tinted printed card stock across the whole upper field (not a void)
   *  - large FILLED hero motif + two high-contrast flanking motif columns
   *  - warm EMBER-ONLY 10-segment heat gauge + warm whole-card ember bloom (never cool)
   *  - solid foiled masthead cartouche with the deck name
   *  - edge-to-edge guilloché + triple-rule frame + corner rosettes (r14 object win)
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
    <div class="plate-guilloche"></div>
    <div class="plate-frame"></div>
    <i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>
    <!-- Flanking printed motif columns fill the lateral field with intent -->
    <div class="flank left">
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
    </div>
    <div class="flank right">
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
      <svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d={motif} /></svg>
    </div>
    <div class="hero-disc">
      <svg class="motif-hero" viewBox="0 0 24 24" fill="currentColor" stroke="#ffd9a0" stroke-width="0.45" stroke-linejoin="round"><path d={motif} /></svg>
    </div>
    <div class="plate-cartouche">
      <span class="cartouche-rule"></span>
      <span class="plate-name">{name}</span>
      <span class="cartouche-rule"></span>
    </div>
    <div class="heat-gauge" style="--heat:{heatNorm}">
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
    /* Warm ember-only bloom: heat is ALWAYS warm regardless of deck tint. */
    background:
      radial-gradient(96% 74% at 50% 22%,
        color-mix(in srgb, #ff8c46 calc(8% + var(--heat) * 52%), transparent), transparent 74%),
      radial-gradient(74% 50% at 50% 100%,
        color-mix(in srgb, #ff5a3c calc(6% + var(--heat) * 36%), transparent), transparent 76%);
  }
  .plate-panel {
    position: absolute;
    top: 0; left: 0; right: 0;
    bottom: 33%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-evenly;
    overflow: hidden;
    padding: clamp(12px, 2.6vmin, 22px) clamp(14px, 3.6vmin, 26px);
    /* Solid deck-tinted printed card stock — never a dark empty void. */
    background:
      radial-gradient(110% 90% at 50% 4%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(42% + var(--heat) * 28%), #2a1822), transparent 84%),
      linear-gradient(160deg,
        color-mix(in srgb, var(--tint, var(--ember)) 52%, #1b1018),
        color-mix(in srgb, var(--tint, var(--ember)) 22%, #0d080c));
    border-bottom: 2px solid color-mix(in srgb, #ff8c46 calc(40% + var(--heat) * 44%), transparent);
    box-shadow:
      0 18px 42px -16px color-mix(in srgb, #ff8c46 calc(38% + var(--heat) * 44%), transparent),
      inset 0 0 calc(34px + var(--heat) * 60px) color-mix(in srgb, #ff8c46 calc(10% + var(--heat) * 34%), transparent);
  }
  .plate-guilloche {
    position: absolute; inset: 0;
    background:
      repeating-linear-gradient(45deg, rgba(255, 217, 160, 0.09) 0 1px, transparent 1px 9px),
      repeating-linear-gradient(-45deg, rgba(255, 217, 160, 0.07) 0 1px, transparent 1px 9px),
      radial-gradient(circle, rgba(255, 217, 160, 0.22) 0 1px, transparent 1.5px);
    background-size: auto, auto, 11px 11px;
    pointer-events: none;
  }
  .plate-frame {
    position: absolute; inset: 9px;
    border: 2px solid color-mix(in srgb, #ffd9a0 calc(46% + var(--heat) * 36%), transparent);
    border-radius: 10px;
    box-shadow: inset 0 0 0 4px color-mix(in srgb, var(--tint, var(--ember)) 22%, transparent);
    pointer-events: none;
  }
  .corner {
    position: absolute; width: 8px; height: 8px; transform: rotate(45deg);
    background: #ffd9a0;
    box-shadow: 0 0 calc(4px + var(--heat) * 10px) #ff8c46;
  }
  .corner.tl { top: 6px; left: 6px; } .corner.tr { top: 6px; right: 6px; }
  .corner.bl { bottom: 6px; left: 6px; } .corner.br { bottom: 6px; right: 6px; }
  /* Bold printed flanking motif columns — FILLED shapes that register at 334px. */
  .flank {
    position: absolute; top: 14%; bottom: 26%;
    width: clamp(40px, 12vmin, 62px);
    display: flex; flex-direction: column; align-items: center; justify-content: space-around;
    color: color-mix(in srgb, #ffd9a0 calc(72% + var(--heat) * 22%), transparent);
    border: 2px solid color-mix(in srgb, #ffd9a0 62%, #ff8c46);
    background: color-mix(in srgb, #ff8c46 calc(22% + var(--heat) * 20%), rgba(28, 14, 18, 0.72));
    box-shadow: inset 0 0 14px color-mix(in srgb, #ff8c46 28%, transparent);
  }
  .flank.left { left: 14px; } .flank.right { right: 14px; }
  .flank svg { width: clamp(24px, 7vmin, 38px); height: clamp(24px, 7vmin, 38px); }
  /* Large FILLED hero motif on a warm foiled disc — no thin faint sigil. */
  .hero-disc {
    position: relative;
    display: grid; place-items: center;
    width: clamp(112px, 31vmin, 164px);
    height: clamp(112px, 31vmin, 164px);
    border-radius: 50%;
    background: radial-gradient(circle at 50% 38%,
      color-mix(in srgb, #ff8c46 calc(30% + var(--heat) * 36%), transparent),
      color-mix(in srgb, var(--tint, var(--ember)) 44%, #130c12) 78%);
    border: 2px solid color-mix(in srgb, #ffd9a0 72%, #ff8c46);
    box-shadow: 0 0 calc(10px + var(--heat) * 28px) color-mix(in srgb, #ff8c46 calc(42% + var(--heat) * 46%), transparent),
      inset 0 0 0 5px color-mix(in srgb, #ffd9a0 16%, transparent);
  }
  .motif-hero {
    width: 62%; height: 62%;
    color: color-mix(in srgb, #ffd9a0 92%, #ff8c46);
    filter: drop-shadow(0 0 calc(5px + var(--heat) * 16px) #ff8c46);
  }
  /* Solid foiled masthead cartouche. */
  .plate-cartouche {
    position: relative;
    display: flex; align-items: center; justify-content: center; gap: 10px;
    width: 92%;
    padding: 6px 10px;
    border: 1px solid color-mix(in srgb, #ffd9a0 68%, transparent);
    background: linear-gradient(90deg,
      color-mix(in srgb, #ff8c46 16%, transparent),
      color-mix(in srgb, #ffd9a0 26%, rgba(20, 10, 12, 0.72)),
      color-mix(in srgb, #ff8c46 16%, transparent));
    box-shadow: 0 0 calc(6px + var(--heat) * 16px) color-mix(in srgb, #ff8c46 34%, transparent);
  }
  .cartouche-rule { width: clamp(14px, 5vmin, 30px); height: 1px; background: #ffd9a0; }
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
  /* Warm ember-only 10-segment heat gauge, clearly matching 'Heat N of 10'. */
  .heat-gauge { position: relative; display: flex; gap: clamp(3px, 0.9vmin, 5px); }
  .heat-gauge i {
    width: clamp(11px, 3.1vmin, 17px);
    height: clamp(6px, 1.6vmin, 9px);
    border-radius: 2px;
    background: rgba(255, 217, 160, 0.14);
    box-shadow: inset 0 0 0 1px rgba(255, 217, 160, 0.24);
  }
  .heat-gauge i.on {
    background: linear-gradient(180deg, #ffe0a8, #ff8c46 55%, #ff5a3c);
    box-shadow: 0 0 calc(5px + var(--heat) * 12px) #ff8c46;
  }

  .deck-plate.compact .plate-panel { bottom: 46%; padding: 8px 10px; }
  .deck-plate.compact .plate-frame { inset: 4px; }
  .deck-plate.compact .corner, .deck-plate.compact .flank { display: none; }
  .deck-plate.compact .hero-disc { width: 44px; height: 44px; }
  .deck-plate.compact .plate-name { font-size: 11px; letter-spacing: 0.24em; }
  .deck-plate.compact .heat-gauge i { width: 6px; height: 4px; }
</style>
