<script lang="ts">
  // Shared entry atmosphere: the generated hero frame (Anima Noct, non-explicit)
  // with a scrim that stays tight behind the content so the figures breathe at
  // the edges. Used by the age gate and the splash so the entry reads as one system.
  // `calm` is for form-dense screens (setup): the same frame, defocused and
  // dimmed to a warm wash, so giant cropped figures never fight the controls.
  let { strength = 0.46, calm = false }: { strength?: number; calm?: boolean } = $props();
</script>

<div class="hero-bg" class:calm aria-hidden="true">
  <img src={`${import.meta.env.BASE_URL}hero-entry.webp`} alt="" style="opacity: {strength}" />
</div>

<style>
  .hero-bg {
    position: fixed;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    /* explicit base layer: hosts lift their content above it (Setup did not, so the
       hero glow painted over static text in landscape, S21 capture 2026-12-22) */
    z-index: 0;
  }
  .hero-bg img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    filter: saturate(1.08);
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
  /* Calm (setup, 2026-12-30 audit): hero figures at full sharpness loomed behind
     the headline and name fields and the orange mass read as a stain behind
     "Pick a vibe". Defocus + desaturate + a near-opaque central scrim leaves
     only ember warmth at the edges — atmosphere, not a second subject. */
  .hero-bg.calm img {
    filter: blur(26px)saturate(.6)brightness(.7);
    scale:1.12;
  }
  .hero-bg.calm::after {
    background:
      radial-gradient(82% 72% at 50% 46%, #0a0609f2, #0a0609a6 82%, #0a060973);
  }
</style>
