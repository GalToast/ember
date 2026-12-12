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
  import { DECKS } from '../lib/game.svelte';
  import { buildMatrix, stepCeiling } from '../lib/heat-matrix';
  // DeckId is declared in schema.ts and only RE-EXPORTED types live in game.svelte — importing it from
  // there is a type error ('declares DeckId locally, but it is not exported'), caught by the type gate.
  import type { DeckId, HeatLevel } from '../lib/schema';

  let {
    heatCeiling = $bindable<HeatLevel>(6),
    decks = [],
    onToggle,
    locked = false,
    compact = false,
    decksCollapsed = false,
    version = 0,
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
    /** R1 (team vote 2026-11-29): on the setup surface the vibes are the only SELECTOR, so the deck list
     *  collapses behind one disclosure. The chips keep their handler and testids — fine control survives
     *  behind a link (which is what pi-0037's falsifier asked for) — but nothing on the bare screen
     *  competes with the vibes for the "you can select things here" shape. */
    decksCollapsed?: boolean;
    /** bumped by Setup when lazy decks finish loading (bundle slice B) */
    version?: number;
  } = $props();

  const model = $derived.by(() => { void version; return buildMatrix(Object.values(DECKS) as never[], decks as string[], heatCeiling); });

  /** Layout order: gentlest first, so the grid reads as a descent. */
  const ORDER = ['spark', 'closer', 'slowburn', 'curious', 'afterdark', 'inferno', 'extreme'];
  const rows = $derived(
    ORDER.map((id) => model.rows.find((r) => r.id === id)).filter(Boolean) as typeof model.rows,
  );

  let track = $state<HTMLDivElement | null>(null);
  let innerTrack = $state<HTMLDivElement | null>(null);
  let dragging = $state(false);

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

  function onPointerDown(e: PointerEvent) {
    dragging = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    heatCeiling = levelAt(e.clientX) as HeatLevel;
  }
  function onPointerMove(e: PointerEvent) {
    if (!dragging) return;
    heatCeiling = levelAt(e.clientX) as HeatLevel;
  }
  function onPointerUp(e: PointerEvent) {
    dragging = false;
    (e.currentTarget as HTMLElement).releasePointerCapture?.(e.pointerId);
  }
  function onKey(e: KeyboardEvent) {
    const next = stepCeiling(heatCeiling, e.key);
    if (next !== heatCeiling) {
      e.preventDefault();
      heatCeiling = next as HeatLevel;
    }
  }

  const edgePct = $derived(`${(heatCeiling / 10) * 100}%`);
  const maxLevel = $derived(Math.max(1, ...model.perLevel));
</script>

