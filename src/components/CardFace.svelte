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
  <div class="hairline" aria-hidden="true"></div>
  <DeckWatermark deck={card.deck} />
  <!-- illustration band: the deck motif promoted from faint texture to a drawn-on focal
       gesture. Sits above the text so it is visible without scrolling (visual-ambition slice 1). -->
  <CardArt deck={card.deck} cardId={card.id ?? ''} level={card.level} deckLabel={card.deck === 'custom' ? 'Custom' : DECK_META[card.deck].name} compact={sizeClass === 'sm' || sizeClass === 'xs'} />
{/if}

<CardMeta
  {typeIcon}
  {typeName}
  {isSoft}
  level={card.level}
  bomb={card.bomb}
  {hideBadge}
  {landing}
  {award}
/>

<CardText text={card.text ?? ''} {sizeClass} speak={!isSoft ? card.speak : undefined} />

<style>
  .hairline {
    height: 1px;
    flex: none;
    background: linear-gradient(90deg, transparent, var(--edge-strong), transparent);
    opacity: 0.6;
  }
  :global(.card.bomb) .hairline { background: linear-gradient(90deg, transparent, var(--ember-soft), var(--p2), transparent); opacity: 0.9; }
  :global(.card.bomb) .hairline { opacity: 1; }
  :global(.card[data-level="9"]) .hairline,
  :global(.card[data-level="10"]) .hairline { opacity: 1; background: linear-gradient(90deg, transparent, var(--p2), var(--ember), transparent); }
  @media (max-height: 480px) {
    .hairline { display: none; }
  }
</style>
