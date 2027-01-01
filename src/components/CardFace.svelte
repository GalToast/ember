<script lang="ts">
  /**
   * CardFace - the static face of a card: hairline, deck watermark, art band, meta row and prompt.
   *
   * Extracted from Card.svelte (card-face step 3, first slice). Card keeps the play-only
   * behaviour around it - swipe physics, the fit loop, safeword strip, timer - and PrivateCard /
   * Browse already compose CardMeta + CardText the same way.
   */
  import type { Snippet } from 'svelte';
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
    timer,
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
    /** Play-only: the countdown row rendered as the top line of the sheet plate. */
    timer?: Snippet;
  } = $props();
</script>

{#if variant === 'play'}
  <!-- Option 3 (locked 2026-12-24): full-bleed art layer behind a floating glass sheet. -->
  <div class="bleed" aria-hidden="true">
    <DeckWatermark deck={card.deck} />
    <CardArt deck={card.deck} cardId={card.id ?? ''} level={card.level} deckLabel={card.deck === 'custom' ? 'Custom' : DECK_META[card.deck].name} compact={sizeClass === 'sm' || sizeClass === 'xs'} />
  </div>
  <div class="sheet glass">
    {#if timer}{@render timer()}{/if}
    <div class="hairline" aria-hidden="true"></div>
    <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} together={card.together} />
    <CardText text={card.text ?? ''} {sizeClass} level={card.level} speak={!isSoft ? card.speak : undefined} />
  </div>
{:else}
  <CardMeta {typeIcon} {typeName} {isSoft} level={card.level} bomb={card.bomb} {hideBadge} {landing} {award} together={card.together} />
  <CardText text={card.text ?? ''} {sizeClass} level={card.level} speak={!isSoft ? card.speak : undefined} />
{/if}

<style>
  /* Option 3: full-bleed art + floating frosted sheet. Sheet reuses .glass; card is already
     positioned and DOM order stacks the sheet above the bleed, so no extra positioning needed. */
  .bleed { position: absolute; inset: 0; overflow: hidden; z-index: 0; }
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
    /* 2026-12-30 card redesign (Fred: design + feel to 10/10): the prompt panel is
       now an inset, rounded, gilded plate floating over the art — a printed card
       within the card — instead of a square black slab welded to the bottom edge.
       Art shows as a margin on three sides, so the object reads as layered stock
       with depth while the prompt keeps a solid, legible ground. The 46% floor
       keeps the prompt hero-sized instead of fit-shrinking it under the plate. */
    position: absolute; inset: auto 10px 10px; padding: 12px 20px 16px; max-height: 74%; min-height: 46%; display: flex; flex-direction: column; overflow: hidden;
    /* Card 10/10 pass: the staged art frame is 3D-transformed (perspective + rotate), which made
       it composite ABOVE the later sheet sibling — it painted over the timer row / meta row at the
       seam. An explicit level keeps the opaque sheet plate on top of the art, as designed. */
    z-index: 2;
    background:
      radial-gradient(120% 58% at 50% 0%,
        color-mix(in srgb, var(--tint, var(--ember)) var(--heat-a, 16%), transparent), transparent 70%),
      radial-gradient(90% 46% at 50% 108%, rgba(255, 154, 92, 0.10), transparent 70%),
      repeating-linear-gradient(112deg, rgba(255,240,210,.014) 0 1px, transparent 1px 5px),
      linear-gradient(180deg, #21141a, #140c10 62%, #10090d);
    border: 1px solid color-mix(in srgb, #d4a45a 42%, transparent);
    border-radius: 20px;
    backdrop-filter: none;
    box-shadow:
      0 20px 40px -18px rgba(0, 0, 0, 0.78),
      0 4px 14px -6px rgba(0, 0, 0, 0.55),
      inset 0 1px 0 rgba(255, 232, 188, 0.24),
      inset 0 -1px 0 rgba(0, 0, 0, 0.45);
  }
  /* Inner printed frame: a second, quieter gilded rule inside the plate edge —
     the double-rule border of a real playing card. Sits inside the padding, so
     it never crosses type. */
  .sheet::before {
    content: '';
    position: absolute; inset: 7px;
    border: 1px solid color-mix(in srgb, #d4a45a 16%, transparent);
    border-radius: 14px;
    pointer-events: none;
  }

  @media (orientation: landscape) and (max-height: 500px) { .bleed { inset: 0 52% 0 0; } .sheet { inset: 10px 10px 10px auto; width: calc(52% - 10px); max-height: calc(100% - 20px); min-height: 0; } }
  .sheet :global(.badge-badge), .sheet :global(header.meta) { flex: none; }
  /* Card 10/10 pass: the 34px deck-seal medallion that sat on the sheet's top seam read as a
     stray "o" dot on every card and was deleted. The timer now lives INSIDE the sheet as its
     top row (Card.svelte's scoped .timer rules draw the row + its progress rule). */
  .sheet :global(.timer) { flex: none; margin: 0 0 8px; }
  .sheet:has(:global(.timer)) .hairline { display: none; }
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
  /* Desktop / TV-width: the card becomes a wide two-panel object — art plate on the left,
     prompt sheet on the right — instead of a phone card scaled up (huge 43px prompt, empty
     side margins in the art band). Type caps are tamed in CardText's wide-screen block. */
  @media (min-width: 1024px) and (min-height: 700px) {
    .bleed { inset: 0 52% 0 0; display: flex; align-items: center; }
    .sheet { inset: 12px 12px 12px auto; width: calc(52% - 12px); max-height: calc(100% - 24px); min-height: 0; }
  }
</style>
