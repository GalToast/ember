<script module lang="ts">
  import { artUrl } from '../lib/art';

  /* Art preload cache (2026-12-29): resolved URL + decoded bitmap, shared across
     CardArt remounts (gate/pause/back re-key the card), so art paints on the first
     frame instead of flashing DeckPlate then popping in. The plate only swaps to
     art after decode() settles. Bounded: a night touches far fewer than 64 cards;
     oldest entries evict first. */
  const artCache = new Map<string, Promise<string | null>>();
  /* Flicker fix: resolved URLs are also kept synchronously so a remount
     (gate/pause/games return, same card) paints art on the FIRST frame.
     Promise-only cache still flashed DeckPlate for a frame on every
     remount, because .then always lands after first paint. */
  const resolvedArt = new Map<string, string>();
  const flippedArt = new Set<string>();
  export function peekCardArt(cardId: string): string | null {
    return resolvedArt.get(cardId) ?? null;
  }
  export function preloadCardArt(cardId: string): Promise<string | null> {
    const hit = artCache.get(cardId);
    if (hit) return hit;
    const pending = artUrl(cardId).then(async (url) => {
      if (url && typeof Image !== 'undefined') {
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => undefined);
      }
      return url;
    });
    if (artCache.size >= 64) {
      const oldest = artCache.keys().next().value as string;
      artCache.delete(oldest); resolvedArt.delete(oldest);
    }
    void pending.then((u) => { if (u) resolvedArt.set(cardId, u); }, () => undefined);
    artCache.set(cardId, pending);
    // A transient failure must not poison the cache for the session:
    // evict null/rejected results so the next mount retries.
    void pending.then((u) => { if (!u && artCache.get(cardId) === pending) artCache.delete(cardId); },
      () => { if (artCache.get(cardId) === pending) artCache.delete(cardId); });
    return pending;
  }
</script>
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
  import '../lib/ink-press';
  import DeckPlate from './DeckPlate.svelte';
  import { DECK_MOTIFS } from '../lib/deck-motifs';
  import { stagePeek } from '../lib/engine/stage-peek.svelte';

  let { deck, cardId = '', level = 3, deckLabel = '', compact = false }: { deck: DeckId; cardId?: string; level?: number; deckLabel?: string; compact?: boolean } = $props();
  const eyebrow = $derived((deckLabel || deck).toUpperCase());
  /* v12/v19 10/10 lab: three authored engraved plates (202/301/594 paths) layered over the
     staged frame so heat transforms the artwork itself. Pure (level). */
  const plateTier = $derived(level <= 4 ? 2 : level <= 7 ? 6 : 9);
  /* plate-custom-*.svg duplicated spark byte-for-byte; custom uses spark's. */
  const plateDeck = $derived(deck === 'custom' ? 'spark' : deck);

  // Owner ruling 2026-12-25: keeper frames serve BOTH APK and PWA (supersedes board 5864).
  // `artUrl` resolves lazily per card via the build's @art-manifest (dist/art static files in PWA,
  // glob in APK); any failure falls back to the procedural band below rather than breaking the card.
  let loadedArt = $state<{ id: string; src: string } | null>(null);
  const artSrc = $derived(
    loadedArt && loadedArt.id === cardId ? loadedArt.src : peekCardArt(cardId),
  );
  $effect(() => {
    const id = cardId;
    if (!id || peekCardArt(id)) return;
    let cancelled = false;
    preloadCardArt(id).then((u) => {
      if (!cancelled && u) {
        loadedArt = { id, src: u };
        // Card's fit loop ran art-less; tell it the geometry changed.
        window.dispatchEvent(new CustomEvent('ember:art-ready', { detail: id }));
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  });


  /* Explicit-adult art set (extreme-ingest-wiring gate 11/11): adult decks must never fall
     back to the gentle `spark` motif. Pure (deck), no explicit art assets in this PWA build. */
  const ADULT_DECKS = new Set<DeckId>(['extreme', 'inferno', 'mindfuck']);
  const isAdultDeck = $derived(ADULT_DECKS.has(deck));

  // Same motif vocabulary as DeckWatermark (kept in sync deliberately - if you add a deck
  // motif there, add it here, or the band goes blank for that deck).
  // Partial for the same reason as DeckWatermark: `motifs[deck] ?? motifs.spark` already falls back, and
  // 'custom' has no motif. As a complete Record it was a baselined type error that 'extreme' only widened.

  let stageOpen = $state(false);
  let stageEl = $state<HTMLDialogElement | null>(null);
  /* Living art (2026-12-30): pointer over the whole band drives layered
     parallax (engraving counter-moves, frame tilts, image drifts with),
     a reactive light source at the pointer, and heat-scaled glow — all
     through CSS vars lerped in rAF so motion is butter, not stepped.
     rAF runs only while settling; breathing/motes are pure CSS. Idle
     eases back to centre and the CSS breath takes over. */
  let bandEl = $state<HTMLElement | null>(null);
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  const reduced = () =>
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function settle() {
    cx += (tx - cx) * 0.08;
    cy += (ty - cy) * 0.08;
    if (bandEl) {
      bandEl.style.setProperty('--px', cx.toFixed(3));
      bandEl.style.setProperty('--py', cy.toFixed(3));
      bandEl.style.setProperty('--lx', `${(50 + cx * 46).toFixed(1)}%`);
      bandEl.style.setProperty('--ly', `${(42 + cy * 40).toFixed(1)}%`);
    }
    raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.002 ? requestAnimationFrame(settle) : 0;
  }
  function wake() { if (!raf && !reduced()) raf = requestAnimationFrame(settle); }
  function track(e: PointerEvent) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (!r.width || !r.height) return;
    tx = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.5) * 2));
    ty = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height - 0.5) * 2));
    wake();
  }
  function untrack() { tx = 0; ty = 0; wake(); }
  $effect(() => () => { if (raf) cancelAnimationFrame(raf); });

  $effect(() => {
    if (stageOpen && stageEl && !stageEl.open) stageEl.showModal();
    stagePeek.artStageOpen = stageOpen;
    return () => { if (stageOpen) stagePeek.artStageOpen = false; };
  });
  function openStage() {
    stageOpen = true;
  }
  function closeStage() {
    stageEl?.close();
  }
