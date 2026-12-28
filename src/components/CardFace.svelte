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
    <span class="fold" aria-hidden="true"></span>
  </div>
  <div class="sheet glass">
    <div class="v4-head" aria-hidden="true"><DeckWatermark deck={card.deck} mark /></div>
    <div class="hairline" aria-hidden="true"></div>
    <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} />
    <CardText text={card.text ?? ''} {sizeClass} level={card.level} speak={!isSoft ? card.speak : undefined} />
    <span class="sheet-fold" aria-hidden="true"></span>
  </div>
{:else}
  <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} />
  <CardText text={card.text ?? ''} {sizeClass} level={card.level} speak={!isSoft ? card.speak : undefined} />
{/if}

<style>
  /* Option 3: full-bleed art + floating frosted sheet. Sheet reuses .glass; card is already
     positioned and DOM order stacks the sheet above the bleed, so no extra positioning needed. */
  .bleed { position: absolute; inset: 0; overflow: hidden; }
  /* Corner fold from the v3/v4 card lab: a deck-tinted triangle that makes the card read as
     an object with a turned edge, not a flat rectangle. Inert under reduced motion. */
  .fold {
    position: absolute; right: 0; bottom: 0;
    width: 40px; height: 40px;
    background: linear-gradient(135deg, transparent 50%,
      color-mix(in srgb, #fff8ea 22%, var(--tint, var(--ember))) 50%,
      color-mix(in srgb, var(--tint, var(--ember)) 55%, #ffd9a0) 74%);
    border-bottom-right-radius: var(--r-lg); opacity: 0.95;
  }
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
    position: absolute; inset: auto 0 0; padding: 12px 16px;
    /* Printed lower card panel (live 10/10 pass): letterpress cardstock bonded to the
       card, with a gilded top rule and pressed bevel — not a floating app dialog slab. */
    background: radial-gradient(120% 62% at 50% 0%,
      color-mix(in srgb, var(--tint, var(--ember)) var(--heat-a, 16%), transparent), transparent 70%),
      linear-gradient(180deg, #1b1113, #120b0d);
    border: 0;
    border-top: 2px solid color-mix(in srgb, #d4a45a 72%, #ffe1a4);
    border-radius: 0;
    backdrop-filter: none;
    box-shadow: inset 0 1px 0 rgba(255,232,188,.16);
  }
  /* F4 (wiring audit 2026-12-28): foil with DEPTH, not a 2px hairline — brushed-foil
     band faded from the gilded rule + pressed deboss beneath it (mask keeps the crisp
     top edge; ::after adds the shadow line so the rule reads pressed, not printed). */
  .sheet::before {
    content: ''; position: absolute; inset: 0 0 auto; height: 7px; pointer-events: none;
    /* M4 (2026-12-28): foil-stamped edge — brushed foil texture over a gold ramp, not a flat hairline. */
    background: url('../textures/foil-brushed.webp') center / 120px 120px,
      linear-gradient(180deg, #f0cf94 0%, #c08c46 55%, #7f5226 100%);
    background-blend-mode: overlay;
    opacity: .92;
    -webkit-mask-image: linear-gradient(180deg, #000 0%, #000 55%, transparent 100%);
    mask-image: linear-gradient(180deg, #000 0%, #000 55%, transparent 100%);
  }
  /* M4: one real turned corner on the cream sheet (bone decks) — paper underside + crease. */
  .sheet-fold { display: none; }
  :global(.card.bone) .sheet-fold {
    display: block; position: absolute; right: 0; bottom: 0; width: 44px; height: 44px;
    pointer-events: none; z-index: 3; border-radius: 100% 0 0 0;
    /* M5 (2026-12-28): rolled corner reads as paper, not a white sticker — underside only a
       shade lighter than the stock, with a soft crease shade and a thin lit edge. */
    background: linear-gradient(135deg,
      color-mix(in srgb, #fff8ea 45%, var(--paper, #efe6d8)) 0%,
      color-mix(in srgb, #fff8ea 22%, var(--paper, #efe6d8)) 40%,
      color-mix(in srgb, #8d4826 42%, var(--paper, #efe6d8)) 47%,
      var(--paper, #efe6d8) 58%,
      color-mix(in srgb, #5a2c18 24%, var(--paper, #efe6d8)) 100%);
    box-shadow: -3px -3px 8px -3px rgba(60, 30, 15, 0.38), inset 1px 1px 0 rgba(255, 250, 236, 0.6);
  }
  .sheet::after {
    content: ''; position: absolute; inset: 2px 0 auto; height: 4px; pointer-events: none;
    background: linear-gradient(180deg, rgba(0,0,0,.5), rgba(255,232,188,.08));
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
