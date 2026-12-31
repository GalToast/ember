<script lang="ts">
  import type { Card, DeckId } from '../lib/schema';
  import { heatDots } from '../lib/heat';
  import { decksStore, ALL_DECKS, DECK_META, loadAllDecks } from '../lib/game.svelte';
  import { onMount } from 'svelte';
  onMount(() => {
    void loadAllDecks();
    // Reuse consent the couple already gave for a night - never create consent here.
    try { const n = JSON.parse(localStorage.getItem('ember.night') || 'null'); if (n?.adultConsent) adultOk = true; } catch { /* no night */ }
  });
  import Icon from './Icon.svelte';

  let {
    retired = [],
    onRetire,
    onUnretire,
    onClose,
    heatCeiling = 6,
  }: {
    retired?: string[];
    onRetire?: (id: string) => void;
    onUnretire?: (id: string) => void;
    onClose?: () => void;
    heatCeiling?: number;
  } = $props();

  let deck = $state<DeckId>('spark');
  // Trust defect (a), 2026-12-23: Browse rendered every adult deck with no consent.
  // Adult content is gated behind an explicit 18+ confirmation (the same promise
  // Setup makes); consent already given for a night is reused, never re-invented.
  let adultOk = $state(false);
  let adultConfirm = $state(false);
  const isAdultDeck = $derived(deck !== 'custom' && Boolean(DECK_META[deck as Exclude<DeckId, 'custom'>]?.adult));
  let index = $state(0);
  let soft = $state(false);
  let undoRetireId = $state<string | null>(null);
  let announcement = $state('');
  let cardEl = $state<HTMLElement>();
  let undoTimer: ReturnType<typeof setTimeout> | null = null;

  // one-time on mount: if cards have been retired, open on the most recent one
  // (review-your-retires: restore or confirm, without hunting for it)
  let initialized = false;
  $effect(() => {
    if (initialized) return;
    const rid = retired[retired.length - 1];
    if (!rid) { initialized = true; return; }
    const d = rid.split('-')[0] as DeckId;
    // Reactive registry (#24): reading $decksStore re-runs this effect when the
    // deck chunk lands; until then the findIndex misses and we simply wait.
    const full = $decksStore[d]?.cards ?? [];
    const i = full.findIndex((c) => c.id === rid);
    if (i < 0) return;
    initialized = true;
    deck = d;
    // Reviewing a retire must show the card even when it is above the ceiling.
    if (full[i].level > heatCeiling) { showBeyond = true; index = i; }
    else index = full.filter((c) => c.level <= heatCeiling).findIndex((c) => c.id === rid);
  });

  // Fred ruling 2026-12-23 (via 1854): Browse respects the night's heat ceiling.
  // Beyond-ceiling cards are filtered by default, the hidden count is labelled,
  // and ONE deliberate tap reveals them.
  let showBeyond = $state(false);
  const allCards = $derived.by(() => $decksStore[deck]?.cards ?? []);
  const hiddenByCeiling = $derived(allCards.filter((c) => c.level > heatCeiling).length);
  const cards = $derived(showBeyond ? allCards : allCards.filter((c) => c.level <= heatCeiling));
  const counts = $derived.by(() => {
    const loaded = $decksStore;
    const o: Record<string, number | string> = {};
    for (const id of ALL_DECKS) o[id] = loaded[id]?.cards.length ?? '…';
    return o;
  });
  const card = $derived(cards[index] as Card | undefined);
  const isRetired = $derived(card ? retired.includes(card.id) : false);
  const isSoft = $derived(soft === true && !!card?.soften);
  const shown = $derived(isSoft && card ? { ...card, text: card.soften!, speak: undefined, timebox: undefined } : card);

  function pickDeck(id: DeckId) {
    deck = id;
    index = 0;
    soft = false;
  }
  function announceNav(wrapped = '') {
    const c = cards[index];
    announcement = (wrapped ? wrapped + '. ' : '') + (c ? `Card ${index + 1} of ${cards.length}: ${c.text.slice(0, 80)}` : '');
    cardEl?.focus();
  }
  // #16 (2026-12-18): Next past the last card used to wrap silently - say so in the live region.
  function next() { if (!cards.length) return; const wrap = index >= cards.length - 1; index = wrap ? 0 : index + 1; soft = false; announceNav(wrap ? 'Back to the first card' : ''); }
  function prev() { if (!cards.length) return; const wrap = index <= 0; index = wrap ? cards.length - 1 : index - 1; soft = false; announceNav(wrap ? 'Back to the last card' : ''); }
  function clearUndo() { undoRetireId = null; if (undoTimer) clearTimeout(undoTimer); undoTimer = null; }
  function undoRetire() { if (undoRetireId) onUnretire?.(undoRetireId); clearUndo(); }
  function toggleRetire() {
    if (!card) return;
    if (isRetired) { onUnretire?.(card.id); clearUndo(); }
    else {
      onRetire?.(card.id);
      undoRetireId = card.id;
      if (undoTimer) clearTimeout(undoTimer);
      undoTimer = setTimeout(() => (undoRetireId = null), 6000);
    }
  }

  const typeIcon = $derived(shown?.type as 'truth' | 'dare' | 'challenge' | 'ice' | 'topic');
  const sizeClass = $derived.by(() => {
    if (!shown) return 'md';
    const len = shown.text.length + (shown.speak ? shown.speak.length * 1.6 : 0);
    if (len <= 80) return 'xl';
    if (len <= 145) return 'lg';
    if (len <= 210) return 'md';
    return 'sm';
  });
