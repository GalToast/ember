<script lang="ts">
  /**
   * CardFace - the static face of a card: hairline, deck watermark, art band, meta row and prompt.
   *
   * Extracted from Card.svelte (card-face step 3, first slice). Card keeps the play-only
   * behaviour around it - swipe physics, the fit loop, safeword strip, timer - and PrivateCard /
   * Browse already compose CardMeta + CardText the same way.
   */
  import type { Card } from '../lib/schema';
  import type { IconName } from './Icon.svelte';
  import DeckWatermark from './DeckWatermark.svelte';
  import CardArt from './CardArt.svelte';
  import CardMeta from './CardMeta.svelte';
  import CardText from './CardText.svelte';
  import { DECK_META } from '../lib/game.svelte';
  const paperFoilUrl = './deck-faces/paper-foil.webp';

  let {
    card,
    sizeClass,
    typeIcon,
    typeName,
    isSoft = false,
    hideBadge = false,
    landing = false,
    award = false,
    variant = 'play',
  }: {
    /** `shown` from Card: text is already filled and may be absent on odd payloads. */
    card: Omit<Card, 'text'> & { text?: string };
    sizeClass: string;
    typeIcon: IconName;
    typeName: string;
    isSoft?: boolean;
    hideBadge?: boolean;
    landing?: boolean;
    award?: boolean;
    /** 'play' keeps the play chrome (hairline, watermark, art band); the private and browse faces are meta + prompt only. */
    variant?: 'play' | 'private' | 'browse';
  } = $props();
</script>

{#if variant === 'play'}
  <!-- Option 3 (locked 2026-12-24): full-bleed art layer behind a floating glass sheet. -->
  <div class="bleed" aria-hidden="true">
    <DeckWatermark deck={card.deck} />
    <CardArt deck={card.deck} cardId={card.id ?? ''} level={card.level} deckLabel={card.deck === 'custom' ? 'Custom' : DECK_META[card.deck].name} compact={sizeClass === 'sm' || sizeClass === 'xs'} />
  </div>
  <div class="sheet glass" style="--foil:{paperFoilUrl}">
    <div class="v4-head" aria-hidden="true"><DeckWatermark deck={card.deck} mark /></div>
    <div class="hairline" aria-hidden="true"></div>
    <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} />
    <CardText text={card.text ?? ''} {sizeClass} speak={!isSoft ? card.speak : undefined} />
  </div>
{:else}
  <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} />
  <CardText text={card.text ?? ''} {sizeClass} speak={!isSoft ? card.speak : undefined} />
{/if}

<style>
  /* Option 3: full-bleed art + floating frosted sheet. Sheet reuses .glass; card is already
     positioned and DOM order stacks the sheet above the bleed, so no extra positioning needed. */
  .bleed { position: absolute; inset: 0; overflow: hidden; }
  /* Corner fold from the v3/v4 card lab: a deck-tinted triangle that makes the card read as
     an object with a turned edge, not a flat rectangle. Inert under reduced motion. */
  /* r16: retired the corner fold — Qwen4 read every triangle/circle variant as a
     'stray artifact / cropped placeholder'. Material weight now comes from the sheet's
     embossed bevel and the card body's woven grain, not a decorative corner blob. */
  .fold { display: none; }
  /* On art-less cards the DeckPlate now carries deck identity as the upper panel, so the giant
     top-band watermark is turned OFF (Qwen4 local-vision gap: "faint watermark key top-left reads
     as placeholder"). The element stays in the DOM (card-fit journey pins its band geometry and
     count); opacity:0 keeps it out of sight without breaking layout. */
  .bleed:not(:has([data-art="staged"])) :global(.deck-watermark) { opacity: 0; }
  /* Children position themselves (DeckWatermark root is absolute; CardArt layers are absolute
     inset:0). A scoped `.bleed > *` rule can never match a child component's root (it carries
     the CHILD's scope attribute, not this one) — svelte-check css_unused_selector, fixed
     2026-12-25. Removing it is a pixel-identity change: the rule was dead on arrival. */
  /* UX rescue 2026-12-25: a translucent .glass sheet let the art caption and the gold
     deck eyebrow bleed through the top of the prompt (visible on the S23 w09/w12).
     A solid warm-dark surface keeps the floating sheet legible over any art frame. */
  .sheet {
    position: absolute; inset: auto 12px 12px; padding: 12px 14px;
    /* Card-face v4: the sheet is the object's lower panel, not a flat slab. A deck-tinted top
       wash over the base keeps it legible over any art frame while reading as the same material
       (Qwen4 local-vision gap: "dark prompt slab lacks material edge, fold, or weight cues"). */
    background: radial-gradient(120% 62% at 50% 0%,
      color-mix(in srgb, var(--tint, var(--ember)) var(--heat-a, 16%), transparent), transparent 70%),
      var(--bg);
    border: 1px solid var(--edge-strong);
    backdrop-filter: none;
    /* Embossed material sheet: real paper-foil grain + 2px bevel + deck-tinted rim. */
    box-shadow: 0 14px 38px rgba(0, 0, 0, 0.52),
      0 -2px 0 color-mix(in srgb, var(--tint, var(--ember)) 46%, transparent),
      inset 0 2px 0 color-mix(in srgb, var(--tint, var(--ember)) 58%, #ffd9a0),
      inset 0 0 32px -12px color-mix(in srgb, var(--tint, var(--ember)) 44%, transparent),
      inset 0 0 0 2px color-mix(in srgb, #ffd9a0 62%, var(--tint, var(--ember))),
      inset 0 0 0 5px color-mix(in srgb, var(--tint, var(--ember)) 22%, transparent);
  }
  .sheet::before {
    content: "";
    position: absolute; inset: 0;
    background-image: var(--foil);
    background-size: 170px 170px;
    mix-blend-mode: overlay;
    opacity: 0.8;
    pointer-events: none;
  }
  /* Physical turned corner: real paper underside + cast shadow on the sheet's
     bottom-right edge (r22, Qwen4 'flat slab / no bevel, fold, or material weight'). */
  .sheet::after {
    content: "";
    position: absolute; right: -1px; bottom: -1px;
    width: 34px; height: 34px;
    background: linear-gradient(135deg, #3a1c22 0%, #1a0d12 42%, #d4a45a 100%);
    clip-path: polygon(100% 0, 0 100%, 100% 100%);
    box-shadow: -4px -4px 10px rgba(0, 0, 0, 0.55);
    border-bottom-right-radius: 18px;
    pointer-events: none;
  }
  .v4-head { display: flex; justify-content: center; padding-top: 2px; }
  .hairline {
    height: 1px;
    flex: none;
    background: linear-gradient(90deg, transparent, var(--edge-strong), transparent);
    opacity: 0.6;
  }
  :global(.card.bomb) .hairline { background: linear-gradient(90deg, transparent, var(--ember-soft), var(--p2), transparent); opacity: 1; }
  :global(.card[data-level="9"]) .hairline,
  :global(.card[data-level="10"]) .hairline { opacity: 1; background: linear-gradient(90deg, transparent, var(--p2), var(--ember), transparent); }
  @media (max-height: 480px) {
    .hairline { display: none; }
  }
</style>
