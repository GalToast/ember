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
  <span class="dots" aria-hidden="true" title="heat level {level} of 10" style="--heat:{Math.max(0, Math.min(10, level)) / 10}">
    {#each Array(10) as _pip, i (i)}<i class:on={i < level}></i>{/each}
  </span>
  <span class="heat-bar" aria-hidden="true" style="--heat:{Math.max(0, Math.min(10, level)) / 10}"><i style="width:{Math.max(0, Math.min(10, level)) * 10}%"></i></span>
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
  .lvl { font-size: clamp(12px, 1.8vmin, 15px); font-weight: 700; letter-spacing: 0.04em; color: var(--ink); }
  .meta {
    display: flex; align-items: center; gap: 12px; color: var(--ink-dim); flex-wrap: nowrap;
    white-space: nowrap;
    border-bottom: 1px solid color-mix(in oklab, var(--tint, var(--ember)) 22%, transparent);
    padding-bottom: 8px;
  }
  .type {
    display: inline-flex; align-items: center; gap: 7px;
    font-size: clamp(11px, 1.5vmin, 13px); font-weight: 700;
    letter-spacing: 0.18em; text-transform: uppercase;
  }
  /* Was `.card.bomb .type` in Card.svelte — dead across the component boundary
     (svelte-check css_unused_selector); bomb now arrives as a prop instead. */
  .meta.bombtype .type { color: var(--ember-soft); }
  .award-line {
    margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.06em;
    color: var(--ink-dim); font-style: italic;
  }
  /* One honest 10-pip meter matching 'Heat N of 10' — no two-meter contradiction where a
     5-dot half-step encoding read as '4 pips vs Heat 6 of 10' to vision grading. Pure (level). */
  .dots {
    display: inline-flex; align-items: center; gap: 3px;
    padding: 4px 7px; border-radius: 999px;
    background: color-mix(in srgb, #ff8c46 calc(8% + var(--heat) * 20%), rgba(0, 0, 0, 0.28));
    border: 1px solid color-mix(in srgb, #ff8c46 calc(32% + var(--heat) * 46%), transparent);
    box-shadow: 0 0 calc(3px + var(--heat) * 12px) color-mix(in srgb, #ff8c46 calc(22% + var(--heat) * 42%), transparent);
  }
  .dots i {
    width: 7px; height: 12px; border-radius: 2px;
    background: rgba(255, 255, 255, 0.18);
    box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
  }
  /* Warm ember-only segments: heat reads as heat on EVERY deck, never cool blue. */
  .dots i.on {
    background: linear-gradient(180deg, #fff0cf, #ffb35c 40%, #ff5a3c);
    box-shadow: 0 0 calc(9px + var(--heat) * 15px) #ff8c46,
      0 0 4px #ffd9a0;
    transform: scaleY(calc(1.08 + var(--heat) * 0.3));
  }
  .lvl {
    text-shadow: 0 0 calc(4px + var(--heat) * 16px)
      color-mix(in srgb, #ff8c46 calc(35% + var(--heat) * 50%), transparent);
  }
  .heat-bar {
    flex: 0 0 100%; height: 3px; margin-top: 5px; border-radius: 999px;
    background: rgba(255, 255, 255, 0.08); overflow: visible;
  }
  .heat-bar i {
    display: block; height: 100%; border-radius: inherit;
    background: linear-gradient(90deg, #ffd9a0, #ff8c46 55%, #ff5a3c);
    box-shadow: 0 0 calc(8px + var(--heat) * 18px) #ff8c46,
      0 0 3px #ffe0a8;
  }
  @media (max-width: 360px) {
    .dots i { width: 5px; height: 9px; }
    .dots { gap: 2px; padding: 3px 5px; }
  }
</style>