<script lang="ts">
  import type { Card, DeckId } from '../lib/schema';
  import { heatDots } from '../lib/heat';
  import { decksStore, ALL_DECKS, DECK_META, loadAllDecks } from '../lib/game.svelte';
  import { onMount, onDestroy } from 'svelte';
  import { cardsAtOrBelow } from '../lib/heat-matrix';
  import { softenTimebox } from '../lib/card-timebox';
  onMount(() => { void loadAllDecks(); });
  import Icon from './Icon.svelte';
  import DeckWatermark from './DeckWatermark.svelte';
  import DeckPlate from './DeckPlate.svelte';
  import { artUrl } from '../lib/art';

  let {
    retired = [],
    onRetire,
    onUnretire,
    onClose,
    adultConsent = $bindable(false),
    heatCeiling = 6,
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
  let announcement = $state('');
  let undoTimer: ReturnType<typeof setTimeout> | null = null;

  // one-time on mount: if cards have been retired, open on the most recent one
  // (review-your-retires: restore or confirm, without hunting for it)
  let initialized = false;
  // fix200 #8: the retire-review jump is a MOUNT decision only. A custom
  // last-retired id never resolves in decksStore, so `initialized` stayed
  // false — then retiring any card in Browse re-ran this effect, jumped to
  // that card and set showBeyond=true, revealing above-heat cards with no
  // deliberate reveal tap. Unknown/custom ids settle initialization at
  // once, and any user interaction (pick/nav/retire) closes the window.
  let interacted = false;
  $effect(() => {
    if (initialized) return;
    if (interacted) { initialized = true; return; }
    const rid = retired[retired.length - 1];
    if (!rid) { initialized = true; return; }
    const d = rid.split('-')[0] as DeckId;
    if (!(ALL_DECKS as string[]).includes(d)) { initialized = true; return; }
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
     default, LABEL what is hidden, and one deliberate tap shows the rest. (Restored: a stale-base
     merge dropped this and the adult gate below, leaving explicit decks unfiltered by edge.) */
  // Counts honesty: the hidden count comes from the ONE primitive used by poolRecipe + buildMatrix.
  const aboveEdge = $derived(allCards.length - cardsAtOrBelow(allCards, heatCeiling));
  const cards = $derived(showBeyond ? allCards : allCards.filter((c) => (c.level ?? 0) <= heatCeiling));
  const counts = $derived.by(() => {
    const loaded = $decksStore;
    const o: Record<string, number | string> = {};
    for (const id of ALL_DECKS) o[id] = loaded[id]?.cards.length ?? '…';
    return o;
  });
  // The visible set changes with deck/edge/override: clamp for DISPLAY instead of
  // writing index in an effect (that effect raced the retire-review jump).
  const safeIndex = $derived(Math.min(index, Math.max(0, cards.length - 1)));
  const card = $derived(cards[safeIndex] as Card | undefined);
  // Adult decks stay sealed until mutual consent (App passes bind:adultConsent);
  // without this the explicit text was readable with no opt-in at all.
  const gated = $derived(DECK_META[deck as Exclude<DeckId, 'custom'>].adult && !adultConsent);
  const isRetired = $derived(card ? retired.includes(card.id) : false);
  const isSoft = $derived(soft === true && !!card?.soften);
  const shown = $derived(isSoft && card ? { ...card, text: card.soften!, speak: undefined, timebox: softenTimebox(card) } : card);

  function pickDeck(id: DeckId) {
    interacted = true;
    deck = id;
    index = 0;
    soft = false;
    // The beyond-edge override is one deliberate tap per deck: switching decks
    // re-applies the ceiling instead of carrying the reveal into a hotter deck.
    showBeyond = false;
  }
  // One deliberate tap reveals/hides beyond-edge cards without losing your place:
  // keep the current card if it survives the filter, else clamp to the last visible.
  function toggleBeyond() {
    const currentId = card?.id;
    const nextCards = showBeyond ? allCards.filter((c) => (c.level ?? 0) <= heatCeiling) : allCards;
    showBeyond = !showBeyond;
    const kept = currentId ? nextCards.findIndex((c) => c.id === currentId) : -1;
    index = kept >= 0 ? kept : Math.min(safeIndex, Math.max(0, nextCards.length - 1));
    if (kept < 0) soft = false;
  }
  function announceNav(wrapped = '') {
    const c = cards[index];
    announcement = (wrapped ? wrapped + '. ' : '') + (c && !gated ? `Card ${index + 1} of ${cards.length}: ${c.text.slice(0, 80)}` : '');
    // fix300 #56: do NOT focus the card here. Stealing focus on every
    // Prev/Next broke the Enter-to-advance flow (focus left the button, so
    // the next Enter did nothing). The live region above announces the new
    // card; focus stays on the control the user is driving.
  }
  // #16 (2026-12-18): Next past the last card used to wrap silently - say so in the live region.
  function next() { interacted = true; if (!cards.length) return; const wrap = safeIndex >= cards.length - 1; index = wrap ? 0 : safeIndex + 1; soft = false; announceNav(wrap ? 'Back to the first card' : ''); }
  function prev() { interacted = true; if (!cards.length) return; const wrap = safeIndex <= 0; index = wrap ? cards.length - 1 : safeIndex - 1; soft = false; announceNav(wrap ? 'Back to the last card' : ''); }
  function clearUndo() { undoRetireId = null; if (undoTimer) clearTimeout(undoTimer); undoTimer = null; }
  onDestroy(clearUndo); // never fire into an unmounted Browse
  function undoRetire() { if (undoRetireId) onUnretire?.(undoRetireId); clearUndo(); }
  function toggleRetire() {
    interacted = true;
    if (!card) return;
    if (isRetired) { onUnretire?.(card.id); clearUndo(); }
    else {
      onRetire?.(card.id);
      undoRetireId = card.id;
      if (undoTimer) clearTimeout(undoTimer);
      undoTimer = setTimeout(() => (undoRetireId = null), 6000);
    }
  }

  /* Grade 2026-12-31: Browse never rendered card art at all — spark-001's staged
     frame exists in public/art, the surface just had no art lookup, so every card
     was a blank slab. Resolve the same keeper frame play uses (artUrl: PWA
     allow-list / APK glob, null when none); art-less cards get the DeckPlate
     medallion band instead of empty space. Keyed by card id so a late resolve
     for a card already paged past never paints on the wrong card. */
  let browseArt = $state<{ id: string; src: string } | null>(null);
  const artSrc = $derived(browseArt && card && browseArt.id === card.id ? browseArt.src : null);
  $effect(() => {
    const id = card?.id;
    if (!id || gated) return;
    let cancelled = false;
    artUrl(id).then((u) => { if (!cancelled && u) browseArt = { id, src: u }; }).catch(() => undefined);
    return () => { cancelled = true; };
  });

  const typeIcon = $derived(shown?.type as 'truth' | 'dare' | 'challenge' | 'ice' | 'topic');
  const sizeClass = $derived.by(() => {
    if (!shown) return 'md';
    const len = shown.text.length + (shown.speak ? shown.speak.length * 1.6 : 0);
    if (len <= 80) return 'xl';
    if (len <= 145) return 'lg';
    if (len <= 210) return 'md';
    if (len <= 260) return 'sm';
    return 'xs';
  });
</script>

<div class="wrap enter" data-testid="browse">
  <header class="head">
    <button class="icon-btn" onclick={onClose} title="back to setup" data-testid="browse-close" aria-label="Back to setup"><Icon name="back" /> Back</button>
    <h1 class="brand"><Icon name="heart" size={18} /> Browse</h1>
    <!-- UX-7 (audit 2026-11-10): '1 / 100' 12px dim text was the only orientation cue;
         a deck-colored progress bar gives position at a glance in a dark room. -->
    <div class="prog" aria-hidden="true">
      <div class="prog-fill" style="background:var(--deck-{deck}, var(--ember-soft));transform: scaleX({cards.length ? (safeIndex + 1) / cards.length : 0})"></div>
    </div>
    <span class="dim pos">{cards.length ? safeIndex + 1 : 0} / {cards.length}</span>
    {#if aboveEdge > 0 && !gated}
      <button class="edge-note" data-testid="browse-above-edge" onclick={toggleBeyond}
        title="cards above tonight's heat edge">{showBeyond ? 'hiding nothing' : `${aboveEdge} above your heat edge`} · {showBeyond ? 'respect the edge' : 'show them'}</button>
    {/if}
  </header>
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="browse-announce">{announcement}</p>

  <nav class="deckrow" data-testid="browse-decks">
    {#each ALL_DECKS as id (id)}
      <button class="dchip" class:on={deck === id} class:adult={DECK_META[id as Exclude<DeckId, 'custom'>].adult} aria-pressed={deck === id} onclick={() => pickDeck(id)}>
        {DECK_META[id as Exclude<DeckId, 'custom'>].name}<span class="count dim">{counts[id]}</span>
      </button>
    {/each}
  </nav>

  {#if gated}
    <!-- Trust defect (a): Browse used to show 18+ card text with no mutual consent. Same gate as Setup. -->
    <div class="adult-gate glass" data-testid="browse-adult-gate" role="group" aria-labelledby="browse-adult-q">
      <h2 id="browse-adult-q">These decks are 18+</h2>
      <p class="dim">Confirm you are both 18 or older to look at them. Nothing is shown until you do.</p>
      <button class="btn primary" onclick={() => (adultConsent = true)} data-testid="browse-adult-confirm">We're both 18+ - show these</button>
      <button class="btn" onclick={() => pickDeck('spark')} data-testid="browse-adult-back">Back to gentle decks</button>
    </div>
  {:else if shown}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="bcard {deck === 'inferno' || deck === 'extreme' || shown.bomb ? 'hot' : ''} {isSoft ? 'soft' : ''} {isRetired ? 'retired' : ''}"
      style="--deck-tint:var(--deck-{deck}, var(--ember));--tint:var(--deck-{deck}, var(--ember))"
      data-testid="browse-card"
      tabindex="-1"
    >
      <div class="plate" aria-hidden="true">
        <DeckWatermark deck={deck} mark />
        <span class="plate-name">{DECK_META[deck as Exclude<DeckId, 'custom'>].name}</span>
        <span class="plate-rule"></span>
      </div>
      <!-- Art band: staged keeper frame when this build carries one, else the
           designed deck plate. Same fixed footprint either way, so paging
           art -> no-art never jumps the layout or leaves a blank slab. -->
      <div class="bart" data-testid="browse-art" data-art={artSrc ? 'staged' : 'plate'} aria-hidden="true">
        {#if artSrc}
          <img class="bart-img" src={artSrc} alt="" loading="eager" decoding="async" />
        {:else}
          <DeckPlate {deck} level={shown.level} band deckLabel={DECK_META[deck as Exclude<DeckId, 'custom'>].name} />
        {/if}
      </div>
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
  {:else if $decksStore[deck] === undefined}
    <p class="empty" role="status" data-testid="browse-loading">Loading cards…</p>
  {:else if aboveEdge > 0 && !showBeyond}
    <p class="empty" role="status" data-testid="browse-all-above-edge">
      All {aboveEdge} cards here are above your heat ceiling {heatCeiling} — hidden until you show them.
    </p>
  {:else}
    <p class="empty" role="status" data-testid="browse-empty">
      No cards here yet. Pick another deck above — or, in Custom, write your first one.
    </p>
  {/if}

  <nav class="controls" data-testid="browse-controls">
    <button class="btn" onclick={prev} disabled={gated}><Icon name="back" /> Prev</button>
    <button class="btn" onclick={() => (soft = !soft)} disabled={gated || !card?.soften}>
      <Icon name="soften" /> {isSoft ? 'Back up' : 'Soften'}
    </button>
    <button class="btn retire" class:on={isRetired} aria-pressed={isRetired} onclick={toggleRetire} disabled={gated}>
      <Icon name="ban" /> {isRetired ? 'Restore' : 'Never again'}
    </button>
    <button class="btn primary" onclick={next} disabled={gated}>Next <Icon name="pass" /></button>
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
    padding-top: calc(var(--safe-top) + clamp(12px, 2.4vmin, 28px));
    min-height: 0;
  }
  /* MEASURED 2026-11-26 at 360px: the header overflowed by 14px because .brand could not shrink. The
     brand elides now so the position readout always stays on screen: the count is information, the
     long label is not. */
  .head { display: flex; align-items: center; gap: 10px; min-width: 0; }
  .brand { margin: 0; font-weight: 800; letter-spacing: 0.08em; font-size: clamp(13px, 1.8vmin, 16px);
    white-space: nowrap; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .pos { flex: none; margin-left: auto; font-variant-numeric: tabular-nums; font-size: clamp(12px, 1.6vmin, 14px); white-space: nowrap; }
  /* UX-7: deck progress bar — position at a glance, deck-colored */
  .prog {
    margin-left: auto; width: 72px; flex: none; height: 6px; border-radius: 3px;
    background: var(--glass); overflow: hidden;
  }
  .prog + .pos { margin-left: 10px; }
  /* S23 audit 2026-12-22 V6: at phone widths (360px + font-scale 1.3) the decorative
     progress bar starves .brand into eliding to "Bro…" — the bar yields, the count
     still gives position. Pinned by fontscale13.journey.mjs. */
  @media (max-width: 480px) {
    .prog { display: none; }
    .pos { margin-left: auto; }
  }
  .prog-fill { height: 100%; width: 100%; border-radius: 3px; background: var(--ember-soft); transform-origin: left; transition: transform .3s var(--spring), background-color .4s; }
  .undobar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 16px; border-radius: var(--r-pill); background: var(--glass-strong); border: 1px solid var(--edge-strong); font-size: 13px; color: var(--ink-dim); }
  .undobar button { min-height: 44px; padding: 8px 18px; border-radius: var(--r-pill); background: none; border: 1px solid var(--edge-strong); color: var(--ink); font-weight: 600; cursor: pointer; }
  .plate{display:flex;flex-direction:column;align-items:center;gap:6px;flex:none}
  .plate-name{font-family:var(--font-display);font-weight:700;letter-spacing:.28em;text-transform:uppercase;font-size:13px;color:color-mix(in srgb,var(--deck-tint,var(--ember)) 72%,var(--ink))}
  .plate-rule{width:120px;height:1px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--deck-tint,var(--ember)) 70%,transparent),transparent)}
  .bcard .text{margin-block:auto}
  .bcard .meta{flex:none}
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
    font-size: clamp(12px, 1.5vmin, 13px); font-weight: 600;
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    transition: transform .2s var(--spring), background-color .2s, border-color .2s;
  }
  .dchip .count { font-size: 12px; font-weight: 400; }
  .dchip.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.22), rgba(255, 82, 115, 0.22));
    border-color: var(--ember); box-shadow: 0 0 20px rgba(255, 122, 61, 0.18);
  }
  .dchip.adult:not(.on) { border-color: rgba(255, 82, 115, 0.35); }
  .edge-note { margin-left: auto; min-height: 44px; border: 1px solid var(--edge); background: none; color: var(--ink-dim); border-radius: 999px; padding: 6px 10px; font-size: 12px; cursor: pointer; }
  .adult-gate { display: flex; flex-direction: column; gap: 10px; text-align: center; padding: 18px; border-radius: var(--r-lg); }
  .adult-gate h2 { margin: 0; font-size: 18px; }
  .adult-gate p { margin: 0; font-size: 13px; line-height: 1.45; }
  .empty { text-align: center; padding: clamp(20px, 4vmin, 40px); font-size: clamp(13px, 1.8vmin, 16px); color: var(--ink-dim); }
  .overceiling { font-size: 12px; font-weight: 700; color: var(--ember-soft, #ffb35c); }

  .bcard {
    position: relative;
    flex: 1;
    min-height: 0;
    width: min(92vw, 520px);
    margin: 0 auto;
    /* Long cards at font-scale 1.3 overflowed a centred, overflow:hidden
       box — clipped at BOTH ends with no way to read the rest (audit #85).
       Scroll instead, and safe-center so the top stays reachable. The
       deck-plate tint/radius (HEAD polish) rides on top of that fix. */
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: clamp(18px, 3.2vmin, 36px);
    border-radius: var(--r-surface);
    display: flex; flex-direction: column; gap: clamp(12px, 2.2vmin, 22px);
    text-align: center; align-items: center; justify-content: safe center;
    background: radial-gradient(120% 62% at 50% 0%, color-mix(in srgb, var(--deck-tint, var(--ember)) 16%, transparent), transparent 72%), linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015)), var(--glass-strong);
    border: 1px solid var(--edge);
    /* no backdrop blur: background stack is opaque, blur was invisible but re-blurred the animated Mesh every frame */
    box-shadow: var(--shadow-card);
    transition: opacity 0.25s ease, transform 0.25s var(--spring);
  }
  /* card flip: subtle slide when changing cards in browse */
  .bcard { animation: cardReveal 0.3s ease-out both; }
  @keyframes cardReveal {
    from { opacity: 0.4; transform: translateX(8px); }
    to { opacity: 1; transform: none; }
  }
  .bcard::before { content:''; position:absolute; inset:10px; border:1px solid rgba(255,217,160,.18); border-radius:calc(var(--r-lg) - 8px); pointer-events:none; } .bcard.hot {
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
  .text.xl { font-size: clamp(28px, 7vmin, 58px); }
  .plate :global(.deck-mark) { width: 34px; height: 34px; }
  .text.lg { font-size: clamp(23px, 5vmin, 48px); }
  .text.md { font-size: clamp(20px, 4.2vmin, 40px); line-height: 1.22; }
  .text.sm { font-size: clamp(18px, 3.6vmin, 33px); line-height: 1.3; }
  .text.xs { font-size: clamp(16px, 3.1vmin, 28px); line-height: 1.34; }
  .bcard .meta, .bcard .text, .bcard .speak, .bcard .retirednote { flex: none; max-width: 100%; }
  .speak {
    width: 100%; padding: clamp(10px, 1.8vmin, 16px);
    border-radius: var(--r-sm);
    background: rgba(255, 179, 92, 0.07); border-left: 2px solid var(--ember-soft);
    text-align: left;
  }
  .speak-label { display: flex; align-items: center; gap: 6px; font-size: clamp(12px, 1.4vmin, 13px); font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ember-soft); margin-bottom: 6px; }
  .speak p { font-family: var(--font-display); font-style: italic; font-size: clamp(15px, 2.3vmin, 23px); color: var(--ink); }
  .retirednote { font-size: clamp(12px, 1.5vmin, 13px); color: var(--ink-dim); }
  .controls { display: flex; gap: clamp(8px,1.6vmin,14px); justify-content: center; flex-wrap: wrap; width:min(92vw,520px); margin:0 auto; } .controls .btn.primary { flex:1; justify-content:center; min-height:54px; font-size:16px; }
  .btn {
    display: inline-flex; align-items: center; gap: 7px;
    padding: 11px 18px; min-height: 48px; border-radius: var(--r-pill);
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    font-size: clamp(13px, 1.8vmin, 15px); font-weight: 700; white-space: nowrap;
    transition: transform .2s var(--spring), background-color .2s, border-color .2s;
  }
  .btn:active { transform: scale(0.96); }
  .btn.retire { color: var(--ink-dim); }
  .btn.retire.on { color: var(--p2); border-color: var(--p2); }
  /* Grade 2026-12-31: Next was a garish pink-orange gradient unlike every other
     primary. It now wears THE app CTA face (--cta-*, same as Start/play Next). */
  .btn.primary { background: var(--cta-bg); color: var(--cta-ink); border: 1px solid var(--cta-border); border-radius: var(--cta-radius); box-shadow: var(--cta-shadow); }
  /* Art band (grade 2026-12-31): fixed footprint whether staged frame or plate,
     gold double frame + warm matte like the play card's keepsake inset. */
  .bart {
    position: relative; flex: none; width: 100%;
    height: clamp(168px, 27vh, 232px);
    border-radius: 16px; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: radial-gradient(120% 90% at 50% 0%, color-mix(in srgb, var(--deck-tint, var(--ember)) 18%, transparent), transparent 72%), linear-gradient(180deg, #241419, #170d12);
    border: 1px solid color-mix(in srgb, #d4a45a 45%, transparent);
    box-shadow: inset 0 0 0 1px rgba(255, 225, 164, 0.18), inset 0 0 28px rgba(0, 0, 0, 0.5), 0 14px 30px -16px rgba(0, 0, 0, 0.7);
  }
  .bart-img {
    max-width: 100%; max-height: 100%; width: auto; height: auto;
    display: block; object-fit: contain;
    border: 2px solid #d4a45a; border-radius: 12px;
    box-shadow: inset 0 0 0 1px #ffe1a4, inset 0 0 22px rgba(0, 0, 0, 0.45);
    filter: sepia(.14) contrast(1.06) saturate(.94);
  }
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
    .bart { display: none; } /* landscape is text-only, same call as the play card band */
    .bcard .meta { grid-column: 1 / -1; grid-row: 1; }
    .bcard .text { grid-column: 1; grid-row: 2; min-height: 0; }
    .bcard .speak { grid-column: 2; grid-row: 2; max-height: none; }
  }
</style>
