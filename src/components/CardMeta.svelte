<script lang="ts">
  /**
   * CardMeta — the dealt card's badge + meta header (extracted from
   * Card.svelte, App-extraction slice 4). Pure presentation: bomb/landing
   * badge, type label, heat level + dots. Card keeps every derived value
   * and passes primitives in; the per-type and bomb colour rules that
   * used to key off the card root now key off this component's own
   * data-type / bombCard class with identical effect.
   */
  import Icon, { type IconName } from './Icon.svelte';
  import { heatDots } from '../lib/heat';
  import type { CardType, HeatLevel } from '../lib/schema';

  let {
    bomb = false,
    isSoft = false,
    hideBadge = false,
    landing = false,
    typeIcon,
    typeName,
    cardType,
    level,
  }: {
    /** raw shown.bomb (drives the .bombCard colour rules, badge gated separately) */
    bomb: boolean;
    isSoft?: boolean;
    hideBadge?: boolean;
    landing?: boolean;
    typeIcon: IconName;
    typeName: string;
    cardType: CardType;
    level: HeatLevel;
  } = $props();

  const showBombBadge = $derived(bomb && !isSoft && !hideBadge);
</script>

{#if showBombBadge}
  <div class="badge-badge pop"><Icon name="bomb" size={15} /> SPICE BOMB</div>
{:else if landing}
  <div class="badge-badge landing pop"><Icon name="heart" size={14} /> THE LANDING</div>
{/if}

<header class="meta" class:bombCard={bomb} data-type={cardType}>
  <span class="type"><Icon name={typeIcon} size={16} /> {isSoft ? 'Softer take' : typeName}</span>
  <span class="lvl" data-testid="heat-level">Heat {level} of 10</span>
  <span class="dots" aria-hidden="true" title="heat level {level} of 10">
    {#each heatDots(level) as state, i (i)}
      <i class:on={state === 'on'} class:half={state === 'half'}></i>
    {/each}
  </span>
</header>

<style>
  .badge-badge {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 6px 13px;
    border-radius: var(--r-pill);
    font-size: 11px; font-weight: 700; letter-spacing: 0.14em;
  }
  .badge-badge { color: #ffd9a0; background: linear-gradient(135deg, #b3451f, #8f1d3a); box-shadow: 0 8px 24px rgba(179, 69, 31, 0.45); }
  .badge-badge.landing { background: linear-gradient(135deg, #5a4a7a, #8f1d3a); color: #efe6ff; }

  /* R-DECK (owner brief: erotic, authored by deck): the deck is felt before it is read.
     The tint runs the label, the hairline under the meta row, and the card's own rim — structural,
     not a colour dot. Deck is public data, so this can never betray a seeded card (Tier-1).
     The LABEL is deliberately NOT tinted: `.bombCard .type` owns that colour (it means "spicier than
     its deck"), and a rule here loses to it on specificity — measured, it never applied. Label = what
     kind of card; rim + hairline = which deck. */
  .lvl { font-size: clamp(12px, 1.8vmin, 15px); font-weight: 700; letter-spacing: 0.04em; color: var(--ink); }
  .meta {
    display: flex; align-items: center; gap: 12px; color: var(--ink-dim); flex-wrap: nowrap;
    white-space: nowrap;
    border-bottom: 1px solid color-mix(in oklab, var(--tint, var(--ember)) 22%, transparent);
    padding-bottom: 8px;
    animation: meta-deal 260ms var(--spring) both;
    animation-delay: 40ms;
  }
  @keyframes meta-deal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  .type {
    display: inline-flex; align-items: center; gap: 7px;
    font-size: clamp(11px, 1.5vmin, 13px); font-weight: 700;
    letter-spacing: 0.18em; text-transform: uppercase;
  }
  .bombCard .type { color: var(--ember-soft); }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255, 255, 255, 0.18); }
  .dots i.on { background: currentColor; box-shadow: 0 0 6px currentColor; }
  /* 10-level scale on 5 dots: a half-lit dot marks the odd level inside a 2-level step, so 4 vs 5
     (and 9 vs 10) stay distinguishable without shrinking dots below legibility in a dark room. */
  .dots i.half {
    background: linear-gradient(90deg, currentColor 50%, rgba(255, 255, 255, 0.18) 50%);
    box-shadow: 0 0 4px currentColor;
  }
  .bombCard .dots { color: var(--ember-soft); }

  /* ---- card-type accents (label colour; the card root keeps its border rules) ---- */
  .meta[data-type="truth"] .type { color: rgba(74, 158, 255, 0.7); }
  .meta[data-type="dare"] .type { color: var(--ember-soft); }
  .meta[data-type="challenge"] .type { color: var(--ink); }
  .meta[data-type="ice"] .type { color: var(--gold); }
  .meta[data-type="topic"] .type { color: rgba(180, 150, 220, 0.7); }

  /* Landscape (moved from Card's media block): decoration goes entirely, and the
     meta row spans both columns of the two-column card grid. */
  @media (max-height: 480px) {
    .badge-badge { display: none; }
    .meta { grid-column: 1 / -1; grid-row: 1; }
  }
</style>