</script>

<div class="wrap enter" data-testid="browse">
  <header class="head">
    <button class="icon-btn" onclick={onClose} title="back to setup" data-testid="browse-close" aria-label="Back to setup"><Icon name="back" /> Back</button>
    <div class="brand"><Icon name="heart" size={18} /> Browse</div>
    <!-- UX-7 (audit 2026-11-10): '1 / 100' 12px dim text was the only orientation cue;
         a deck-colored progress bar gives position at a glance in a dark room. -->
    <div class="prog" aria-hidden="true">
      <div class="prog-fill" data-deck={deck} style="width: {cards.length ? ((index + 1) / cards.length) * 100 : 0}%"></div>
    </div>
    <span class="dim pos">{cards.length ? index + 1 : 0} / {cards.length}</span>
  </header>
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="browse-announce">{announcement}</p>

  <nav class="deckrow" data-testid="browse-decks">
    {#each ALL_DECKS as id (id)}
      <button class="dchip" class:on={deck === id} class:adult={DECK_META[id as Exclude<DeckId, 'custom'>].adult} onclick={() => pickDeck(id)}>
        {DECK_META[id as Exclude<DeckId, 'custom'>].name}<span class="count dim">{counts[id]}</span>
      </button>
    {/each}
  </nav>

  {#if isAdultDeck && !adultOk}
    <section class="adultgate glass" data-testid="browse-adult-gate" aria-label="18+ deck">
      <h2 class="display">18+ deck.</h2>
      <p class="dim">{DECK_META[deck as Exclude<DeckId, 'custom'>].name} is explicit by design. Both of you should be 18 or older, and choosing together.</p>
      <label class="chk">
        <input type="checkbox" bind:checked={adultConfirm} data-testid="browse-adult-check" />
        <span>I am 18 or older</span>
      </label>
      <button class="btn primary" disabled={!adultConfirm} onclick={() => (adultOk = true)} data-testid="browse-adult-enter">Show {DECK_META[deck as Exclude<DeckId, 'custom'>].name}</button>
      <button class="btn" onclick={() => pickDeck('spark')}>Back to Spark</button>
    </section>
  {:else if shown}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="bcard {deck === 'inferno' || deck === 'extreme' || shown.bomb ? 'hot' : ''} {isSoft ? 'soft' : ''} {isRetired ? 'retired' : ''}"
      data-testid="browse-card"
      tabindex="-1"
      bind:this={cardEl}
    >
      {#if shown.bomb && !isSoft}
        <div class="badge"><Icon name="bomb" size={14} /> SPICE BOMB</div>
      {/if}
      <header class="meta">
        <span class="type"><Icon name={typeIcon} size={15} /> {shown.type.toUpperCase()}</span>
        <span class="lvl" data-testid="heat-level">Heat {shown.level} of 10</span>
        {#if shown.level > heatCeiling}<span class="overceiling" data-testid="browse-over-ceiling">above your ceiling</span>{/if}
        <span class="dots" aria-hidden="true">{#each heatDots(shown.level) as state, i (i)}<i class:on={state === 'on'} class:half={state === 'half'}></i>{/each}</span>
      </header>
      <p class="text {sizeClass}">{shown.text}</p>
      {#if shown.speak && !isSoft}
        <aside class="speak">
          <div class="speak-label"><Icon name="truth" size={12} /> say this while it happens</div>
          <p>{shown.speak}</p>
        </aside>
      {/if}
      {#if isRetired}
        <div class="retirednote">retired — this card will never draw during nights</div>
      {/if}
    </div>
  {/if}

  {#if !(isAdultDeck && !adultOk)}
  {#if hiddenByCeiling}
    <div class="ceilingbar" data-testid="browse-ceiling-bar">
      {#if showBeyond}
        <span>Showing {hiddenByCeiling} card{hiddenByCeiling === 1 ? '' : 's'} above your ceiling {heatCeiling}.</span>
        <button class="btn" data-testid="browse-ceiling-hide" onclick={() => { showBeyond = false; index = 0; }}>Hide them</button>
      {:else}
        <span>{cards.length === 0 ? `All ${hiddenByCeiling} card${hiddenByCeiling === 1 ? '' : 's'} here are` : `${hiddenByCeiling} card${hiddenByCeiling === 1 ? '' : 's'}`} above your ceiling {heatCeiling} - hidden.</span>
        <button class="btn" data-testid="browse-ceiling-show" onclick={() => { showBeyond = true; index = 0; }}>Show anyway</button>
      {/if}
    </div>
  {/if}
  <nav class="controls" data-testid="browse-controls">
    <button class="btn" onclick={prev}><Icon name="back" /> Prev</button>
    <button class="btn" onclick={() => (soft = !soft)} disabled={!card?.soften}>
      <Icon name="soften" /> {isSoft ? 'Back up' : 'Soften'}
    </button>
    <button class="btn retire" class:on={isRetired} onclick={toggleRetire}>
      <Icon name="ban" /> {isRetired ? 'Restore' : 'Never again'}
    </button>
    <button class="btn primary" onclick={next}>Next <Icon name="pass" /></button>
  </nav>
  {/if}
  {#if undoRetireId}
    <div class="undobar" role="status" data-testid="browse-retire-undo"><span>Retired — it will never draw during nights.</span><button type="button" onclick={undoRetire}>Undo</button></div>
  {/if}
</div>

<style>
  .wrap {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: clamp(10px, 1.8vmin, 18px);
    z-index: 1;
    padding: clamp(12px, 2.4vmin, 28px);
    min-height: 0;
  }
  /* MEASURED 2026-11-26 at 360px: the header overflowed by 14px because .brand could not shrink. The
     brand elides now so the position readout always stays on screen: the count is information, the
     long label is not. */
  .head { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .brand { font-weight: 800; letter-spacing: 0.08em; font-size: clamp(13px, 1.8vmin, 16px);
    white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pos { flex: none; margin-left: auto; font-variant-numeric: tabular-nums; font-size: clamp(12px, 1.6vmin, 14px); white-space: nowrap; }
  /* UX-7: deck progress bar — position at a glance, deck-colored */
  .prog {
    margin-left: auto; width: 72px; flex: none; height: 6px; border-radius: 3px;
    background: var(--glass); overflow: hidden;
  }
  .prog + .pos { margin-left: 10px; }
  .prog-fill { height: 100%; border-radius: 3px; background: var(--ember-soft); transition: width 0.25s var(--spring), background 0.4s ease; }
  .undobar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; border-radius: var(--r-pill); background: var(--glass-strong); border: 1px solid var(--edge-strong); font-size: 13px; color: var(--ink-dim); }
  .undobar button { min-height: 44px; padding: 8px 18px; border-radius: var(--r-pill); background: none; border: 1px solid var(--edge-strong); color: var(--ink); font-weight: 600; cursor: pointer; }
  /* deck-colored progress: each deck's watermark color */
  .prog-fill[data-deck="spark"] { background: rgba(255, 179, 92, 0.8); }
  .prog-fill[data-deck="closer"] { background: rgba(74, 158, 255, 0.7); }
  .prog-fill[data-deck="slowburn"] { background: rgba(255, 107, 53, 0.8); }
  .prog-fill[data-deck="afterdark"] { background: rgba(160, 130, 200, 0.7); }
  .prog-fill[data-deck="curious"] { background: rgba(212, 165, 116, 0.7); }
  .prog-fill[data-deck="inferno"] { background: rgba(255, 61, 110, 0.8); }
  .icon-btn {
    display: inline-flex; align-items: center; gap: 6px;
    min-height: 44px; /* 38px measured 2026-11-26; every other control meets the 44px tap floor */
    padding: 8px 14px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink-dim);
    font-size: 13px; font-weight: 700;
  }
  .ceilingbar { display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; font-size: 12.5px; color: var(--dim, rgba(255,255,255,0.7)); }
  .ceilingbar .btn { min-height: 44px; padding: 6px 14px; }
  .overceiling { font-size: 10.5px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ember-soft); border: 1px solid var(--edge-strong); border-radius: var(--r-pill); padding: 2px 8px; }
  .adultgate { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 14px; text-align: center; padding: clamp(20px, 4vmin, 40px); }
  .adultgate h2 { margin: 0; font-size: clamp(24px, 5vmin, 40px); }
  .adultgate p { margin: 0; max-width: 46ch; }
  .adultgate .chk { display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; }
  .adultgate .chk input { width: 20px; height: 20px; accent-color: var(--ember); }
  .adultgate .btn { min-width: 200px; }
  .deckrow { display: flex; gap: 6px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%); mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%); }
  .deckrow::-webkit-scrollbar { display: none; }
  .deckrow .dchip { flex: none; }
  .dchip {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 6px 12px; border-radius: var(--r-pill); min-height: 44px; /* was 34px: primary interaction, 44px tap floor */
    font-size: clamp(12px, 1.5vmin, 13px); font-weight: 600;
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    transition: all 0.2s var(--spring);
  }
  .dchip .count { font-size: 12px; font-weight: 400; }
  .dchip.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.22), rgba(255, 82, 115, 0.22));
    border-color: var(--ember); box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }
  .dchip.adult:not(.on) { border-color: rgba(255, 82, 115, 0.35); }

  .bcard {
    position: relative;
    flex: 1;
    min-height: 0;
    width: min(92vw, 68vmin);
    margin: 0 auto;
    overflow: hidden;
    padding: clamp(20px, 3.6vmin, 40px);
    border-radius: var(--r-lg);
    display: flex; flex-direction: column; gap: clamp(12px, 2.2vmin, 22px);
    text-align: center; align-items: center; justify-content: center;
    background: linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015)), var(--glass-strong);
    border: 1px solid var(--edge);
    backdrop-filter: blur(28px) saturate(140%);
    -webkit-backdrop-filter: blur(28px) saturate(140%);
    box-shadow: var(--shadow-card);
    transition: opacity 0.25s ease, transform 0.25s var(--spring);
  }
  /* card flip: subtle slide when changing cards in browse */
  .bcard { animation: cardReveal 0.3s ease-out both; }
  @keyframes cardReveal {
    from { opacity: 0.4; transform: translateX(8px); }
    to { opacity: 1; transform: none; }
  }
  .bcard.hot {
    background: linear-gradient(160deg, rgba(255,122,61,0.10), rgba(255,82,115,0.06)), var(--glass-strong);
    border-color: rgba(255, 140, 70, 0.4);
  }
  .bcard.retired { opacity: 0.45; }
  .badge {
    position: absolute; top: 10px; right: 14px;
    display: inline-flex; align-items: center; gap: 5px;
    padding: 5px 11px; border-radius: var(--r-pill);
    font-size: 12px; font-weight: 700; letter-spacing: 0.12em;
    color: #ffd9a0; background: linear-gradient(135deg, #b3451f, #8f1d3a);
  }
  .meta { display: flex; align-items: center; gap: 12px; color: var(--ink-dim); }
  .type { display: inline-flex; align-items: center; gap: 6px; font-size: clamp(12px, 1.5vmin, 13px); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; }
  .lvl { font-size: clamp(12px, 1.8vmin, 15px); font-weight: 700; letter-spacing: 0.04em; color: var(--ink); }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255,255,255,0.18); }
  .dots i.on { background: currentColor; box-shadow: 0 0 6px currentColor; }
  .text {
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 55, 'WONK' 1, 'opsz' 72;
    font-weight: 580; letter-spacing: -0.01em; line-height: 1.16; text-wrap: pretty;
    overflow-wrap: break-word;
  }
  .text.xl { font-size: clamp(25px, 5.8vmin, 58px); }
  .text.lg { font-size: clamp(23px, 5vmin, 48px); }
  .text.md { font-size: clamp(20px, 4.2vmin, 40px); line-height: 1.22; }
  .text.sm { font-size: clamp(18px, 3.6vmin, 33px); line-height: 1.3; }
  .speak {
    width: 100%; padding: clamp(10px, 1.8vmin, 16px);
    border-radius: var(--r-sm);
    background: rgba(255, 179, 92, 0.07); border-left: 2px solid var(--ember-soft);
    text-align: left;
  }
  .speak-label { display: flex; align-items: center; gap: 6px; font-size: clamp(12px, 1.4vmin, 13px); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ember-soft); margin-bottom: 6px; }
  .speak p { font-family: var(--font-display); font-style: italic; font-size: clamp(15px, 2.3vmin, 23px); color: var(--ink); }
  .retirednote { font-size: clamp(12px, 1.5vmin, 13px); color: var(--ink-dim); }
  .controls { display: flex; gap: clamp(8px, 1.6vmin, 14px); justify-content: center; flex-wrap: wrap; }
  .btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 11px 18px; min-height: 48px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    font-size: clamp(13px, 1.8vmin, 15px); font-weight: 700; white-space: nowrap;
    transition: all 0.2s var(--spring);
  }
  .btn:active { transform: scale(0.96); }
  .btn.retire { color: var(--ink-dim); }
  .btn.retire.on { color: var(--p2); border-color: var(--p2); }
  .btn.primary { background: linear-gradient(135deg, #ff7a3d, #ff5273); border-color: transparent; box-shadow: 0 10px 30px rgba(255, 90, 60, 0.3); }
  .btn:disabled { opacity: 0.4; }


  @media (max-height: 480px) {
    /* 2026-12-18 (pi-main): port of Card.svelte's landscape layout (audit #7). A 172px-tall
       column cannot hold meta + prompt + speak; landscape has 760px of width doing nothing. */
    .wrap { overflow-y: auto; } /* let the page scroll instead of squeezing the card to 18px */
    .bcard {
      width: min(96vw, 760px);
      flex: none;
      min-height: 70vh;
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      column-gap: 14px; row-gap: 6px; align-items: start;
      padding: 8px 12px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .bcard .meta { grid-column: 1 / -1; grid-row: 1; }
    .bcard .text { grid-column: 1; grid-row: 2; min-height: 0; }
    .bcard .speak { grid-column: 2; grid-row: 2; max-height: none; }
  }
</style>