<div class="mx" class:compact data-testid="heat-matrix">
  <p class="mx-line" data-testid="eligible-count">
    <b>{model.awake}</b> awake tonight · {model.total} in the box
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
    <div class="mx-rows">
      {#each rows as row (row.id)}
        <button
          type="button"
          class="mx-row"
          class:off={!row.on}
          data-testid="matrix-row-{row.id}"
          aria-pressed={row.on}
          disabled={locked}
          onclick={() => onToggle(row.id as DeckId)}
        >
          <span class="mx-name">
            <i style="background:var(--deck-{row.id})"></i>{row.name}
            <!-- the ratio only earns its space when it explains a partial deck: 67/200 says 'part of Inferno is
                 awake'. For a fully-awake deck it was noise that clipped the name at 360px. -->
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
      aria-valuetext="edge {heatCeiling} of 10, {model.awake} cards awake"
      aria-describedby="mx-summary"
      data-testid="heat-matrix-track"
      onpointerdown={onPointerDown}
      onpointermove={onPointerMove}
      onpointerup={onPointerUp}
      onpointercancel={onPointerUp}
      onkeydown={onKey}
    >
      <div class="mx-rail-inner" bind:this={innerTrack} style="--edge-pct:{edgePct}">
        {#if compact}
          <div class="mx-hist" aria-hidden="true">
            {#each model.perLevel as count, i}
              <span class="mx-bar" class:past={i + 1 > heatCeiling} style="height:{Math.max(2, Math.round((count / maxLevel) * 16))}px"></span>
            {/each}
          </div>
        {/if}
        <div class="mx-handle" style="left:{edgePct}">{heatCeiling}</div>
      </div>
    </div>
  </div>

  {#if compact && locked}
    <!-- A fixed vibe owns its deck. Under R1 the chips are behind a disclosure, which would mean inviting a
         tap that reveals seven DISABLED chips — the "panel of dead controls" this whole change is meant to
         remove, moved one tap deeper. So there is no control here at all: the deck line above already says
         which deck the vibe picked. -->
    <p class="mx-locked" data-testid="decks-locked">deck fixed by this vibe</p>
  {:else if compact && decksCollapsed}
    <details class="mx-decks" data-testid="decks-disclosure">
      <summary><span>decks · {model.decksOn} of {model.decksTotal} on</span></summary>
      <div class="mx-chips" role="group" aria-label="Decks in play">
        {#each rows as row (row.id)}
          <button
            type="button"
            class="mx-chip"
            class:off={!row.on}
            data-testid="matrix-row-{row.id}"
            aria-pressed={row.on}
            onclick={() => onToggle(row.id as DeckId)}
            style="--c:var(--deck-{row.id}); --bands:{Math.max(3, Math.min(6, Math.round(row.total / 100) + 2))}"
          >
            <i aria-hidden="true"></i>{row.name}{#if row.on && row.awake < row.total}<em>{row.awake}/{row.total}</em>{/if}
          </button>
        {/each}
      </div>
    </details>
  {:else if compact}
    <div class="mx-chips" role="group" aria-label="Decks in play">
      {#each rows as row (row.id)}
        <button
          type="button"
          class="mx-chip"
          class:off={!row.on}
          data-testid="matrix-row-{row.id}"
          aria-pressed={row.on}
          onclick={() => onToggle(row.id as DeckId)}
          style="--c:var(--deck-{row.id}); --bands:{Math.max(3, Math.min(6, Math.round(row.total / 100) + 2))}"
        >
          <i aria-hidden="true"></i>{row.name}{#if row.on && row.awake < row.total}<em>{row.awake}/{row.total}</em>{/if}
        </button>
      {/each}
    </div>
  {/if}

  <p class="mx-legend">left of the light is awake · hatched sleeps past your edge · tap a deck to add or drop it</p>
  <p class="mx-summary" id="mx-summary" aria-live="polite">{model.summary}</p>
</div>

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
    color: var(--ink-dim, #a49bb8);
  }
  .mx-line b {
    font: 600 19px/1 var(--serif, Georgia, serif);
    color: var(--ink, #f2efff);
    margin-right: 3px;
  }
  .mx-line .none { color: var(--good, #7ec98a); }
  .mx-hero b {
    font: 600 30px/1 var(--serif, Georgia, serif);
    letter-spacing: -0.5px;
    margin-right: 5px;
  }
  .mx-hero span,
  .mx-side span {
    font-size: 11px;
    color: var(--ink-dim, #a49bb8);
  }
  .mx-side {
    text-align: right;
  }
  .mx-side b {
    display: block;
    font-size: 13px;
  }
  .mx-side b.none {
    color: var(--good, #7ec98a);
  }

  .mx-gridwrap {
    position: relative;
    padding: 10px 10px 6px;
    border-radius: 14px;
    background: linear-gradient(180deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.02));
    border: 1px solid rgba(255, 255, 255, 0.1);
    overflow: hidden;
  }

  /* the visual layer: never a pointer target */
  .mx-overlay {
    position: absolute;
    left: 10px;
    right: 10px;
    top: 8px;
    bottom: 46px;
    /* 74px label column + the 8px row gap = where the first cell actually starts. Using 74 here shifted
       the edge and the ticks a whole column left of the cells. */
    padding-left: 82px;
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
    padding-left: 82px;
    box-sizing: border-box;
    cursor: ew-resize;
    touch-action: none;
    z-index: 3;
    outline: none;
  }
  .mx-rail:focus-visible .mx-handle {
    box-shadow: 0 0 0 3px rgba(255, 217, 168, 0.55), 0 0 20px rgba(255, 122, 61, 0.9);
  }
  .mx-plane {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 66px;
    pointer-events: none;
    background: linear-gradient(
      90deg,
      transparent,
      rgba(255, 122, 61, 0.18) 42%,
      rgba(255, 82, 115, 0.2) 58%,
      transparent
    );
    filter: blur(1px);
  }
  .mx-edge {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    margin-left: 2px;
    border-radius: 2px;
    pointer-events: none;
    background: linear-gradient(
      180deg,
      rgba(255, 217, 168, 0.15),
      var(--ember, #ff7a3d) 22%,
      var(--pink, #ff5273) 78%,
      rgba(255, 82, 115, 0.12)
    );
    box-shadow: 0 0 12px rgba(255, 122, 61, 0.7), 0 0 30px rgba(255, 82, 115, 0.3);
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
    background: radial-gradient(circle at 34% 30%, #ffd9a8, var(--ember, #ff7a3d) 55%, #b8410f);
    box-shadow: 0 0 0 4px rgba(255, 122, 61, 0.16), 0 0 18px rgba(255, 122, 61, 0.65);
  }

  .mx-rows {
    position: relative;
    z-index: 2;
  }
  .mx-row {
    display: grid;
    grid-template-columns: 74px 1fr;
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
    font-size: 10px;
    color: var(--ink-dim, #a49bb8);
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
    font-size: 9px;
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
    padding: 8px 10px 6px;
  }
  .mx.compact .mx-rail {
    height: 44px;
  }
  .mx.compact .mx-legend { display: none; }
  .mx.compact .mx-hist {
    bottom: 8px;
    height: 44px;
    opacity: 0.75;
  }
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
  .mx-ticks {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 2px;
    white-space: nowrap;
    overflow: hidden;
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    gap: 3px;
    font-size: 8.5px;
    color: rgba(255, 255, 255, 0.35);
    text-align: center;
  }
  .mx-ticks .on {
    color: var(--ember, #ff7a3d);
    font-weight: 700;
  }

  .mx-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 6px 10px;
    font-size: 9.5px;
    color: rgba(255, 255, 255, 0.42);
    letter-spacing: 0.04em;
  }
  /* the distribution behind the rail: ten bars, the ones past your edge hatched */
  .mx-hist {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 6px;
    height: 22px;
    display: grid;
    grid-template-columns: repeat(10, 1fr);
    align-items: end;
    gap: 2px;
    pointer-events: none;
    opacity: 0.3;
  }
  .mx-bar {
    display: block;
    border-radius: 2px 2px 0 0;
    background: rgba(255, 255, 255, 0.16);
  }
  .mx-bar.past {
    background: repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.1) 0 2px, rgba(255, 255, 255, 0.02) 2px 4px);
  }

  /* deck chips: one 44px strip instead of seven 44px rows (308px -> 44px) */
  .mx-locked {
    margin: 0;
    min-height: 44px;
    display: flex;
    align-items: center;
    font-size: 11.5px;
    color: rgba(255, 255, 255, 0.42);
  }

  .mx-decks > summary {
    list-style: none;
    min-height: 44px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    color: var(--ink-dim, #a49bb8);
    cursor: pointer;
  }
  .mx-decks > summary::-webkit-details-marker { display: none; }
  .mx-decks > summary::after { content: '▾'; font-size: 9px; opacity: 0.7; }
  .mx-decks[open] > summary::after { content: '▴'; }
  .mx-decks > .mx-chips { margin-top: 4px; }

  .mx-chips {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scrollbar-width: none;
    padding-bottom: 2px;
    /* UI audit 2026-12-10 #7: the chip row clips at the right edge with no affordance — a couple
       cannot see that more decks live behind the clip. Same mask grammar as Setup's rail row. */
    mask-image: linear-gradient(to right, #000 calc(100% - 24px), transparent 100%);
  }
  .mx-chips::-webkit-scrollbar { display: none; }
  .mx-chip {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 0 11px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.05);
    color: var(--ink, #f2efff);
    font: 600 12px/1 inherit;
    white-space: nowrap;
    cursor: pointer;
  }
  /* A dot said only "colour". A stack says "cards, and this many": one hairline per 100 cards, so Spark is
     thin and Extreme is six bands deep. It keeps the chip's label (which a proportional bar cannot: at
     34px wide "Slow Burn" wraps and overflows), so the control stays legible while the glyph carries size. */
  .mx-chip i {
    width: 11px;
    height: calc(var(--bands) * 3.5px);
    border-radius: 2px;
    background: repeating-linear-gradient(
      to bottom,
      var(--c) 0 2px,
      transparent 2px 3.5px
    );
    filter: drop-shadow(0 0 4px var(--c));
    flex: none;
  }
  .mx-chip em {
    font-style: normal;
    font-size: 10px;
    opacity: 0.7;
  }
  .mx-chip.off {
    opacity: 0.45;
    border-style: dashed;
  }
  .mx-chip.off i {
    opacity: 0.35;
    filter: none;
  }

  .mx-legend {
    margin: 0;
    font-size: 10px;
    color: rgba(255, 255, 255, 0.42);
    letter-spacing: 0.02em;
  }
  .mx-key i {
    display: inline-block;
    width: 11px;
    height: 7px;
    border-radius: 2px;
    margin-right: 3px;
    vertical-align: middle;
    border: 1px solid rgba(255, 255, 255, 0.18);
  }
  .mx-key .k-awake {
    background: var(--ember, #ff7a3d);
  }
  .mx-key .k-asleep {
    background: repeating-linear-gradient(
      45deg,
      rgba(255, 255, 255, 0.3) 0 2px,
      rgba(255, 255, 255, 0.08) 2px 4px
    );
  }
  .mx-key .k-off {
    border-style: dashed;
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
      grid-template-columns: 58px 1fr;
      gap: 6px;
    }
    .mx-rail {
      padding-left: 64px; /* 58 label + 6 gap */
    }
    .mx-overlay {
      padding-left: 64px;
    }

    .mx-name {
      font-size: 9px;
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
</style>
