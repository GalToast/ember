<script lang="ts">
  /**
   * CardArt — the card's illustration band (step 5 / visual-ambition slice 1).
   *
   * WHAT THIS IS
   * A letterbox band (full card width, ~26-30% of the card height) that carries ONE large
   * version of the deck's motif, drawn on with a stroke animation when the card is dealt.
   *
   * WHY IT EXISTS
   * DeckWatermark already gives every deck a signature SVG motif, but at 0.04 opacity behind
   * the text - texture, not illustration. The owner's brief asked for "effort immediately
   * evident" and "complex designs" on a phone that can only spare a ~390x200 strip. This
   * promotes the existing motif into that strip: same paths, one focal gesture, drawn on deal.
   *
   * DETERMINISM (so 800 cards do not look like one card)
   * angle/flip/scale come from a stable hash of cardId - the same approach as ROLI's
   * seededUnit. Same card always looks the same, across reloads and devices, with no RNG.
   *
   * ACCESSIBILITY
   * aria-hidden: the art carries no meaning the card text does not. Under
   * prefers-reduced-motion the stroke is drawn instantly (no animation), never hidden.
   */
  import type { DeckId } from '../lib/schema';
  import AdultMotion from './AdultMotion.svelte';
  import { artUrl } from '../lib/art';

  let { deck, cardId = '', level = 3, deckLabel = '', compact = false }: { deck: DeckId; cardId?: string; level?: number; deckLabel?: string; compact?: boolean } = $props();
  const eyebrow = $derived((deckLabel || deck).toUpperCase());

  // A4 (board 5864): keeper frames exist only in the SIDELOAD build. `artUrl` returns null in a
  // PWA build by construction (VITE_ART unset -> empty glob), so this branch is inert on Pages
  // and no explicit asset can reach the public bundle. Resolved lazily per card, and any failure
  // falls back to the procedural band below rather than breaking the card.
  let artSrc = $state<string | null>(null);
  $effect(() => {
    const id = cardId;
    let cancelled = false;
    artSrc = null;
    if (id) {
      artUrl(id).then((u) => {
        if (!cancelled) artSrc = u;
      });
    }
    return () => {
      cancelled = true;
    };
  });

  // Explicit-adult art belongs only to the 18+ decks; the gentler decks keep the original motif.
  // mindfuck joins the adult set: 400 cards at heat 8-10 (kick 8 item 1). Without it the deck
  // renders the gentle motif and skips the 18+ treatment - the silent failure site 10/11 exists for.
  const ADULT_DECKS = new Set<DeckId>(['afterdark', 'curious', 'inferno', 'extreme', 'mindfuck']);
  const adult = $derived(ADULT_DECKS.has(deck));

  // Same motif vocabulary as DeckWatermark (kept in sync deliberately - if you add a deck
  // motif there, add it here, or the band goes blank for that deck).
  // Partial for the same reason as DeckWatermark: `motifs[deck] ?? motifs.spark` already falls back, and
  // 'custom' has no motif. As a complete Record it was a baselined type error that 'extreme' only widened.

  // ── card-art treatment (board #8280, staged art only) ─────────────────
  // FNV-1a over the card id -> stable 32-bit int. Cheap, no deps, deterministic.
  function hash(s: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  const h = $derived(hash(cardId || deck));

  // Deterministic rising embers derived from the same card hash: position,
  // duration and delay repeat per card, across reloads and devices.
  const embers = $derived(
    Array.from({ length: 12 }, (_, i) => ({
      x: ((h >>> (i * 2 + 1)) % 97) + 1,
      dur: 3 + ((h >>> (i + 3)) % 5),
      delay: -((h >>> (i + 7)) % 6),
    })),
  );

  let stageOpen = $state(false);
  let stageEl = $state<HTMLDialogElement | null>(null);
  let tiltX = $state(0);
  let tiltY = $state(0);

  $effect(() => {
    if (stageOpen && stageEl && !stageEl.open) stageEl.showModal();
  });
  function openStage() {
    stageOpen = true;
  }
  function closeStage() {
    stageEl?.close();
  }
  function tilt(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    tiltY = Math.round(px * 22 * 10) / 10;
    tiltX = Math.round(-py * 16 * 10) / 10;
  }
  function resetTilt() {
    tiltX = 0;
    tiltY = 0;
  }
</script>

{#if artSrc}
  <!-- Staged keeper art (APK build only — artSrc is null by construction in PWA).
       Full-width at its real aspect (no cover-crop), gold double frame, heat pips
       on the art, deck eyebrow below; tap opens the fullscreen stage. The tilt
       handlers deliberately do NOT stop propagation: the card's swipe drag still
       owns horizontal travel, and a real swipe captures the pointer to the card
       root so the click below never fires after a drag. -->
  <div class="art-treatment" data-testid="card-art-treatment" data-art="staged">
    <div class="art-flip">
      <button
        type="button"
        class="art-frame"
        data-testid="card-art-open"
        aria-label="Open card art fullscreen"
        style="--tilt-x:{tiltX}deg;--tilt-y:{tiltY}deg"
        onclick={openStage}
        onpointermove={tilt}
        onpointerup={resetTilt}
        onpointerleave={resetTilt}
      >
        <img class="art-img" src={artSrc} alt="" aria-hidden="true" loading="lazy" decoding="async" />
        <span class="art-pips" data-testid="card-art-pips" data-level={level} aria-hidden="true">
          {#each Array(10) as _pip, i}<i class:on={i < level}></i>{/each}
        </span>
        <span class="art-shine" aria-hidden="true"></span>
        {#each embers as e}
          <span class="art-ember" aria-hidden="true" style="--x:{e.x}%;--dur:{e.dur}s;--delay:{e.delay}s"></span>
        {/each}
      </button>
    </div>
    <div class="art-eyebrow" data-testid="card-art-eyebrow">{eyebrow}</div>
    <dialog
      bind:this={stageEl}
      class="art-stage"
      data-testid="card-art-stage"
      aria-label="Card art, fullscreen"
      onclose={() => (stageOpen = false)}
    >
      <img class="art-stage-img" src={artSrc} alt="" aria-hidden="true" loading="lazy" decoding="async" />
      <span class="art-stage-eyebrow" aria-hidden="true">{eyebrow}</span>
      <button type="button" class="art-stage-close" data-testid="card-art-close" aria-label="Close card art fullscreen" onclick={closeStage}>×</button>
    </dialog>
  </div>
{:else if adult}
  <AdultMotion {deck} {cardId} />
{:else}
  <!-- A3 (design lab 2026-12-22): the faint motif glyph read as an accident. The band now
       names the deck in the app's display face with an ember rule - intentional at any
       opacity. The drawn motif (A2) returns when there is a real 12-deck set; DeckWatermark
       still carries deck identity behind the card. -->
  <div class="band motif decksk" class:compact data-level={level}>
    <span class="decksk-name">{eyebrow}</span>
    <span class="decksk-rule" aria-hidden="true"></span>
    <span class="decksk-heat" aria-hidden="true" style="--lit:{Math.max(0, Math.min(10, level)) * 10}%"></span>
  </div>
{/if}

<style>
  .decksk {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding-inline: 18px;
    /* UI-polish: art-less cards own the upper field instead of leaving a bare void.
       The deck name + heat strip become the focal poster; compact collapses below. */
    min-height: 124px; /* v4 lab cap, pinned by card-fit journey */
    /* Center the poster in the upper field without growing the band past its 124px contract. */
    margin-top: clamp(36px, 9%, 90px);
  }
  .decksk.compact { min-height: 0; margin-top: 0; }
  /* No top/bottom mask on the poster band: it would fade the heat strip and deck name. */
  .decksk { -webkit-mask-image: none; mask-image: none; }
  .decksk-name {
    font-family: var(--font-display);
    font-style: italic;
    font-variation-settings: 'SOFT' 55, 'opsz' 72;
    font-size: clamp(26px, 7vmin, 38px);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: color-mix(in srgb, var(--tint, var(--ember-soft)) 70%, #ffd9a0);
    text-align: center;
  }
  .decksk-rule {
    width: clamp(84px, 34%, 140px);
    height: 1px;
    background: linear-gradient(90deg, transparent, var(--tint, var(--ember)), transparent);
    animation: decksk-draw 520ms ease-out both;
  }
  /* Deterministic heat strip for art-less cards (v4 lab contract): lit to card.level,
     never to seed or text. Makes the empty upper void a deliberate deck + heat moment. */
  .decksk-heat {
    width: clamp(110px, 44%, 170px); height: 3px; border-radius: 3px;
    background: linear-gradient(90deg,
      color-mix(in srgb, var(--tint, var(--ember)) 85%, #ffd9a0) var(--lit, 50%),
      rgba(255, 255, 255, 0.12) var(--lit, 50%));
    box-shadow: 0 0 14px color-mix(in srgb, var(--tint, var(--ember)) 40%, transparent);
  }
  @keyframes decksk-draw { from { transform: scaleX(0.2); opacity: 0.2; } to { transform: scaleX(1); opacity: 1; } }
  .decksk.compact .decksk-name { font-size: 12px; letter-spacing: 0.24em; }
  .decksk.compact .decksk-rule { width: 54px; }
  .decksk.compact .decksk-heat { width: 54px; }
  .band {
    flex: 0 0 auto;
    width: 100%;
    display: grid;
    place-items: center;
    overflow: hidden;
    /* deck-owned since 2026-11-30: the motif, the rim and the meta hairline now agree.
       --tint comes from Card; --spot stays as the fallback for surfaces without a deck. */
    color: color-mix(in srgb, var(--tint, var(--spot, #e8b44c)) 55%, transparent);
    /* the band sits on the same warm cavity the keybed uses, so the motif reads as
       lit from the card rather than pasted on it */
    background: radial-gradient(ellipse at 50% 120%,
      color-mix(in srgb, var(--tint, var(--spot, #e8b44c)) 22%, transparent), transparent 68%);
    border-radius: 6px;
    mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
    -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
  }
  /* the keeper-frame variant: fills the letterbox instead of floating a motif inside it */
  /* no-art cards: the motif is a hint, not a third of the card (round-4 #5) */
  /* glyph-stage pass (2026-12-16): the no-art motif is the whole visual on 405 extreme
     cards, so it earns presence: stronger opacity + a slow breathe. Drift animates the
     standalone `translate` property so it composes with the hash transform (scaleX/rotate)
     instead of replacing it. Text-heavy cards (compact from Card sizeClass sm/xs) collapse
     the band so the prompt keeps the room. */
  /* ── card-art treatment (staged art only) ──────────────────────────────
     Full-width at the image's real aspect: height follows the natural ratio
     (object-fit: contain, never the old cover-crop letterbox). The Ken Burns
     drift is a slow scale/translate inside the frame, as in the approved
     widget mockup; the underlying layout box keeps the true aspect. */
  /* S23 layout bug (#8451, rootcause C:/tmp/cardart-layout-rootcause.md):
     the treatment's natural height (full-aspect portrait image + eyebrow)
     exceeded its flex share — .art-flip's min-height:auto refused to shrink
     below content, so the eyebrow painted ~78px over the meta below and the
     prompt clipped. Fix is a definite-height chain: cap the treatment at
     28% of the card (the .band letterbox budget is 26%), let .art-flip
     shrink (min-height:0), and size frame/img to 100% so object-fit:
     contain letterboxes instead of overflowing. */
  .art-treatment {
    width: 100%;
    /* flex 0 0 auto (S23 #8451): shrinking this box below the image's natural
       height pushed the eyebrow out of the treatment box and INTO the header
       meta (~78px overlap on device; 22-40px reproduced headlessly), because
       the overflowing content still paints where the next sibling lands.
       The prompt scroll area yields instead — it is built to scroll. */
    flex: 0 0 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .art-flip {
    width: 100%;
    min-height: 0;
    perspective: 1000px;
    animation: art-deal 0.8s cubic-bezier(0.2, 1.35, 0.3, 1) both;
  }
  @keyframes art-deal {
    from { transform: rotateY(88deg) translateY(26px) scale(0.94); opacity: 0; }
  }
  .art-frame {
    position: relative;
    display: block;
    height: 100%;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 2px solid #d4a45a;
    outline: 1px solid rgba(212, 164, 90, 0.6);
    outline-offset: 3px;
    border-radius: 16px;
    overflow: hidden;
    background: #0a0609;
    cursor: zoom-in;
    transform: rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
    transition: transform 0.18s ease-out;
    transform-style: preserve-3d;
  }
  .art-img {
    /* max constraints (not height:100%): a replaced element with both
       max-width and max-height scales DOWN preserving natural aspect —
       the journey's real-aspect assert (card-art-treatment) measures the
       img box, and height:100% letterboxed it (box 1.63 vs natural 1.33,
       FAIL 2026-12-15). Frame height is definite via the cap chain above. */
    width: auto;
    height: auto;
    max-width: 100%;
    max-height: 100%;
    margin-inline: auto;
    display: block;
    object-fit: contain;
    animation: art-kenburns 12s ease-in-out infinite alternate;
  }
  @keyframes art-kenburns {
    to { transform: scale(1.08) translate(-1.5%, 1%); }
  }
  .art-pips {
    position: absolute;
    top: 12px;
    left: 14px;
    display: flex;
    gap: 6px;
    z-index: 3;
    pointer-events: none;
  }
  .art-pips i {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.25);
  }
  .art-pips i.on {
    background: #ff8c46;
    box-shadow: 0 0 9px #ff8c46;
  }
  .art-shine {
    position: absolute;
    inset: 0;
    background: linear-gradient(115deg, transparent 35%, rgba(255, 220, 170, 0.3) 50%, transparent 65%);
    transform: translateX(-120%);
    animation: art-shine 4s ease-in-out infinite;
    pointer-events: none;
  }
  @keyframes art-shine {
    55%, 100% { transform: translateX(120%); }
  }
  .art-ember {
    position: absolute;
    bottom: -6px;
    left: var(--x, 50%);
    width: 4px;
    height: 4px;
    border-radius: 50%;
    background: #ffb060;
    animation: art-rise var(--dur, 5s) linear infinite;
    animation-delay: var(--delay, 0s);
    pointer-events: none;
  }
  @keyframes art-rise {
    to { transform: translateY(-360px) translateX(22px); opacity: 0; }
  }
  /* UX rescue 2026-12-25: with Option 3's floating sheet, an eyebrow below the art
     landed right on top of the meta/prompt and read as a collision. Place the deck
     label above the art frame as an intentional gold caption instead. */
  .art-eyebrow {
    order: -1;
    text-align: center;
    font-family: sans-serif;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.35em;
    color: #d4a45a;
    text-transform: uppercase;
    padding-top: 8px;
  }
  /* fullscreen/TV stage: a native dialog rides the top layer, so it escapes the
     card's overflow/backdrop-filter containing block instead of clipping to the card */
  .art-stage {
    border: none;
    padding: 0;
    margin: auto;
    background: transparent;
    width: min(96vw, 920px);
    max-width: 96vw;
  }
  .art-stage::backdrop {
    background: rgba(5, 2, 8, 0.92);
    backdrop-filter: blur(6px);
  }
  .art-stage-img {
    width: 100%;
    height: auto;
    max-height: 88vh;
    object-fit: contain;
    display: block;
    border: 2px solid #d4a45a;
    outline: 1px solid rgba(212, 164, 90, 0.6);
    outline-offset: 3px;
    border-radius: 16px;
    background: #0a0609;
  }
  .art-stage-eyebrow {
    display: block;
    text-align: center;
    margin-top: 12px;
    font-family: sans-serif;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.35em;
    color: #d4a45a;
    text-transform: uppercase;
  }
  .art-stage-close {
    position: absolute;
    top: 10px;
    right: 10px;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2px solid #d4a45a;
    background: rgba(10, 6, 12, 0.82);
    color: #faf2e6;
    font-size: 22px;
    line-height: 1;
    cursor: pointer;
  }
  /* draw-on: one stroke, one gesture, on deal */
  @keyframes draw {
    to { stroke-dashoffset: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
      .art-flip, .art-img, .art-shine, .art-ember { animation: none !important; }
    .art-ember { display: none; }
    .art-frame { transition: none; transform: none !important; }
  }
</style>