<script lang="ts">
  // Shared entry atmosphere: the generated hero frame (Anima Noct, non-explicit)
  // with a scrim that stays tight behind the content so the figures breathe at
  // the edges. Used by the age gate and the splash so the entry reads as one system.
  let { strength = 0.46 }: { strength?: number } = $props();
</script>

<div class="hero-bg" aria-hidden="true">
  <img src={`${import.meta.env.BASE_URL}hero-entry.webp`} alt="" style="opacity: {strength}" />
</div>

<style>
  .hero-bg {
    position: absolute;
    /* 2.9.34: start the artwork below the camera safe-area so it never bleeds into the
       punch-hole on extreme-notch devices (panel r5 residual). Notch strip stays base dark. */
    left: 0; right: 0; bottom: 0;
    top: var(--safe-top, 34px);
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
    /* 2.9.33: tone the artwork into the ember palette - the raw frame's warm/pink cast read
       as a palette mismatch against the dark ember sheet (external panel r2). Desaturate,
       warm-shift toward ember, darken slightly so it sits in-family. */
    filter: saturate(0.72) brightness(0.9) sepia(0.22) hue-rotate(-6deg);
  }
  /* local scrim: heavy only where the card sits, light at the edges */
  .hero-bg::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 62% 56% at 50% 50%, color-mix(in srgb, var(--bg) 94%, transparent), color-mix(in srgb, var(--bg) 34%, transparent) 90%), /* 2.9.36: stronger scrim behind the content so the hero stops competing with the greeting/action group (panel r9); edges keep the artwork */
      linear-gradient(180deg, color-mix(in srgb, var(--bg) 45%, transparent), color-mix(in srgb, var(--bg) 10%, transparent) 45%, color-mix(in srgb, var(--bg) 55%, transparent));
  }
</style>
