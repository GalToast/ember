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
  // Backgrounding must re-seal even a latched (3-press) reveal: the next person
  // to pick the phone up is not necessarily the holder. Hold count resets too,
  // so re-opening takes the same deliberate presses as the first time.
  function reseal() {
    activePointers.clear();
    keyHeld = false;
    holding = false;
    revealed = false;
    holdCount = 0;
  }
  function keyUp(e: KeyboardEvent) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    e.preventDefault();
    keyHeld = false;
    release();
  }
</script>

<svelte:window onblur={reseal} />
<svelte:document onvisibilitychange={() => { if (document.hidden) reseal(); }} />

<div class="pcwrap" data-testid="private-card">
  <div class="pc-meta">
    <h1 class="pc-who" data-testid="pc-holder">{holderName}'s private card</h1>
    <span class="dim pc-hint">{revealed ? 'yours until you pass' : 'press and hold to read — nobody else sees it'}</span>
    {#if safeword && card && card.level >= 7}<span class="pc-safeword" data-testid="pc-safeword">safe word <strong>{safeword}</strong></span>{/if}
  </div>

  {#if card}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="pcard glass {visible ? 'open' : 'sealed'} {holder}"
      onpointerdown={down}
      onpointerup={up}
      onpointerleave={leave}
      onpointercancel={up}
      onkeydown={keyDown}
      onkeyup={keyUp}
      onblur={() => { activePointers.clear(); keyHeld = false; release(); }}
      role="button"
      tabindex="0"
      aria-label={visible && card
        ? `Private card revealed: ${card.text}${card.speak ? ` Say: ${card.speak}` : ''}`
        : `Private card for ${holderName}, sealed. Press and hold to read.`}
    >
      {#if visible}
        <CardFace variant="private" card={card} {sizeClass} typeIcon={card.type as 'truth'} typeName={card.type.toUpperCase()} hideBadge={true} />
        {#if card.timebox}
          <div class="pc-time"><Icon name="skip" size={12} /> {Math.floor(card.timebox / 60)}:{String(card.timebox % 60).padStart(2, '0')} — go somewhere private</div>
        {/if}
      {:else}
        <div class="seal">
          <span class="seal-mark"><Icon name="heart" size={34} /></span>
          <p class="seal-kicker">Sealed · private</p>
          <p class="seal-word">{holderName} only</p>
          <p class="seal-dim dim">hold to read · 3 presses to keep it open</p>
          <span class="press-dots" aria-hidden="true">{#each [1, 2, 3] as n}<i class:on={holdCount >= n}></i>{/each}</span>
        </div>
      {/if}
    </div>
  {:else}
    <div class="pcard glass sealed"><div class="seal"><p class="seal-word dim">no private card drawn</p></div></div>
  {/if}

  <button class="btn done" class:btn-primary={revealed} class:btn-ghost={!revealed} onclick={onDone} data-testid="pc-done">
    {revealed ? 'Read it — pass the phone' : 'Pass without reading'} <Icon name="pass" />
  </button>
</div>

<style>
  .pcwrap{flex:1;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;min-height:0;padding:16px;z-index:1}
  .pc-meta{display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center}
  .pc-who{margin:0;display:flex;align-items:center;gap:10px;font-size:12px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:var(--ember-soft)}
  .pc-who::before,.pc-who::after{content:'';width:6px;height:6px;flex:none;transform:rotate(45deg);background:var(--ember)}
  .pc-hint{font-family:var(--font-display);font-size:15px;font-style:italic}
  .pc-safeword,.pc-time{padding:5px 12px;border:1px solid var(--edge);border-radius:var(--r-pill);font-size:12.5px;color:var(--ink-dim)}
  .pc-safeword strong{color:var(--ember-soft);letter-spacing:.1em;text-transform:uppercase}
  /* --holder: whose card it is reads before any text. */
  .pcard{--holder:var(--ember);position:relative;width:min(92vw,430px,calc((100dvh - 215px)*.72));aspect-ratio:.72;
    display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;text-align:center;padding:28px;border-color:color-mix(in srgb,var(--holder) 45%,var(--edge));
    box-shadow:var(--shadow-card);user-select:none;-webkit-user-select:none;touch-action:none;cursor:pointer;
    transition:transform .3s var(--spring),background .4s ease}
  .pcard.a{--holder:var(--p1)} .pcard.b{--holder:var(--p2)}
  .pcard::before{content:'';position:absolute;inset:9px;border:1px solid color-mix(in srgb,var(--holder) 24%,transparent);
    border-radius:calc(var(--r-surface) - 9px);pointer-events:none}
  /* Sealed = opaque veil (weave + holder glow), never frosted glass. */
  .pcard.sealed{background:repeating-linear-gradient(135deg,color-mix(in srgb,var(--ink) 3%,transparent) 0 1px,transparent 1px 9px),var(--shell-stock)}
  .pcard.open{background:linear-gradient(160deg,color-mix(in srgb,var(--holder) 15%,transparent),transparent),var(--shell-stock)}
  .pcard:active{transform:scale(.995)}
  .pcard:focus-visible{outline:2px solid var(--ember-soft);outline-offset:3px}
  .seal{display:flex;flex-direction:column;align-items:center;gap:9px;color:var(--ink-dim)}
  .seal-mark{width:80px;height:80px;display:grid;place-items:center;border-radius:50%;color:var(--ember-soft);
    border:1px solid color-mix(in srgb,var(--holder) 55%,var(--edge));
    background:color-mix(in srgb,var(--ember) 16%,var(--stock-ink))}
  .seal-mark :global(svg){animation:sealBreathe 3s ease-in-out infinite}
  @keyframes sealBreathe{0%,100%{opacity:.55;filter:drop-shadow(0 0 6px rgba(255,122,61,.3))}
    50%{opacity:.95;filter:drop-shadow(0 0 14px rgba(255,122,61,.55))}}
  .seal-kicker{font-size:11px;font-weight:800;letter-spacing:.18em;text-transform:uppercase;color:var(--ember-soft)}
  .seal-word{font-family:var(--font-display);font-size:30px;font-weight:600;line-height:1.1;color:var(--ink)}
  .seal-dim{font-size:12.5px}
  /* Latch progress: one diamond per press. */
  .press-dots{display:flex;gap:9px;margin-top:3px}
  .press-dots i{width:7px;height:7px;transform:rotate(45deg);border:1px solid var(--holder)}
  .press-dots i.on{background:var(--ember);border-color:var(--ember)}
  .pc-time{display:flex;align-items:center;gap:6px}
  /* Revealed = .btn-primary, sealed = .btn-ghost: the glowing affordance is never the skip. */
  .btn.done{display:inline-flex;align-items:center;justify-content:center;gap:8px;width:min(92vw,420px);font-weight:700}
  @media (prefers-reduced-motion:reduce){.pcard{transition:none}.seal-mark :global(svg){animation:none;opacity:.9}}
  /* Landscape (audit #10): long axis, gridded face. */
  @media (max-height:480px){
    .pcard{width:min(96vw,760px);aspect-ratio:auto;max-height:92vh;display:grid;
      grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);grid-template-rows:auto minmax(0,1fr);
      column-gap:14px;row-gap:6px;align-items:start;padding:8px 12px;overflow-y:auto;overscroll-behavior:contain}
    .seal{grid-column:1/-1;gap:5px} .seal-mark{width:48px;height:48px}
  }
</style>
