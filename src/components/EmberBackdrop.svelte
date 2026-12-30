<script lang="ts">
  // Shared entry atmosphere: the generated hero frame (Anima Noct, non-explicit)
  // with a scrim that stays tight behind the content so the figures breathe at
  // the edges. Used by the age gate and the splash so the entry reads as one system.
  // `calm` is for form-dense screens (setup): the same frame defocused so the
  // couple reads as a warm presence behind the form, never a second subject
  // fighting the controls. Tuned 2026-12-30: blur 26 + strength 0.13 erased
  // the art entirely (setup graded "no hero"); blur 6 at 0.6 keeps faces
  // soft and peripheral while the central scrim holds text contrast.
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
  /* Calm (setup): crown band only — the art ends where the form begins, so
     figures never loom behind name fields or read as a stain behind the vibe
     row (the two failures that got the full-bleed version calmed away). */
  .hero-bg.calm img {
    height: clamp(180px, 34vh, 280px);
    object-position: 50% 18%;
    filter: saturate(.9) brightness(.9);
    -webkit-mask-image: linear-gradient(#000 45%, transparent 100%);
    mask-image: linear-gradient(#000 45%, transparent 100%);
  }
  .hero-bg.calm::after {
    background:
      radial-gradient(85% 60% at 50% 30%, #0a0609b8, #0a060966 75%, transparent),
      linear-gradient(#0a060959, transparent 35%, transparent 75%, #0a0609a6);
  }
</style>
