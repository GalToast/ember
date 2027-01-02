<script lang="ts">
  /**
   * Heat matrix: the whole box at a glance, with the edge as the only control.
   *
   * Design rules this file obeys, each earned the hard way:
   *  - The 70 cells are DECORATION. A 19px cell cannot meet the 44px floor, so the interactive things are
   *    the edge slider and the deck rows, both >= 44px. Making cells tappable would break the rule the
   *    whole app is held to (tests/tap-targets.journey.mjs).
   *  - The edge is a REAL slider: role="slider", aria-valuenow, arrows / Home / End / PageUp / PageDown.
   *    A drag-only control is unusable with a keyboard and invisible to a screen reader.
   *  - A grid of colour is silence to a screen reader, so the model's summary sentence is announced in a
   *    live region and wired to the slider with aria-describedby.
   *  - Three states, never merged: awake (drawn tonight), asleep (yours, past the edge), off (deck not
   *    chosen). Conflating the last two is how "nothing is hidden" becomes a lie.
   *  - prefers-reduced-motion stops the breathing on sleeping cells.
   */
  import { decksStore, DECK_META, ALL_DECKS, loadAllDecks } from '../lib/game.svelte';
  import { buildMatrix, stepCeiling, poolRecipe } from '../lib/heat-matrix';
  import { paceLine } from '../lib/pacing';
  // DeckId is declared in schema.ts and only RE-EXPORTED types live in game.svelte — importing it from
  // there is a type error ('declares DeckId locally, but it is not exported'), caught by the type gate.
  import type { DeckId, HeatLevel } from '../lib/schema';
  import { haptics } from '../lib/haptics';

  let {
    heatCeiling = $bindable<HeatLevel>(6),
    decks = [],
    modeName = null,
    vibeDecks = null,
    onToggle,
    locked = false,
    compact = false,
    decksCollapsed = false,
    rowsOnly = false,
    libraryTotal,
  }: {
    heatCeiling: HeatLevel;
    decks: DeckId[];
    onToggle: (id: DeckId) => void;
    /** A fixed vibe (Inferno, Extreme) owns its deck, so the rows are locked — same rule the pill list
     *  had. The slider stays live: the edge still means something even when the deck is fixed. */
    locked?: boolean;
    /** Compact = the surface the setup screen shows: the line, the rail with the distribution behind it,
     *  and a single strip of deck chips. The 7x10 grid is the detail view, not the default — it costs
     *  308px of a 746px screen and made the page scroll. */
    compact?: boolean;
    /** Render ONLY the per-deck rows (the Advanced disclosure in Setup). */
    rowsOnly?: boolean;
    /** R1 (team vote 2026-11-29): on the setup surface the vibes are the only SELECTOR, so the deck list
     *  collapses behind one disclosure. The chips keep their handler and testids — fine control survives
     *  behind a link (which is what pi-0037's falsifier asked for) — but nothing on the bare screen
     *  competes with the vibes for the "you can select things here" shape. */
    /** Static whole-library card count from DECK_META (lint-pinned to disk). Overrides
     *  the loaded-decks sum so the counter stays true before every deck is fetched;
     *  the eligible (awake) number still comes from the loaded model. */
    libraryTotal?: number;
    /** Active vibe name + deck set, supplied by Setup to show the count's derivation. */
    modeName?: string | null;
    vibeDecks?: string[] | null;
    decksCollapsed?: boolean;
  } = $props();

  // Rows are STATIC (DECK_META order): an unloaded deck still gets its row with
  // zero histogram until its chunk lands. Reading only resident decks made the
  // matrix empty until Setup's mount load finished — a guarantee the offline-
  // prefetch slice removed. $decksStore (reactive registry #24) publishes each
  // deck as its lazy chunk lands, so counts update natively.
  const model = $derived.by(() => {
    const loaded = $decksStore;
    const all = ALL_DECKS.map((id) => loaded[id] ?? { id, name: DECK_META[id as Exclude<DeckId, 'custom'>].name, adult: DECK_META[id as Exclude<DeckId, 'custom'>].adult, cards: [] });
    return buildMatrix(all as never[], decks as string[], heatCeiling, 10, libraryTotal);
  });

  // Counts honesty (W1 #473, restored after a stale-base merge dropped it while Setup
  // kept passing modeName/vibeDecks): ONE function derives both the eligible count
  // and its printed recipe, so the headline can never disagree with its derivation.
  const pool = $derived(poolRecipe({
    selected: decks as string[],
    vibeName: modeName,
    vibeDecks: vibeDecks ? (vibeDecks as string[]) : null,
    ceiling: heatCeiling,
    loaded: $decksStore as Record<string, { cards: { level?: number }[] } | undefined>,
    deckNames: Object.fromEntries(ALL_DECKS.map((id) => [id, DECK_META[id as Exclude<DeckId, 'custom'>].name])),
  }));

  /** Layout order: gentlest first, so the grid reads as a descent. */
  // The roster is the registry, never a hand list: the hardcoded 7-deck ORDER silently
  // dropped mindfuck (8 decks on disk) from the matrix and from the Advanced chooser.
  const ORDER = ALL_DECKS;
  const rows = $derived(
    ORDER.map((id) => model.rows.find((r) => r.id === id)).filter(Boolean) as typeof model.rows,
  );
  const allOn = $derived(rows.length > 0 && rows.every((r) => r.on));
  function selectAllDecks() {
    for (const r of rows) if (!r.on) onToggle(r.id as DeckId);
  }

  let track = $state<HTMLDivElement | null>(null);
  let innerTrack = $state<HTMLDivElement | null>(null);

  /**
   * Pointer -> level. MEASURED BUG (caught by a parallel lane, 2026-11-28): this used the OUTER rail rect,
   * which includes the 82px (64px on narrow) label column as padding-left, while the visible track only
   * starts after it. A tap on the visible start therefore mapped to ~level 3, and every drag was compressed
   * by a column on the left and stretched on the right. The handle and the ticks looked right because they
   * were positioned by CSS percentage — the MATH was wrong, which is invisible in a screenshot.
   * Fix: measure the inner element, which is exactly the visible track in BOTH layouts (compact has zero
   * padding, so inner === outer there).
   */
  function levelAt(clientX: number): number {
    const el = innerTrack ?? track;
    if (!el) return heatCeiling;
    const r = el.getBoundingClientRect();
    if (r.width <= 0) return heatCeiling;
    const ratio = (clientX - r.left) / r.width;
    return Math.min(10, Math.max(1, Math.ceil(ratio * 10 - 0.0001)));
  }

  // Pointer intent (restored): never change the ceiling on pointerdown. A touch
  // scroll starting on the rail used to set the edge immediately and swallow the
  // scroll (touch-action:none). Wait for a horizontal drag past a small
  // threshold, or a release tap; vertical intent belongs to the page scroller.
  let pointerId = -1;
  let pointerX = 0;
  let pointerY = 0;
  let pointerDrag = false;
  function onPointerDown(e: PointerEvent) {
    // First finger owns the edge: a second finger landing mid-drag must not
    // hijack a consent ceiling, and capture keeps a sloppy drag (off the
    // 44px rail) tracking instead of silently dying at the rail's edge.
    if (pointerId !== -1) return;
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    pointerId = e.pointerId;
    pointerX = e.clientX;
    pointerY = e.clientY;
    pointerDrag = false;
  }
  // Detent feel: each level the edge crosses ticks under the thumb,
  // like a well-made dial — never a buzz per pixel.
  function setHeat(level: number) {
    if (level === heatCeiling) return;
    heatCeiling = level as HeatLevel;
    haptics.tap();
  }
  function onPointerMove(e: PointerEvent) {
    if (pointerId !== e.pointerId) return;
    const dx = e.clientX - pointerX;
    const dy = e.clientY - pointerY;
    if (!pointerDrag) {
      if (dx * dx + dy * dy < 36) return;
      if (dy * dy >= dx * dx) {
        try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* already released */ }
        pointerId = -1; return;
      }
      pointerDrag = true;
    }
    setHeat(levelAt(e.clientX));
  }
  function onPointerUp(e: PointerEvent) {
    if (pointerId !== e.pointerId) return;
    const tap = !pointerDrag;
    pointerId = -1;
    if (tap) setHeat(levelAt(e.clientX));
  }
  function onPointerCancel(e: PointerEvent) {
    if (pointerId !== e.pointerId) return;
    pointerId = -1;
    pointerDrag = false;
  }
  function onKey(e: KeyboardEvent) {
    const next = stepCeiling(heatCeiling, e.key);
    if (next !== heatCeiling) {
      e.preventDefault();
      setHeat(next);
    }
  }

  const edgePct = $derived(`${(heatCeiling / 10) * 100}%`);
  // Slider incrementality (Fred 2026-12-30): each stop says what it adds and
  // what it means — the ceiling is where the night climbs TO (pacing.ts),
  // and a stop that adds zero cards in these decks says so instead of
  // silently doing nothing (Mixup 7-10, Chill 4-10 before All Cards).
  const stepAdded = $derived(model.perLevel[heatCeiling - 1] ?? 0);
  const stepLine = $derived(stepAdded > 0
    ? `+${stepAdded} at level ${heatCeiling} · ${paceLine(heatCeiling)}`
    : `no level-${heatCeiling} cards in these decks · ${paceLine(heatCeiling)}`);
  const maxLevel = $derived(Math.max(1, ...model.perLevel));
