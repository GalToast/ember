<script lang="ts">
  import { MODES, type Mode } from '../lib/game.svelte';
  import type { HeatLevel } from '../lib/schema';

  // Remember the ceiling the user had before a vibe check auto-lifted it, so switching
  // to a vibe that does not need the lift restores that value instead of ratcheting.
  // If the user manually moves the slider away from 8 while a lift vibe is active, that
  // is explicit user control and the pre-lift value is not restored later.
  // Fred GO 2026-12-15 (#8499): lift to 8, not deck-min 7 — staged art is levels 8-10 only.
  let boostedFrom = 0;
  function selectVibe(m: { id: Mode }) {
    setMode(m.id);
    const lift = m.id === 'extreme' || m.id === 'mindfuck';
    warn = lift || m.id === 'inferno';
    if (lift && heatCeiling < 8) {
      if (!ceilingRaised) boostedFrom = heatCeiling;
      heatCeiling = 8;
      ceilingRaised = true;
    } else if (!lift) {
      if (ceilingRaised && heatCeiling === 8 && boostedFrom) heatCeiling = boostedFrom as HeatLevel;
      ceilingRaised = false;
      boostedFrom = 0;
    }
  }
  // Extracted from Setup.svelte (#19 slice 2): the vibe strip + deckline.
  // mode/heatCeiling/ceilingRaised/warn are $bindable (Setup owns the
  // matrix/go-row that also write them); setMode is App's via Setup props.
  let {
    mode = $bindable(),
    heatCeiling = $bindable(),
    ceilingRaised = $bindable(),
    warn = $bindable(),
    customDecks,
    deckSummary,
    modeName,
    returningLine,
    waitingLine,
    setMode,
  }: {
    mode: Mode;
    heatCeiling: HeatLevel;
    ceilingRaised: boolean;
    warn: boolean;
    customDecks: boolean;
    deckSummary: string;
    modeName: string;
    returningLine: string | null;
    waitingLine: string | null;
    setMode: (m: Mode) => void;
  } = $props();
  let strip = $state<HTMLElement | null>(null);
  function scrollModes() { strip?.scrollBy({ left: Math.round(strip.clientWidth * 0.8), behavior: 'smooth' }); }
</script>

