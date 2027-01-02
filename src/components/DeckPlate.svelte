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

  let { deck, level = 3, deckLabel = '', compact = false, band = false }: { deck: DeckId; level?: number; deckLabel?: string; compact?: boolean; band?: boolean } = $props();

  const lit = $derived(Math.max(0, Math.min(10, level)));
  const heatNorm = $derived(lit / 10);
  const pips = $derived(Array.from({ length: 10 }, (_, i) => i < lit));
  const motif = $derived(DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark);
  const name = $derived(deckLabel || (deck !== 'custom' ? DECK_META[deck].name : 'Custom'));
  /* v12 10/10 no-art lab: three authored engraved plates (202/301/594 paths) carry the
     heat progression in the ARTWORK itself, not just a colour wash. Pure (level). */
  const plateTier = $derived(lit <= 4 ? 2 : lit <= 7 ? 6 : 9);
  /* Custom has no plate of its own: plate-custom-*.svg were byte-identical
     copies of spark's (111KB shipped twice). Fall back to spark, same as the
     motif fallback above. */
  const plateDeck = $derived(deck === 'custom' ? 'spark' : deck);
</script>

<!-- Dark world for every deck: the plate sits on the same espresso felt as
     setup/play/games; deck identity rides --tint + motif, not a pale paper island. -->
<div class="deck-plate dark" class:compact class:band data-level={lit} style="--heat:{heatNorm}" aria-hidden="true">
  <div class="plate-panel">
    <img class="heat-engraving" src="deck-faces/plate-{plateDeck}-h{plateTier}.svg" alt="" decoding="async" />
    <div class="plate-seal">
      <svg class="plate-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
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
  <span class="plate-light" aria-hidden="true"></span><span class="plate-motes" aria-hidden="true"></span>
</div>

