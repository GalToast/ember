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
    <div style="--tint-dye: color-mix(in srgb, var(--deck-{card.deck}, var(--ember)) 55%, #150a0e)"><DeckWatermark deck={card.deck} mark /></div>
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
  /* z-index 1 (2.9.43, r6 P1#1): the card's paper-rag tooth (.card::before) sits at z-index 1
     and used to multiply a 32% grain OVER the staged art (bleed was z0) — the play-card art
     read half-bright next to the same keeper frame elsewhere. The bleed is later in DOM order,
     so at the same level it paints above the tooth; .sheet stays z2 and .card::after (rim,
     DOM-last) still paints above. Art-less plates carry their own tooth
     (CardArt .plate-live::after), so those cards look unchanged. */
  .bleed { position: absolute; inset: 0; overflow: hidden; z-index: 1; }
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
    /* max-height 72% (2.9.43, r6 P1#1): at the old 74% cap a long prompt on a short phone
       (S23 @ font_scale 1.3) left only ~26px of the keeper frame visible above the sheet in
       the 1.3 emulation. 72% + trimmed chrome (padding 12/16 -> 10/12; the art eyebrow/gap
       lost 8px) keeps the 360x640 @1.3 strict pin green (slowburn-091 fits at the 0.54 floor)
       and still hands the art band ~60-90px more visible frame than before. */
    position: absolute; inset: auto 10px 10px; padding: 8px 20px 10px; max-height: 72%; min-height: 46%; display: flex; flex-direction: column; overflow: hidden;
    /* Card 10/10 pass: the staged art frame is 3D-transformed (perspective + rotate), which made
       it composite ABOVE the later sheet sibling — it painted over the timer row / meta row at the
       seam. An explicit level keeps the opaque sheet plate on top of the art, as designed. */
    z-index: 2;
    background:
      radial-gradient(120% 58% at 50% 0%,
        color-mix(in srgb, var(--tint-dye, var(--tint, var(--ember))) var(--heat-a, 16%), transparent), transparent 70%),
      radial-gradient(90% 46% at 50% 108%, rgba(255, 154, 92, 0.08), transparent 70%),
      url('../textures/paper-fiber.webp'),
      url('../textures/paper-tooth.webp'),
      linear-gradient(180deg, #24161c, #170e12 62%, #120b0e);
    background-size: auto, auto, 110px 110px, 230px 230px, auto;
    background-blend-mode: normal, normal, soft-light, soft-light, normal;
    border: 0;
    /* r10 die-cut plate: organic corner variance + a pressed rim (lit top lip, dark bottom
       sink, gold hairline, contact shadow) instead of a uniform 1px vector border. */
    border-radius: 17px 20px 16px 19px / 19px 16px 20px 17px;
    backdrop-filter: none;
    box-shadow:
      0 22px 44px -20px rgba(0, 0, 0, 0.80),
      0 4px 14px -6px rgba(0, 0, 0, 0.55),
      0 1px 0 rgba(10, 5, 6, 0.7),
      inset 0 2px 3px rgba(0, 0, 0, 0.45),
      inset 0 1px 0 rgba(255, 232, 188, 0.20),
      inset 0 -1px 0 rgba(0, 0, 0, 0.5);
  }
  /* w2s ONE-SHEET (Venus local jury + Gemini r2-r4: "floating rounded panels betray the
     mobile UI underneath — print it on one sheet and it's a 9"): on art-less cards the
     prompt plate loses its floating chrome — square-ish die-cut corners, no long drop
     shadows — so plate and text read as ONE printed sheet. Art cards keep the layered
     plate (depth is the point there). */
  .card:has(.plate-live) .sheet {
    border-radius: 3px;
    box-shadow:
      0 1px 0 rgba(10, 5, 6, 0.7),
      inset 0 2px 3px rgba(0, 0, 0, 0.45),
      inset 0 1px 0 rgba(255, 232, 188, 0.20),
      inset 0 -1px 0 rgba(0, 0, 0, 0.5);
  }
  /* Cotton-rag tooth on the sheet plate (moved out of the stage-only override so every play
     card reads as printed stock, not a smooth digital panel). */
  .sheet::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    background:
      url('../textures/paper-fiber.webp') 0 0 / 120px 120px,
      url('../textures/paper-tooth.webp') 0 0 / 230px 230px;
    opacity: .8;
    mix-blend-mode: soft-light;
  }
  /* Taller phones (S23 is 360x780 CSS, 390x844, 412x915): 2.9.46 layout pass (Fred: "still not
     10/10, layout needs work" on the S23 @ font_scale 1.3). At the 66% cap the 1.3 prompt took
     the whole sheet (66%) and the keeper-frame band collapsed to ~120px, cutting the art at the
     faces. 57% caps the text slab: the fit loop settles ~0.88 (prompt still ~15% larger than
     the 1.0 design) and the art window holds ~164px (vs 119px at 66%). At 1.0 the sheet is
     content-sized (<=52% for a 7-line prompt), so the default layout is unchanged. Short
     phones (<=700px, e.g. 360x640 / 320x568) keep the 72% cap above so the prompt never falls
     below the 0.54 fit floor (fontscale13 360x640 strict pin). Placed before the
     landscape/desktop sheet rules so those keep their own overrides. */
  @media (min-height: 700px) { .sheet { max-height: 57%; } } /* r10: 57% + 8/10 padding keeps the 390x844 @1.3 strict pin green (was gap 11px at frozen 20.8px type) */
  /* r10 round 2: the inner foil rule (.sheet::before) is DELETED. Jurors across two rounds
     called it a digital vector stroke; the sheet edge now reads only through material cues
     (pressed rim shadow, gold hairline, fibre grain, die-cut radius) — fewer lines, more
     stock. */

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
