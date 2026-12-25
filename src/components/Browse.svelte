<script lang="ts">
  import type { Card, DeckId } from '../lib/schema';
  import { heatDots } from '../lib/heat';
  import { decksStore, ALL_DECKS, DECK_META, loadAllDecks } from '../lib/game.svelte';
  import { cardsAtOrBelow } from '../lib/heat-matrix';
  import { onMount, onDestroy } from 'svelte';
  onMount(() => { void loadAllDecks(); });
  import Icon from './Icon.svelte';
  import CardFace from './CardFace.svelte';

  let {
    retired = [],
    onRetire,
    onUnretire,
    onClose,
    adultConsent = $bindable(false),
    heatCeiling = 10,
  }: {
    retired?: string[];
    onRetire?: (id: string) => void;
    onUnretire?: (id: string) => void;
    onClose?: () => void;
    /** The couple's mutual 18+ opt-in, shared with Setup - browsing an adult deck must not bypass it. */
    adultConsent?: boolean;
    /** The night's heat edge: Browse shows what tonight could deal, and labels the rest. */
    heatCeiling?: number;
  } = $props();

  let deck = $state<DeckId>('spark');
  let index = $state(0);
  let soft = $state<boolean>(false);
  let undoRetireId = $state<string | null>(null);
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
    // Reviewing a retire is deliberate, and `i` is an index in the FULL deck list while the
    // edge filter shortens `cards` - so reveal beyond-edge here or the jump lands on the wrong
    // card and the Restore control never renders (browse journey: retirement survives reload).
    showBeyond = true;
    index = i;
  });

  let showBeyond = $state(false);
  const allCards = $derived.by(() => $decksStore[deck]?.cards ?? []);
  /* Fred ruling 2026-12-23 (board 1854): Browse respects the night's heat edge - filter by
     default, LABEL what is hidden, and one deliberate tap shows the rest. */
  // Counts honesty: the hidden count comes from the ONE primitive used by poolRecipe + buildMatrix.
  const aboveEdge = $derived(allCards.length - cardsAtOrBelow(allCards, heatCeiling));
  const cards = $derived(showBeyond ? allCards : allCards.filter((c) => (c.level ?? 0) <= heatCeiling));
  const counts = $derived.by(() => {
    const loaded = $decksStore;
    const o: Record<string, number | string> = {};
    for (const id of ALL_DECKS) o[id] = loaded[id]?.cards.length ?? '…';
    return o;
  });
  const adultDeck = $derived(deck !== 'custom' && Boolean(DECK_META[deck as Exclude<DeckId, 'custom'>]?.adult));
  // The visible set changes with the deck, the edge and the override: clamp for DISPLAY
  // instead of writing index in an effect (that effect raced the retire-review jump).
  const safeIndex = $derived(Math.min(index, Math.max(0, cards.length - 1)));
  const card = $derived(cards[safeIndex] as Card | undefined);
  const isRetired = $derived(card ? retired.includes(card.id) : false);
  const isSoft = $derived(soft === true && !!card?.soften);
  const shown = $derived(isSoft && card ? { ...card, text: card.soften!, speak: undefined, timebox: undefined } : card);

  function pickDeck(id: DeckId) {
    deck = id;
    index = 0;
    soft = false;
  }
  function next() { if (index < cards.length - 1) { index += 1; soft = false; } else { index = 0; soft = false; } }
  function prev() { if (index > 0) { index -= 1; soft = false; } else { index = cards.length - 1; soft = false; } }
  function clearUndo() { undoRetireId = null; if (undoTimer) clearTimeout(undoTimer); undoTimer = null; }
  onDestroy(clearUndo); // timer-audit nit: never fire into an unmounted Browse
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
    <span class="dim pos">{cards.length ? index + 1 : 0} / {cards.length}</span>
    {#if aboveEdge > 0}
      <button class="edge-note" data-testid="browse-above-edge" onclick={() => (showBeyond = !showBeyond)}
        title="cards above tonight's heat edge">{showBeyond ? 'hiding nothing' : `${aboveEdge} above your heat edge`} · {showBeyond ? 'respect the edge' : 'show them'}</button>
    {/if}
  </header>

  <nav class="deckrow" data-testid="browse-decks">
    {#each ALL_DECKS as id (id)}
      <button class="dchip" class:on={deck === id} class:adult={DECK_META[id as Exclude<DeckId, 'custom'>].adult} onclick={() => pickDeck(id)}>
        {DECK_META[id as Exclude<DeckId, 'custom'>].name}<span class="count dim">{counts[id]}</span>
      </button>
    {/each}
  </nav>

  {#if adultDeck && !adultConsent}
    <!-- Trust defect (a): Browse used to show 18+ card text with no mutual consent. Same gate as Setup. -->
    <div class="adult-gate glass" data-testid="browse-adult-gate" role="group" aria-labelledby="browse-adult-q">
      <h2 id="browse-adult-q">These decks are 18+</h2>
      <p class="dim">Confirm you are both 18 or older to look at them. Nothing is shown until you do.</p>
      <button class="btn btn-primary" onclick={() => (adultConsent = true)} data-testid="browse-adult-confirm">We're both 18+ - show these</button>
      <button class="btn btn-ghost" onclick={() => pickDeck('spark')} data-testid="browse-adult-back">Back to gentle decks</button>
    </div>
  {:else if shown}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="bcard {deck === 'inferno' || deck === 'extreme' || shown.bomb ? 'hot' : ''} {isSoft ? 'soft' : ''} {isRetired ? 'retired' : ''}"
      style="--tint:var(--deck-{deck}, var(--ember));--heat-a:{(8 + 18 * ((shown.level ?? 1) / 10)).toFixed(1)}%;--heat-b:{(6 + 16 * ((shown.level ?? 1) / 10)).toFixed(1)}%"
      data-testid="browse-card"
    >
      <CardFace variant="browse" card={shown} {sizeClass} {typeIcon} typeName={shown.type.toUpperCase()} {isSoft} />
      {#if isRetired}
        <div class="retirednote">retired — this card will never draw during nights</div>
      {/if}
    </div>
  {:else if $decksStore[deck] === undefined}
    <p class="empty" role="status" data-testid="browse-loading">Loading cards…</p>
  {:else}
    <p class="empty" role="status" data-testid="browse-empty">
      No cards here yet. Pick another deck above — or, in Custom, write your first one.
    </p>
  {/if}

  <nav class="controls" data-testid="browse-controls">
    <button class="btn" onclick={prev}><Icon name="back" /> Prev</button>
    <button class="btn" onclick={() => (soft = !soft)} disabled={!card?.soften}>
      <Icon name="soften" /> {isSoft ? 'Back up' : 'Soften'}
    </button>
    <button class="btn retire" class:on={isRetired} onclick={toggleRetire}>
      <Icon name="ban" /> {isRetired ? 'Restore' : 'Never again'}
    </button>
    <button class="btn btn-primary" onclick={next}>Next <Icon name="pass" /></button>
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
  /* S23 audit 2026-12-22 V6: at 360 CSS px (and 1.3 text scale) the 72px bar plus the count
     squeezed the screen title to "♥ Bro…". The count still gives position; the title is the
     heading, so the decorative bar yields on phones. */
  @media (max-width: 430px) {
    .head { gap: 8px; }
    .prog { display: none; }
    .brand { flex: 1 1 auto; }
  }
  .prog-fill { height: 100%; border-radius: 3px; background: var(--ember-soft); transition: width 0.25s var(--spring), background 0.4s ease; }
  .empty { text-align: center; padding: clamp(20px, 4vmin, 40px); font-size: clamp(13px, 1.8vmin, 16px); color: var(--ink-dim); }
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
  .deckrow { display: flex; gap: 6px; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%); mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 24px), transparent 100%); }
  .deckrow::-webkit-scrollbar { display: none; }
  .deckrow .dchip { flex: none; }
  .dchip {
    display: inline-flex; align-items: center; gap: 5px;
    padding: 6px 12px; border-radius: var(--r-pill); min-height: 44px; /* was 34px: primary interaction, 44px tap floor */
    font-size: clamp(11px, 1.5vmin, 13px); font-weight: 600;
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    transition: all 0.2s var(--spring);
  }
  .dchip .count { font-size: 11px; font-weight: 400; }
  .dchip.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.22), rgba(255, 82, 115, 0.22));
    border-color: var(--ember); box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }
  .dchip.adult:not(.on) { border-color: rgba(255, 82, 115, 0.35); }
  .edge-note { margin-left: auto; border: 1px solid var(--edge); background: none; color: var(--ink-dim); border-radius: 999px; padding: 6px 10px; font-size: 11px; }
  .adult-gate { display: flex; flex-direction: column; gap: 10px; text-align: center; padding: 18px; }
  .adult-gate h2 { margin: 0; font-size: 18px; }
  .adult-gate p { margin: 0; font-size: 13px; line-height: 1.45; }

  .bcard {
    position: relative;
    flex: 1;
    min-height: 0;
    width: min(92vw, 68vmin);
    /* Landscape phones: 68vmin is height-derived and strangles the card to
       ~245px on a 780x360 screen (the same defect fixed for the play card in
       Card.svelte). Follow the long axis when height is the constraint. */
    @media (max-height: 480px) {
      width: min(96vw, 760px);
    }
    margin: 0 auto;
    overflow: hidden;
    padding: clamp(20px, 3.6vmin, 40px);
    border-radius: var(--r-lg);
    display: flex; flex-direction: column; gap: clamp(12px, 2.2vmin, 22px);
    text-align: center; align-items: center; justify-content: flex-start;
    background:
      radial-gradient(120% 66% at 50% 0%, color-mix(in srgb, var(--tint, var(--ember)) var(--heat-a, 14%), transparent), transparent 72%),
      radial-gradient(100% 58% at 50% 100%, color-mix(in srgb, var(--ember) var(--heat-b, 12%), transparent), transparent 74%),
      repeating-linear-gradient(112deg, rgba(255,255,255,0.014) 0 2px, transparent 2px 6px),
      linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015)),
      var(--glass-strong);
    border: 1px solid color-mix(in oklab, var(--tint, var(--ember)) 34%, transparent);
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
  .bcard.retired { opacity: 0.45; }  .retirednote { font-size: clamp(11px, 1.4vmin, 13px); color: var(--ink-dim); }
  .controls { display: flex; gap: clamp(8px, 1.6vmin, 14px); justify-content: center; flex-wrap: wrap; }
  .btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 11px 18px; min-height: 48px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    font-size: clamp(13px, 1.8vmin, 15px); font-weight: 700; white-space: nowrap;
    transition: all 0.2s var(--spring);
  }
  .btn.btn-primary {
    background: linear-gradient(135deg, var(--ember) -10%, var(--p2) 70%, var(--p2-deep) 140%);
    border-color: transparent;
    color: #fff;
    box-shadow: 0 10px 30px rgba(255, 82, 115, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.25);
  }
  .btn:active { transform: scale(0.96); }
  .btn.retire { color: var(--ink-dim); }
  .btn.retire.on { color: var(--p2); border-color: var(--p2); }  .btn:disabled { opacity: 0.4; }
</style>
