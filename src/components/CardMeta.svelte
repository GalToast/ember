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
    align-self: center; width: fit-content; margin-bottom: 8px; max-width: 100%;
    padding: 5px 12px;
    border-radius: var(--r-pill);
    font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
  }
  .badge-badge { color: #ffd9a0; background: linear-gradient(135deg, #b3451f, #8f1d3a); box-shadow: 0 8px 24px rgba(179, 69, 31, 0.45); }
  .badge-badge.landing { background: linear-gradient(135deg, #5a4a7a, #8f1d3a); color: #efe6ff; }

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
  .lvl { font-family: var(--font-display); font-variant: small-caps; font-size: clamp(12px, 1.55vmin, 14px);
    font-weight: 700; letter-spacing: 0.04em; color: #f3dfba;
    padding: 3px 8px 4px; border-radius: var(--r-pill);
    border: 1px solid color-mix(in srgb, #d4a45a 34%, transparent);
    background: color-mix(in srgb, var(--tint, var(--ember)) 12%, rgba(0,0,0,.18));
    box-shadow: inset 0 1px 0 rgba(255,232,188,.16);
    text-shadow: 0 1px 0 rgba(0,0,0,.35); white-space: nowrap; }
  .meta {
    display: flex; align-items: center; justify-content: space-between; gap: 4px 8px; color: var(--ink-dim); flex-wrap: wrap;
    border-bottom: 1px solid color-mix(in oklab, var(--tint, var(--ember)) 26%, transparent);
    padding-bottom: 10px;
  }
  .type {
    display: inline-flex; align-items: center; gap: 5px;
    font-family: var(--font-display); font-variant: small-caps;
    font-size: clamp(11px, 1.4vmin, 13px); font-weight: 650;
    /* 360px phones: CHALLENGE + the HEAT cartouche must share one row, also at the
       S23's Android font_scale 1.3 (2.9.40 wrapped at 0.28em tracking; 2.9.41 still
       wrapped at 1.3 with 0.19em/0.08em + 12px gap). Measured 360x691 @1.3. */
    letter-spacing: 0.12em; text-transform: uppercase;
    color: color-mix(in srgb, var(--ink) 86%, var(--tint, var(--ember)));
  }
  /* Was `.card.bomb .type` in Card.svelte — dead across the component boundary
     (svelte-check css_unused_selector); bomb now arrives as a prop instead. */
  .meta.bombtype .type { color: var(--ember-soft); }
  .together {
    font-size: 10px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase;
    color: var(--ember-soft); border: 1px solid color-mix(in oklab, var(--ember-soft) 45%, transparent);
    border-radius: var(--r-pill); padding: 2px 8px;
  }
  .award-line {
    margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.06em;
    color: var(--ink-dim); font-style: italic;
  }
</style>