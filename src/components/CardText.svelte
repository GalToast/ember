<script lang="ts">
  import Icon from './Icon.svelte';

  /**
   * Card prompt + speak scroll regions (extracted from Card.svelte, slice 5).
   * Owns the overflow tracking for both panels: each pane scrolls internally
   * (touch-action pan-y so residual overflow below the fit floor stays
   * scrollable inside the swipe-captured card) and shows a bottom fade only
   * while content is actually hidden below. The fit-to-card measurement in
   * Card.svelte still queries `.textscroll` / `.speak` — class names kept.
   */
  let {
    text,
    sizeClass,
    speak,
    level = 3,
  }: {
    text: string;
    sizeClass: string;
    speak?: string | undefined;
    level?: number;
  } = $props();

  /* v12 letterpress voice: Fraunces weight axis responds to heat (520 at H1 -> 880 at H10). */
  const heatWeight = $derived(484 + Math.max(0, Math.min(10, level)) * 36);

  // ---- prompt + speak overflow tracking ----
  // One sync function for both panels: "more below" = scrollable AND not already scrolled to the end.
  let textWrap = $state<HTMLElement | null>(null);
  let speakWrap = $state<HTMLElement | null>(null);
  let overflowing = $state(false);
  let speakOverflowing = $state(false);
  const moreBelow = (w: HTMLElement | null) => !!w && w.scrollHeight - w.scrollTop - w.clientHeight > 4;
  function syncOverflow() {
    const t = moreBelow(textWrap);
    if (t !== overflowing) overflowing = t;
    const s = moreBelow(speakWrap);
    if (s !== speakOverflowing) speakOverflowing = s;
    // The fit loop / chrome resize can grow the box after this read in the
    // same frame; re-check next frame so the fade never stays stale-true
    // against a fitted prompt (card-fit journey: more=true, gap=0).
    requestAnimationFrame(() => {
      const t2 = moreBelow(textWrap);
      if (t2 !== overflowing) overflowing = t2;
      const s2 = moreBelow(speakWrap);
      if (s2 !== speakOverflowing) speakOverflowing = s2;
    });
  }
  $effect(() => {
    // re-evaluate whenever the card content or its size class changes, and on resize/rotation
    // (the panel box changes without the copy changing; S24 capture 2026-12-22 showed a stale fade)
    const _text = text;
    const _cls = sizeClass;
    void _text; void _cls;
    const t = setTimeout(syncOverflow, 0);
    // The fit loop can settle after the timeout fires (sheet/absolute art change the measure
    // sequence); re-check on the next two frames so a fitted prompt never keeps a stale fade.
    const raf1 = requestAnimationFrame(() => requestAnimationFrame(syncOverflow));
    // The deal-in animation (0.8s) overflows transiently; every earlier sync races it. Re-check
    // after it settles so a fitted prompt never keeps a stale fade.
    const settle = setTimeout(syncOverflow, 1000);
    // Size changes (sheet reposition, --fit) can happen after the timeout/rAF; observe both panels
    // so the fade can never stay stale against a now-fitted box.
    const ro = new ResizeObserver(() => syncOverflow());
    if (textWrap) ro.observe(textWrap);
    if (speakWrap) ro.observe(speakWrap);
    window.addEventListener('resize', syncOverflow);
    // Card.svelte's fit loop re-runs its measure after resize/fonts and changes --fit without
    // a window resize; re-check the fades then so a fitted prompt does not keep a stale fade.
    const cardEl = textWrap?.closest('[data-testid="card"]');
    cardEl?.addEventListener('ember:card-fit', syncOverflow);
    return () => { clearTimeout(t); clearTimeout(settle); cancelAnimationFrame(raf1); ro.disconnect(); window.removeEventListener('resize', syncOverflow); cardEl?.removeEventListener('ember:card-fit', syncOverflow); };
  });
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -- scrollable prompt region: keyboard scroll needs focus (deliberate) -->
<div class="textscroll" class:more={overflowing} bind:this={textWrap} tabindex="0" role="region" aria-label="Card prompt"
     style="--heat-wght:{heatWeight}" onscroll={syncOverflow}>
  <p class="text {sizeClass}">{text}</p>
