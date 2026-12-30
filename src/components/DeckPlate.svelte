<script lang="ts">
  /**
   * DeckPlate — the card's deck panel for art-less cards (card-face v4, r9).
   *
   * The no-art card's upper half is structurally empty (art cards carry a picture there).
   * A subtle wash (r6) read as a dead void (Qwen4 5/10); the filled panel (r4/r5, 8/10)
   * was better; r7/r8 added a heat wash and etched belt (Qwen4 r1 6/10, r2 7/10).
   *
   * r9 closes the two standing Qwen4 gaps:
   *  - "Upper-middle band between eyebrow dots and panel is empty dead field": the plate
   *    content is now distributed across the full upper field (seal → name → pips → etched
   *    bottom rule), so no hollow band sits between the heat pips and the lower sheet.
   *  - "Key glyph too small/generic; weak deck signature mark": the deck motif is now a
   *    large engraved SEAL with a heat-reactive ring and halo, not a small bare icon.
   *
   * Guardrail: pure function of (deck, level) — wash + glow + pip fill + seal tint track
   * (deck, level), never cardId/seed/text. Same card + level is pixel-identical everywhere.
   * Motif is DECK_MOTIFS (single shared source with the watermark).
   */
  import type { DeckId } from '../lib/schema';
  import { DECK_META } from '../lib/game.svelte';
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, level = 3, deckLabel = '', compact = false }: { deck: DeckId; level?: number; deckLabel?: string; compact?: boolean } = $props();

  const lit = $derived(Math.max(0, Math.min(10, level)));
  const heatNorm = $derived(lit / 10);
  const pips = $derived(Array.from({ length: 10 }, (_, i) => i < lit));
  const motif = $derived(DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark);
  const name = $derived(deckLabel || (deck !== 'custom' ? DECK_META[deck].name : 'Custom'));
  /* v12 10/10 no-art lab: three authored engraved plates (202/301/594 paths) carry the
     heat progression in the ARTWORK itself, not just a colour wash. Pure (level). */
  const plateTier = $derived(lit <= 4 ? 2 : lit <= 7 ? 6 : 9);
</script>

