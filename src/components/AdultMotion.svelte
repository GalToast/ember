<script lang="ts">
  /**
   * AdultMotion — the illustration band for explicit-adult cards.
   *
   * Animated, stylized line-art only: abstract loops, ribbons and heat pulses with
   * two-player color interplay. No anatomical rendering. The motif is deterministic
   * from cardId (FNV-1a), so the same card always looks the same on every device.
   * Under prefers-reduced-motion all loops stop and the drawing lands instantly.
   */
  import type { DeckId } from '../lib/schema';

  let { deck, cardId = '' }: { deck: DeckId; cardId?: string } = $props();

  function hash(s: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  const h = $derived(hash(cardId || deck));
  const shapeId = $derived(h % 8);
  const tilt = $derived((h % 9) - 4);
  const p1Ratio = $derived(((h >> 4) % 100) / 100);
  const p2Ratio = $derived(((h >> 8) % 100) / 100);

  const SHAPES: Record<number, string> = {
    0: 'M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8-2.8M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',
    1: 'M3 12c2-4 5-3 7-1s4 5 1 7M21 12a9 9 0 1 1-4.5-7.7L6 8',
    2: 'M12 3c1 3-2 4.5-2 8a2 2 0 0 0 4 .2C14 8 16 9.5 15.5 13A4.5 4.5 0 0 1 6.6 12C6 7.5 10 6 12 3Z',
    3: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11ZM9.5 9a2.5 2.5 0 1 1 4.5 1.5c-.5.5-2 1-2 2.5M12 17v.01',
    4: 'M12 3c0 3-3 4-3 7M12 3c0 3 3 4 3 7M6 21c0-6 6-8 6-14 0 6 6 8 6 14M3 16c2-3 4-4 6-5M21 16c-2-3-4-4-6-5',
    5: 'M5 12a7 7 0 0 0 6.1 2H19M9.5 9a2.5 2.5 0 1 1 4.5 1.5c-.5.5-2 1-2 2.5M12 17v.01',
    6: 'M12 3c0 3-3 4-3 7M12 3c0 3 3 4 3 7M6 21c0-6 6-8 6-14 0 6 6 8 6 14',
    7: 'M3 12c2-4 5-3 7-1s4 5 1 7M21 12a9 9 0 1 1-4.5-7.7L6 8M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8Z',
  };
</script>

<div
  class="band"
  aria-hidden="true"
  data-motion-seed={h}
  data-shape={shapeId}
  style="--tilt: {tilt}deg; --p1-ratio: {p1Ratio}; --p2-ratio: {p2Ratio}"
>
  <svg viewBox="0 0 24 24" fill="none" stroke-width="0.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="motif lead" d={SHAPES[shapeId]} />
    <path class="motif echo" d={SHAPES[(shapeId + 3) % 8]} />
  </svg>
</div>

<style>
  .band {
    flex: 0 0 auto;
    width: 100%;
    height: clamp(72px, 26%, 200px);
    display: grid;
    place-items: center;
    overflow: hidden;
    position: relative;
    border-radius: 6px;
    background: radial-gradient(ellipse at 50% 120%, rgba(255, 107, 53, 0.10), transparent 62%);
    mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
    -webkit-mask-image: linear-gradient(180deg, transparent, #000 18%, #000 82%, transparent);
  }
  .band::before,
  .band::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .band::before {
    background: radial-gradient(ellipse at 35% 110%, var(--p1), transparent 60%);
    opacity: calc(0.04 + var(--p1-ratio) * 0.10);
  }
  .band::after {
    background: radial-gradient(ellipse at 65% 110%, var(--p2), transparent 60%);
    opacity: calc(0.03 + var(--p2-ratio) * 0.09);
  }
  .band svg {
    position: relative;
    /* Leave room for the ±4deg tilt and the 1.05 breath scale inside the band. */
    width: min(52%, 180px);
    height: 78%;
    max-height: 180px;
    transform: rotate(var(--tilt, 0deg)) scale(1);
    animation: breathe 3.2s ease-in-out infinite;
  }
  .band .motif {
    stroke-dasharray: 120;
    stroke-dashoffset: 120;
    animation: draw 900ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards;
  }
  .band .lead { stroke: var(--ember-soft, #ffc46b); }
  .band .echo {
    stroke: var(--p2, #ff3d6e);
    opacity: 0.38;
    animation: draw 1100ms cubic-bezier(0.2, 0.6, 0.2, 1) forwards, flicker 2.8s ease-in-out infinite;
  }

  @keyframes draw {
    to { stroke-dashoffset: 0; }
  }
  @keyframes breathe {
    0%, 100% { transform: rotate(var(--tilt, 0deg)) scale(1); opacity: 0.72; }
    50% { transform: rotate(var(--tilt, 0deg)) scale(1.05); opacity: 1; }
  }
  @keyframes flicker {
    0%, 100% { opacity: 0.24; }
    50% { opacity: 0.52; }
  }

  @media (prefers-reduced-motion: reduce) {
    .band svg,
    .band .motif {
      animation: none !important;
      transition: none !important;
    }
    .band .motif { stroke-dashoffset: 0; }
    .band svg {
      transform: rotate(var(--tilt, 0deg)) scale(1);
      opacity: 1;
    }
  }
</style>
