<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { heatDots } from '../lib/heat';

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
  }

  let { typeIcon, typeName, isSoft = false, level, bomb = false, hideBadge = false, landing = false, award = false }: Props = $props();
</script>

{#if bomb && !isSoft && !hideBadge}
  <div class="badge-badge pop"><Icon name="bomb" size={15} /> SPICE BOMB</div>
{:else if landing}
  <div class="badge-badge landing pop"><Icon name="heart" size={14} /> THE LANDING</div>
{/if}

<header class="meta" class:bombtype={bomb}>
  <span class="type"><Icon name={typeIcon} size={16} /> {isSoft ? 'Softer take' : typeName}</span>{' '}
  <span class="lvl" data-testid="heat-level">Heat {level} of 10</span>
  <span class="dots" aria-hidden="true" title="heat level {level} of 10">
    {#each heatDots(level) as state, i (i)}
      <i class:on={state === 'on'} class:half={state === 'half'}></i>
    {/each}
  </span>
</header>

{#if award}
  <p class="award-line">The deck answers your game — one card, on the house.</p>
{/if}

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
     The LABEL is deliberately NOT tinted: `.card.bomb .type` owns that colour (it means "spicier than
     its deck"), and a rule here loses to it on specificity — measured, it never applied. Label = what
     kind of card; rim + hairline = which deck. */
  /* One clear hierarchy: the wax pips own heat; the label is a quiet engraved caption,
     not a second headline competing with the card type. */
  .lvl { font-family: var(--font-display); font-variant: small-caps; font-size: clamp(12px, 1.7vmin, 14px);
    font-weight: 600; letter-spacing: 0.16em; color: var(--ink-dim);
    text-shadow: 0 1px 0 rgba(255,248,232,.12); }
  .meta {
    display: flex; align-items: center; gap: 12px; color: var(--ink-dim); flex-wrap: nowrap;
    white-space: nowrap;
    border-bottom: 1px solid color-mix(in oklab, var(--tint, var(--ember)) 22%, transparent);
    padding-bottom: 8px;
  }
  .type {
    display: inline-flex; align-items: center; gap: 7px;
    font-family: var(--font-display); font-variant: small-caps;
    font-size: clamp(10px, 1.3vmin, 12px); font-weight: 600;
    letter-spacing: 0.2em; text-transform: uppercase; color: var(--ink-dim);
  }
  /* Was `.card.bomb .type` in Card.svelte — dead across the component boundary
     (svelte-check css_unused_selector); bomb now arrives as a prop instead. */
  .meta.bombtype .type { color: var(--ember-soft); }
  /* Cream/bone cardstock: --ink-dim is a dim tan and reads as invisible at @1.3 on S23.
     Espresso ink matches the letterpress eyebrow and heat label. */
  :global(.card.bone) .type { color: #6e4c36; }
  .award-line {
    margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.06em;
    color: var(--ink-dim); font-style: italic;
  }
  /* P1-2/3: staged-art cards already carry the exact 10-pip heat meter (data-testid=card-art-pips). Hide this 5-dot half-step duplicate so the face shows ONE meter matching Heat N of 10. */
  :global(.card:has([data-art="staged"])) .dots { display: none; }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 7px; height: 10px; border-radius: 50%; background: rgba(36,16,8,.28); box-shadow: inset 0 0 0 1px rgba(255,220,180,.22); }
  .dots i.on { background: radial-gradient(circle at 35% 30%,#ffe8bc,#b33618 55%,#3a1208); box-shadow: 0 0 6px var(--ember); }
  /* 10-level scale on 5 dots: a half-lit dot marks the odd level inside a 2-level step, so 4 vs 5
     (and 9 vs 10) stay distinguishable without shrinking dots below legibility in a dark room. */
  .dots i.half {
    background: linear-gradient(90deg, currentColor 50%, rgba(255, 255, 255, 0.18) 50%);
    box-shadow: 0 0 4px currentColor;
  }
</style>