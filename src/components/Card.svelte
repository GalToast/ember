<script lang="ts">
  import type { Card } from '../lib/schema';
  import { heatDots, heatBand } from '../lib/heat';
  import Icon from './Icon.svelte';
  import DeckWatermark from './DeckWatermark.svelte';
  import CardArt from './CardArt.svelte';
  import { haptics } from '../lib/haptics';
  import { DECK_META } from '../lib/game.svelte';
  import { computeFitScale, fitFloorForHeight } from '../lib/card-fit';

  let cardEl = $state<HTMLElement | null>(null);
  /* UI audit 2026-12-10 #11: the only gesture guidance said "swipe" on every device, including
     desktop where swipe does not exist. Pointer capability picks the honest sentence. */
  const coarsePointer = typeof matchMedia === 'undefined' ? true : matchMedia('(pointer: coarse)').matches;

  let {
    card,
    playerColor,
    soft,
    names = { a: '', b: '' },
    safeword = '',
    landing = false,
    /** first-night teaching (round-5 #2): the swipe tip shows only while the gesture is still novel */
    firstNight = false,
    /** command card: the night's request token is being spent — golden flash */
    command = false,
    paused = false,
    remainingSeconds,
    onRemaining,
    /** suppress the SPICE BOMB badge (UX-5): in inferno mode EVERY card is a bomb,
     *  so the badge carries no information there — it only means "surprising heat"
     *  when the card's deck is hotter than the night's ambient mode. */
    hideBadge = false,
    onSwipe,
  }: {
    card: Card;
    playerColor: 'p1' | 'p2';
    soft?: boolean;
    names?: { a: string; b: string };
    safeword?: string;
    landing?: boolean;
    firstNight?: boolean;
    command?: boolean;
    hideBadge?: boolean;
    paused?: boolean;
    remainingSeconds?: number;
    onRemaining?: (seconds: number) => void;
    onSwipe?: (dir: 'next' | 'skip') => void;
  } = $props();

  const isSoft = $derived(soft === true);
  const raw = $derived(isSoft && card.soften ? { ...card, text: card.soften, speak: undefined, timebox: undefined } : card);


  /**
   * RUNTIME FIT (2026-11-25). The size envelope above is a CHARACTER COUNT, not a measurement, so
   * it cannot know how a font actually wraps. Measured on the S23: the pinned slowburn-006 card
   * passed card-fit.journey headless (prompt gap 0, speak gap 0) and still clipped on the device,
   * because the variable font (Fraunces) needs more lines there. Character counts cannot fix that;
   * only measuring the rendered box can.
   *
   * So after every card change, and again once webfonts have actually loaded, we shrink the type in
   * 4% steps (floor 0.68) until NEITHER the prompt nor the speak panel overflows. Bounded at eight
   * steps, so it is a few synchronous reads on a card change, not a layout loop. The result is that
   * a card either fits or is as close as the floor allows — on any device, with any font metrics.
   */
  $effect(() => {
    // dependencies: the content that determines the height
    void shown.text; void shown.speak; void shown.timebox;
    const el = cardEl;
    if (!el) return;
    let dead = false;
    let raf = 0;
    const over = (node: Element | null) => (node ? node.scrollHeight - node.clientHeight : 0);
    const run = () => {
      if (dead || !cardEl) return;
      // Decision logic lives in lib/card-fit (unit-tested); this component
      // only applies each scale and reads the two panels' overflow.
      const k = computeFitScale((scale) => {
        cardEl!.style.setProperty('--fit', String(scale));
        return {
          textOver: over(cardEl!.querySelector('.textscroll')),
          speakOver: over(cardEl!.querySelector('.speak')),
        };
      }, fitFloorForHeight(window.innerHeight, !!cardEl!.querySelector('[data-testid="card-art-treatment"]')));
      cardEl.style.setProperty('--fit', String(k));
      updateOverflow();
      updateSpeakOverflow();
    };
    const schedule = () => {
      if (dead || raf) return;
      raf = requestAnimationFrame(() => { raf = 0; run(); });
    };
    run();
    // fonts land after first paint; re-run so the fit reflects the real metrics
    document.fonts?.ready.then(() => { if (!dead) run(); });
    // Viewport/cardbox changes alter the vmin font caps and the fit floor; re-fit on
    // rAF so rapid resizes coalesce into one pass instead of thrashing layout.
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    ro?.observe(el);
    window.addEventListener('resize', schedule);
    return () => {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', schedule);
    };
  });

  const sizeClass = $derived.by(() => {
    const len = raw.text.length + (raw.speak ? raw.speak.length * 1.6 : 0) + (raw.timebox ? 40 : 0);
    if (len <= 80) return 'xl';
    if (len <= 145) return 'lg';
    if (len <= 210) return 'md';
    if (len <= 260) return 'sm';
    return 'xs';
  });

  /**
   * S23 play-test defect 6 (2026-11-10): a long prompt scrolls inside a fixed card, and without a cue
   * the reader sees a sentence cut mid-word and cannot tell whether the card is broken or just long.
   * Track real overflow so the fade only appears while content is actually hidden below.
   */
  let textWrap = $state<HTMLDivElement | null>(null);
  let textEl = $state<HTMLParagraphElement | null>(null);
  let overflowing = $state(false);
  function updateOverflow() {
    const w = textWrap;
    if (!w) { overflowing = false; return; }
    // "more below" = scrollable AND not already scrolled to the end
    const more = w.scrollHeight - w.scrollTop - w.clientHeight > 4;
    if (more !== overflowing) overflowing = more;
  }
  $effect(() => {
    // re-evaluate whenever the card content or its size class changes
    const _text = shown.text;
    const _cls = sizeClass;
    void _text; void _cls;
    const t = setTimeout(updateOverflow, 0);
    return () => clearTimeout(t);
  });

  /* Speak overflow tracking - mirrors textscroll pattern */
  let speakWrap = $state<HTMLDivElement | null>(null);
  let speakOverflowing = $state(false);
  function updateSpeakOverflow() {
    const w = speakWrap;
    if (!w) { speakOverflowing = false; return; }
    const more = w.scrollHeight - w.scrollTop - w.clientHeight > 4;
    if (more !== speakOverflowing) speakOverflowing = more;
  }
  $effect(() => {
    const _spk = shown.speak;
    const _cls = sizeClass;
    void _spk; void _cls;
    const t = setTimeout(updateSpeakOverflow, 0);
    return () => clearTimeout(t);
  });

  const fill = (s: string | undefined) =>
    s ? s.replaceAll('{a}', names.a || 'you').replaceAll('{b}', names.b || 'them') : s;

  const shown = $derived({ ...raw, text: fill(raw.text), speak: fill(raw.speak), soften: fill(raw.soften) });
  const typeIcon = $derived(shown.type as 'truth' | 'dare' | 'challenge' | 'ice' | 'topic');
  const typeName = $derived(shown.type.toUpperCase());

  // ---- swipe physics ----
  let dragging = $state(false);
  let dx = $state(0);
  let fly = $state<'none' | 'right' | 'left'>('none');
  const THRESHOLD = 96;
  const flyStyle = $derived.by(() => {
    if (fly === 'right') return 'transform: translateX(130%) rotate(14deg); opacity: 0;';
    if (fly === 'left') return 'transform: translateX(-130%) rotate(-14deg); opacity: 0;';
    return '';
  });
  const dragStyle = $derived(
    dragging ? `transform: translateX(${dx}px) rotate(${dx / 20}deg); transition: none;` : '',
  );
  const hint = $derived.by(() => {
    if (!dragging || Math.abs(dx) < 36) return '';
    return dx > 0 ? 'next' : 'skip';
  });

  let startX = 0;
  let startY = 0;

  function down(e: PointerEvent) {
    if (fly !== 'none') return;
    // Card-art treatment: a press that starts on the art (or its stage dialog) is
    // for tilt/tap, not a swipe — capturing it here would retarget the click away
    // from the art button and kill tap-to-stage. Swiping from the text still works.
    if ((e.target as HTMLElement).closest?.('[data-testid="card-art-open"], .art-stage')) return;
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    dx = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!dragging) return;
    const nx = e.clientX - startX;
    const ny = e.clientY - startY;
    // vertical intent → hand the gesture back to native scrolling
    if (Math.abs(ny) > Math.abs(nx) && Math.abs(ny) > 14) {
      dragging = false;
      dx = 0;
      return;
    }
    dx = nx;
  }
  function up() {
    if (!dragging) return;
    dragging = false;
    if (dx > THRESHOLD) flyCard('right');
    else if (dx < -THRESHOLD) flyCard('left');
    dx = 0;
  }
  function flyCard(dir: 'right' | 'left') {
    fly = dir;
    // No haptic here (B4/haptics census 2026-12-15): App's next()/skip() already
    // buzzes once via haptic() on the onSwipe dispatch, with the mute guard.
    // Firing here too double-buzzed every swipe (12/8ms + 10/14ms) and bypassed mute.
    setTimeout(() => {
      fly = 'none';
      if (!landing) onSwipe?.(dir === 'right' ? 'next' : 'skip');
    }, 190);
  }

  // ---- timer ----
  let remaining = $state(remainingSeconds ?? shown.timebox ?? 0);
  let total = $state(shown.timebox ?? 0);
  let running = $state(false);
  let interval: ReturnType<typeof setInterval> | undefined;

  import { chime, tick as tickSound, deal as dealSound, bomb as bombSound } from '../lib/audio.svelte';
  let lastTick = $state(-1);
  let lastTimebox: number | undefined;

  $effect(() => {
    const nextTotal = shown.timebox ?? 0;
    const isPaused = paused;
    if (lastTimebox === undefined) {
      lastTimebox = nextTotal;
      total = nextTotal;
    } else if (nextTotal !== lastTimebox) {
      remaining = nextTotal;
      lastTick = -1;
      lastTimebox = nextTotal;
      total = nextTotal;
    }
    running = total > 0 && !isPaused;
    if (interval) clearInterval(interval);
    if (total > 0 && !isPaused) {
      interval = setInterval(() => {
        if (running && remaining > 0) {
          remaining -= 1;
          onRemaining?.(remaining);
        }
        if (remaining <= 10 && remaining > 0 && running && lastTick !== remaining) {
          lastTick = remaining;
          tickSound();
        }
        if (remaining === 0 && running) {
          running = false;
          chime();
        }
      }, 1000);
    }
    return () => { if (interval) clearInterval(interval); };
  });

  // deal + bomb sounds fire once per freshly drawn card
  let soundedFor = $state('');
  $effect(() => {
    const id = shown.id + (isSoft ? ':soft' : '');
    if (soundedFor === id) return;
    soundedFor = id;
    haptics.deal();
    if (shown.bomb && !isSoft) bombSound();
    else dealSound();
  });

  // haptics: double 10ms pulse when a fresh spice bomb is dealt
  let bombPulsed = $state(false);
  $effect(() => {
    const isBomb = shown.bomb && !isSoft;
    if (isBomb && !bombPulsed) { haptics.bomb(); bombPulsed = true; }
    if (!isBomb) bombPulsed = false;
  });

  const ringStyle = $derived(
    total > 0
      ? `background: linear-gradient(to right, currentColor ${(remaining / Math.max(total, 1)) * 100}%, rgba(255,255,255,0.07) ${(remaining / Math.max(total, 1)) * 100}%);`
      : '',
  );
  /**
   * Text-heavy cards (sm/xs) get a compact timer. The ring is 112px of decoration on a 618px card;
   * taking it back is what lets a long prompt FIT instead of scrolling behind a dimming fade. The
   * number is the information, the ring is not - so an inline style is used here because ringStyle
   * above is inline and would otherwise win over a class.
   */
  const texty = $derived(sizeClass === 'sm' || sizeClass === 'xs' || (shown.speak && (shown.timebox ?? 0) > 0));
  const timerStyle = $derived(
    texty
      ? 'background: rgba(255,179,92,0.10); border: 1px solid rgba(255,179,92,0.28); padding: 5px 14px; width: auto; height: auto; aspect-ratio: auto; border-radius: 999px;'
      : ringStyle,
  );
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={cardEl}
  class="card deal {playerColor} {isSoft ? 'soft' : ''} {shown.bomb ? 'bomb' : ''} {heatBand(shown.level)} {texty ? 'texty' : ''} {fly !== 'none' ? 'flying' : ''} {command ? 'command' : ''}"
  data-level={shown.level}
  data-deck={shown.deck}
  data-type={shown.type}
  style="{dragStyle} {flyStyle} --tint:var(--deck-{shown.deck}, var(--ember))"
  data-testid="card"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  <div class="hairline" aria-hidden="true"></div>
  <DeckWatermark deck={shown.deck} />
  <!-- illustration band: the deck motif promoted from faint texture to a drawn-on focal
       gesture. Sits above the text so it is visible without scrolling (visual-ambition slice 1). -->
  <CardArt deck={shown.deck} cardId={shown.id ?? ''} level={shown.level} deckLabel={shown.deck === 'custom' ? 'Custom' : DECK_META[shown.deck].name} />

  {#if hint}
    <div class="swipe-hint {hint} pop">{hint === 'next' ? 'NEXT' : 'SKIP'}</div>
  {/if}

  {#if shown.bomb && !isSoft && !hideBadge}
    <div class="badge-badge pop"><Icon name="bomb" size={15} /> SPICE BOMB</div>
  {:else if landing}
    <div class="badge-badge landing pop"><Icon name="heart" size={14} /> THE LANDING</div>
  {/if}

  <header class="meta">
    <span class="type"><Icon name={typeIcon} size={16} /> {isSoft ? 'Softer take' : typeName}</span>
    <span class="lvl" data-testid="heat-level">Heat {shown.level} of 10</span>
    <span class="dots" aria-hidden="true" title="heat level {shown.level} of 10">
      {#each heatDots(shown.level) as state, i (i)}
        <i class:on={state === 'on'} class:half={state === 'half'}></i>
      {/each}
    </span>
  </header>

  <div class="textscroll" class:more={overflowing} bind:this={textWrap}
       onscroll={() => updateOverflow()}>
    <p class="text {sizeClass}" bind:this={textEl}>{shown.text}</p>
  </div>

  {#if shown.speak && !isSoft}
    <aside class="speak" class:more={speakOverflowing} bind:this={speakWrap} onscroll={() => updateSpeakOverflow()}>
      <div class="speak-label"><Icon name="truth" size={13} /> say this while it happens</div>
      <p>{shown.speak}</p>
    </aside>
  {/if}

  {#if safeword && shown.level >= 7 && !isSoft}
    <div class="safeword">safe word <strong>{safeword}</strong> — say it anytime, no questions</div>
  {/if}

  {#if total > 0}
    <div class="timer" class:done={remaining === 0} class:urgent={remaining <= 10 && remaining > 0} style={timerStyle}>
      <div class="timer-inner">
        {#if remaining === 0}
          <span>take your time anyway</span>
        {:else}
          {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
        {/if}
      </div>
    </div>
  {/if}

</div>

<style>
  .card {
    position: relative;
    width: min(92vw, 68vmin);
    /* Height-capped so it can never outgrow .cardzone (defect 5); the inner .text absorbs the
       slack and scrolls, everything else stays fixed. */
    max-height: 100%;
    /* Use the whole zone: a card with prompt + speak + timer needs more than the old implicit size
       on a 780px viewport, and centred content in a short box is what produced the mid-word clips. */
    height: 100%;
    overflow: hidden;
    touch-action: none;
    padding: clamp(22px, 4vmin, 44px) clamp(20px, 3.6vmin, 40px);
    border-radius: var(--r-lg);
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2.4vmin, 26px);
    text-align: center;
    align-items: center;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.015)),
      var(--glass-strong);
    border: 1px solid var(--edge);
    backdrop-filter: blur(28px) saturate(140%);
    -webkit-backdrop-filter: blur(28px) saturate(140%);
    box-shadow: var(--shadow-card);
    scrollbar-width: thin;
    transition: transform 0.3s var(--spring), opacity 0.3s ease, box-shadow 0.4s ease;
  }
  .card.flying { transition: transform 0.22s ease-in, opacity 0.22s ease-in; }
  .hairline {
    position: absolute;
    top: 0; left: 24px; right: 24px;
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--p1) 20%, var(--ember) 50%, var(--p2) 80%, transparent);
    opacity: 0.7;
  }
  .card.bomb .hairline { background: linear-gradient(90deg, transparent, var(--ember-soft), var(--p2), transparent); opacity: 0.9; }

  .swipe-hint {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    padding: 10px 22px;
    border-radius: var(--r-pill);
    font-weight: 800;
    font-size: 15px;
    letter-spacing: 0.18em;
    z-index: 3;
  }
  .swipe-hint.next { right: 16px; color: var(--good); border: 1.5px solid var(--good); background: rgba(126, 201, 138, 0.12); }
  .swipe-hint.skip { left: 16px; color: var(--p2); border: 1.5px solid var(--p2); background: rgba(255, 82, 115, 0.12); }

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
  /* The deck rim is an inset shadow on a pseudo-element, NOT an `outline`: an outline follows the
     border box and gives SQUARE corners on a rounded card — invisible at 16 %, obvious the moment the
     strength is raised (captured at 30 %, 2026-11-30). box-shadow inherits the radius; a pseudo-element
     keeps the heat-band rules free to own .card's own box-shadow. */
  .card::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 1;
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--tint, var(--ember)) 26%, transparent);
  }
  /* v6 heat rim warmth (task #368 answer 1: HYBRID material - deck identity + heat intensity).
     The deck tint stays the base; above heat 6 the rim blends toward the ember warm, so heat
     tightens and warms the rim on top of the deck's identity. */
  .card:is([data-level="6"], [data-level="7"], [data-level="8"], [data-level="9"], [data-level="10"])::after {
    box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--tint, var(--ember)) 26%, var(--ember));
  }
  .type {
    display: inline-flex; align-items: center; gap: 7px;
    font-size: clamp(11px, 1.5vmin, 13px); font-weight: 700;
    letter-spacing: 0.18em; text-transform: uppercase;
  }
  .card.bomb .type { color: var(--ember-soft); }
  .dots { display: inline-flex; gap: 4px; }
  .dots i { width: 5px; height: 5px; border-radius: 50%; background: rgba(255, 255, 255, 0.18); }
  .dots i.on { background: currentColor; box-shadow: 0 0 6px currentColor; }
  /* 10-level scale on 5 dots: a half-lit dot marks the odd level inside a 2-level step, so 4 vs 5
     (and 9 vs 10) stay distinguishable without shrinking dots below legibility in a dark room. */
  .dots i.half {
    background: linear-gradient(90deg, currentColor 50%, rgba(255, 255, 255, 0.18) 50%);
    box-shadow: 0 0 4px currentColor;
  }

  .text {
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 55, 'WONK' 1, 'opsz' 72;
    font-weight: 580;
    letter-spacing: -0.01em;
    line-height: 1.16;
    text-wrap: pretty;
    overflow-wrap: break-word;
    width: 100%;
  }
  /* v6 posture (task #368 answer 2): italic at heat >= 6 - a threshold, because the Fraunces
     variable has no slant axis; cooler cards stay upright. */
  .card:is([data-level="6"], [data-level="7"], [data-level="8"], [data-level="9"], [data-level="10"]) .text { font-style: italic; }
  /* Affordance for hidden content: a fade at the BOTTOM edge only while more text remains below.
     The `local` gradient trick painted a band across the first line instead (visible as a dark
     rectangle behind the opening words), because `local` positions relative to the scroll origin.
     A sibling overlay anchored to the scroll container's bottom is predictable. */
  /* Short viewports (landscape phones). Measured at 780x360: the text window was 196px tall for
     292px of content, so a long card was mostly scrolled out of sight. Shrink the type one step
     and let the window keep more of the card before it starts to scroll. */
  @media (max-height: 480px) {
    /* LANDSCAPE (measured 2026-11-25 at 780x360): the card needed 235px inside a 172px box — 63px
       clipped — and no amount of type shrinking fixes a 172px-tall column that must hold a prompt,
       a speak panel and a timer. But landscape has 780px of WIDTH doing nothing, so the fix is
       two columns, not smaller type: prompt left, speak right, meta and timer spanning both.
       Decoration (hairline, badge) goes entirely. */
    .hairline, .badge-badge { display: none; }
    .card {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      column-gap: 14px; row-gap: 6px; align-items: start;
      padding: 8px 12px;
      /* Even two columns cannot fit a prompt + speak + timer into the ~172px a 360px-tall phone
         leaves after the topbar and dock. Rather than shrink type into illegibility or hide the
         timer, the card scrolls in landscape — the content stays reachable and nothing is cut off
         with no way to see it. */
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    header.meta { grid-column: 1 / -1; grid-row: 1; }
    .textscroll { grid-column: 1; grid-row: 2; min-height: 0; }
    aside.speak { grid-column: 2; grid-row: 2; max-height: none; }
    .timer, .swipe-tip, .safeword { grid-column: 1 / -1; }
    .swipe-tip { display: none; }
    .text.lg { font-size: calc(clamp(15px, 3.9vmin, 22px) * var(--fit, 1)); line-height: 1.35; }
    .text.xl { font-size: calc(clamp(17px, 4.2vmin, 26px) * var(--fit, 1)); line-height: 1.3; }
  }
  .textscroll {
    position: relative;
    /* explicit: residual overflow (below the fit floor) must stay touch-scrollable
       even though .card sets touch-action:none for swipe capture (S23 clip frame) */
    touch-action: pan-y;
    flex: 1 1 auto;
    min-height: 5.5em;
    width: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
  }
  .textscroll::-webkit-scrollbar { display: none; }
  .textscroll.more::after {
    content: '';
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 40px;
    pointer-events: none;
    background: linear-gradient(to top, var(--bg), transparent);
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

  /* UX-10(B) (audit 2026-11-10): the wide-screen card. Below 1024px nothing changes —
     mobile is the design center and is bit-identical. On a desk/tablet canvas the
     vmin-driven card stalled at ~610px and the Fraunces headline stopped scaling, so
     the display face never read like print. Widen the card AND raise the type caps:
     the card is the product, let it breathe. Pure CSS, no new DOM. */
  @media (min-width: 1024px) and (min-height: 700px) {
    .card { width: min(88vw, 880px); }
    .text.xl { font-size: calc(clamp(30px, 5.4vmin, 84px) * var(--fit, 1)); }
    .text.lg { font-size: calc(clamp(28px, 4.8vmin, 72px) * var(--fit, 1)); }
    .text.md { font-size: calc(clamp(25px, 4.1vmin, 58px) * var(--fit, 1)); }
    .text.sm { font-size: calc(clamp(23px, 3.6vmin, 48px) * var(--fit, 1)); }
    .text.xs { font-size: calc(clamp(20px, 3vmin, 38px) * var(--fit, 1)); }
  }

  .speak {
    width: 100%;
    padding: clamp(10px, 1.6vmin, 15px) clamp(14px, 2.4vmin, 22px);
    border-radius: var(--r-sm);
    background: rgba(255, 179, 92, 0.07);
    border-left: 2px solid var(--ember-soft);
    text-align: left;
    /* Secondary content yields to the prompt. 38% was still too generous on a 618px card: with
       prompt 203px + timer 112px + badges, the speak block had 138px for 88 chars and clipped
       mid-word with no cue. Cap tighter and let it scroll; the fade below applies when more content remains. */
    flex: 0 1 auto;
    /* 34% not 30% (2026-11-25): #app now reserves the S23's cutout (32.7dp), which cost the card
       34px of height and pushed the speak panel to a 14px clip on the pinned slowburn-006 card.
       The panel is the part that should grow — it is bounded by the 260-char fit envelope anyway —
       so the space comes from here rather than from weakening the ≤4px no-clip assertion. */
    max-height: 34%;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
    position: relative;
  }
  .speak::-webkit-scrollbar { display: none; }
  /* Bottom fade affordance on speak: dark-to-transparent gradient at bottom when content overflows. */
  .speak.more::after {
    content: '';
    position: absolute;
    bottom: 0; left: 0; right: 0;
    height: 30px;
    pointer-events: none;
    background: linear-gradient(to top, var(--bg), transparent);
    opacity: 0;
    transition: opacity 0.15s ease;
  }
  .speak.more::after { opacity: 1; }
  .speak-label {
    display: flex; align-items: center; gap: 6px;
    font-size: clamp(10px, 1.3vmin, 12px); font-weight: 700; letter-spacing: 0.16em;
    text-transform: uppercase; color: var(--ember-soft); margin-bottom: 7px;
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

  .safeword {
    display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: center;
    font-size: clamp(11px, 1.4vmin, 13px); color: var(--ink-dim);
  }
  .safeword strong { color: var(--ember-soft); letter-spacing: 0.1em; text-transform: uppercase; }

  /* The timer RING is 112px of decoration. On a text-heavy card (sizeClass sm/xs) that is the
     single biggest non-essential consumer, and taking it back is what lets the prompt fit instead of
     being dimmed behind a fade. Compact form keeps the number - which is the actual information. */
  .card.texty :global(.band) {
    height: clamp(48px, 12%, 80px);
  }

.card.texty .timer {
    width: auto;
    aspect-ratio: auto;
    height: auto;
    border-radius: var(--r-pill);
    padding: 5px 14px;
    background: rgba(255, 179, 92, 0.10);
    border: 1px solid rgba(255, 179, 92, 0.28);
  }
  .card.texty .timer .ring,
  .card.texty .timer svg { display: none; }

  .timer {
    /* UI-upgrade pass (from next-50 A12): the ring — even shrunk/desaturated — kept
       reading as a clock object competing with the prompt. It is now a slim full-width
       hairline progress bar: the fill drains left→right, the number sits at the right
       end. Height stays in the layout budget the old 112px ring blew (S23 defect 6).
       The texty pill form (.card.texty .timer) is unchanged. Measured by card-fit phase 2. */
    width: 100%;
    border-radius: 999px;
    display: flex; align-items: center; justify-content: flex-end;
    color: color-mix(in oklab, var(--ember-soft) 45%, var(--ink-dim));
    padding: 3px 12px;
    flex: 0 1 auto;
    min-height: 0;
  }
  .timer.done { color: var(--ink-dim); }
  .timer.urgent { animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { filter: brightness(1.5); } }
  .timer-inner {
    width: auto; height: auto; border-radius: 999px;
    background: transparent;
    display: flex; align-items: center;
    font-variant-numeric: tabular-nums; font-weight: 600;
    font-size: clamp(11px, 1.8vmin, 13px);
    padding: 0; text-align: right;
    color: var(--ink);
  }

  .swipe-tip { font-size: clamp(12px, 1.5vmin, 13px); letter-spacing: 0.06em; color: var(--ink-dim); }
  /* UI audit 2026-12-10 #19: the app sets user-select:none globally (game feel), which also locked
     the card text, the speak line and the safeword — a couple who wants the safeword in their own
     notes cannot select it, and selection-based AT cannot read it. Card content opts back in. */
  .text, .speak, .safeword { user-select: text; -webkit-user-select: text; }

  /* ---- deal-in stagger: badge leads, then meta → text → speak → timer ---- */
  @keyframes deal-reveal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  .deal .meta,
  .deal .text,
  .deal .speak,
  .deal .timer,
  .deal .safeword {
    animation: deal-reveal 260ms var(--spring) both;
  }
  .deal .meta { animation-delay: 40ms; }
  .deal .text { animation-delay: 80ms; }
  .deal .speak { animation-delay: 120ms; }
  .deal .timer { animation-delay: 160ms; }
  .deal .safeword { animation-delay: 160ms; }

  /* ---- heat styling: level-4 / spice bomb ---- */
  .card.bomb {
    background:
      linear-gradient(180deg, rgba(255, 122, 61, 0.10), rgba(255, 82, 115, 0.06)),
      var(--glass-strong);
    border-color: rgba(255, 122, 61, 0.35);
    box-shadow: var(--shadow-card), 0 0 44px rgba(255, 122, 61, 0.10);
  }
  .card.bomb::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(700px circle at 50% 28%, rgba(255, 122, 61, 0.07), transparent 48%);
    pointer-events: none;
  }
  .card.bomb .hairline { opacity: 1; }
  .card.bomb .dots { color: var(--ember-soft); }
  .card.l4 {
    border-color: rgba(255, 122, 61, 0.3);
    box-shadow: var(--shadow-card), 0 0 24px rgba(255, 122, 61, 0.06);
  }
  /* Heat bands for the 10-level scale. Deep = negotiation territory, Reserve = the floor of the
     drawer. The visual weight should say "this is serious" without shouting - the content shouts. */
  .card.heat-deep {
    border-color: rgba(255, 82, 115, 0.42);
    box-shadow: var(--shadow-card), 0 0 28px rgba(255, 82, 115, 0.10);
  }
  .card.heat-reserve {
    border-color: rgba(220, 40, 70, 0.58);
    box-shadow: var(--shadow-card), 0 0 34px rgba(220, 40, 70, 0.16);
  }

  /* low-heat ambient glow (main lane 2026-12-18): extends the 7-10 ladder below DOWN to 1-6 so a
     calm card still feels lit from within instead of flat. Values checked in the rendered app:
     0 0 22px rgba(255,179,92,.14) at heat 3 reads warm without shouting. */
  .card:is([data-level="1"], [data-level="2"]) { box-shadow: var(--shadow-card), 0 0 14px rgba(255, 179, 92, 0.10); }
  .card:is([data-level="3"], [data-level="4"]) { box-shadow: var(--shadow-card), 0 0 22px rgba(255, 179, 92, 0.14); }
  .card:is([data-level="5"], [data-level="6"]) { box-shadow: var(--shadow-card), 0 0 26px rgba(255, 122, 61, 0.14); }

  /* 2026-12-18 (pi-main, creative idea 1): the hot card's rim BREATHES - opacity only (cheap
     to paint), 4s alternate, and it stops under prefers-reduced-motion. */
  @keyframes heatbreath { from { opacity: 0.65; } to { opacity: 1; } }
  .card[data-level="7"]::after, .card[data-level="8"]::after,
  .card[data-level="9"]::after, .card[data-level="10"]::after {
    animation: heatbreath 4s ease-in-out infinite alternate;
  }
  @media (prefers-reduced-motion: reduce) {
    .card::after { animation: none !important; }
  }
  /* heat-responsive glow: the card's ambient light intensifies with the level */
  .card[data-level="7"],
  .card[data-level="8"] { box-shadow: var(--shadow-card), 0 0 32px rgba(255, 82, 115, 0.12); }
  .card[data-level="9"],
  .card[data-level="10"] { box-shadow: var(--shadow-card), 0 0 48px rgba(255, 61, 110, 0.18); }
  .card[data-level="9"] .hairline,
  .card[data-level="10"] .hairline { opacity: 1; background: linear-gradient(90deg, transparent, var(--p2), var(--ember), transparent); }

  /* ---- card-type accents: each type has a visual personality ---- */
  /* TRUTH: clean, trustworthy — cool blue left border */
  .card[data-type="truth"] { border-left: 3px solid rgba(74, 158, 255, 0.35); }
  .card[data-type="truth"] .type { color: rgba(74, 158, 255, 0.7); }

  /* DARE: bold, energetic — ember gradient left border */
  .card[data-type="dare"] { border-left: 3px solid rgba(255, 107, 53, 0.4); }
  .card[data-type="dare"] .type { color: var(--ember-soft); }

  /* CHALLENGE: balanced, two-sided — split p1→p2 gradient */
  .card[data-type="challenge"] { border-left: 3px solid transparent; border-image: linear-gradient(to bottom, var(--p1), var(--p2)) 1; }
  .card[data-type="challenge"] .type { color: var(--ink); }

  /* ICE: light, airy — gold tint */
  .card[data-type="ice"] { border-left: 3px solid rgba(212, 165, 116, 0.3); }
  .card[data-type="ice"] .type { color: var(--gold); }

  /* TOPIC: conversational, flowing — warm violet */
  .card[data-type="topic"] { border-left: 3px solid rgba(160, 130, 200, 0.3); }
  .card[data-type="topic"] .type { color: rgba(180, 150, 220, 0.7); }

  /* ---- soften cooling sweep: blue tint when switching to the softer variant ---- */
  .card.soft { animation: coolSweep 0.6s ease-out both; }
  @keyframes coolSweep {
    0% { box-shadow: var(--shadow-card); }
    30% { box-shadow: var(--shadow-card), 0 0 60px rgba(74, 158, 255, 0.15); }
    100% { box-shadow: var(--shadow-card); }
  }

  /* ---- spice bomb screen-edge pulse: the room reacts when a bomb is drawn ---- */
  .card.bomb { animation: bombPulse 1.2s ease-out both; }
  @keyframes bombPulse {
    0% { box-shadow: var(--shadow-card); }
    15% { box-shadow: var(--shadow-card), 0 0 80px rgba(255, 107, 53, 0.3), inset 0 0 60px rgba(255, 107, 53, 0.08); }
    100% { box-shadow: var(--shadow-card), 0 0 44px rgba(255, 122, 61, 0.10); }
  }

  /* ---- command golden flash: the token's power made visible ---- */
  .card.command { animation: commandFlash 1s ease-out both; }
  @keyframes commandFlash {
    0% { box-shadow: var(--shadow-card); }
    20% { box-shadow: var(--shadow-card), 0 0 60px rgba(212, 165, 116, 0.4), inset 0 0 40px rgba(212, 165, 116, 0.1); }
    100% { box-shadow: var(--shadow-card), 0 0 44px rgba(255, 122, 61, 0.10); }
  }
  .card.command .hairline { opacity: 1; background: linear-gradient(90deg, transparent, var(--gold), var(--ember), transparent); }

  /* ---- speak block: "whisper" ---- */
  .speak {
    background: rgba(255, 179, 92, 0.04);
    border-left: 2px solid var(--ember);
    box-shadow: inset 3px 0 0 rgba(255, 122, 61, 0.35);
  }
  .speak-label {
    font-size: clamp(9px, 1.2vmin, 11px);
    letter-spacing: 0.22em;
    color: var(--ink-dim);
  }
  .speak p {
    font-size: clamp(18px, 3.2vmin, 30px);
    font-weight: 450;
    color: var(--ink);
  }

  /* ---- timer ring polish ---- */
  .timer.urgent {
    color: var(--ember-soft);
    animation: card-edge-pulse 1.2s ease-in-out infinite;
  }
  @keyframes card-edge-pulse {
    0%, 100% { filter: brightness(1); color: var(--ember-soft); }
    50% { filter: brightness(1.35); color: var(--p2); }
  }
  .timer.done {
    color: var(--ink-dim);
    opacity: 0.9;
    animation: none;
    box-shadow: inset 0 0 14px rgba(0, 0, 0, 0.35);
  }
</style>
