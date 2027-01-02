<script lang="ts">
  import { MODES, type Mode } from '../lib/game.svelte';
  import type { HeatLevel } from '../lib/schema';
  import { haptics } from '../lib/haptics';

  // Remember the ceiling the user had before a vibe check auto-lifted it, so switching
  // to a vibe that does not need the lift restores that value instead of ratcheting.
  // If the user manually moves the slider away from 8 while a lift vibe is active, that
  // is explicit user control and the pre-lift value is not restored later.
  // Fred GO 2026-12-15 (#8499): lift to 8, not deck-min 7 — staged art is levels 8-10 only.
  let boostedFrom = 0;
  function selectVibe(m: { id: Mode }) {
    if (m.id !== mode || customDecks) haptics.vibe(m.id);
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
  const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function scrollModes() { if (strip) strip.scrollBy({ left: Math.round(strip.clientWidth * 0.8), behavior: reducedMotion() ? 'auto' : 'smooth' }); }
  // Overflow UI: a returning user's selected vibe (e.g. Extreme/Mindfuck)
  // sat off-strip with no cue it was chosen. Bring it into view on mount,
  // instantly (never a smooth glide, reduced-motion or not).
  // Only scroll when the tile is actually clipped: the old unconditional
  // `offsetLeft - 2` also dragged a fully visible tile (Mixup, tile 2) to the
  // left edge, hiding Chill and pulling Inferno into the first frame — fails
  // the vibe-strip contract (tile 5 must start past the strip edge).
  $effect(() => {
    const el = strip?.querySelector<HTMLElement>('.mode.on');
    if (!el || !strip) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    const viewLeft = strip.scrollLeft;
    const viewRight = viewLeft + strip.clientWidth - 2;
    if (left < viewLeft + 2) strip.scrollLeft = Math.max(0, left - 2);
    else if (right > viewRight) strip.scrollLeft = right - strip.clientWidth + 2;
  });
</script>

<section class="picker" data-testid="modes">
  <div class="phead">
    <span class="sec-label">Pick a vibe</span>
  </div>
    <!-- VIBES AS A STRIP (2026-11-28): the 2x2 tile grid cost 215px of a 746px screen — the single
         biggest reason the page scrolled. A horizontal snap-strip keeps every tile, every testid and every
         handler, costs ~66px, and is a thumb gesture instead of a reading task. Selection follows the
         centred card, so swiping IS choosing. -->
    <div class="modes-wrap">
    <div class="modes" bind:this={strip}>
      {#each MODES as m, idx (m.id)}
        {#if idx === 4}
          <button class="vibe-more" type="button" data-testid="vibe-more" aria-label="Show 3 more vibes: Inferno, Extreme, and Mindfuck" onclick={scrollModes}><span>More</span><small>3 vibes ›</small></button>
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
  .sec-label { font-size: 13.5px; font-weight: 700; color: var(--ink); }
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
  /* Width is free in a horizontal scroller; height is not. So the blurbs get room sideways instead of
     being clamped to "easy, warm…" — and the tile keeps its height, because the page budget is exact. */
  .modes > .mode { flex: 0 0 auto; width: 136px; scroll-snap-align: start; padding: 6px 10px; }
  .modes > .mode.deep { flex-direction: column; align-items: flex-start; gap: 2px; }
  /* Short screens (<=660px tall, e.g. 320x568): height is the scarce axis, so the strip
     becomes one row of compact pills with no blurbs - every vibe is reachable, nothing
     is cut mid-word. The default strip (with blurbs) is untouched above this height. */
  @media (max-height: 660px) {
    .modes > .mode .m-blurb, .modes > .mode .m-check { display: none; }
    .modes > .mode .m-top { justify-content: center; }
  }
  .mode {
    position: relative;
    display: flex; flex-direction: column; align-items: flex-start; gap: 2px;
    min-width: 84px; /* device walk 2026-12-25: no shrink-floor on the BASE rule = the 4th
       tile became vertical letter garbage at 390px. With 84px all four fit at 390 (4x84+3x7=357);
       at 320px the strip scrolls with a readable peek instead of garbage. */
    padding: 12px 16px; border-radius: 0;
    /* Direction B: text tabs, not cards. Sizes stay (44px tap floor); only the box goes. */
    background: transparent; border: 0; border-bottom: 1px solid transparent;
    text-align: left; min-height: 48px;
    transition: transform 0.38s var(--spring-pop), color 0.2s ease;
  }
  @media (hover: hover) { .mode:hover { transform: translateY(-1px); } .mode:hover .m-name { color: var(--ember-soft); } }
  .mode:active { transform: scale(0.93, 0.92); transition-duration: 0.08s; }
  /* r13p (setup jury x2: "tab underline uses a gradient glow rather than a pressed
     paper indicator"; r13j: name text-shadow glow): selection is INK, not neon.
     The chosen vibe's name is stamped (lit upper lip + dark lower), the underline
     is a matte inked rule with slight plate irregularity — no glow anywhere. */
  .mode.on .m-name { text-shadow: none; color: var(--ink); }
  .mode.on .m-top::after { box-shadow: none; }
  .mode.on .m-name { text-shadow: 0 -1px 0 rgba(255, 232, 190, 0.28), 0 1px 1px rgba(0, 0, 0, 0.75); }
  .mode:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  /* (.mode.on box reset lives in the [data-mode].on rule below) */
  .mode.on .m-name { color: var(--ink); }
  .mode.on .m-blurb { color: var(--ink-dim); }
  /* Direction B (2026-12-28): ONE accent - the per-mode temperatures are gone. */
  .mode[data-mode].on { border-color: transparent; border-bottom-color: transparent; box-shadow: none; }
  /* re-audit: short underline hugging the name itself (was stranded at the
     tile's bottom edge, detached from the label it marks) */
  .m-top { position: relative; }
  .mode.on .m-top::after { content: ''; position: absolute; left: 0; bottom: -5px; width: 28px; height: 2px; border-radius: 2px; background: var(--ember); box-shadow: 0 1px 0 rgba(0, 0, 0, 0.6); }
  .m-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; }
  /* MEASURED 2026-11-28: with five vibes the 2-column grid left the fifth tile alone in an orphan row
     (and 4+1 on the wide layout). The extreme deck spans the full row instead: the asymmetry is
     deliberate — the width itself reads as "this is the deep end" — and it removes the dangling tile
     without touching any other tile's size. Row layout so the name and its constraint sit side by side. */
  .mode.deep {
    grid-column: 1 / -1;
    flex-direction: row; align-items: center; justify-content: space-between; gap: 12px;
    border-color: transparent;
    background: transparent;
  }
  .mode.deep .m-top { width: auto; gap: 8px; }
  .mode.deep .m-blurb { text-align: right; }
  /* Kick 2026-12-18 item 4: an UNSELECTED deep tile must not wear the selected ember border/gradient. */
  .mode.deep:not(.on) { border-color: transparent; background: transparent; }
  .m-check { color: var(--ember); font-size: 13px; line-height: 1; flex: none; }
  .m-name { font-weight: 700; font-size: clamp(14px, 1.9vmin, 16px); letter-spacing: 0.02em; font-family: var(--font-display, Georgia, serif); }
  /* r13w: vibe NAMES set in the display serif (they are chapter headings, not menu
     items); blurbs stay in the UI voice for contrast. */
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

@media (max-height: 660px) {
    /* Short-height: 3px vertical padding reclaims the +5px the blurb wrap costs on 320x568;
       blurbs clamp to one line so every vibe title stays readable. */
    .modes > .mode { padding: 3px 9px; }
    .mode .m-blurb { display: -webkit-box; -webkit-line-clamp: 1; line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
  }

  @media (max-height: 480px) and (min-width: 640px) {
    /* Landscape grid cell, not the 480px phone column: size to the track so the last vibe tile
       cannot slide under the right-column Start button. */
    .picker { grid-area: strip; width: 100%; max-width: 100%; min-width: 0; }
    .deckline { font-size: 11px; }
    .modes > .mode { padding: 5px 4px; min-width: auto; min-height: 44px; }
    .modes > .mode .m-name { font-size: 11px; }
    .modes { mask-image: none; -webkit-mask-image: none; gap: 6px; }
    .modes > .mode { flex: 0 0 calc((100% - 18px - 90px)/3); min-width: 0; }
    .vibe-more { display: flex; flex: 0 0 90px; min-height: 44px; border: 0; border-radius: var(--r-sm); background: none; color: var(--ember); flex-direction: column; align-items: center; justify-content: center; gap: 2px; font: 700 14px/1 system-ui,sans-serif; }
    .vibe-more small { font: 700 9px/1 system-ui,sans-serif; }
  }
  /* FRED PICK B (2026-12-26), appended LAST so source order wins over all earlier .mode /
     max-height / max-width rules: 3 full tiles + a dedicated ember '› 4th' cue, no fade,
     no sliced 4th card. Same one-row height; cue is fully inside the strip at 390/360/320. */
  @media (max-width: 480px) {
    .modes { mask-image: none; -webkit-mask-image: none; gap: 6px; padding-right: 2px; }
    .modes > .mode { flex: 0 0 calc((100% - 24px - 108px) / 3); min-width: 0; padding: 6px 9px; }
    .modes > .mode .m-name { font-size: 14px; }
    .vibe-more { display: flex; flex: 0 0 116px; min-height: 58px; border-radius: var(--r-sm);
      border: 0; background: none; color: var(--ember);
      flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      font: 700 17px/1 system-ui,sans-serif; }
    .vibe-more small { font: 700 9px/1 system-ui,sans-serif; }
  }
  @media (max-width: 340px) {
    /* At 320x568@font-scale 1.3, 'Mindfuck' measures 73px; three tiles cannot hold it.
       Show 2 full tiles + 90px cue: labels stay inside their tiles with zero overlap. */
    .modes > .mode { flex: 0 0 calc((100% - 12px - 90px) / 2); padding: 5px 6px; }
    .modes > .mode:nth-child(3) { order: 3; }
    .modes > .mode:nth-child(n+4) { order: 4; }
    .vibe-more { order: 2; flex: 0 0 90px; font-size: 15px; }
  }
  /* Direction B follow-up: the blurb stays in the DOM (accessible name) but out of the box. */
  .mode .m-blurb { display: none; }
  /* the 4th cue joins the tabs instead of staying a box among them */
  .vibe-more { border: 0 !important; background: none !important; }
  /* Visual audit 2026-12-30: '› 4th' explained nothing. The cue now names what
     is hidden and reads as a button, not stray punctuation. */
  /* 2026-12-30 re-audit: the cue was a pill among plain-text tabs — a different
     visual species. It now wears the tab grammar exactly (bold name line,
     quiet small line, left-aligned, same padding); a dashed rule under the
     name is the only hint that it scrolls instead of selecting. */
  @media (max-width: 480px) {
    .vibe-more { border: 0 !important; background: none !important; border-radius: 0;
      color: var(--ink-dim); gap: 2px; padding: 6px 9px; align-items: flex-start;
      justify-content: flex-start; align-self: stretch; min-height: 48px; text-align: left; }
    .vibe-more span { font: 700 14px/1.15 system-ui, sans-serif; letter-spacing: 0.02em;
      white-space: nowrap; border-bottom: 1px dashed color-mix(in srgb, var(--ember) 65%, transparent);
      padding-bottom: 4px; }
    .vibe-more small { font: 600 11px/1.15 system-ui, sans-serif; color: var(--ink-dim); white-space: nowrap; }
    .vibe-more:active { transform: scale(0.97); }
    .vibe-more:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  }
  @media (max-width: 340px) {
    .vibe-more span { font-size: 12.5px; }
    .vibe-more small { font-size: 10.5px; }
  }
  /* Micro-polish 2026-12-30: the first row read as three clustered tabs plus a
     stranded wide cue (74/74/74/116px at 390). Near-equal columns instead:
     three tabs share what the 98px cue leaves, so the row scans as one strip.
     Tile 4 still starts past the strip edge (no sliced card). */
  @media (max-width: 480px) {
    .modes > .mode { flex: 0 0 calc((100% - 18px - 98px) / 3); }
    .vibe-more { flex: 0 0 98px; padding: 6px 6px; }
    .vibe-more span { font-size: 13px; }
    .vibe-more small { font-size: 10.5px; }
  }
  @media (max-width: 340px) {
    .modes > .mode { flex: 0 0 calc((100% - 12px - 90px) / 2); }
    .vibe-more { flex: 0 0 90px; }
  }
  /* Selected underline hugs the name (was floating ~8px below it). */
  .mode.on .m-top::after { bottom: -3px; }
  /* Final polish 2026-12-30: tab text sits on the column edge (was inset 9px
     from 'Pick a vibe'), the cue right-aligns to the opposite edge so the row
     is balanced, deckline joins the left column, section label quiets. */
  .sec-label { font-size: 12.5px; font-weight: 650; color: var(--ink-dim); }
  .deckline { justify-content: flex-start; text-align: left; }
  .m-top { justify-content: flex-start; gap: 6px; }
  @media (max-width: 480px) {
    .modes > .mode { padding-inline: 2px; }
    .vibe-more { padding-inline: 2px; align-items: flex-end; text-align: right; }
  }

  /* premium flourish (Fred 2026-12-30): the selected vibe wears the same
     jeweller's hairline as the name thread — gradient rule, cut diamond,
     travelling light — instead of a flat ember bar */
  .mode.on .m-top::after {
    left: 0; bottom: -4px; width: 100%; height: 2px; border-radius: 2px;
    background:
      linear-gradient(90deg, transparent, rgba(255,246,232,0.95) 50%, transparent) -40% 0 / 30% 100% no-repeat,
      linear-gradient(90deg, var(--p1), var(--ember-soft) 45%, var(--ember) 70%, var(--p2));
    box-shadow: 0 0 10px color-mix(in srgb, var(--ember) 60%, transparent);
    animation: vibe-sweep 5s ease-in-out infinite;
  }
  @keyframes vibe-sweep {
    0% { background-position: -40% 0, 0 0; }
    55%, 100% { background-position: 140% 0, 0 0; }
  }
  .mode.on .m-top::before {
    content: ''; position: absolute; left: 50%; bottom: -7px;
    width: 6px; height: 6px; z-index: 1;
    transform: translateX(-50%) rotate(45deg);
    background: linear-gradient(135deg, #fff3d6, var(--ember-soft) 55%, var(--ember));
    box-shadow: 0 0 10px color-mix(in srgb, var(--ember) 85%, transparent),
                inset 0 0 2px rgba(255,255,255,0.9);
  }
  @media (prefers-reduced-motion: reduce) {
    .mode.on .m-top::after { animation: none; }
  }
  /* Density pass 2026-12-30: the vibe row read sparse — bare names floating
     in wide columns, blurbs hidden. Each tab now carries its one-line blurb
     under the name (selected warms to ember-soft), filling the column and
     matching the two-line 'More vibes' cue height. Short screens keep the
     blurb hidden (height budget there is exact). */
  @media (height>660px) {
    .mode .m-blurb {
      display: block; margin-top: 5px; max-width: 100%;
      font-size: 11px; line-height: 1.25; white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis; color: var(--ink-dim);
    }
    .on .m-blurb { color: var(--ember-soft); }
  }

  /* Grade fix 2026-12-31 (setup 7.5): blurbs WRAP in full — the nowrap ellipsis
     cut every vibe to "levels 1-3 · eas…" on the first screen. Four first-row
     vibes (Chill/Mixup/Heat/All Cards) + the More cue share the strip width;
     Inferno/Extreme/Mindfuck scroll in behind the cue, unsliced. Text wraps
     at font-scale 1.3 instead of clipping; short screens keep blurbs hidden
     (height budget there is exact, names still whole). */
  @media (height>660px) {
    .mode .m-blurb {
      display: block; white-space: normal; overflow: visible;
      text-overflow: clip; -webkit-line-clamp: unset; line-clamp: unset;
      font-size: 10.5px; line-height: 1.32; overflow-wrap: break-word;
    }
  }
  @media (max-width: 480px) {
    .modes > * { order: 0; }
    /* 2026-12-31 merge repair (fontscale13-small 320x568@1.3): the 4-col basis (50.5px at
       320) cannot hold 'Mindfuck' (73px at font-scale 1.3) - the label painted outside its
       tile and over its neighbour at 320/360/390@1.3 (measured). min-width: min-content lets
       a tile grow only to its longest word; at 1.0 the first-row names fit the basis, so
       the grade-fix 4-across row is unchanged and off-strip masses scroll unclipped. */
    .modes > .mode { flex: 0 0 calc((100% - 24px - 72px) / 4); min-width: min-content; }
    /* r11: the check beside the selected name inflated the tile's min-content at font scale 1.3
       on 360 (name+gap+check = 74px), growing the first four tiles and pushing the 72px cue
       off the right edge ("Mor / 3 vibes"). The selected tile already reads by its ember
       underline + diamond + bright name; drop the check on phone width so tiles stay at
       their basis and the cue stays whole. Off-strip names still grow via min-content. */
    .modes > .mode .m-check { display: none; }
    .modes > .mode .m-name { font-size: 13px; letter-spacing: 0; line-height: 1.18; overflow-wrap: break-word; }
    .vibe-more { flex: 0 0 72px; }
    .vibe-more span { font-size: 12px; white-space: normal; }
    .vibe-more small { font-size: 10px; white-space: normal; }
  }
  @media (max-width: 340px) {
    .modes > .mode:nth-child(n), .modes > .vibe-more { order: 0; }
    .modes > .mode { flex: 0 0 calc((100% - 24px - 64px) / 4); padding-inline: 1px; }
    .modes > .mode .m-name { font-size: 12px; }
    .vibe-more { flex: 0 0 64px; }
    .vibe-more span { font-size: 11px; }
    .vibe-more small { font-size: 9px; }
  }
</style>
