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
       width — the red slab. Pin the badge to its content, left-aligned. */
    display: inline-flex; align-items: center; gap: 6px;
    align-self: center; width: fit-content; margin-bottom: 6px; max-width: 100%;
    padding: 4px 12px;
    border-radius: var(--r-pill);
    font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
  }
  /* r10 debossed ink-stamp badge: a seal pressed into the stock (same treatment in play
     and stage mode) instead of a glossy red-orange SaaS pill. The fibre map is BLENDED over
     the stamp colour (soft-light), never laid opaque on top of it. */
  .badge-badge {
    color: #ffd9a0;
    background-color: #4a1418;
    background-image:
      linear-gradient(180deg, rgba(255, 232, 188, 0.10), rgba(0, 0, 0, 0.28)),
      url('../textures/paper-fiber.webp');
    background-size: auto, 110px 110px;
    background-blend-mode: normal, soft-light;
    border-radius: 4px 6px 4px 5px;
    /* Rim + groove are inset shadows (no border): reads stamped, adds no layout height
       (the font_scale 1.3 strict pin has no spare px inside the sheet). */
    box-shadow:
      inset 0 0 0 1px rgba(212, 164, 90, 0.30),
      inset 0 1px 0 rgba(255, 232, 188, 0.18),
      inset 0 -1px 0 rgba(0, 0, 0, 0.68),
      0 1px 0 rgba(255, 232, 188, 0.05),
      0 2px 4px rgba(0, 0, 0, 0.45);
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.6);
    transform: rotate(-0.9deg);
  }
  .badge-badge.landing { background-color: #2e1f3e; color: #efe6ff; }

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
  .lvl { font-family: var(--font-display); font-style: italic; font-variant: small-caps; font-size: clamp(12px, 1.55vmin, 14px);
    font-weight: 700; letter-spacing: 0.04em; color: #f3dfba;
    /* r10 debossed cartouche (was a glossy pill): fibre-blended stock, rim + groove as
       inset shadows instead of a 1px vector border; padding keeps the exact old box size. */
    padding: 4px 11px 5px 17px; border-radius: 0; transform: rotate(-1.4deg);
    /* r10 punched paper tag: chamfered corners + punched hole + cast shadow (clip-path +
       drop-shadow), still tilted like a hand-stamped ticket rather than a UI pill. */
    clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
    filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.55));
    background-color: color-mix(in srgb, var(--tint, var(--ember)) 8%, #1d1115);
    background-image:
      radial-gradient(circle at 8px 50%, #0c0708 0 1.7px, rgba(255, 232, 188, 0.20) 2.2px, transparent 2.6px),
      linear-gradient(180deg, rgba(255, 232, 188, 0.06), rgba(0, 0, 0, 0.24)),
      url('../textures/paper-fiber.webp');
    background-size: auto, auto, 110px 110px;
    background-blend-mode: normal, normal, soft-light;
    /* r23 debossed cartouche: the pale 1px rim is gone; dark groove all round + lit lower lip. */
    box-shadow:
      inset 0 0 0 1px rgba(8, 4, 3, 0.62),
      inset 0 1px 1px rgba(0, 0, 0, 0.78),
      inset 0 -1px 0 rgba(255, 232, 188, 0.16),
      0 1px 0 rgba(0, 0, 0, 0.5);
    text-shadow: 0 1px 0 rgba(0,0,0,.55); white-space: nowrap; }
  .meta {
    display: flex; align-items: center; justify-content: space-between; gap: 4px 8px; color: var(--ink-dim); flex-wrap: wrap;
    /* r23 pressed groove: a mid-tone incised rule (not a stark black vector line) with a
       deck-tinted lit lip below it. */
    border-bottom: 1px solid rgba(8, 4, 3, 0.52);
    box-shadow: 0 1px 0 color-mix(in srgb, var(--tint, var(--ember)) 24%, rgba(255, 232, 188, 0.16)), 0 2px 3px -2px rgba(0, 0, 0, 0.5);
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
    font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;
    color: #ffd9a0; border: 1px solid color-mix(in srgb, #d4a45a 34%, transparent);
    border-radius: 3px 5px 3px 4px; padding: 2px 8px;
    background: color-mix(in srgb, var(--ember) 8%, #140b0f);
    box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.6), inset 0 -1px 0 rgba(255, 232, 188, 0.12);
  }
  .award-line {
    margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.06em;
    color: var(--ink-dim); font-style: italic;
  }
</style>