</script>

{#if artSrc}
  <!-- Staged keeper art (APK + PWA since owner ruling 2026-12-25).
       Full-width at its real aspect (no cover-crop), gold double frame, deck eyebrow below; tap opens the fullscreen stage. The tilt
       handlers deliberately do NOT stop propagation: the card's swipe drag still
       owns horizontal travel, and a real swipe captures the pointer to the card
       root so the click below never fires after a drag. -->
  <div bind:this={bandEl} onpointermove={track} onpointerleave={untrack} onpointerup={untrack} class="art-treatment" data-testid="card-art-treatment" data-art="staged" data-paper={['spark', 'closer', 'slowburn'].includes(deck) ? 'bone' : ['extreme', 'mindfuck'].includes(deck) ? 'ink' : 'velvet'} data-adult={isAdultDeck ? 'true' : undefined} style="--level:{level / 10}">
    <!-- Authored card face is the HERO: the per-deck heat-tiered engraving covers the whole
         card surface; the staged anime is a small foil-matted keepsake inset (tap to enlarge). -->
    <img class="heat-engraving hero-engraving" src="deck-faces/plate-{plateDeck}-h{plateTier}.svg" alt="" aria-hidden="true" loading="eager" decoding="async" />
    {#if !stagePeek.stageMode}
    <div class="art-flip" class:no-deal={flippedArt.has(cardId)} onanimationend={() => flippedArt.add(cardId)}>
      <button
        type="button"
        class="art-frame"
        data-testid="card-art-open"
        aria-label="Open card art fullscreen"
        onclick={openStage}
      >
        <img class="art-img" src={artSrc} alt="" aria-hidden="true" loading="eager" fetchpriority="high" decoding="async" />
        <!-- engraving moved to .art-treatment (full card face) -->
        <span class="art-light" aria-hidden="true"></span><span class="art-motes" aria-hidden="true"></span><span class="art-shine" aria-hidden="true"></span>
      </button>
    </div>
    {/if}
    <div class="art-eyebrow" data-testid="card-art-eyebrow"><svg class="art-motif" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={DECK_MOTIFS[deck] ?? (isAdultDeck ? DECK_MOTIFS.inferno : DECK_MOTIFS.spark)} /></svg>{eyebrow}</div>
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
  <!-- Living plate: same lerped pointer vars as staged art, inherited by DeckPlate layers. -->
  <div bind:this={bandEl} onpointermove={track} onpointerleave={untrack} onpointerup={untrack} class="plate-live">
    <DeckPlate {deck} {level} {compact} deckLabel={eyebrow} />
  </div>
{/if}
<style>
  .plate-live { position: absolute; inset: 0; }
  /* Art-less plates keep the card's paper-rag tooth (moved here 2.9.43 when .bleed rose above
     .card::before so the tooth could stop multiplying over staged art). Same texture, same
     0.32 multiply as Card.svelte's ::before: art-less cards look unchanged. */
  .plate-live::after { content: ""; position: absolute; inset: 0; pointer-events: none;
    /* r11: the 180px rag lattice was a visible regular grid on the plate (jurors:
       "grid pattern / cross-hatch screen texture reads digital"). Organic tooth now. */
    opacity: .5; mix-blend-mode: soft-light;
    background-image: url('../textures/paper-tooth.webp'); background-size: 256px 256px; }
  .heat-engraving { position: absolute; inset: 0; bottom: -79px; width: 100%; height: auto; object-fit: cover; object-position: 50% 0%;
    opacity: calc(.2 + var(--level, .3) * .6);
    /* r10 pressed-foil groove: a lit under-lip + dark upper wall turn flat line art into
       engraved foil in the stock. r13: + url(#ink-press) ink-spread wobble (jury: linework
       "too clean and vector-sharp" across 3 rounds) — microscopic letterpress physics. */
    filter: url(#ink-press) invert(1) sepia(.85) saturate(1.3)
      drop-shadow(0 1px 0 rgba(255, 228, 176, 0.32))
      drop-shadow(0 -1px 0 rgba(0, 0, 0, 0.72));
    mix-blend-mode: screen; pointer-events: none; }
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
    position: relative;
    /* paint-only plate extension (79px) must not be clipped - and must not add layout */
    overflow: visible;
    background: radial-gradient(120% 70% at 50% 0%,
      color-mix(in srgb, var(--tint, var(--ember)) calc(16% + var(--level, .3) * 20%), transparent), transparent 72%),
      var(--paper, var(--bg-2));
    width: 100%;
    /* flex 0 0 auto (S23 #8451): shrinking this box below the image's natural
       height pushed the eyebrow out of the treatment box and INTO the header
       meta (~78px overlap on device; 22-40px reproduced headlessly), because
       the overflowing content still paints where the next sibling lands.
       The prompt scroll area yields instead — it is built to scroll. */
    flex: 0 0 auto;
    min-height: 0;
    /* @1.3 S23 fix: .bleed is absolute over the whole card, so without a cap the
       treatment's bottom paints into .sheet's HEAT/meta row. Scale the cap with
       --fit so it always stays above the lower printed sheet. */
    /* r13 stage presence: 48% band ends exactly where the tall-phone sheet starts (sheet top
       = 50% cap - 10px inset = 48%) -> the whole art frame shows, nothing is cut by the sheet. */
    height: 41%;
    max-height: 41%;
    display: flex;
    flex-direction: column;
    /* 4px (2.9.43): the eyebrow-row + gap above the frame cost ~14px of visible art on short
       phones; the frame is the hero, so the chrome tightens. */
    gap: 4px;
  }
  /* Stage-mode authored face: .art-flip is omitted, so give the upper band explicit height. */
  .art-treatment:not(:has(.art-flip)) { height: 46%; }
  .hero-engraving { z-index: 0; opacity: calc(.22 + var(--level, .3) * .26);
    /* r10: the hero plate fills the treatment and runs down behind the sheet (kills the
       dead band between the artwork and the prompt plate in stage mode); debossed groove
       filter so the engraving reads pressed into the stock. r13: + ink-press wobble. */
    inset: 0 0 0 0; height: 100%; object-fit: cover; object-position: 50% 0%;
    filter: url(#ink-press) invert(1) sepia(.85) saturate(1.4)
      drop-shadow(0 1px 0 rgba(255, 228, 176, 0.30))
      drop-shadow(0 -1px 0 rgba(0, 0, 0, 0.70));
    translate: calc(var(--px, 0) * -7px) calc(var(--py, 0) * -5px);
    animation: art-breathe calc(9s - var(--level, .3) * 4s) ease-in-out infinite alternate; }
  @keyframes art-breathe { to { opacity: calc(.22 + var(--level, .3) * .3); } }
  /* Bone stock is dark warm like every deck (grade 2026-12-31: the cream
     frame flipped against the dark DeckPlate between deals), so its engraving
     is luminous foil in screen, same as ink/velvet. No data-paper variant. */
  .art-flip {
    width: 100%;
    min-height: 0;
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    flex: 1 1 auto;
    container-type: size;
    /* M6 option A (2026-12-28): the authored engraving is the card face's hero; the staged
       keeper frame is a keepsake medallion tucked into the lower corner, not a window.
       All journey-pinned affordances stay: data-testid, 2px border + offset outline,
       real aspect, tilt, click -> fullscreen stage. */
    justify-content: center;
    /* No reserved timer row (2.9.43): the countdown moved into the sheet plate in 2.9.41, so
       the old 24px top pad only pushed the keeper frame down and shrank the visible art.
       Narrower sides widen the frame. Heat reads once, in the sheet meta. */
    padding: 4px 6px 4px;
    perspective: 1000px;
    animation: art-deal 0.8s cubic-bezier(0.2, 1.35, 0.3, 1) both;
  }
  .art-flip.no-deal { animation: none; }
  @keyframes art-deal {
    from { transform: rotateY(88deg) translateY(26px) scale(0.94); opacity: 0; }
  }
  .art-frame {
    position: relative;
    display: block;
    /* Foil-matted keepsake inset seated BELOW the timer/pips row so no UI overlaps it.
       M5 (2026-12-28): taller frame fills the dead band and lets the authored plate carry the
       card face; the outer drop shadow was named a 'cheap digital crutch' by the juror, so
       the mount is now a flush letterpress inlay (contact line only, no floating throw). */
    height: auto;
    max-height: 100%;
    aspect-ratio: auto;
    width: auto;
    max-width: 100%;
    margin-top: 0;
    margin: 0;
    padding: 0;
    /* r15 per-deck foil finish: every deck keeps the gold foil base but leans 24% toward its own
       --tint, so the frame edge reads as that deck's foil stock (slow burn lavender-gilt, mindfuck
       magenta-gilt, spark amber-gilt) without touching layout or geometry pins. */
    border: 2px solid color-mix(in srgb, var(--tint, var(--ember)) 24%, #cfa05a);
    outline: 1px solid color-mix(in srgb, var(--tint, var(--ember)) 26%, rgba(212, 164, 90, 0.55));
    outline-offset: 3px;
    border-radius: 15px 12px 14px 11px / 12px 15px 11px 14px;
    overflow: hidden;
    background: #0a0609;
    /* Foil-stamped printed plate: matte bevel + double gold edge, not a glowing screen. */
    box-shadow:
      0 1px 0 rgba(255, 226, 176, 0.10),
      inset 0 1px 0 rgba(255, 236, 196, 0.34),
      inset 0 0 0 1px #e6c083,
      inset 0 0 0 3px rgba(28, 16, 12, 0.88),
      inset 0 0 0 5px rgba(170, 120, 60, 0.42),
      inset 0 0 26px rgba(0, 0, 0, 0.55);
    cursor: zoom-in;
    transform: rotateX(calc(var(--py, 0) * -7deg)) rotateY(calc(var(--px, 0) * 10deg));
    /* r11 stability: the old art-glow loop animated a multi-layer box-shadow with a
       calc() blur every frame (full repaint of the frame on Android WebView). Static
       foil bevel now; no glow pulse, no jank. */
    transform-style: preserve-3d;
  }
  .art-img {
    height: 100%;
    /* max constraints (not height:100%): a replaced element with both
       max-width and max-height scales DOWN preserving natural aspect —
       the journey's real-aspect assert (card-art-treatment) measures the
       img box, and height:100% letterboxed it (box 1.63 vs natural 1.33,
       FAIL 2026-12-15). Frame height is definite via the cap chain above. */
    width: auto;
    height: auto;
    max-width: 100cqw;
    max-height: 100cqh;
    margin-inline: auto;
    display: block;
    object-fit: contain;
    /* r13h (jury, 6+ runs: "AI illustration is glossy/digital, isolated from the stock"):
       PULL THE PRINT ONTO THE STOCK. Paper-fiber grain multiply = the ink sits IN paper;
       slight desaturation + soft-light tooth unify the rendering with the card's palette;
       a 1px ink-spread via drop-shadow keeps edges printed, not laser-cut. */
    filter: sepia(.14) contrast(1.06) saturate(.88);
    translate: calc(var(--px, 0) * 5px) calc(var(--py, 0) * 4px);
    animation: art-kenburns 12s ease-in-out infinite alternate;
  }
  /* r13h: the print grain sits over the img inside the frame — pointer-transparent, so
     the zoom tap still hits the img. */
  .art-frame::after {
    content: ''; position: absolute; inset: 0; pointer-events: none; z-index: 3;
    background: url('../textures/paper-fiber.webp');
    background-size: 130px 130px;
    mix-blend-mode: multiply;
    opacity: .34;
  }
  /* r6 P1#1 (2.9.43): the 28% multiply paper-fiber + vignette layer that sat over the staged
     frame was removed. It was a second dim layer on top of the card tooth — the same keeper
     art is shown with the shared filter only (sepia .14 / contrast 1.06 / saturate .94) on the
     Browse art band, so the play card now matches that brightness. The foil frame's own bevel
     rings stay; the inner dark vignette is lowered to Browse's 0.45. */
  @keyframes art-kenburns {
    to { transform: scale(1.08) translate(-1.5%, 1%); }
  }
  /* Reactive light: a warm source that follows the pointer across the
     print (soft-light so it lights the art, never washes it); idle it
     rests upper-centre. Intensity rises with heat. */
  .art-light { position: absolute; inset: -12%; pointer-events: none; z-index: 1;
    background: radial-gradient(46% 46% at var(--lx, 50%) var(--ly, 42%),
      rgba(255, 214, 160, calc(.34 + var(--level, .3) * .3)), transparent 70%);
    mix-blend-mode: soft-light; }
  /* Ember motes rising through the frame — two dot fields drifting up at
     different rates; denser/brighter as heat climbs. */
  .art-motes { position: absolute; inset: 0; pointer-events: none; z-index: 1;
    background-image:
      radial-gradient(1.6px 1.6px at 18% 82%, rgba(255,190,120,.9), transparent 70%),
      radial-gradient(1.2px 1.2px at 64% 92%, rgba(255,170,100,.8), transparent 70%),
      radial-gradient(1.4px 1.4px at 82% 70%, rgba(255,205,140,.85), transparent 70%),
      radial-gradient(1px 1px at 38% 96%, rgba(255,180,110,.7), transparent 70%),
      radial-gradient(1.3px 1.3px at 50% 76%, rgba(255,195,130,.8), transparent 70%);
    background-size: 100% 190%;
    opacity: calc(.25 + var(--level, .3) * .65);
    animation: art-motes calc(11s - var(--level, .3) * 5s) linear infinite; }
  @keyframes art-motes { to { background-position: 6px -190%, -4px -190%, 3px -190%, -6px -190%, 5px -190%; } }
  /* r11 stability: the 4s diagonal glare sweep read as a periodic flash over the art and
     kept a translateX layer repainting forever, so it is gone. */
  /* UX rescue 2026-12-25: with Option 3's floating sheet, an eyebrow below the art
     landed right on top of the meta/prompt and read as a collision. Place the deck
     label above the art frame as an intentional gold caption instead. */
  /* Deck identity: the shared deck motif engraved beside the eyebrow, deck-tinted and
     heat-reactive — a signature mark rather than a generic three-dot caption. */
  /* r14 stage: the deck caption is a stamped overlay on the frame's top-right corner (like the
     safeword tab top-left), NOT a flex row above the art — the frame now fills the whole band. */
  .art-eyebrow {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    text-align: center;
    font-family: var(--font-display);
    font-variant: small-caps;
    font-size: calc(14px * var(--fit, 1));
    font-weight: 700;
    letter-spacing: 0.24em;
    /* M4 (2026-12-28): deck name reads as letterpress ink (espresso-dominant) with only a
       hint of deck tint — the old 58% tint made SLOW BURN lavender on cream. */
    color: color-mix(in srgb, var(--tint, var(--ember)) 22%, #ffe1a4);
    text-shadow: 0 1px 3px rgba(0,0,0,.8);
    text-transform: uppercase;
    padding: 6px 17px;
    margin: 0;
    border: 0;
    border-radius: 4px 6px 4px 5px;
    /* r10 debossed deck plate: fibre-blended stock, rim + groove as inset shadows (no 1px
       vector border); padding keeps the old border-box geometry. */
    /* r11: unboxed hot-stamped deck caption. Jurors called the boxed plate "a thin vector
       border / UI chip"; the name is now foil-pressed straight into the stock between two
       fading foil rules (the motif + text carry the deck, no rectangle). */
    background: none;
    box-shadow: none;
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.82), 0 -1px 0 rgba(255, 232, 188, 0.14);
    position: absolute;
    top: 2px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 4;
  }
  /* Heat 7+ cards carry the safeword pill at the card's top-left (Card.svelte .safeword).
     Right-align the deck eyebrow on those cards so the pill cannot cover the deck name
     (S23 2.9.40: starter pill hid the "M" of MINDFUCK). */
  :global(.card:has(.safeword)) .art-eyebrow {
    left: auto;
    right: 10px;
    transform: none;
  }
  /* 2.9.45 (S23 2.9.44 audit): on phones the safeword pill and the right-aligned eyebrow
     cartouche collided — 38.6px overlap at 360x780 @1.0, worse at font scale 1.3 where the
     device showed FFFF covering the cartouche's left border. Phones: trim the ornaments and
     tighten the cartouche so both read; wide screens keep the full ornamented cartouche. */
  @media (max-width: 600px) {
    :global(.card:has(.safeword)) .art-eyebrow {
      font-size: calc(12px * var(--fit, 1));
      letter-spacing: 0.12em;
      gap: 5px;
      padding: 4px 10px;
    }
    :global(.card:has(.safeword)) .art-eyebrow::before,
    :global(.card:has(.safeword)) .art-eyebrow::after { display: none; }
  }
  .art-eyebrow::before, .art-eyebrow::after {
    content: "";
    display: block;
    width: clamp(18px, 5vmin, 34px);
    height: 1px;
    background: linear-gradient(90deg, transparent, #b58444);
  }
  .art-eyebrow::after { background: linear-gradient(90deg, #b58444, transparent); }
  .art-motif {
    width: 16px;
    height: 16px;
    flex: none;
    /* r13: dye the motif too — raw tint read neon on mindfuck (jury: "SaaS ripple icon").
       Ink-press wobble makes it stamp like the card art. */
    color: color-mix(in srgb, var(--tint-dye, var(--tint, var(--ember))) 45%, #ffe1a4);
    filter: url(#ink-press) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.7));
  }
  /* Etched material band closing the space between the art frame and the floating sheet.
     r12: was tinted with raw --tint — on neon decks (mindfuck #e04fd8) it read as a glowing
     magenta LED line (jury gap twice). Etched brass now, matching the eyebrow's gold. */
  .art-treatment::after {
    content: "";
    display: block;
    height: 1px;
    width: 78%;
    margin: 2px auto 0;
    background: linear-gradient(90deg, transparent,
      rgba(181, 132, 68, 0.48), transparent);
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
  /* Landscape phones (orientation: landscape + max-height: 500px; Q3 / r6 #6, 2.9.44):
     CardFace splits the card into bleed (left 48%) + sheet (right 52%) in this mode, but
     .art-treatment kept height:59% of the short card, collapsing the keeper frame to ~80x57
     inside the plate void (r6-12). In landscape the band owns the whole left panel and the
     eyebrow tightens so the 4:3 frame takes the full column height; art-less cards keep the
     DeckPlate as the fallback (same box). */
  @media (orientation: landscape) and (max-height: 500px) {
    .art-treatment { height: 100%; max-height: 100%; gap: 2px; }
    .art-treatment:not(:has(.art-flip)) { height: 100%; }
    .art-flip { padding: 2px 10px; }
    .art-eyebrow { margin-top: 2px; padding: 2px 12px; font-size: calc(12px * var(--fit, 1)); }
    /* The 48%-wide art panel cannot hold the safeword pill + the eyebrow's ornament rules
       at font_scale 1.3 (measured 191.8px wide, left edge 171px vs pill right ~183px):
       drop the two decorative rules in landscape so the eyebrow clears the pill. */
    .art-eyebrow::before, .art-eyebrow::after { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
      .art-flip, .art-img, .art-shine, .art-frame, .art-motes, .hero-engraving { animation: none !important; }
    .art-frame { transform: none !important; } .art-img, .hero-engraving { translate: none; } .art-light { display: none; }
  }
</style>