<style>
  .deck-plate {
    position: absolute; inset: 0;
    overflow: hidden;
    pointer-events: none;
    -webkit-mask-image: none; mask-image: none;
    /* Warm espresso felt, deck-tinted (grade 2026-12-31: the plum base + blue
       Closer tint read indigo against the app's warm palette), so the strip
       between panel and sheet reads as the dark table, not a dead band. */
    background: linear-gradient(180deg, color-mix(in srgb, var(--tint, var(--ember)) 14%, #211410), color-mix(in srgb, var(--tint, var(--ember)) 7%, #140c0a));
  }
  /* Universal heat ornament (202/301/594 paths at h2/h6/h9): the engraving carries heat
     while .plate-mark (DECK_MOTIFS[deck]) + --tint carry deck identity, so no per-deck plate. */
  .heat-engraving { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
    /* Refined, not scratchy: lower opacity/contrast, near-natural scale, and a radial
       mask that clears the engraving's own big centre outline from behind the seal
       medallion (two competing glyphs read as a mess) and fades the leaf motifs at
       the card edges instead of cropping them hard. */
    opacity: calc(.40 + var(--heat) * .20); filter: sepia(.55) saturate(1.15) brightness(.62) contrast(1.22); transform: scale(1.03);
    -webkit-mask-image: radial-gradient(ellipse 92% 84% at 50% 34%, transparent 0 25%, black 44%, black 74%, transparent 102%);
    mask-image: radial-gradient(ellipse 92% 84% at 50% 34%, transparent 0 25%, black 44%, black 74%, transparent 102%);
    mix-blend-mode: multiply; pointer-events: none; }
  .plate-panel {
    position: absolute;
    /* The sheet is content-height over the lower card; on speak cards its top
       edge sits ~57% down the card. A 70% panel + space-evenly stranded the
       pips pill BEHIND the sheet (only its top edge showed), while a 54%
       panel left a dead lavender band above short sheets. So: panel fills
       72% (background/engraving run down behind the sheet, no dead band),
       but the composition is top-anchored with fixed gaps — seal→name→pips
       always end in the safe upper field, whatever the sheet height. */
    top: 0; left: 0; right: 0;
    height: 72%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
    padding: clamp(30px, 7vmin, 48px) clamp(14px, 4vmin, 28px) clamp(8px, 2vmin, 16px);
    gap: clamp(12px, 3vmin, 22px);
    /* Deck material + heat-intensifying wash + cotton fibre. Pure (deck, level). */
    background:
      url('../textures/plate-rag.webp') 0 0 / 520px 520px,
      url('../textures/paper-fiber.webp') 0 0 / 150px 150px,
      radial-gradient(84% 90% at 50% 8%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(9% + var(--heat) * 16%), transparent), transparent 78%),
      linear-gradient(180deg, transparent 55%, color-mix(in srgb, var(--tint, var(--ember)) calc(9% + var(--heat) * 15%), transparent)),
      linear-gradient(180deg, color-mix(in srgb, var(--tint, var(--ember)) 11%, #261610), #170e0b);
    background-blend-mode: soft-light, soft-light, normal, normal, normal;
    /* r18: the 1px + 8px inset gold rings read as a rectangular vector frame
       (jurors across r10-r17). Panel edge is now a dark cut + lit top lip only. */
    box-shadow:
      0 16px 38px -18px color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 40%), transparent),
      inset 0 0 0 1px rgba(8, 4, 3, 0.5),
      inset 0 1px 0 rgba(255, 232, 188, 0.10),
      inset 0 -3px 6px rgba(0, 0, 0, 0.55),
      inset 0 0 calc(30px + var(--heat) * 52px) color-mix(in srgb, var(--tint, var(--ember)) calc(8% + var(--heat) * 18%), transparent);
  }
  /* Signature seal: the deck motif as an engraved medallion, not a generic small icon. */
  .plate-seal {
    position: relative;
    display: grid;
    place-items: center;
    flex: none;
    width: clamp(148px, 38vmin, 196px);
    height: clamp(148px, 38vmin, 196px);
    border-radius: 50%;
    border: 2px solid color-mix(in srgb, var(--tint, var(--ember)) 55%, #b8862f);
    background: radial-gradient(circle at 50% 36%,
      color-mix(in srgb, var(--tint, var(--ember)) calc(30% + var(--heat) * 22%), #3a2018),
      color-mix(in srgb, var(--tint, var(--ember)) 18%, #211410) 74%);
    box-shadow:
      0 1px 0 rgba(255, 220, 170, 0.14),
      inset 1px 1px 0 rgba(255, 236, 200, 0.20),
      inset -2px -2px 5px rgba(0, 0, 0, 0.42),
      inset 0 0 0 5px rgba(255, 233, 196, 0.14),
      inset 0 0 0 6px color-mix(in srgb, var(--tint, var(--ember)) 45%, #b8862f),
      inset 0 3px 5px rgba(0, 0, 0, 0.62),
      inset 0 -2px 4px color-mix(in srgb, var(--tint, var(--ember)) 34%, rgba(255, 217, 160, 0.14));
  }
  /* Struck tick ring between rim and dashed ring (grade 2026-12-31: the seal
     read as an empty circle, esp. Closer's small motif). 60 engraved ticks via
     a conic mask — designed metalwork, no extra DOM. */
  .plate-seal::before {
    content: '';
    position: absolute;
    inset: 4px;
    border-radius: 50%;
    background: repeating-conic-gradient(rgba(255, 217, 160, 0.5) 0deg 1.2deg, transparent 1.2deg 6deg);
    -webkit-mask-image: radial-gradient(closest-side, transparent 78%, black 79%, black 88%, transparent 89%);
    mask-image: radial-gradient(closest-side, transparent 78%, black 79%, black 88%, transparent 89%);
    pointer-events: none;
  }
  /* Engraved dashed inner ring: makes the medallion read as a struck seal. */
  .plate-seal::after {
    content: '';
    position: absolute;
    inset: 9px;
    border-radius: 50%;
    border: 1px dashed rgba(255, 217, 160, 0.45);
    pointer-events: none;
  }
  .plate-mark {
    /* Smaller + finer stroke: at 62%/1.9 the flame motif filled the medallion
       and its inner curl read as a letterform, not a flame. */
    width: 50%;
    height: 58%;
    color: #ffe9c4;
    filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.75)) drop-shadow(0 -1px 0 rgba(255, 235, 196, 0.36)) drop-shadow(0 0 5px rgba(255, 196, 120, 0.18));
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
    margin-top: clamp(8px, 2.4vmin, 18px);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(9px, 2.2vmin, 14px);
    width: 100%;
  }
  /* Hero heat row: 10 pips lit to level, glowing — the card's primary heat read. */
  .plate-pips { display: flex; align-items: center; gap: clamp(7px, 1.8vmin, 11px); padding: 9px 6px;
    /* r17 stamped gauge: ten vertical foil ticks, no tracker strip / capsule container. */
    background: transparent;
    box-shadow: none; }
  .pip {
    width: calc(4px + var(--heat) * 0.6px);
    height: calc(13px + var(--heat) * 2px);
    border-radius: 1.5px;
    /* r19 taller debossed slot: dark groove, inner top shadow, worn lower lip + bevel.
       r20 marquetry diamonds graded worse ("generic game iconography"), so ticks stay. */
    background: #070404;
    box-shadow:
      inset 0 1.5px 2px rgba(0, 0, 0, 0.96),
      inset 0 -1px 0 rgba(255, 220, 180, 0.14),
      0 1px 0 rgba(255, 222, 180, 0.26),
      0 -1px 0 rgba(0, 0, 0, 0.6);
  }
  .pip.on {
    /* r23 stamped foil leaf: brushed ember-gold grain, diagonal glint, lit top-left lip and
       burnished foot are baked into foil-tick.webp (no CSS gradient fill); the tick sits in
       the dark slot with a hard seat ring and a contact shadow. */
    background: #8a3d18 url('../textures/foil-tick.webp') center / 100% 100% no-repeat;
    box-shadow:
      0 0 0 1px rgba(12, 6, 3, 0.7),
      0 1px 1px rgba(0, 0, 0, 0.6),
      0 -1px 0 rgba(255, 222, 180, 0.2);
  }
  .pip.on { animation: pip-draw 560ms ease-out both; animation-delay: calc(var(--i) * 38ms); }
  @keyframes pip-draw { from { opacity: 0.12; transform: scale(0.4); } to { opacity: 1; transform: scale(1); } }
  /* Etched bottom rule: closes the band between the pips and the lower sheet. */
  .plate-rule {
    width: 78%; height: 1px;
    background: linear-gradient(90deg, transparent,
      color-mix(in srgb, var(--tint, var(--ember)) calc(44% + var(--heat) * 40%), transparent), transparent);
  }

  .deck-plate.compact .plate-panel { padding: 42px 10px 8px; gap: 16px; }
  .deck-plate.compact .plate-seal { width: 132px; height: 132px; }
  .deck-plate.compact .plate-name { font-size: 23px; letter-spacing: 0.24em; }
  .deck-plate.compact .plate-foot { gap: 4px; }
  .deck-plate.compact .pip { width: 4px; height: 13px; }


  /* Living plate (2026-12-30): no-art cards get staged art's treatment —
     engraving counter-moves, seal drifts/tilts toward pointer, name/pips
     at shallower depths, seal glow + engraving breathe on heat tempo,
     reactive light + rising motes. Vars lerped by CardArt; idle = centre. */
  .heat-engraving { translate: calc(var(--px,0)*-8px) calc(var(--py,0)*-6px);
    animation: plate-breathe calc(9s - var(--heat)*4s) ease-in-out infinite alternate; }
  @keyframes plate-breathe { to { opacity: calc(.52 + var(--heat)*.24); } }
  .plate-seal { translate: calc(var(--px,0)*6px) calc(var(--py,0)*5px);
    transform: rotateX(calc(var(--py,0)*-6deg)) rotateY(calc(var(--px,0)*8deg));
    animation: seal-breathe calc(9s - var(--heat)*4s) ease-in-out infinite alternate; }
  /* r11 stability: was animating scale + a calc()-blur box-shadow glow every frame;
     scale only now (compositor-friendly, no glow flicker on art-less cards). */
  @keyframes seal-breathe { to { scale: 1.02; } }
  .plate-mark { translate: calc(var(--px,0)*-3px) calc(var(--py,0)*-2px); }
  .plate-name { translate: calc(var(--px,0)*3px) calc(var(--py,0)*2px); }
  .plate-foot { translate: calc(var(--px,0)*4px) calc(var(--py,0)*3px); }
  .plate-light { position:absolute; inset:0; pointer-events:none;
    background: radial-gradient(46% 38% at var(--lx,50%) var(--ly,42%),
      rgba(255,214,160,calc(.30 + var(--heat)*.32)), transparent 70%);
    mix-blend-mode: soft-light; }
  .plate-motes { position:absolute; inset:0; pointer-events:none;
    background-image:
      radial-gradient(1.6px 1.6px at 18% 62%, rgba(255,190,120,.9), transparent 70%),
      radial-gradient(1.2px 1.2px at 64% 72%, rgba(255,170,100,.8), transparent 70%),
      radial-gradient(1.4px 1.4px at 82% 54%, rgba(255,205,140,.85), transparent 70%),
      radial-gradient(1px 1px at 38% 76%, rgba(255,180,110,.7), transparent 70%),
      radial-gradient(1.3px 1.3px at 50% 58%, rgba(255,195,130,.8), transparent 70%);
    background-size:100% 190%; opacity:calc(.22 + var(--heat)*.68);
    animation: plate-motes calc(11s - var(--heat)*5s) linear infinite; }
  @keyframes plate-motes { to { background-position:6px -190%,-4px -190%,3px -190%,-6px -190%,5px -190%; } }
  @media (prefers-reduced-motion: reduce) {
    .heat-engraving,.plate-seal,.plate-motes { animation:none !important; }
    .heat-engraving,.plate-seal,.plate-mark,.plate-name,.plate-foot { translate:none; }
    .plate-seal { transform:none; } .plate-light { display:none; }
  }

  /* Band variant (Browse art slot, grade 2026-12-31): same medallion plate
     composed into a fixed-height band instead of the full card face — seal,
     name and pips all inside the band, nothing stranded behind a sheet. */
  .deck-plate.band .plate-panel { height: 100%; padding: 14px 12px 12px; gap: 8px; justify-content: center; }
  .deck-plate.band .plate-seal { width: 108px; height: 108px; }
  /* Browse's card header already names the deck above the band; repeating it
     inside the plate read as a duplicate label in the grade-fix shot. */
  .deck-plate.band .plate-name { display: none; }
  .deck-plate.band .plate-foot { margin-top: 2px; gap: 6px; }
  .deck-plate.band .plate-pips { padding: 6px 12px; }
  .deck-plate.band .pip { width: 3px; height: 9px; }

  /* Landscape: sheet moves to the right half, plate owns the full left height —
     the 54% portrait confinement would squash the composition there. */
  @media (orientation: landscape) and (max-height: 500px) {
    .plate-panel, .deck-plate.compact .plate-panel { height: 100%; padding-top: 12px; }
    .plate-seal, .deck-plate.compact .plate-seal { width: 96px; height: 96px; }
    .plate-name, .deck-plate.compact .plate-name { font-size: 19px; }
  }

.deck-plate.dark .heat-engraving{filter:invert(1) sepia(.85) saturate(1.35) drop-shadow(0 1px 0 rgba(255,228,176,.34)) drop-shadow(0 -1px 0 rgba(0,0,0,.75)) drop-shadow(0 3px 2px rgba(0,0,0,.45));mix-blend-mode:screen}.deck-plate.dark .plate-name{color:transparent;-webkit-text-fill-color:transparent;background:linear-gradient(104deg,#f8e2b0 0%,#dcae6a 15%,#fff7de 28%,#b0722f 43%,#ecc488 57%,#9a6226 75%,#d8a65e 100%);-webkit-background-clip:text;background-clip:text;text-shadow:none;filter:drop-shadow(0 1px 0 rgba(0,0,0,.9)) drop-shadow(0 2px 1px rgba(0,0,0,.55)) drop-shadow(0 -1px 0 rgba(255,242,208,.44))}</style>

