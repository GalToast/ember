<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';

  interface Props {
    /** Card type for the label icon + word (truth/dare/challenge/ice/topic). */
    typeIcon: IconName;
    /** Uppercase type label, e.g. 'DARE'. */
    typeName: string;
    /** Whether the card is the softened variant (label reads 'Softer take'). */
    isSoft?: boolean;
    /** Card level 1–10, drives the dot meter and the heat text. */
    level: number;
    /** SPICE BOMB badge: true when the card is a bomb and not soft. */
    bomb?: boolean;
    /** Suppress the SPICE BOMB badge (inferno mode: every card is a bomb). */
    hideBadge?: boolean;
    /** True on the landing card (THE LANDING badge instead of the bomb). */
    landing?: boolean;
    /** D2: this card was dealt as a minigame award — quiet framing line under the meta row. */
    award?: boolean;
    /** Both partners actively play at once (fix300 #67: was dead metadata). */
    together?: boolean;
  }

  let { typeIcon, typeName, isSoft = false, level, bomb = false, hideBadge = false, landing = false, award = false, together = false }: Props = $props();
</script>

{#if bomb && !isSoft && !hideBadge}
  <div class="badge-badge pop"><Icon name="bomb" size={15} /> SPICE BOMB</div>
{:else if landing}
  <div class="badge-badge landing pop"><Icon name="heart" size={14} /> THE LANDING</div>
{/if}

<header class="meta" class:bombtype={bomb}>
  <span class="type"><Icon name={typeIcon} size={16} /> {isSoft ? 'Softer take' : typeName}</span>{' '}
  <span class="lvl" data-testid="heat-level">Heat {level} of 10</span>
  {#if together}<span class="together" data-testid="together-chip">Together</span>{/if}
</header>

{#if award}
  <p class="award-line">The deck answers your game — one card, on the house.</p>
{/if}

<style>
  .badge-badge {
    /* Sheet is a flex column, which blockifies inline-flex children to full
       width — pin the stamp to its content, left-aligned. */
    display: inline-flex; align-items: center; gap: 6px;
    align-self: center; width: fit-content; margin-bottom: 6px; max-width: 100%;
    padding: 3px 11px 3px 9px;
    /* r34 (calibrated jury x2: "Spice Bomb pill badge"): the filled slab becomes a
       hand-inked rubber STAMP — hollow double rule pressed into the stock, serif
       small-caps caption, uneven corners, slight tilt. No fill, no pill radius.
       Rim is inset so the font_scale 1.3 strict pin adds no layout height. */
    /* r34c (jury: "flat digital glow, not a pressed metal/foil-stamped plate"): a
       RIVETED BRASS PLAQUE — matte darkened brass with fibre grain, gold-foil serif
       small-caps, struck rim, one rivet punched at each end, slight tilt. */
    padding: 3px 11px 3px 16px;
    border-radius: 2px 3px 2px 4px;
    font-family: var(--font-display);
    font-variant: small-caps;
    font-size: 12px; font-weight: 700; letter-spacing: 0.12em;
    color: color-mix(in srgb, var(--gold) 74%, var(--ink));
    background:
      radial-gradient(circle at 6px 50%, var(--bg) 0 1.5px, color-mix(in srgb, var(--gold) 34%, transparent) 1.8px, transparent 2.6px),
      radial-gradient(circle at calc(100% - 6px) 50%, var(--bg) 0 1.5px, color-mix(in srgb, var(--gold) 34%, transparent) 1.8px, transparent 2.6px),
      url('../textures/paper-fiber.webp') 0 0 / 100px 100px,
      color-mix(in srgb, var(--gold) 16%, color-mix(in srgb, var(--bg) 52%, var(--cta-bg)));
    background-size: auto, auto, 100px 100px, auto;
    background-blend-mode: normal, normal, soft-light, normal;
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--ink) 24%, transparent),
      inset 0 -1px 0 color-mix(in srgb, var(--bg) 75%, transparent),
      inset 0 0 0 1px color-mix(in srgb, var(--bg) 55%, transparent),
      0 1px 0 color-mix(in srgb, var(--gold) 20%, transparent),
      0 2px 3px color-mix(in srgb, var(--bg) 60%, transparent);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--bg) 85%, transparent);
    transform: rotate(-1.1deg);
  }
  .badge-badge.landing { color: color-mix(in srgb, var(--pink) 30%, var(--ink)); }

  /* R-DECK (owner brief: erotic, authored by deck): the deck is felt before it is read.
     The tint runs the label, the hairline under the meta row, and the card's own rim — structural,
     not a colour dot. Deck is public data, so this can never betray a seeded card (Tier-1).
     The LABEL is deliberately NOT tinted: `.card.bomb .type` owns that colour (it means "spicier than
     its deck"), and a rule here loses to it on specificity — measured, it never applied. Label = what
     kind of card; rim + hairline = which deck. */
  /* One clear hierarchy: the wax pips own heat; the label is a quiet engraved caption,
     not a second headline competing with the card type. */
  /* Heat as an engraved cartouche opposite the type: the two facts of the card
     balance the row instead of huddling at the left edge. */
  /* r13 HEAT AS TYPE, NOT A BOX (jury x4 rounds: "pill containers / dashboard chrome"):
     the cartouche is gone — 'Heat 8 of 10' sits directly on the stock as letterpress text,
     kept company by the punched hole as a tiny struck diamond. Nothing box-shaped remains. */
  .lvl { font-family: var(--font-display); font-variant: small-caps; font-size: clamp(13px, 1.65vmin, 15px);
    font-weight: 750; letter-spacing: 0.05em; color: #f3dfba;
    padding: 4px 2px; border-radius: 0; transform: rotate(-1.2deg);
    background: none;
    background-image:
      radial-gradient(circle at 4px 50%, #0c0708 0 1.4px, rgba(255, 232, 188, 0.22) 1.9px, transparent 2.3px);
    padding-left: 12px;
    filter: none;
    /* r13c: jurors want an INDENTED plate, not thin text — a 2-stop text-shadow stack:
      deep dark wall below-right (the press wall) + warm lit lip above-left (catching light). */
    text-shadow:
      0 2px 1px rgba(0, 0, 0, 0.75),
      0 -1px 0 rgba(255, 236, 200, 0.30),
      0 1px 0 rgba(0, 0, 0, 0.5);
    white-space: nowrap; }
  .meta {
    display: flex; align-items: center; justify-content: space-between; gap: 4px 8px; color: var(--ink-dim); flex-wrap: wrap;
    /* r13: the divider was tint-colored (jury: "standard-UI divider"). A real sheet divider
       is a PRESSING: dark groove + lit lower lip, in the paper's own tones, not ink. */
    border-bottom: 1px solid rgba(0, 0, 0, 0.55);
    box-shadow: 0 1px 0 rgba(255, 232, 188, 0.09), inset 0 -1px 0 rgba(0, 0, 0, 0.35);
    padding-bottom: 8px;
  }
  .type {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: var(--font-display); font-style: italic; font-variant: small-caps;
    font-size: clamp(11px, 1.4vmin, 13px); font-weight: 650;
    /* 360px phones: CHALLENGE + the HEAT cartouche must share one row, also at the
       S23's Android font_scale 1.3 (2.9.40 wrapped at 0.28em tracking; 2.9.41 still
       wrapped at 1.3 with 0.19em/0.08em + 12px gap). Measured 360x691 @1.3. */
    letter-spacing: 0.08em; text-transform: uppercase;
    color: color-mix(in srgb, var(--ink) 86%, var(--tint, var(--ember)));
    /* r10 letterpress ink: lit lip + dark groove so the caption reads stamped into stock. */
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.6), 0 -1px 0 rgba(255, 232, 188, 0.10);
  }
  /* r23 embossed type glyph: the icon is pressed into the stock with the letterpress caption. */
  .type :global(svg) { opacity: 0.92; filter: drop-shadow(0 1px 0 rgba(0, 0, 0, 0.62)) drop-shadow(0 -1px 0 rgba(255, 232, 188, 0.14)); }
  /* Was `.card.bomb .type` in Card.svelte — dead across the component boundary
     (svelte-check css_unused_selector); bomb now arrives as a prop instead. */
  .meta.bombtype .type { color: var(--ember-soft); }
  .together {
    /* r13: box removed entirely (jury: "sharp digital pill containers") — TOGETHER is now
       pure letterpress type with a struck diamond, like a printer's ornament. */
    font-size: 10px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase;
    color: #ffd9a0; border: 0; border-radius: 0; padding: 2px 2px;
    background: none;
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.65), 0 -1px 0 rgba(255, 232, 188, 0.10);
  }
  .award-line {
    margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.06em;
    color: var(--ink-dim); font-style: italic;
  }
</style>