<section class="picker" data-testid="modes">
  <div class="phead">
    <span class="sec-label">Pick a vibe</span>
    <span class="dim tiny">the vibe picks your decks</span>
  </div>
    <!-- VIBES AS A STRIP (2026-11-28): the 2x2 tile grid cost 215px of a 746px screen — the single
         biggest reason the page scrolled. A horizontal snap-strip keeps every tile, every testid and every
         handler, costs ~66px, and is a thumb gesture instead of a reading task. Selection follows the
         centred card, so swiping IS choosing. -->
    <div class="modes-wrap">
    <div class="modes" bind:this={strip}>
      {#each MODES as m, idx (m.id)}
        {#if idx === 3}
          <button class="vibe-more" type="button" data-testid="vibe-more" aria-label="More vibes" onclick={scrollModes}>›<small>4th</small></button>
        {/if}
        <button
          class="mode"
          class:on={mode === m.id && !customDecks}
          class:deep={m.id === 'extreme' || m.id === 'mindfuck'}
          data-mode={m.id}
          data-testid="mode-{m.id}"
          aria-pressed={mode === m.id && !customDecks}
          onclick={() => selectVibe(m)}
        >
          <span class="m-top">
            <span class="m-name">{m.name}</span>
            {#if mode === m.id && !customDecks}<span class="m-check" aria-hidden="true">✓</span>{/if}
          </span>
          <span class="m-blurb dim">{m.blurb}</span>
        </button>
      {/each}
    </div>
    </div>
  <p class="deckline dim" data-testid="deck-summary">
    {#if customDecks}
      <span class="custom-flag">Your decks</span> {deckSummary}
      <button class="linkbtn" data-testid="back-to-vibe" onclick={() => selectVibe({ id: mode })}>back to {modeName}</button>
    {:else}
      Tonight: {deckSummary}
    {/if}
    {#if ceilingRaised}<span data-testid="ceiling-raised-note"> · heat ceiling raised to {heatCeiling} to match</span>{/if}
  </p>
  {#if returningLine || waitingLine}<p class="returning-line dim" data-testid="setup-returning">{returningLine}{#if returningLine && waitingLine} · {/if}{#if waitingLine}<span data-testid="setup-waiting">{waitingLine}</span>{/if}</p>{/if}
</section>

<style>
  /* ITEM 1: the vibe tiles are the ONE primary selector; the deck pills live under
     "Advanced" below them. */
  .picker { width: min(92vw, 480px); display: flex; flex-direction: column; gap: 8px; }
  .phead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .sec-label { font-size: 12px; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ember-soft); }
  .tiny { font-size: 12.5px; line-height: 1.35; } /* was 11.5px: below the 12px mobile floor */
  /* horizontal snap strip: 215px -> ~66px, and swiping selects */
  .modes-wrap { position: relative; width: 100%; }
  .vibe-more { display: none; }
  .modes { display: flex; gap: 7px; width: 100%; overflow-x: auto; overscroll-behavior-x: contain;
    scroll-snap-type: x proximity; padding: 2px 2px 0; scrollbar-width: none;
    /* P0 (6308): the horizontal strip must never end in a hard mid-word slice. Fade the
       last 28px so a partly-visible card reads as a swipe affordance, not a clipped word. */
    -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 48px), transparent 100%);
    mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 48px), transparent 100%);
    -webkit-overflow-scrolling: touch; }
  .modes::-webkit-scrollbar { display: none; }
  /* Fred pick B (2026-12-26): a 24px+ sliced 4th tile under the fade read as a broken black box.
     Three full tiles + an explicit 84px ember '› 4th' cue button (80px at <=340px), no fade mask;
     tapping scrolls to the remaining vibes. Same row height, so the one-screen contract holds. */
  @media (max-width: 480px) {
    .modes { mask-image: none; -webkit-mask-image: none; gap: 6px; }
    .modes > .mode { width: calc((100% - 24px - 92px) / 3); padding: 6px 9px; }
    .modes > .mode .m-name { font-size: 14px; }
    .vibe-more {
      display: flex; flex: 0 0 100px; min-height: 58px; border-radius: var(--r-sm);
      border: 1px solid rgba(255, 159, 104, 0.55); background: rgba(255, 122, 61, 0.14);
      color: var(--ember); flex-direction: column; align-items: center; justify-content: center;
      gap: 2px; font: 700 17px/1 system-ui, sans-serif; scroll-snap-align: start;
    }
    .vibe-more small { font: 700 9px/1 system-ui, sans-serif; }
  }
  @media (max-width: 340px) {
    .modes > .mode { width: calc((100% - 24px - 88px) / 3); padding: 5px 6px; }
    .modes > .mode .m-name { font-size: 12.5px; }
    .vibe-more { flex: 0 0 96px; font-size: 15px; }
  }
  /* Width is free in a horizontal scroller; height is not. So the blurbs get room sideways instead of
     being clamped to "easy, warm…" — and the tile keeps its height, because the page budget is exact. */
  .modes > .mode { flex: 0 0 auto; width: 136px; scroll-snap-align: start; padding: 6px 10px; }
  .modes > .mode.deep { grid-column: auto; flex-direction: column; align-items: flex-start; gap: 2px; }
  /* Short screens (<=660px tall, e.g. 320x568): height is the scarce axis, so the strip
     becomes one row of compact pills with no blurbs - every vibe is reachable, nothing
     is cut mid-word. The default strip (with blurbs) is untouched above this height. */
  @media (max-height: 660px) {
    .modes { gap: 6px; }
    .modes > .mode { width: calc((100% - 24px - 92px) / 3); min-width: 0; padding: 7px 5px; align-items: center; }
    .modes > .mode .m-name { font-size: 11px; letter-spacing: 0.02em; white-space: nowrap; }
    .modes > .mode .m-blurb { display: none; }
    .modes > .mode .m-top { justify-content: center; gap: 3px; }
    .modes > .mode .m-check { display: none; }
  }
  @media (max-width: 340px) and (max-height: 660px) {
    .modes > .mode { width: calc((100% - 24px - 88px) / 3); min-width: 0; }
    .vibe-more { flex: 0 0 96px; min-height: 44px; }
  }
  .mode {
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    min-width: 84px; /* device walk 2026-12-25: no shrink-floor on the BASE rule = the 4th
       tile became vertical letter garbage at 390px. With 84px all four fit at 390 (4x84+3x7=357);
       at 320px the strip scrolls with a readable peek instead of garbage. */
    padding: 12px 16px; border-radius: var(--r-sm);
    background: var(--glass); border: 1px solid var(--edge);
    text-align: left; min-height: 58px;
    transition: all 0.25s var(--spring);
  }
  .mode:active { transform: scale(0.97); }
  .mode:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .mode.on {
    background: linear-gradient(135deg, rgba(255, 122, 61, 0.2), rgba(255, 82, 115, 0.18));
    border-color: var(--ember);
    box-shadow: 0 0 28px rgba(255, 122, 61, 0.18);
  }
  .mode.on .m-name { color: var(--ink); }
  .mode.on .m-blurb { color: var(--ink-dim); }
  /* mode-specific accent colors: each mode has its own temperature */
  .mode[data-mode="chill"].on { border-color: rgba(74, 158, 255, 0.5); box-shadow: 0 0 28px rgba(74, 158, 255, 0.12); }
  .mode[data-mode="mixup"].on { border-color: var(--ember); box-shadow: 0 0 28px rgba(255, 122, 61, 0.18); }
  .mode[data-mode="heat"].on { border-color: rgba(255, 61, 110, 0.5); box-shadow: 0 0 28px rgba(255, 61, 110, 0.15); }
  .mode[data-mode="inferno"].on { border-color: rgba(255, 61, 110, 0.6); box-shadow: 0 0 32px rgba(255, 61, 110, 0.22); animation: infernoPulse 2s ease-in-out infinite; }
  @keyframes infernoPulse {
    0%, 100% { box-shadow: 0 0 32px rgba(255, 61, 110, 0.22); }
    50% { box-shadow: 0 0 44px rgba(255, 61, 110, 0.35); }
  }
  .m-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
  /* MEASURED 2026-11-28: with five vibes the 2-column grid left the fifth tile alone in an orphan row
     (and 4+1 on the wide layout). The extreme deck spans the full row instead: the asymmetry is
     deliberate — the width itself reads as "this is the deep end" — and it removes the dangling tile
     without touching any other tile's size. Row layout so the name and its constraint sit side by side. */
  .mode.deep {
    grid-column: 1 / -1;
    flex-direction: row; align-items: center; justify-content: space-between; gap: 12px;
    border-color: rgba(255, 122, 61, 0.35);
    background: linear-gradient(100deg, rgba(255,122,61,0.10), rgba(255,82,115,0.05)), var(--glass);
  }
  .mode.deep .m-top { width: auto; gap: 8px; }
  .mode.deep .m-blurb { text-align: right; }
  /* Kick 2026-12-18 item 4: an UNSELECTED deep tile must not wear the selected ember border/gradient. */
  .mode.deep:not(.on) { border-color: var(--edge); background: var(--glass); }
  .m-check { color: var(--ember); font-size: 13px; line-height: 1; flex: none; }
  .m-name { font-weight: 700; font-size: clamp(14px, 1.9vmin, 16px); letter-spacing: 0.02em; }
  .m-blurb { font-size: clamp(11px, 1.5vmin, 12.5px); line-height: 1.3; }

  /* S23 play-test defect 2 (2026-11-10): the wrapping flex row landed 3/2/1 at density
     480 and left 'Inferno 200' alone + dimmed on its own line, reading as DISABLED.
     Fixed grid: 2 columns on every phone width (6 decks = clean 3 rows), desktop keeps
     the roomy auto layout. The dimmed state now also keeps an explicit disabled style so
     .off never looks like a rendering accident. */
  /* ITEM 1: the deck summary line under the vibe tiles. */
  .returning-line { font-size: 12.5px; line-height: 1.35; text-align: center; margin: 0; color: var(--ember-soft); }
  .deckline { font-size: 12.5px; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; text-align: center; }
  .custom-flag { color: var(--ember-soft); font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; font-size: 11px; }
  .linkbtn {
    display: inline-flex; align-items: center; min-height: 44px;
    background: none; border: none; color: var(--ember-soft); cursor: pointer;
    font-size: 12.5px; text-decoration: underline; text-underline-offset: 3px; padding: 2px 4px;
  }
  .linkbtn:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }

