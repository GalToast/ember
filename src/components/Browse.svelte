<script lang="ts">
  import type { Card, DeckId } from '../lib/schema';
  import { heatDots } from '../lib/heat';
  import { decksStore, ALL_DECKS, DECK_META, loadAllDecks } from '../lib/game.svelte';
  import { softenTimebox } from '../lib/card-timebox';
  import { onMount } from 'svelte';
  onMount(() => { void loadAllDecks(); });
  import Icon from './Icon.svelte';

  let {
    retired = [],
    onRetire,
    onUnretire,
    onClose,
  }: {
    retired?: string[];
    onRetire?: (id: string) => void;
    onUnretire?: (id: string) => void;
    onClose?: () => void;
  } = $props();

  let deck = $state<DeckId>('spark');
  let index = $state(0);
  let soft = $state<boolean>(false);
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
    const i = $decksStore[d]?.cards.findIndex((c) => c.id === rid) ?? -1;
    if (i < 0) return;
    initialized = true;
    deck = d;
    index = i;
  });

  const cards = $derived.by(() => $decksStore[deck]?.cards ?? []);
  const counts = $derived.by(() => {
    const loaded = $decksStore;
    const o: Record<string, number | string> = {};
    for (const id of ALL_DECKS) o[id] = loaded[id]?.cards.length ?? '…';
    return o;
  });
  const card = $derived(cards[index] as Card | undefined);
  const isRetired = $derived(card ? retired.includes(card.id) : false);
  const isSoft = $derived(soft === true && !!card?.soften);
  const shown = $derived(isSoft && card ? { ...card, text: card.soften!, speak: undefined, timebox: softenTimebox(card) } : card);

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
  function next() { const wrap = index >= cards.length - 1; index = wrap ? 0 : index + 1; soft = false; announceNav(wrap ? 'Back to the first card' : ''); }
  function prev() { const wrap = index <= 0; index = wrap ? cards.length - 1 : index - 1; soft = false; announceNav(wrap ? 'Back to the last card' : ''); }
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
      <div class="prog-fill" data-deck={deck} style="width: {((index + 1) / cards.length) * 100}%"></div>
    </div>
    <span class="dim pos">{index + 1} / {cards.length}</span>
  </header>
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="browse-announce">{announcement}</p>

  <nav class="deckrow" data-testid="browse-decks">
    {#each ALL_DECKS as id (id)}
      <button class="dchip" class:on={deck === id} class:adult={DECK_META[id as Exclude<DeckId, 'custom'>].adult} onclick={() => pickDeck(id)}>
        {DECK_META[id as Exclude<DeckId, 'custom'>].name}<span class="count dim">{counts[id]}</span>
      </button>
    {/each}
  </nav>

  {#if shown}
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
  /* 2026-12-30 ruling (muse-vm 8108): a11y wins fontscale. At narrow widths the decorative
     progress bar yields its space so the title is never elided (it wraps instead); the count
     readout stays. Wide-screen behaviour is unchanged. */
  @media (max-width: 420px) {
    .prog { display: none; }
    .brand { white-space: normal; }
  }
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
  /* r6#5: 24px fade still sliced "After Dark" mid-glyph at 390px; 56px lets the
     overflowing chip dissolve into a deliberate "more decks this way" cue. */
  .deckrow { display: flex; gap: 6px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; -webkit-mask-image: linear-gradient(to right, black 0, black calc(100% - 56px), transparent 100%); mask-image: linear-gradient(to right, black 0, black calc(100% - 56px), transparent 100%); }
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
    background: color-mix(in srgb, var(--ember) 18%, var(--bg-2));
    border-color: var(--ember);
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
    /* r30 matte: opaque cardstock (was a white gradient over frosted glass with a blur),
       gold rim, groove lip and dark foot — the same stock as Splash / AgeGate / Closer. */
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
    box-shadow: var(--shadow-card), inset 0 1px 0 color-mix(in srgb, var(--gold) 22%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 85%, transparent);
    transition: opacity 0.25s ease, transform 0.25s var(--spring);
  }
  /* card flip: subtle slide when changing cards in browse */
  .bcard { animation: cardReveal 0.3s ease-out both; }
  @keyframes cardReveal {
    from { opacity: 0.4; transform: translateX(8px); }
    to { opacity: 1; transform: none; }
  }
  .bcard.hot {
    background: color-mix(in srgb, var(--ember) 8%, color-mix(in srgb, var(--gold) 6%, var(--bg-2)));
    border-color: color-mix(in srgb, var(--ember) 42%, var(--gold));
  }
  .bcard.retired { opacity: 0.45; }
  .badge {
    position: absolute; top: 10px; right: 14px;
    display: inline-flex; align-items: center; gap: 5px;
    padding: 5px 11px; border-radius: var(--r-pill);
    font-size: 12px; font-weight: 700; letter-spacing: 0.12em;
    color: var(--ember-soft); background: color-mix(in srgb, var(--p2-deep) 88%, var(--bg));
  }
  /* r31: at the S23's larger font scale "Heat 1 of 10" broke over two lines inside its flex
     item (the row had no wrap). Keep the heat tag whole; let the dot meter drop as a unit. */
  .meta { display: flex; align-items: center; flex-wrap: wrap; row-gap: 2px; gap: 12px; color: var(--ink-dim); }
  .type { display: inline-flex; align-items: center; gap: 6px; font-size: clamp(12px, 1.5vmin, 13px); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; white-space: nowrap; }
  .lvl { font-size: clamp(12px, 1.8vmin, 15px); font-weight: 700; letter-spacing: 0.04em; color: var(--ink); white-space: nowrap; }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255,255,255,0.18); }
  .dots i.on { background: currentColor; }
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
    background: color-mix(in srgb, var(--ember-soft) 7%, transparent); border-left: 2px solid var(--ember-soft);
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
  /* r30: was its own ember→pink gradient with an orange bloom — now the shared matte CTA plate. */
  .btn.primary { background: var(--cta-bg); border-color: var(--cta-border); border-radius: var(--cta-radius); color: var(--cta-ink); box-shadow: var(--cta-shadow); }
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
