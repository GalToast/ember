<script lang="ts">
  // Shared entry atmosphere: the generated hero frame (Anima Noct, non-explicit)
  // with a scrim that stays tight behind the content so the figures breathe at
  // the edges. Used by the age gate and the splash so the entry reads as one system.
  // `calm` is for form-dense screens (setup): crown band only, art ends where
  // the form begins.
  //
  // 11/10 (2026-12-30): the hero is ALIVE and VIBE-REACTIVE on setup. A slow
  // Ken Burns drift (scale + pan, 26s alternate) keeps the couple breathing
  // instead of frozen; rising sparks thicken with the heat ceiling; and each
  // vibe re-grades the frame — Chill cools/desaturates and pulls back, Heat
  // warms and leans in, Inferno/Extreme/Mindfuck go deep red-violet and
  // close. Transitions are ~900ms so tapping a vibe feels like the room's
  // light changing, not a filter snapping. All motion stops under
  // prefers-reduced-motion (the grade still applies — colour is not motion).
  let {
    strength = 0.46,
    calm = false,
    vibe = 'mixup',
    heat = 6,
  }: { strength?: number; calm?: boolean; vibe?: string; heat?: number } = $props();
</script>

<div class="hero-bg" class:calm data-vibe={vibe} style="--hero-heat: {heat}" aria-hidden="true">
  <img src={`${import.meta.env.BASE_URL}hero-entry.webp`} alt="" style="opacity: {strength}" decoding="async" fetchpriority="high" />
  {#if calm}
    <span class="sparks"><i></i><i></i><i></i><i></i></span>
  {/if}
</div>

<style>
  .hero-bg {
    position: fixed;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 0;
    /* vibe grade defaults = Mixup, the house light */
    --hero-hue: 0deg;
    --hero-sat: 1.12;
    --hero-bright: 1.02;
    --hero-zoom: 1.07;
    --hero-pos: 50% 18%;
    --hero-glow: var(--ember);
    --hero-glow-a: 0.16;
  }
  .hero-bg[data-vibe='chill'] {
    --hero-hue: -14deg; --hero-sat: 0.8; --hero-bright: 1.0;
    --hero-zoom: 1.03; --hero-pos: 50% 12%;
    --hero-glow: var(--p1); --hero-glow-a: 0.10;
  }
  .hero-bg[data-vibe='heat'] {
    --hero-hue: 6deg; --hero-sat: 1.18; --hero-bright: 0.98;
    --hero-zoom: 1.11; --hero-pos: 50% 22%;
    --hero-glow: var(--ember); --hero-glow-a: 0.24;
  }
  .hero-bg[data-vibe='inferno'] {
    --hero-hue: 14deg; --hero-sat: 1.28; --hero-bright: 0.92;
    --hero-zoom: 1.16; --hero-pos: 50% 26%;
    --hero-glow: #ff3d2e; --hero-glow-a: 0.34;
  }
  .hero-bg[data-vibe='extreme'] {
    --hero-hue: -22deg; --hero-sat: 1.12; --hero-bright: 0.88;
    --hero-zoom: 1.19; --hero-pos: 50% 28%;
    --hero-glow: #b04dff; --hero-glow-a: 0.30;
  }
  .hero-bg[data-vibe='mindfuck'] {
    --hero-hue: 32deg; --hero-sat: 1.34; --hero-bright: 0.9;
    --hero-zoom: 1.22; --hero-pos: 50% 30%;
    --hero-glow: #ff2e88; --hero-glow-a: 0.36;
  }
  .hero-bg img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: saturate(1.08);
  }
  /* living glow behind the crown — breathes, recolours with the vibe,
     and deepens as the heat ceiling rises */
  /* r13l (setup jury, 3 of 4 runs: "the glowing radial backdrop / neon-orange halo
     / fantasy romance e-reader glow"): the emissive halo is gone. What sits behind
     the crown now is INK ON STOCK — a fibre-grain multiply plate plus one flat warm
     wash. No colour cycling, no heat-driven brightness, no breath. */
  .hero-bg::before {
    content: '';
    position: absolute;
    inset: 0;
    background:
      url('../textures/paper-fiber.webp'),
      radial-gradient(72% 42% at 50% 8%,
        color-mix(in srgb, var(--hero-glow) calc((var(--hero-glow-a) * 0.22) * 100%), transparent),
        transparent 70%);
    background-size: 180px 180px, auto;
    background-blend-mode: multiply, normal;
    opacity: 0.9;
  }
  /* r33 merge repair: the r13l fibre plate is full-screen (position: fixed inset 0).
     On `calm` screens (setup / resume) the art stops at the crown band, so the
     plate painted over the whole sheet below it and turned the felt grey
     (measured srgb(74,73,73) where the table is srgb(34,14,19)). The plate is
     ink on the ART — clip it to the same crown band + mask the art uses. */
  .hero-bg.calm::before {
    inset: 0 0 auto;
    height: clamp(180px, 34vh, 280px);
    -webkit-mask-image: linear-gradient(#000 68%, transparent 100%);
    mask-image: linear-gradient(#000 68%, transparent 100%);
  }
  /* local scrim: heavy only where the card sits, light at the edges */
  .hero-bg::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(58% 52% at 50% 50%, #0a0609e0, #0a06094c 88%),
      linear-gradient(#0a060973, #0a06091a 45%, #0a06098c);
  }
  /* Clarity pass 2026-12-30: the crown read muddy — 0.65 opacity under a
     b8 scrim at sat 0.9 buried the couple. Strength 0.82 (Setup), scrim
     halved, saturation/contrast up, mask holds to 68% before dissolving.
     Headline/teach keep legibility from weight + halo, verified by shot. */
  /* Calm (setup): crown band only — the art ends where the form begins, so
     figures never loom behind name fields or read as a stain behind the vibe
     row (the two failures that got the full-bleed version calmed away). */
  .hero-bg.calm img {
    height: clamp(180px, 34vh, 280px);
    object-position: var(--hero-pos);
    filter: hue-rotate(var(--hero-hue)) saturate(var(--hero-sat)) brightness(var(--hero-bright)) contrast(1.07);
    -webkit-mask-image: linear-gradient(#000 68%, transparent 100%);
    mask-image: linear-gradient(#000 68%, transparent 100%);
    transform-origin: 50% 20%;
    animation: hero-drift 26s ease-in-out infinite alternate;
    transition: filter 0.9s ease, object-position 0.9s ease, scale 0.9s ease;
    /* Flicker fix: vibe zoom rides the standalone `scale` property with a
       transition; inside keyframes it snapped 1.03->1.22 on a vibe tap. */
    scale: var(--hero-zoom);
  }
  @keyframes hero-drift {
    from { transform: scale(1) translateY(0); }
    to { transform: scale(1.05) translateY(-1.6%); }
  }
  .hero-bg.calm::after {
    background:
      radial-gradient(85% 60% at 50% 30%, #0a06097a, #0a060938 75%, transparent),
      linear-gradient(#0a060938, transparent 35%, transparent 75%, #0a06098c);
  }
  /* rising sparks over the crown; density/brightness follow the heat ceiling */
  .sparks { position: absolute; inset: 0 0 auto; height: clamp(180px, 34vh, 280px); overflow: hidden; }
  .sparks i {
    position: absolute; bottom: 6%; width: 3px; height: 3px; border-radius: 50%;
    background: var(--ember-soft);
    box-shadow: 0 0 7px 2px color-mix(in srgb, var(--hero-glow) 60%, transparent);
    opacity: 0;
    animation: spark-rise 8s linear infinite;
  }
  .sparks i:nth-child(1) { left: 12%; animation-delay: 0s; }
  .sparks i:nth-child(2) { left: 26%; animation-delay: 2.8s; animation-duration: 9.5s; }
  .sparks i:nth-child(3) { left: 41%; animation-delay: 1.4s; animation-duration: 7.5s; }
  .sparks i:nth-child(4) { left: 58%; animation-delay: 4.2s; animation-duration: 10s; }
  @keyframes spark-rise {
    0% { transform: translate(0, 0) scale(0.6); opacity: 0; }
    14% { opacity: calc(0.25 + var(--hero-heat) * 0.07); }
    100% { transform: translate(14px, -190px) scale(1.15); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .hero-bg.calm img { animation: none; }
    .hero-bg.calm img { transform: none; }
    .sparks { display: none; }
  }
</style>
