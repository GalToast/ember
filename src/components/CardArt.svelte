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
  import DeckPlate from './DeckPlate.svelte';
  import { artUrl } from '../lib/art';
  import { DECK_MOTIFS } from '../lib/deck-motifs';

  let { deck, cardId = '', level = 3, deckLabel = '', compact = false }: { deck: DeckId; cardId?: string; level?: number; deckLabel?: string; compact?: boolean } = $props();
  const eyebrow = $derived((deckLabel || deck).toUpperCase());

  // Owner ruling 2026-12-25: keeper frames serve BOTH APK and PWA (supersedes board 5864).
  // `artUrl` resolves lazily per card via the build's @art-manifest (dist/art static files in PWA,
  // glob in APK); any failure falls back to the procedural band below rather than breaking the card.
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
  <!-- Staged keeper art (APK + PWA since owner ruling 2026-12-25).
       Full-width at its real aspect (no cover-crop), gold double frame, heat pips
       on the art, deck eyebrow below; tap opens the fullscreen stage. The tilt
       handlers deliberately do NOT stop propagation: the card's swipe drag still
       owns horizontal travel, and a real swipe captures the pointer to the card
       root so the click below never fires after a drag. -->
  <div class="art-treatment" data-testid="card-art-treatment" data-art="staged" style="--level:{level / 10}">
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
        <span class="art-fold" aria-hidden="true"></span>
        <span class="art-shine" aria-hidden="true"></span>
        {#each embers as e}
          <span class="art-ember" aria-hidden="true" style="--x:{e.x}%;--dur:{e.dur}s;--delay:{e.delay}s"></span>
        {/each}
      </button>
    </div>
    <div class="art-eyebrow" data-testid="card-art-eyebrow"><svg class="art-motif" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark} /></svg>{eyebrow}</div>
    <!-- Deck crest rail (r11): occupies the band between the art frame and the floating
         sheet with a real engraved signature + unified 10-pip heat meter + ember bar,
         replacing the thin dotted rule that Qwen4 read as a dead filler band. -->
    <div class="art-crest" aria-hidden="true" style="--crest:url('./deck-faces/{deck}.webp')">
      <span class="art-crest-rule"></span>
      <svg class="art-crest-motif" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d={DECK_MOTIFS[deck] ?? DECK_MOTIFS.spark} /></svg>
      <span class="art-pips" data-testid="card-art-pips" data-level={level}>
        {#each Array(10) as _pip, i}<i class:on={i < level}></i>{/each}
      </span>
      <span class="art-crest-ember"></span>
    </div>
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
{:else}
  <!-- Card-face v4 (Qwen4 local-vision grade 6/10, composition=0 "empty upper panel"): the authored DeckPlate replaces BOTH the subtle AdultMotion and the decksk strip with one focal object � deck mark + name + expressive heat pips � so every art-less deck reads as a crafted card, never a flat void. Pure (deck, level). -->
  <DeckPlate {deck} {level} {compact} deckLabel={eyebrow} />
{/if}
<style>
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
    /* r10: deck-tinted etched material fills the band between frame and lower sheet,
       so it reads as crafted surface rather than dead filler. Pure (deck, level). */
    background:
      radial-gradient(90% 60% at 50% 100%,
        color-mix(in srgb, var(--tint, var(--ember)) calc(10% + var(--level, .3) * 34%), transparent), transparent 76%),
      repeating-linear-gradient(112deg, rgba(255, 255, 255, 0.02) 0 2px, transparent 2px 7px);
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
    /* Crafted frame material: deck-tinted rim glow + inset weight, not a flat rectangle. */
    box-shadow:
      0 14px 34px -12px color-mix(in srgb, var(--tint, var(--ember)) 62%, transparent),
      0 4px 0 -1px color-mix(in srgb, #ffd9a0 38%, #12080c),
      inset 0 0 0 2px color-mix(in srgb, #ffd9a0 64%, transparent),
      inset 0 0 26px rgba(0, 0, 0, 0.62);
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
  /* Unified deck crest rail: engraved deck motif + 10 honest heat pips + continuous
     ember bar, sitting in the band between art frame and sheet. Pure (deck, level). */
  .art-crest {
    position: relative; overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 44px;
    margin-top: 2px;
    padding: 5px 14px 6px;
    border-top: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(34% + var(--level, .3) * 42%), transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(24% + var(--level, .3) * 30%), transparent);
    background: linear-gradient(180deg,
      color-mix(in srgb, var(--tint, var(--ember)) calc(8% + var(--level, .3) * 22%), transparent),
      color-mix(in srgb, var(--tint, var(--ember)) calc(3% + var(--level, .3) * 10%), transparent));
    box-shadow: 0 0 calc(6px + var(--level, .3) * 16px) color-mix(in srgb, var(--tint, var(--ember)) 26%, transparent);
  }
  .art-crest-rule {
    position: absolute;
    top: 50%; left: 8%; right: 8%;
    height: 1px;
    background: linear-gradient(90deg, transparent,
      color-mix(in srgb, var(--tint, var(--ember)) 60%, transparent), transparent);
  }
  /* Baked 3D foil deck emblem cropped from the Blender deck-face plate — real
     embossed material on art cards too, not a flat inline SVG icon. */
  .art-crest-motif {
    width: 46px; height: 46px;
    border-radius: 50%;
    background-image: var(--crest);
    background-size: 260% 240%;
    background-position: 50% 36%;
    border: 2px solid color-mix(in srgb, #ffd9a0 82%, #ff8c46);
    box-shadow: 0 0 calc(5px + var(--level, .3) * 14px) #ff8c46,
      inset 0 2px 4px rgba(255, 224, 172, 0.45);
  }
  .art-pips {
    display: flex;
    gap: 4px;
    padding: 3px 7px;
    border-radius: 999px;
    background: rgba(12, 8, 10, 0.72);
    border: 1px solid color-mix(in srgb, var(--tint, var(--ember)) calc(42% + var(--level, .3) * 40%), transparent);
  }
  .art-pips i {
    width: 6px;
    height: 10px;
    border-radius: 2px;
    background: rgba(255, 255, 255, 0.2);
  }
  .art-pips i.on {
    background: linear-gradient(180deg, #ffe0a8, #ff8c46 55%, #ff5a3c);
    box-shadow: 0 0 calc(5px + var(--level, .3) * 10px) #ff8c46;
  }
  .art-crest-ember {
    display: block;
    width: calc(18% + var(--level, .3) * 82%);
    height: 3px;
    border-radius: 999px;
    background: linear-gradient(90deg, #ff5a3c, #ffd9a0);
    box-shadow: 0 0 calc(7px + var(--level, .3) * 18px) #ff8c46;
  }
  /* Turned corner: a tactile fold edge on the frame so the art reads as an object. */
  .art-fold {
    position: absolute;
    right: 0; bottom: 0;
    width: 26px; height: 26px;
    background: linear-gradient(135deg, transparent 50%,
      color-mix(in srgb, var(--tint, var(--ember)) 62%, #ffd9a0) 50%);
    border-bottom-right-radius: 14px;
    opacity: 0.9;
    pointer-events: none;
    z-index: 3;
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
  /* Deck identity: the shared deck motif engraved beside the eyebrow, deck-tinted and
     heat-reactive — a signature mark rather than a generic three-dot caption. */
  .art-eyebrow {
    order: -1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    text-align: center;
    font-family: sans-serif;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.35em;
    color: #ffe0b0;
    text-transform: uppercase;
    min-height: 34px;
    padding: 6px 18px;
    border: 2px solid color-mix(in srgb, #ffd9a0 78%, #ff8c46);
    background: linear-gradient(90deg,
      color-mix(in srgb, #ff8c46 24%, transparent),
      color-mix(in srgb, #ffd9a0 34%, rgba(20, 10, 12, 0.78)),
      color-mix(in srgb, #ff8c46 24%, transparent));
    box-shadow: 0 0 calc(5px + var(--level, .3) * 12px) color-mix(in srgb, #ff8c46 32%, transparent);
  }
  .art-motif {
    width: 26px;
    height: 26px;
    flex: none;
    color: color-mix(in srgb, var(--tint, var(--ember)) 94%, #ffd9a0);
    filter: drop-shadow(0 0 calc(3px + var(--level, 0.3) * 9px) color-mix(in srgb, var(--tint, var(--ember)) 70%, transparent));
  }
  /* Masthead rules beside the deck eyebrow give the signature intentional weight. */
  .art-eyebrow::before, .art-eyebrow::after {
    content: "";
    width: clamp(16px, 6vmin, 34px); height: 1px;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--tint, var(--ember)) 62%, transparent));
  }
  .art-eyebrow::after { transform: scaleX(-1); }
  /* Foil rule across the crest rail fills the row beside the heat pips. */
  .art-crest-rule {
    position: absolute;
    left: 6%; right: 6%; top: 50%;
    height: 1px;
    background: linear-gradient(90deg, transparent,
      color-mix(in srgb, #ffd9a0 62%, transparent) 20% 80%, transparent);
    z-index: 0;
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