</script>

{#snippet deckRows()}
  <div class="mx-rows">
    <!-- Grade fix 2026-12-31 (deck chooser 6.5): the blocks had no scale, so
         the matrix read as broken empty pills. Numbers label the columns:
         heat level 1 (gentle) to 10 (wild), aligned to the cells below. -->
    <div class="mx-scale-row" aria-hidden="true">
      <span class="mx-scale-name"></span>
      <span class="mx-cells mx-scale-cells">
        {#each rows[0]?.cells ?? [] as cell (cell.level)}<span>{cell.level}</span>{/each}
      </span>
    </div>
    {#each rows as row (row.id)}
      <button
        type="button"
        class="mx-row"
        class:off={!row.on}
        data-testid="matrix-row-{row.id}"
        aria-pressed={row.on}
        disabled={locked}
        onclick={() => { haptics.tap(); onToggle(row.id as DeckId); }}
      >
        <span class="mx-name">
          <i style="background:var(--deck-{row.id})"></i>{row.name}
          {#if !row.on}<em>off</em>{:else if row.awake < row.total}<em>{row.awake}/{row.total}</em>{/if}
        </span>
        <span class="mx-cells" style="color:var(--deck-{row.id})">
          {#each row.cells as cell (cell.level)}
            <span
              class="mx-cell"
              class:absent={cell.state === 'absent'}
              class:awake={cell.state === 'awake'}
              class:asleep={cell.state === 'asleep'}
              class:offd={cell.state === 'off'}
              title={cell.state === 'absent' ? '' : `${cell.count} cards at level ${cell.level}`}
            ></span>
          {/each}
        </span>
      </button>
    {/each}
  </div>
{/snippet}

{#if rowsOnly}
  <div class="mx" data-testid="advanced-deck-rows">
    {@render deckRows()}
  </div>
{:else}
<div class="mx" class:compact data-testid="heat-matrix">
  <p class="mx-line" data-testid="eligible-count">
    <b>{pool.count}</b> cards in tonight's decks · {(libraryTotal ?? model.total).toLocaleString('en-US')} total
    {#if pool.recipe}<span class="dim" data-testid="count-recipe">{pool.recipe}</span>{/if}
  </p>

  <div class="mx-gridwrap">
    <!-- visual only: the light plane and the edge rule sit OVER the cells but never take a pointer, so
         the deck rows underneath stay tappable. The 70 cells stay decorative; the controls are the rows
         and the rail. -->
    <div class="mx-overlay" aria-hidden="true">
      <div class="mx-overlay-inner">
        <div class="mx-plane" style="left:calc({edgePct} - 33px)"></div>
        <div class="mx-edge" style="left:{edgePct}"></div>
      </div>
    </div>

    {#if !compact}
      {@render deckRows()}
    {/if}

    <!-- THE CONTROL: a real slider rail, 44px tall. Dragging anywhere on the rail sets the edge, and the
         rail is the only thing that eats pointer events. -->
    <div
      class="mx-rail"
      bind:this={track}
      role="slider"
      tabindex="0"
      aria-label="Heat ceiling — the highest card level you will draw tonight"
      aria-valuemin="1"
      aria-valuemax="10"
      aria-valuenow={heatCeiling}
      aria-valuetext="edge {heatCeiling} of 10, {model.awake} cards awake, {stepLine}"
      aria-describedby="mx-summary"
      data-testid="heat-matrix-track"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerCancel}
      onkeydown={onKey}
    >
      <div class="mx-rail-inner" bind:this={innerTrack} style="--edge-pct:{edgePct}; --edge-num:{heatCeiling}">
            <div class="mx-handle" style="left:{edgePct}">{heatCeiling}</div>
            <span class="mx-end lo" aria-hidden="true">1 · gentle</span><span class="mx-end hi" aria-hidden="true">wild · 10</span>
      </div>
    </div>
    <!-- Grade fix 2026-12-31 (setup 7.5): the step readout was absolutely
         centred nowrap inside the rail, so at 390px it clipped BOTH edges
         ("level-6 cards… first 14 ca"). It is a wrapping line under the rail
         now — full text at any width or font scale. -->
    <p class="mx-step" aria-hidden="true" data-testid="heat-step-line">{stepLine}</p>
  </div>

  {#if compact && locked}
    <!-- A fixed vibe owns its deck. Under R1 the chips are behind a disclosure, which would mean inviting a
         tap that reveals seven DISABLED chips — the "panel of dead controls" this whole change is meant to
         remove, moved one tap deeper. So there is no control here at all: the deck line above already says
         which deck the vibe picked. -->
    <p class="mx-locked" data-testid="decks-locked">deck fixed by this vibe</p>
  {:else if compact && decksCollapsed}
    <!-- #59 option C (owner-approved 2026-12-23, restored after a stale-base merge dropped
         it, leaving compact setup with NO deck-toggle surface): fine deck control is ONE
         deliberate "Advanced" disclosure. Closed by default; open, it shows the per-deck
         ROWS for ALL decks. Opening is explicit intent for full counts, so load every chunk. -->
    <details class="mx-decks" data-testid="decks-disclosure" ontoggle={(e) => { if (e.currentTarget.open) void loadAllDecks(); }}>
      <summary><span class="adv-t">Choose decks yourself</span></summary>
      <div role="group" aria-label="Decks in play" data-testid="advanced-deck-rows">
        <!-- Legend (grade fix 2026-12-31): say what a row and a block ARE
             before asking anyone to tap them. Swatches reuse the real cell
             classes so the legend can never drift from the rows. -->
        <p class="mx-howto" data-testid="deck-legend">Each row is a deck — tap it to add or drop it. Blocks are heat levels, <b>1 gentle → 10 wild</b>; a count by a deck means cards in tonight / deck size.</p>
        <p class="mx-keys" aria-hidden="true">
          <span><i class="mx-cell awake"></i>in tonight</span>
          <span><i class="mx-cell asleep"></i>past your ceiling ({heatCeiling})</span>
          <span><i class="mx-cell offd"></i>deck off</span>
          <span><i class="mx-cell absent"></i>no cards there</span>
        </p>
        <button
          type="button"
          class="mx-chip mx-all"
          data-testid="decks-all"
          aria-pressed={allOn}
          onclick={selectAllDecks}
        >All decks</button>
        {@render deckRows()}
      </div>
    </details>
  {/if}

  <p class="mx-legend">Each row is a deck, blocks are heat levels 1–10: solid is in tonight, hatched sleeps past your ceiling, dashed is a deck that's off, faint means no cards at that level. Tap a deck row to add or drop it.</p>
  <p class="mx-summary" id="mx-summary" aria-live="polite">{model.summary}</p>
</div>
{/if}

<style>
  .mx {
    /* deck colours in one place so the component does not reach into global CSS */
    --deck-spark: #8ad7c7;
    --deck-closer: #9db8ff;
    --deck-slowburn: #c9a0ff;
    --deck-curious: #ffb26b;
    --deck-afterdark: #7b6cff;
    --deck-inferno: #ff5273;
    --deck-extreme: #ff7a3d;
    --deck-mindfuck: #e04fd8;
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    flex: 1 1 auto;
    min-width: 0;
  }
  .mx-line {
    margin: 0;
    font-size: 12px;
    color: var(--ink-dim);
  }
  .mx-line b {
    font: 600 15px/1 var(--serif, Georgia, serif);
    color: var(--ink);
    margin-right: 3px;
  }
  /* Visible recipe owns its own quiet line instead of colliding with the headline count. */
  .mx-line [data-testid="count-recipe"] {
    display: inline; margin-left: 6px;
    font-size: 11px;
    line-height: 1.3;
    letter-spacing: 0.01em;
    opacity: 0.85;
  }

  .mx-gridwrap {
    position: relative;
    padding: 10px 10px 6px;
    /* r13o (setup jury x3: "dark translucent card container / digital glassmorphism /
       standard progress-bar UX"): the matrix box is a DEBOSSED CARDSTOCK PANEL —
       opaque stock, fibre grain, pressed-in top, no white gradient, no glass border. */
    border-radius: 8px 7px 9px 7px / 7px 9px 7px 8px;
    background:
      url('../textures/paper-fiber.webp'),
      color-mix(in srgb, var(--shell-stock) 96%, #000 4%);
    background-size: 140px 140px, auto;
    background-blend-mode: multiply, normal;
    border: 1px solid rgba(0, 0, 0, 0.5);
    box-shadow:
      inset 0 2px 4px rgba(0, 0, 0, 0.5),
      inset 0 -1px 0 rgba(255, 226, 178, 0.12),
      0 1px 0 rgba(255, 226, 178, 0.08);
    overflow: hidden;
  }

  /* the visual layer: never a pointer target */
  .mx-overlay {
    position: absolute;
    left: 10px;
    right: 10px;
    top: 8px;
    bottom: 46px;
    /* 96px label column + the 8px row gap = where the first cell actually starts. Using 96 here shifted
       the edge and the ticks a whole column left of the cells. */
    padding-left: 104px;
    box-sizing: border-box;
    pointer-events: none;
    z-index: 1;
    overflow: hidden;
  }

  /* the slider: a 44px rail under the grid, the only pointer-eater in the component */
  .mx-rail {
    position: relative;
    height: 44px;
    margin-top: 0;
    padding-left: 104px;
    box-sizing: border-box;
    cursor: ew-resize;
    touch-action: pan-y;
    z-index: 3;
    outline: none;
  }
  .mx-rail:focus-visible .mx-handle {
    box-shadow: 0 0 0 2px rgba(255, 217, 168, 0.7);
  }
  .mx-plane {
    transition: left 0.18s ease;
    position: absolute;
    top: 0;
    bottom: 0;
    width: 66px;
    pointer-events: none;
    background: none;
  }
  .mx-edge {
    transition: left 0.18s ease;
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: 2px;
    border-radius: 2px;
    pointer-events: none;
    background: color-mix(in srgb, var(--gold) 60%, #4a2f14);
    box-shadow: 0 1px 0 rgba(255, 232, 188, 0.18), 0 0 0 1px rgba(8, 4, 3, 0.55);
  }
  .mx-handle {
    position: absolute;
    top: 4px;
    z-index: 2;
    transform: translateX(-50%);
    width: 26px;
    height: 26px;
    border-radius: 50%;
    pointer-events: none;
    display: grid;
    place-items: center;
    font: 700 11px/1 system-ui, sans-serif;
    color: #2a0f06;
    background: color-mix(in srgb, var(--gold) 55%, #4a2f14);
    box-shadow: inset 0 1px 0 rgba(255, 236, 200, 0.5), inset 0 -2px 3px rgba(20, 10, 4, 0.6), 0 1px 0 rgba(0, 0, 0, 0.6);
  }

  .mx-rows {
    position: relative;
    z-index: 2;
  }
  .mx-row {
    display: grid;
    grid-template-columns: 96px 1fr;
    gap: 8px;
    align-items: center;
    width: 100%;
    min-height: 44px; /* the tap floor: the row is the target, never the cell */
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .mx-row.off .mx-name {
    opacity: 0.45;
  }
  .mx-name {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--ink-dim);
    white-space: nowrap;
    overflow: hidden;
  }
  .mx-name i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex: none;
    box-shadow: 0 0 6px currentColor;
  }
  .mx-name em {
    margin-left: auto;
    font-style: normal;
    font-size: 11px;
    opacity: 0.8;
    flex: none;
  }
  .mx-name {
    text-overflow: ellipsis;
  }
  .mx-cells {
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 3px;
  }
  .mx-cell {
    height: 14px;
    border-radius: 3px;
    background: transparent;
    border: 1px solid transparent;
  }
  .mx-cell.awake {
    background: currentColor;
    border-color: rgba(255, 255, 255, 0.3);
    box-shadow: 0 1px 0 rgba(255, 255, 255, 0.45) inset;
  }
  .mx-cell.asleep {
    border-color: rgba(255, 255, 255, 0.2);
    background: repeating-linear-gradient(
      45deg,
      rgba(255, 255, 255, 0.13) 0 2px,
      rgba(255, 255, 255, 0.035) 2px 4px
    );
    animation: mx-breathe 5.5s ease-in-out infinite;
  }
  .mx-cell.offd {
    border-style: dashed;
    border-color: rgba(255, 255, 255, 0.18);
  }
  .mx-cell.absent {
    border: 0;
    background: rgba(255, 255, 255, 0.04);
  }
  @keyframes mx-breathe {
    0%,
    100% {
      opacity: 0.6;
    }
    50% {
      opacity: 1;
    }
  }

  /* compact has NO label column: the rail and the histogram span the full width */
  .mx.compact .mx-rail,
  .mx.compact .mx-overlay {
    padding-left: 0;
  }
  .mx.compact .mx-gridwrap {
    /* 2026-12-30 slider-air fix: panel was 58px (8+44+6) around a 44px rail —
       dead air above the track and under the end labels. Rail keeps its full
       44px tap target; only the panel padding goes. */
    padding: 2px 10px 0;
  }
  .mx.compact .mx-rail {
    height: 44px;
  }
  .mx.compact .mx-legend { display: none; }
  /* ROUND-6 #12 (r6-02, 2027-01-01): compact has NO cell region (deck rows are
     disclosure chips), so the .mx-edge vertical rule marked nothing — yet its
     top:0/bottom:0 tail was measured 9px BELOW the handle bottom (zoom-slider.png
     probe), showing as a thin red "drop stem" under the thumb. Plane + edge hidden
     in compact; handle position + rail fill carry the value. Non-compact kept. */
  .mx.compact .mx-plane,
  .mx.compact .mx-edge { display: none; }
  /* Deck rows in the disclosure are two-line: name + status own the full width
     (status right), cells span below. The old 74px label column clipped
     "Slow Burn off" / "After Dark off" (Fred screenshot 2026-12-30). */
  .mx.compact .mx-row { grid-template-columns: 1fr; gap: 6px; padding: 7px 2px 9px; }
  .mx.compact .mx-name { font-size: 12px; }
  .mx.compact .mx-handle {
    top: 2px;
  }

  .mx-overlay-inner,
  .mx-rail-inner {
    position: relative;
    height: 100%;
    width: 100%;
  }
  /* UI audit 2026-12-10 #5: the compact control rendered as detached histogram blocks plus a
     floating knob — no continuous rail, so "slide to set the edge" was invisible and the dotted
     dead-zone read as a render bug. A 2px rail spans the track; the lit portion runs to the
     handle so the value is a position on a line, not a ball parked over bars. */
  .mx-rail-inner::before,
  .mx-rail-inner::after {
    content: '';
    position: absolute;
    left: 8px;
    top: 15px;
    height: 2px;
    border-radius: 2px;
    z-index: 0;
  }
  .mx-rail-inner::before { right: 8px; background: var(--edge-strong); }
  .mx-rail-inner::after { width: calc(var(--edge-pct, 50%) - 8px); background: var(--ember); opacity: 0.85; }


  .mx-locked {
    margin: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    font-size: 11.5px;
    color: var(--ink-dim);
  }

  

  .mx-decks > summary {
    list-style: none;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ink-dim);
    cursor: pointer;
  }
  .mx-decks > summary::-webkit-details-marker { display: none; }
  .mx-decks > summary::after { content: '▾'; font-size: 11px; opacity: 0.7; margin-left: auto; }
  .mx-decks[open] > summary::after { content: '▴'; }
  .mx-decks > div { margin-top: 4px; }
  /* r30: the open deck chooser sat straight on the setup hero art — deck names and blocks
     were low-contrast over the illustration. Give the open list matte cardstock. */
  .mx-decks[open] > div {
    padding: 10px 12px 8px;
    border-radius: var(--r-surface);
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border: 1px solid color-mix(in srgb, var(--gold) 22%, var(--edge));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--gold) 18%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 85%, transparent), 0 2px 0 color-mix(in srgb, var(--bg) 80%, transparent);
  }
  .mx-decks .mx-all { margin-bottom: 2px; }
  .adv-t { font-weight: 650; font-size: 13px; color: var(--ink-dim); }
  .mx-all { font-weight: 800; letter-spacing: 0.04em; }
  .mx-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.05);
    color: var(--ink);
    font: 600 12px/1 inherit;
    white-space: nowrap;
    cursor: pointer;
  }

  .mx-legend {
    margin: 0;
    font-size: 12px;
    color: var(--ink-dim);
    letter-spacing: 0.02em;
  }

  /* the sentence a screen reader gets instead of the grid */
  .mx-summary {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
    border: 0;
  }

  /* 320px: drop the per-row ratio and tighten the label column so cells keep their width */
  @media (max-width: 340px) {
    .mx-row {
      grid-template-columns: 76px 1fr;
      gap: 6px;
    }
    .mx-rail {
      padding-left: 84px; /* 76 label + 8 gap */
    }
    .mx-overlay {
      padding-left: 84px;
    }

    .mx-name {
      font-size: 11px;
    }
    .mx-name em {
      display: none;
    }
    .mx-cell {
      height: 12px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mx-cell.asleep {
      animation: none;
    }
  }
  /* Re-audit 2026-12-30: slider had no end labels — the handle number said
     where you are, nothing said which way is hotter. Labels ride inside the
     44px rail so the one-screen height budget is untouched. */
  .mx-end { position: absolute; bottom: 0; font-size: 11px; font-weight: 600; color: var(--ink-dim); pointer-events: none; }
  .mx-end.lo { left: 2px; } .mx-end.hi { right: 2px; }
  .mx-step { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%);
    font-size: 11px; font-weight: 600; color: var(--ink-dim); pointer-events: none;
    white-space: nowrap; }
  @media (max-width: 430px) { .mx-end { display: none; } }
  /* Micro-polish 2026-12-30: with heat/count now directly above Start, the
     count is the last number read before committing — give it hierarchy and
     let the recipe read at full dim-ink instead of faded. */
  .mx-line b { font-size: 17px; }
  .mx-line [data-testid="count-recipe"] { opacity: 1; }
  /* Final polish 2026-12-30: recipe gets its own quiet line (inline it wrapped
     with an orphan 'or Curious' line); slider panel wears the name-plate
     material; decks disclosure gets a hairline so it reads as a row. */
  .mx-line [data-testid="count-recipe"] { display: block; margin: 3px 0 0; font-size: 11.5px; color: var(--ink-dim); }
  .mx-gridwrap { border-radius: var(--r-sm); border-color: var(--edge);
    background: color-mix(in srgb, var(--shell-stock) 55%, transparent); }
  .mx-decks > summary { border-top: 1px solid var(--edge); }
  .mx-decks > summary::after { font-size: 13px; color: var(--ember-soft); opacity: 1; }
  .adv-t { color: var(--ink); }
  @media (max-height: 660px) {
    .mx-line [data-testid="count-recipe"] { display: inline; margin: 0 0 0 6px; }
  }

  /* --- premium flourish (Fred 2026-12-30): slider + deck selector wear the
     same jeweller's language as the name thread — gradient hairlines, cut
     diamonds, travelling light. No flat bars, no cheap svg. --- */
  .mx-rail-inner::before {
    height: 3px; top: 14px;
    /* r13j (craft pass, setup screen): the rail was a RAINBOW (teal -> amber -> ember ->
       magenta) with a travelling white sweep and a glowing orb handle — the loudest digital
       tell on the welcome screen. Now it is a stamped groove: one oxblood->ember->pale-gold
       ramp inside the palette, matte, no sweep, no neon. */
    /* r35: flat pressed groove (was an oxblood->gold ramp). */
    background: color-mix(in srgb, var(--bg) 72%, transparent);
    box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.6), inset 0 -1px 0 color-mix(in srgb, var(--gold) 18%, transparent);
    opacity: 1;
  }
  .mx-rail-inner::after {
    height: 3px; top: 14px; opacity: 1;
    /* r33: matte oxblood -> brass fill (the ember-to-cream ramp read as a neon SaaS slider). */
    /* r35: single matte burnt-oxide fill, no three-stop ramp. */
    background: color-mix(in srgb, var(--ember) 58%, var(--cta-bg));
    animation: none;
    transition: width 0.18s ease;
  }
  .mx-handle {
    width: 28px; height: 28px;
    /* r13j: a STAMPED BRASS PIP, not a glowing orb. Matte metal, debossed numeral,
       contact shadow only — the 18px ember halo was the brightest thing on the screen. */
    background: color-mix(in srgb, var(--gold) 58%, #4a2c10);
    border: 1px solid #2b1a0a;
    box-shadow:
      0 1px 2px rgba(0, 0, 0, 0.6),
      0 3px 6px -2px rgba(0, 0, 0, 0.5),
      inset 0 1px 1px rgba(255, 244, 216, 0.55),
      inset 0 -2px 3px rgba(38, 18, 4, 0.55);
    font-family: var(--font-display, Georgia, serif);
    font-weight: 700;
    color: #24140a;
    text-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 35%, transparent);
    transition: left 0.18s ease, scale 0.15s var(--spring-pop, ease);
  }
  .mx-rail:active .mx-handle { scale: 1.14; }
  .mx-end::before {
    content: ''; display: inline-block; width: 5px; height: 5px; margin-right: 6px;
    transform: rotate(45deg) translateY(-1px);
    background: #c08a44;
    box-shadow: inset 0 1px 0 rgba(255, 232, 188, 0.4), 0 1px 0 rgba(0, 0, 0, 0.5);
  }
  .mx-decks > summary {
    border-top: 0;
    background: linear-gradient(90deg, transparent, rgba(8, 4, 3, 0.7) 14%, rgba(8, 4, 3, 0.7) 86%, transparent) top / 100% 1px no-repeat;
  }
  .mx-decks > summary::after {
    content: ''; width: 7px; height: 7px; flex: none;
    transform: rotate(45deg);
    background: #c08a44;
    box-shadow: inset 0 1px 0 rgba(255, 232, 188, 0.4), 0 1px 0 rgba(0, 0, 0, 0.5);
    transition: transform 0.35s var(--spring-pop, ease);
  }
  .mx-decks[open] > summary::after { transform: rotate(225deg); }
  .mx-row { border-radius: var(--r-sm); transition: background 0.2s ease, transform 0.15s ease; }
  .mx-row:active { transform: scale(0.99); }
  @media (hover: hover) { .mx-row:hover { background: color-mix(in srgb, var(--ember) 7%, transparent); } }
  .mx-row:not(.off) .mx-name { color: var(--ink); }
  @media (prefers-reduced-motion: reduce) {
    .mx-rail-inner::after { animation: none; }
  }

  /* Grade fix 2026-12-31: wrapping step readout + labelled deck matrix. */
  .mx-step {
    position: static; transform: none; white-space: normal;
    margin: 0; padding: 1px 6px 8px; text-align: center;
    font-size: 11.5px; line-height: 1.35; overflow-wrap: break-word;
  }
  .mx-scale-row {
    display: grid; grid-template-columns: 96px 1fr; gap: 8px;
    align-items: end; padding: 2px 0 3px;
  }
  .mx.compact .mx-scale-row { grid-template-columns: 1fr; gap: 0; padding-inline: 2px; }
  .mx.compact .mx-scale-name { display: none; }
  .mx-scale-cells span {
    font-size: 10px; font-weight: 650; line-height: 1;
    text-align: center; color: var(--ink-dim);
  }
  .mx-howto {
    margin: 2px 0 6px; font-size: 12px; line-height: 1.45;
    color: var(--ink-dim); overflow-wrap: break-word;
  }
  .mx-howto b { color: var(--ink); }
  .mx-keys {
    display: flex; flex-wrap: wrap; gap: 5px 14px;
    margin: 0 0 8px; font-size: 11.5px; color: var(--ink-dim);
  }
  .mx-keys span { display: inline-flex; align-items: center; gap: 6px; }
  .mx-keys .mx-cell { display: inline-block; width: 22px; height: 12px; flex: none; color: var(--ember); }
  @media (max-width: 340px) {
    .mx-scale-row { grid-template-columns: 76px 1fr; gap: 6px; }
    .mx.compact .mx-scale-row { grid-template-columns: 1fr; }
  }
  /* Short screens: the wrapping step line must not push setup off one
     screen (tap-targets budget at 320x568 / 780x360). Tighten type and
     gaps there only — text still wraps, never clips. */
  @media (max-height: 660px) {
    .mx { gap: 5px; }
    .mx-step { font-size: 10.5px; line-height: 1.28; padding: 0 4px 5px; }
    .mx.compact .mx-gridwrap { padding-top: 0; }
  }
  /* Landscape phones: the count recipe can wrap a third line while decks
     load ("some decks still loading") — reclaim that line's height from
     gaps/leading, not from text. */
  @media (max-height: 480px) and (min-width: 640px) {
    .mx { gap: 3px; }
    .mx-line { line-height: 1.25; }
    .mx-step { padding-bottom: 2px; }
  }
</style>
