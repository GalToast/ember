<script lang="ts">
  import type { Card } from '../lib/schema';
  import Icon from './Icon.svelte';
  import CardFace from './CardFace.svelte';

  /**
   * PrivateCard — the pass-the-phone reveal.
   * The phone holder sees the card ONLY while actively pressing the reveal pad.
   * Release (or hand-off detection = pointer leaves) and it re-hides instantly.
   * No screenshots-friendly: text is blurred until press. Nobody else sees it.
   */
  let {
    card,
    holder, // 'a' | 'b' — whose private card this is
    names = { a: '', b: '' },
    safeword = '',
    onDone,
  }: {
    card: Card | null;
    holder: 'a' | 'b';
    names?: { a: string; b: string };
    safeword?: string;
    onDone?: () => void;
  } = $props();

  let holding = $state(false);
  let revealed = $state(false); // latched reveal after 3 holds (peek forever this turn)
  let holdCount = $state(0);

  const holderName = $derived(holder === 'a' ? (names.a || 'Player 1') : (names.b || 'Player 2'));
  // Same size ladder Card uses, so the shared CardText renders at the same scale.
  const sizeClass = $derived.by(() => {
    const len = card ? card.text.length + (card.speak ? card.speak.length * 1.6 : 0) + (card.timebox ? 40 : 0) : 0;
    if (len <= 80) return 'xl';
    if (len <= 145) return 'lg';
    if (len <= 210) return 'md';
    if (len <= 260) return 'sm';
    return 'xs';
  });
  const visible = $derived(holding || revealed);

  // Multi-touch must not latch the card open: track active pointerIds and
  // count one press per 0->1 transition, however many fingers land at once.
  const activePointers = new Set<number>();
  let keyHeld = false;
  function press() {
    if (!holding) {
      holdCount += 1;
      if (holdCount >= 3) revealed = true; // pressed 3 times: it's yours to keep reading
    }
    holding = true;
  }
  function release() { holding = activePointers.size > 0 || keyHeld; }
  function down(e: PointerEvent) { activePointers.add(e.pointerId); press(); }
  function up(e?: PointerEvent) { if (e) activePointers.delete(e.pointerId); release(); }
  function leave(e: PointerEvent) { activePointers.delete(e.pointerId); release(); }
  // Keyboard parity for the hold: the pad is tabbable (tabindex=0), so Enter/Space must drive the
  // same down/up lifecycle as the pointer — otherwise keyboard and switch users can focus a control
  // that does nothing. Space scroll is prevented; key-repeat is ignored so a held key counts once.
  function keyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    e.preventDefault();
    if (!e.repeat) { keyHeld = true; press(); }
  }
  function keyUp(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    e.preventDefault();
    keyHeld = false;
    release();
  }
</script>