<div class="deck-plate" class:compact class:dark={!['spark','closer','slowburn'].includes(deck)} data-level={lit} style="--heat:{heatNorm}" aria-hidden="true">
  <div class="plate-panel">
    <img
      class="heat-engraving"
      src="deck-faces/plate-{deck}-h{plateTier}.svg"
      alt=""
      aria-hidden="true"
      loading="lazy"
      decoding="async"
    />
    <div class="plate-seal">
      <svg class="plate-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={motif} />
      </svg>
    </div>
    <span class="plate-name">{name}</span>
    <div class="plate-foot">
      <span class="plate-pips">
        {#each pips as on, i}<i class="pip" class:on={on} style="--i:{i}"></i>{/each}
      </span>
      <span class="plate-rule"></span>
    </div>
  </div>
</div>

<style>
  .deck-plate {
    position: absolute; inset: 0;
    overflow: hidden;
    pointer-events: none;
    -webkit-mask-image: none; mask-image: none;
    /* Same paper as the panel so the strip between panel and sheet (sheet
       height varies with prompt length) reads as cardstock, not a dead band. */
    background: linear-gradient(180deg, color-mix(in srgb, var(--tint, var(--ember)) 26%, var(--paper, transparent)), color-mix(in srgb, var(--tint, var(--ember)) 14%, var(--paper, transparent)));
  }
  /* Universal heat ornament (202/301/594 paths at h2/h6/h9): the engraving carries heat
     while .plate-mark (DECK_MOTIFS[deck]) + --tint carry deck identity, so no per-deck plate. */
  .heat-engraving { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
    opacity: calc(.78 + var(--heat) * .22); filter: sepia(.9) saturate(1.9) brightness(.38) contrast(1.55); transform: scale(1.16) translateY(3%);
    mix-blend-mode: multiply; pointer-events: none; }
  .plate-panel {
    position: absolute;
    /* The sheet is content-height over the lower card (~45%); a panel running
       to bottom:18% put the pips/rule behind the sheet and stretched the
       seal→name→foot spacing across a dead field. Confine the composition
       to the visible upper field and distribute it evenly there. */
    top: 0; left: 0; right: 0;
    height: 70%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-evenly;
    padding: clamp(12px, 3vmin, 22px) clamp(14px, 4vmin, 28px) clamp(8px, 2vmin, 16px);
    gap: clamp(6px, 1.6vmin, 12px);
    /* Deck material + heat-intensifying wash + fine etched hatch. Pure (deck, level). */
    background:
      radial-gradient(84% 90% at 50% 8%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(34% + var(--heat) * 44%), transparent), transparent 78%),
      linear-gradient(180deg, transparent 55%, color-mix(in srgb, var(--tint, var(--ember)) calc(20% + var(--heat) * 30%), transparent)),
      repeating-linear-gradient(112deg, rgba(255, 255, 255, 0.024) 0 2px, transparent 2px 7px),
      var(--paper, transparent);
    box-shadow:
      0 16px 38px -18px color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 40%), transparent),
      inset 0 0 0 1px color-mix(in srgb, var(--tint, var(--ember)) 42%, #2e1608),
      inset 0 0 0 7px color-mix(in srgb, var(--paper, #fff) 55%, transparent),
      inset 0 0 0 8px color-mix(in srgb, var(--tint, var(--ember)) 30%, transparent),
      inset 0 0 calc(30px + var(--heat) * 52px) color-mix(in srgb, var(--tint, var(--ember)) calc(18% + var(--heat) * 36%), transparent);
  }
  /* Signature seal: the deck motif as an engraved medallion, not a generic small icon. */
  .plate-seal {
    display: grid;
    place-items: center;
    flex: none;
    width: clamp(148px, 38vmin, 196px);
    height: clamp(148px, 38vmin, 196px);
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--tint, var(--ember)) 55%, #b8862f);
    background: radial-gradient(circle at 50% 36%,
      color-mix(in srgb, var(--tint, var(--ember)) calc(48% + var(--heat) * 30%), #3a1d2e),
      color-mix(in srgb, var(--tint, var(--ember)) 30%, #1d0f1c) 74%);
    box-shadow:
      0 14px 30px -10px rgba(29, 15, 28, 0.55),
      0 0 calc(10px + var(--heat) * 26px) color-mix(in srgb, var(--tint, var(--ember)) calc(42% + var(--heat) * 42%), transparent),
      inset 0 0 0 5px rgba(255, 233, 196, 0.16),
      inset 0 0 0 6px color-mix(in srgb, var(--tint, var(--ember)) 45%, #b8862f);
  }
  .plate-mark {
    width: 62%;
    height: 70%;
    color: #ffe9c4;
    filter: drop-shadow(0 0 calc(2px + var(--heat) * 6px) color-mix(in srgb, var(--tint, var(--ember)) calc(50% + var(--heat) * 42%), transparent));
  }
  .plate-name {
    font-family: var(--font-display);
    font-style: italic;
    font-variation-settings: 'SOFT' 55, 'opsz' 72;
    font-size: clamp(24px, 7vmin, 36px);
    font-weight: 700;
    letter-spacing: 0.3em;
    text-transform: uppercase;
    color: color-mix(in srgb, var(--tint, var(--ember-soft)) 34%, #2e1608);
    text-shadow: 0 1px 0 rgba(255,248,234,.65);
    padding-left: 0.3em;
  }
  .plate-foot {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(9px, 2.2vmin, 14px);
    width: 100%;
  }
  /* Hero heat row: 10 pips lit to level, glowing — the card's primary heat read. */
  .plate-pips { display: flex; gap: clamp(6px, 1.6vmin, 10px); padding: 9px 16px; border-radius: 999px;
    background: color-mix(in srgb, var(--tint, var(--ember)) 16%, rgba(46,22,8,.10));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--tint, var(--ember)) 38%, rgba(46,22,8,.35)); }
  .pip {
    width: calc(10px + var(--heat) * 3px);
    height: calc(10px + var(--heat) * 3px);
    border-radius: 50%;
    /* Bone paper: unlit pips must read as etched rings, not white-on-cream. */
    background: rgba(90, 50, 30, 0.20);
    box-shadow: inset 0 0 0 1.5px rgba(70, 38, 22, 0.62);
  }
  .deck-plate.dark .pip {
    background: rgba(255, 255, 255, 0.14);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.32);
  }
  .pip.on {
    background: color-mix(in srgb, var(--tint, var(--ember)) 62%, #7a2d12);
    box-shadow: 0 0 0 1.5px rgba(255,233,196,.85), 0 0 calc(6px + var(--heat) * 12px) color-mix(in srgb, var(--tint, var(--ember)) calc(55% + var(--heat) * 40%), transparent);
  }
  .pip.on { animation: pip-draw 560ms ease-out both; animation-delay: calc(var(--i) * 38ms); }
  @keyframes pip-draw { from { opacity: 0.12; transform: scale(0.4); } to { opacity: 1; transform: scale(1); } }
  /* Etched bottom rule: closes the band between the pips and the lower sheet. */
  .plate-rule {
    width: 78%; height: 1px;
    background: linear-gradient(90deg, transparent,
      color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 40%), transparent), transparent);
  }

  .deck-plate.compact .plate-panel { height: 70%; padding: 40px 10px 10px; gap: 6px; }
  .deck-plate.compact .plate-seal { width: 132px; height: 132px; }
  .deck-plate.compact .plate-name { font-size: 23px; letter-spacing: 0.24em; }
  .deck-plate.compact .plate-foot { gap: 4px; }
  .deck-plate.compact .pip { width: 10px; height: 10px; }

  @media (prefers-reduced-motion: reduce) {
    .pip.on { animation: none; }
  }
.deck-plate.dark .heat-engraving{filter:invert(1) sepia(.85) saturate(1.3);mix-blend-mode:screen}.deck-plate.dark .plate-name{color:#ffe1a4;text-shadow:0 2px 14px rgba(0,0,0,.6)}.deck-plate.dark .pip.on{background:color-mix(in srgb,var(--tint,var(--ember)) 88%,#ffd9a0)}</style>