</div>

{#if speak}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -- scrollable speak region: keyboard scroll needs focus (deliberate) -->
  <aside class="speak" class:more={speakOverflowing} bind:this={speakWrap} tabindex="0" role="region" aria-label="Say this while it happens" onscroll={syncOverflow}>
    <div class="speak-label"><Icon name="truth" size={13} /> say this while it happens</div>
    <p>{speak}</p>
  </aside>
{/if}

<style>
  .text {
    font-family: var(--font-display);
    font-variation-settings: 'wght' var(--heat-wght, 580), 'SOFT' 55, 'WONK' 1, 'opsz' 72;
    font-weight: 580;
    /* Letterpress impression: the type is pressed INTO the stock - dark wall above,
       lit lip below - instead of floating on it with a single soft highlight.
       r13c: jurors want the impression DEEPER — a two-stop stack: pressed wall under
       the glyph + warm lit lip at the bottom edge of the letter. */
    text-shadow:
      0 2px 1px rgba(10, 4, 2, 0.55),
      0 -1px 0 rgba(255, 242, 214, 0.26),
      0 1px 0 rgba(0, 0, 0, 0.4);
    letter-spacing: 0;
    line-height: 1.24;
    /* Warm ivory ink on the dark plate, balanced rag: the prompt is the
       card's voice, set like a printed line rather than UI body text. */
    color: #f8eeda;
    text-wrap: balance;
    max-width: 34ch;
    margin-inline: auto;
    overflow-wrap: break-word;
    /* Prefer real hyphenation opportunities over an arbitrary mid-word break
       (device 2026-12-22: "thunderstorm-and-candles" split as "thunderstor|m-and-"). */
    /* device-walk 2026-12-25 (S23 @1.3): hyphens:auto broke words mid-line ("mat-ters",
       "thunderstorm-/and-candles at-/mosphere") and read as print, not voice. Manual
       hyphenation lets the fit loop scale whole words instead. */
    hyphens: manual;
    width: 100%;
    /* Centre the prompt in its scroll box when there is room; auto margins collapse
       to 0 under overflow, so nothing becomes unreachable (card-fit middle-band pin). */
    margin-block: auto;
  }
  .textscroll {
    position: relative;
    display: flex;
    flex-direction: column;
    /* explicit: residual overflow (below the fit floor) must stay touch-scrollable
       even though .card sets touch-action:none for swipe capture (S23 clip frame) */
    touch-action: pan-y;
    flex: 1 1 auto;
    /* min-height:0 (fontscale13 pin, support lane 8634): at font_scale 1.3
       the old 5.5em floor + flex min-content sizing let this panel outgrow
       the card (+129px measured); 0 lets it shrink and scroll internally.
       Wide layout was already 0 via the landscape rule below. */
    min-height: 0;
    width: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }
  .textscroll::-webkit-scrollbar { display: none; }
  .textscroll.more::after {
    content: '';
    /* sticky, not absolute: absolute inside the scroller scrolls with content */
    position: sticky;
    bottom: 0; left: 0; right: 0;
    flex: none; margin-top: -20px;
    height: 20px;
    pointer-events: none;
    /* Match the printed ink sheet, not --bg: a 40px pure-black fade blacked out
       the last prompt line (cardcraft jury: "text fading into the dark gradient"). */
    background: linear-gradient(to top, var(--shell-stock), transparent);
    opacity: 0;
    transition: opacity 0.15s ease;
  }
  .textscroll.more::after { opacity: 1; }
  .text::-webkit-scrollbar { display: none; }
  .text.xl { font-size: calc(clamp(27px, 6.4vmin, 66px) * var(--fit, 1)); }
  .text.lg { font-size: calc(clamp(25px, 5.4vmin, 54px) * var(--fit, 1)); }
  .text.md { font-size: calc(clamp(22px, 4.6vmin, 44px) * var(--fit, 1)); line-height: 1.22; }
  .text.sm { font-size: calc(clamp(20px, 4vmin, 36px) * var(--fit, 1)); line-height: 1.3; }
  .text.xs { font-size: calc(clamp(17px, 3.2vmin, 28px) * var(--fit, 1)); line-height: 1.3; }

  /* Wide-screen type (Card 10/10 pass): the desktop card is now a two-panel object with the
     prompt in a half-width sheet, so the old 43-84px display sizes overflowed the column. Tamed
     to a print-like 20-48px scale that fits the right-hand plate. */
  @media (min-width: 1024px) and (min-height: 700px) {
    .text.xl { font-size: calc(clamp(28px, 3.2vmin, 48px) * var(--fit, 1)); }
    .text.lg { font-size: calc(clamp(26px, 2.9vmin, 44px) * var(--fit, 1)); }
    .text.md { font-size: calc(clamp(24px, 2.6vmin, 40px) * var(--fit, 1)); }
    .text.sm { font-size: calc(clamp(22px, 2.4vmin, 36px) * var(--fit, 1)); }
    .text.xs { font-size: calc(clamp(20px, 2.2vmin, 32px) * var(--fit, 1)); }
    .speak p { font-size: calc(clamp(17px, 2.2vmin, 22px) * var(--fit, 1)); }
  }

  .speak {
    width: 100%;
    padding: clamp(10px, 1.6vmin, 15px) clamp(14px, 2.4vmin, 22px);
    /* Printed marginalia on the same ink plate: no rounded app-card box. */
    border-radius: 0;
    background: transparent;
    border-left: 1px solid color-mix(in srgb, var(--ember-soft) 65%, transparent);
    text-align: left;
    /* Secondary content yields to the prompt. 38% was still too generous on a 618px card: with
       prompt 203px + timer 112px + badges, the speak block had 138px for 88 chars and clipped
       mid-word with no cue. Cap tighter and let it scroll; the fade below applies when more content remains. */
    flex: 0 1 auto;
    min-height: 0; /* shrink+scroll at font_scale 1.3 instead of pushing out (see .textscroll) */
    /* 34% not 30% (2026-11-25): #app now reserves the S23's cutout (32.7dp), which cost the card
       34px of height and pushed the speak panel to a 14px clip on the pinned slowburn-006 card.
       The panel is the part that should grow — it is bounded by the 260-char fit envelope anyway —
       so the space comes from here rather than from weakening the ≤4px no-clip assertion. */
    max-height: 34%;
    overflow-y: auto;
    /* fix300 #54: .card sets touch-action:none for swipe capture; without
       pan-y here (the prompt pane already has it) a touch drag on the speak
       panel moved the card instead of scrolling the panel. */
    touch-action: pan-y;
    overscroll-behavior: contain;
    scrollbar-width: none;
    position: relative;
  }
  .speak::-webkit-scrollbar { display: none; }
  /* Bottom fade affordance on speak: dark-to-transparent gradient at bottom when content overflows. */
  .speak.more::after {
    content: '';
    position: sticky;
    display: block;
    bottom: 0; left: 0; right: 0;
    margin-top: -18px;
    height: 18px;
    pointer-events: none;
    background: linear-gradient(to top, var(--shell-stock), transparent);
    opacity: 0;
    transition: opacity 0.15s ease;
  }
  .speak.more::after { opacity: 1; }
  .speak-label {
    display: flex; align-items: center; gap: 6px;
    /* r34 (jury x2: "SAY THIS subhead leans modern sans"): all-caps sans reads as a
       UI caption. Set the marginalia label in the press serif's true small-caps —
       no text-transform, so lowercase stays lowercase-sized caps like metal type. */
    font-family: var(--font-display);
    font-variant: small-caps; font-variant-caps: all-small-caps;
    font-size: clamp(11px, 1.4vmin, 13px); font-weight: 700; letter-spacing: 0.11em;
    text-transform: none; color: var(--ember-soft); margin-bottom: 7px;
  }
  .speak p {
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 60, 'opsz' 30;
    font-size: calc(clamp(16px, 2.5vmin, 25px) * var(--fit, 1));
    font-weight: 480;
    font-style: italic;
    line-height: 1.4;
    color: var(--ink);
  }

  /* UX audit 2026-12-10 #19: the app sets user-select:none globally, which also locked
     the card text and the speak line — card content opts back in. (Parent copy covers
     .text/.speak descendants; this scoped copy covers this component's own elements.) */
  .text, .speak { user-select: text; -webkit-user-select: text; }

  /* Deal-in stagger (scoped copies of the parent's .deal rules — the parent
     keeps .meta/.timer/.safeword; these cover text + speak at their beats). */
  @keyframes deal-reveal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  .text { animation: deal-reveal 260ms var(--spring) both; animation-delay: 80ms; }
  .speak { animation: deal-reveal 260ms var(--spring) both; animation-delay: 120ms; }

  /* ---- speak block: "whisper" (scoped copy of the parent's late override) ---- */
  .speak {
    /* r10 printed marginalia slip: debossed matte plate with one deck-ember rule on the
       left instead of a rounded outlined app box. */
    /* r34b (jury: "thin orange border line on the nested box is digitally rendered"):
       the slip is flat inked paper with fibre grain, and its marginal rule is a burnt
       oxide ember pressed into the edge (no neon orange stroke, no sheen gradient). */
    background: url('../textures/paper-fiber.webp') 0 0 / 110px 110px, #170e12;
    background-blend-mode: soft-light, normal;
    border: 0;
    border-left: 2px solid color-mix(in srgb, var(--ember) 46%, var(--cta-bg));
    border-radius: 4px 7px 4px 6px;
    box-shadow: inset 0 1px 0 rgba(255, 232, 188, 0.08), inset 0 -1px 0 rgba(0, 0, 0, 0.55), inset 1px 0 0 rgba(0, 0, 0, 0.35), 0 1px 0 rgba(0, 0, 0, 0.4);
    margin-top: 10px;
  }
  .speak-label {
    font-size: clamp(10px, 1.3vmin, 12px);
    letter-spacing: 0.12em;
    color: var(--ink-dim);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--bg) 60%, transparent);
  }
  .speak p {
    font-size: calc(clamp(18px, 3.2vmin, 30px) * var(--fit, 1));
    font-weight: 450;
    color: var(--ink);
  }

  /* Small portrait phones (<=600px tall, e.g. 320x568): at font_scale 1.3 the card's chrome
     (art band, in-flow badge, 14px gaps) consumed the whole card and flex shrank the prompt
     panel to 0px and the speak panel to 20px (makeover audit 2026-12-23). A min-height floor
     keeps at least two prompt lines and the speak label on screen; the panels keep their own
     overflow scroll if the copy still needs more room. */
  @media (max-height: 600px) and (orientation: portrait) {
    .textscroll { min-height: 80px; }
    .speak { min-height: 46px; max-height: 42%; }
  }

  /* Short viewports (landscape phones): two-column placement for the panes.
     APPENDED AFTER the base rules on purpose: this block used to sit above them, so the
     base `.speak { max-height: 34% }` won the cascade and collapsed the speak panel to
     its label, pushing the quote out of view (empty "SAY THIS" box, S21 landscape
     capture 2026-12-22). */
  @media (max-height: 480px) {
    .textscroll { grid-column: 1; grid-row: 2; min-height: 0; align-self: stretch; }
    /* Bound the speak panel to its own grid cell. With max-height:none + overflow visible,
       a quote at font_scale 1.3 (WebView text zoom) grew past row 2 and ran under the timer
       ("this2:58", S24 device capture 2026-12-22). Stretch to the cell, scroll inside it,
       and keep the bottom fade as the cue when a quote still does not fit. */
    .speak {
      grid-column: 2; grid-row: 2; min-height: 0; max-height: 100%;
      align-self: stretch; overflow-y: auto; padding: 6px 10px;
    }
    .speak p { font-size: clamp(14px, 2.9vmin, 19px); }
    .text.lg { font-size: calc(clamp(14px, 3.6vmin, 20px) * var(--fit, 1)); line-height: 1.32; }
    .text.xl { font-size: calc(clamp(15px, 3.9vmin, 23px) * var(--fit, 1)); line-height: 1.28; }
  }
</style>