<div class="pcwrap" data-testid="private-card">
  <div class="pc-meta">
    <span class="pc-who" data-testid="pc-holder">{holderName}'s private card</span>
    <span class="dim pc-hint">{revealed ? 'yours until you pass' : 'press and hold to read — nobody else sees it'}</span>
    {#if safeword && card && card.level >= 7}<span class="pc-safeword" data-testid="pc-safeword">safe word <strong>{safeword}</strong></span>{/if}
  </div>

  {#if card}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="pcard {visible ? 'open' : 'sealed'} {holder}"
      onpointerdown={down}
      onpointerup={up}
      onpointerleave={leave}
      onpointercancel={up}
      onkeydown={keyDown}
      onkeyup={keyUp}
      onblur={() => { activePointers.clear(); keyHeld = false; release(); }}
      role="button"
      tabindex="0"
      aria-label={visible
        ? `Private card revealed`
        : `Private card for ${holderName}, sealed. Press and hold to read.`}
    >
      {#if visible}
        <CardFace variant="private" card={card} {sizeClass} typeIcon={card.type as 'truth'} typeName={card.type.toUpperCase()} hideBadge={true} />
        {#if card.timebox}
          <div class="pc-time"><Icon name="skip" size={12} /> {Math.floor(card.timebox / 60)}:{String(card.timebox % 60).padStart(2, '0')} — go somewhere private</div>
        {/if}
      {:else}
        <div class="seal">
          <Icon name="heart" size={34} />
          <p class="seal-word">{holderName} only</p>
          <p class="seal-dim dim">hold to read · 3 presses to keep it open</p>
        </div>
      {/if}
    </div>
  {:else}
    <div class="pcard sealed"><div class="seal"><p class="seal-word dim">no private card drawn</p></div></div>
  {/if}

  <button class="btn done" class:sealed={!revealed} onclick={onDone} data-testid="pc-done">
    {revealed ? 'Read it — pass the phone' : 'Pass without reading'} <Icon name="pass" />
  </button>
</div>

<style>
  .pcwrap { flex: 1; display: flex; flex-direction: column; gap: clamp(10px, 2vmin, 20px); align-items: center; justify-content: center; min-height: 0; padding: clamp(12px, 2.4vmin, 28px); z-index: 1; }
  .pc-meta { display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center; }
  .pc-who { font-weight: 800; letter-spacing: 0.08em; font-size: clamp(15px, 2.2vmin, 20px); }
  .pc-hint { font-size: clamp(11px, 1.5vmin, 13px); }
  .pc-safeword { font-size: clamp(11px, 1.5vmin, 13px); color: var(--ink-dim); }
  .pc-safeword strong { color: var(--ember-soft); letter-spacing: 0.1em; text-transform: uppercase; }
  .pcard {
    width: min(92vw, 68vmin);
    /* Landscape phones: 68vmin is height-derived and strangles the card to
       ~245px on a 780x360 screen (same defect fixed for the play card in
       Card.svelte). Follow the long axis when height is the constraint. */
    @media (max-height: 480px) {
      width: min(96vw, 760px);
      aspect-ratio: auto;
      max-height: 92vh;
    }
    aspect-ratio: 0.72;
    border-radius: var(--r-lg);
    display: flex; flex-direction: column; gap: clamp(12px, 2vmin, 20px);
    align-items: center; justify-content: center; text-align: center;
    padding: clamp(20px, 3.6vmin, 40px);
    border: 1px solid var(--edge);
    transition: filter 0.25s ease, transform 0.25s var(--spring);
    user-select: none; -webkit-user-select: none;
    touch-action: none;
    cursor: pointer;
  }
  .pcard.sealed { background: var(--glass-strong); backdrop-filter: blur(28px); }
  .pcard.open.a { background: linear-gradient(160deg, rgba(90,167,255,0.14), rgba(255,255,255,0.02)), var(--glass-strong); border-color: color-mix(in srgb, var(--p1) 60%, transparent); }
  .pcard:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 3px; }
  .pcard.open.b { background: linear-gradient(160deg, rgba(255,82,115,0.14), rgba(255,255,255,0.02)), var(--glass-strong); border-color: color-mix(in srgb, var(--p2) 60%, transparent); }
  /* smooth reveal: sealed -> open is a gentle unfurl, not a snap */
  .pcard { transition: filter 0.3s ease, transform 0.3s var(--spring), background 0.4s ease, border-color 0.4s ease; }
  .seal { display: flex; flex-direction: column; align-items: center; gap: 10px; color: var(--ink-dim); }
  .seal :global(svg) { animation: sealBreathe 3s ease-in-out infinite; }
  @keyframes sealBreathe {
    0%, 100% { opacity: 0.5; filter: drop-shadow(0 0 8px rgba(255, 122, 61, 0.3)); }
    50% { opacity: 0.9; filter: drop-shadow(0 0 18px rgba(255, 122, 61, 0.5)); }
  }
  .seal-word { font-family: var(--font-display); font-size: clamp(20px, 3.4vmin, 30px); font-weight: 600; color: var(--ink); }
  .seal-dim { font-size: clamp(11px, 1.5vmin, 13px); }
  .pc-top { display: flex; align-items: center; gap: 12px; color: var(--ink-dim); }
  .type { display: inline-flex; align-items: center; gap: 6px; font-size: clamp(10px, 1.4vmin, 12px); font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; }
  .lvl { font-size: clamp(12px, 1.8vmin, 15px); font-weight: 700; letter-spacing: 0.04em; color: var(--ink); }
  .pc-text {
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 55, 'WONK' 1, 'opsz' 72;
    font-weight: 580; line-height: 1.2; text-wrap: pretty;
    font-size: clamp(20px, 4.4vmin, 42px);
    overflow-wrap: break-word;
  }
  .pc-speak {
    display: flex; align-items: center; gap: 6px;
    padding: 10px 14px; border-radius: var(--r-sm);
    background: rgba(255, 179, 92, 0.08); border-left: 2px solid var(--ember-soft);
    color: var(--ember-soft); font-style: italic;
    font-size: clamp(14px, 2.1vmin, 20px);
  }
  .pc-time { display: flex; align-items: center; gap: 6px; color: var(--ink-dim); font-size: clamp(11px, 1.5vmin, 13px); }
  .btn.done {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 14px 28px; min-height: 52px; border-radius: var(--r-pill);
    background: linear-gradient(135deg, #ff7a3d, #ff5273); color: #fff;
    font-size: clamp(14px, 2vmin, 17px); font-weight: 700;
    box-shadow: 0 10px 30px rgba(255, 90, 60, 0.3);
  }
  /* UI audit 2026-12-10: sealed, the ONLY button was "Pass without reading" in full primary
     gradient — the glowing affordance was the skip, while the real action (press and hold the
     sealed card) had none. Revealed, the gradient is right: that button IS the move. */
  .btn.done.sealed {
    background: var(--glass); border: 1px solid var(--edge); color: var(--ink);
    box-shadow: none; font-weight: 600;
  }


  @media (max-height: 480px) {
    /* 2026-12-18 (pi-main): port of Card.svelte's landscape layout (audit #10). */
    .pcard {
      width: min(96vw, 760px);
      aspect-ratio: auto;
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr);
      column-gap: 14px; row-gap: 6px; align-items: start;
      padding: 8px 12px;
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .pcard .pc-meta { grid-column: 1 / -1; grid-row: 1; }
    .pcard .pc-text { grid-column: 1; grid-row: 2; min-height: 0; }
  }
</style>
