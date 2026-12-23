<script lang="ts">
  // Shared entry atmosphere: the generated hero frame (Anima Noct, non-explicit)
  // with a scrim that stays tight behind the content so the figures breathe at
  // the edges. Used by the age gate and the splash so the entry reads as one system.
  let { strength = 0.46, lift = false }: { strength?: number; lift?: boolean } = $props();
</script>

<div class="hero-bg" class:lift aria-hidden="true">
  <img src="/hero-entry.webp" alt="" style="opacity: {strength}" />
</div>

<style>
  .hero-bg {
    position: absolute;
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
  /* Setup opts into a lighter scrim: measured 2026-12-23, art texture in the side
     margins 18.70 -> 22.23 (+19%) while the h1 contrast stayed 16.42 (needs 4.5).
     The age gate and splash keep the default so the entry system is unchanged. */
  .hero-bg.lift::after {
    background:
      radial-gradient(ellipse 58% 52% at 50% 50%, color-mix(in srgb, var(--bg) 76%, transparent), color-mix(in srgb, var(--bg) 12%, transparent) 88%),
      linear-gradient(180deg, color-mix(in srgb, var(--bg) 30%, transparent), color-mix(in srgb, var(--bg) 6%, transparent) 45%, color-mix(in srgb, var(--bg) 38%, transparent));
  }
  /* local scrim: heavy only where the card sits, light at the edges */
  .hero-bg::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 58% 52% at 50% 50%, color-mix(in srgb, var(--bg) 88%, transparent), color-mix(in srgb, var(--bg) 30%, transparent) 88%),
      linear-gradient(180deg, color-mix(in srgb, var(--bg) 45%, transparent), color-mix(in srgb, var(--bg) 10%, transparent) 45%, color-mix(in srgb, var(--bg) 55%, transparent));
  }
</style>