@media (min-width: 1000px) {
    .picker { width: min(92vw, 860px); }
  }

@media (min-height: 661px) {
    .mode { padding: 9px 12px; gap: 1px; }
    /* one line of blurb per vibe: the full text stays in the DOM for screen readers/tests,
       the tile just stops charging 2 lines of height for it */
    .m-blurb { display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  }

@media (max-height: 460px) {
    .m-blurb { display: none; }
    .mode { padding: 7px 9px; }
  }

@media (max-height: 780px) {
    .picker .deckline { display: none; }
    .deckline { display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  }

@media (max-width: 480px) {
    .modes > .mode { width: calc((100% - 38px) / 3); min-width: 0; }
  }

@media (max-height: 660px) {
    .modes > .mode { width: calc((100% - 38px) / 3); min-width: 0; padding: 3px 9px; } /* #10: same 24px tile-4 peek arithmetic as the max-width:480 rule above (was fixed 108px: peek4 measured -51px at 320px). Vertical padding 6px->3px reclaims the +5px tile height the narrower width costs (blurb wraps one more line) — tap-targets @320x568 has zero slack (measured fail by exactly 5px before this shave). */
    /* Short-height: vibe blurbs clamp to one line (titles still name every
       vibe) — the second blurb line cost ~19px at font_scale 1.3. */
    .mode .m-blurb { display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  }

@media (max-height: 660px) and (max-width: 480px) {
    /* Short portrait phones (e.g. 320x568 at font_scale 1.3): flex:1 1 0 shrank the six tiles to
       44px and made "Extreme"/"Mindfuck" paint over each other (makeover audit 2026-12-23).
       Keep each tile at least as wide as its label; the strip already scrolls horizontally with
       a fade mask, so the fourth tile stays a peek affordance instead of overlapping neighbours. */
    .modes > .mode { flex: 0 0 auto; min-width: max-content; }
  }

@media (max-height: 480px) and (min-width: 640px) {
    /* Landscape grid cell, not the 480px phone column: size to the track so the last vibe tile
       cannot slide under the right-column Start button. */
    .picker { grid-area: strip; width: 100%; max-width: 100%; min-width: 0; }
    .deckline { font-size: 11px; }
    .modes > .mode { padding: 5px 4px; min-width: auto; }
    .modes > .mode .m-name { font-size: 10.5px; }
  }
  /* 8/10->10/10 polish (next-wave item 2, 2026-12-25): at phone widths the snap-strip can still
     end mid-tile — the "vibe chip sliver at 390" the whole-app re-grade counts as a gap. Wrap to
     a 3+3 grid at <=430px so every tile is fully visible and no sliver is possible; the desktop
     strip (scroll-snap + fade affordance) is untouched. */
  @media (max-width: 430px) {
    /* Boundary-aligned strip (v2 of the sliver fix): exactly 3 tiles per view (gap 7px x2 =
       14px), so the resting scroll position clips at tile edges, never mid-tile (the sliver);
       single-row height is preserved so 320x568 setup still fits without scrolling (the
       tap-targets gate that caught v1's 2-row wrap). */
    .mode { flex: 0 0 calc((100% - 14px) / 3); }
  }
  /* FRED PICK B (2026-12-26), appended LAST so source order wins over all earlier .mode /
     max-height / max-width rules: 3 full tiles + a dedicated ember '› 4th' cue, no fade,
     no sliced 4th card. Same one-row height; cue is fully inside the strip at 390/360/320. */
  @media (max-width: 480px) {
    .modes { mask-image: none; -webkit-mask-image: none; gap: 6px; padding-right: 2px; }
    .modes > .mode { flex: 0 0 calc((100% - 24px - 92px) / 3); width: auto; min-width: 0; padding: 6px 9px; }
    .modes > .mode .m-name { font-size: 14px; }
    .vibe-more {
      display: flex; flex: 0 0 100px; min-height: 58px; border-radius: var(--r-sm);
      border: 1px solid rgba(255, 159, 104, 0.55); background: rgba(255, 122, 61, 0.14);
      color: var(--ember); flex-direction: column; align-items: center; justify-content: center;
      gap: 2px; font: 700 17px/1 system-ui, sans-serif; scroll-snap-align: start;
    }
    .vibe-more small { font: 700 9px/1 system-ui, sans-serif; }
  }
  @media (max-width: 340px) {
    .modes > .mode { flex: 0 0 calc((100% - 24px - 88px) / 3); padding: 5px 6px; }
    .modes > .mode .m-name { font-size: 12.5px; }
    .vibe-more { flex: 0 0 96px; font-size: 15px; }
  }
</style>
