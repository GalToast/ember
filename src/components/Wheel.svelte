<script lang="ts">
  // The naughty wheel.
  //
  // GEOMETRY CONTRACT (the thing that makes this honest): every segment's BISECTOR
  // is measured clockwise from the pointer at 12 o'clock. A segment i owns the wedge
  // [i*step, (i+1)*step); its bisector sits at i*step + step/2. The spin's final
  // rotation is `turns*360 - bisector(target)`, so the wedge the reducer chose lands
  // EXACTLY under the pointer. The couple sees the segment that takes effect, and
  // onlanded() reports that same segment - the reducer still owns the truth.
  import type { WheelSegment, WheelSegmentId } from '../lib/wheel';
  import { onDestroy } from 'svelte';

  let {
    segments,
    targetId,
    spinning,
    landedId = null,
    promise = '',
    controls = true,
    onlanded,
    onaccept,
    onskip,
    onsoften,
    onexit,
  }: {
    segments: WheelSegment[];
    targetId: WheelSegmentId;
    spinning: boolean;
    landedId?: WheelSegmentId | null;
    promise?: string;
    controls?: boolean;
    onlanded?: (id: WheelSegmentId) => void;
    onaccept?: () => void;
    onskip?: () => void;
    onsoften?: () => void;
    onexit?: () => void;
  } = $props();

  const CX = 175;
  const CY = 175;
  const R = 150;
  const LABEL_R = 86;

  let landed = $state(false);
  let fired = $state(false);
  let finalRotation = $state(0);
  let wheelGroup = $state<SVGGElement | null>(null);
  let frame: number | null = null;
  // B11 (audit 2026-12-13): unmount mid-spin used to leave the rAF chain running on a
  // detached element until the 3s spin finished. Cancel on destroy.
  onDestroy(() => { if (frame !== null) cancelAnimationFrame(frame); });
  /** plain (untracked) so the spin effect never re-enters itself */
  let wasSpinning = false;

  const n = $derived(segments.length);
  const step = $derived(n > 0 ? 360 / n : 0);

  const landedSegment = $derived(segments.find((s) => s.id === landedId) ?? null);

  /** a point at `deg` degrees clockwise from 12 o'clock */
  function point(deg: number, radius: number): { x: number; y: number } {
    const rad = (deg * Math.PI) / 180;
    return { x: CX + radius * Math.sin(rad), y: CY - radius * Math.cos(rad) };
  }

  /** the wedge path for segment i: [i*step, (i+1)*step) clockwise from the top */
  function wedgePath(i: number): string {
    const a = point(i * step, R);
    const b = point((i + 1) * step, R);
    const large = step > 180 ? 1 : 0;
    return `M${CX} ${CY} L${a.x.toFixed(2)} ${a.y.toFixed(2)} A${R} ${R} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} A${R} ${R} 0 ${large} 0 ${CX} ${CY} Z`;
  }

  /** where a segment's middle sits, clockwise from the pointer */
  function bisector(id: WheelSegmentId): number {
    const i = segments.findIndex((s) => s.id === id);
    if (i < 0) return 0;
    return i * step + step / 2;
  }

  function applyRotation(deg: number): void {
    if (wheelGroup) wheelGroup.style.transform = `rotate(${deg}deg)`;
  }

  function finish(): void {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    applyRotation(finalRotation);
    landed = true;
    if (!fired) {
      fired = true;
      onlanded?.(targetId);
    }
  }

  function startSpin(): void {
    if (landed || fired) return;
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // the target's bisector comes to the pointer; the randomness is in the NUMBER of
    // turns, never in the landing - a spin that stops on a different segment than the
    // one that takes effect is the one thing this wheel must never do.
    const turns = 4;
    finalRotation = turns * 360 - bisector(targetId);
    if (reduced) {
      finish();
      return;
    }
    const duration = 3000;
    let start: number | null = null;
    const animate = (t: number): void => {
      if (start === null) start = t;
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      applyRotation(finalRotation * eased);
      if (p < 1) frame = requestAnimationFrame(animate);
      else finish();
    };
    frame = requestAnimationFrame(animate);
  }

  $effect(() => {
    const now = spinning;
    if (now && !wasSpinning) {
      // a fresh spin: reset the wheel and the one-shot latch
      landed = false;
      fired = false;
      finalRotation = 0;
      applyRotation(0);
      startSpin();
    }
    wasSpinning = now;
  });

  // The thread above the wheel is the same signature element the hub and the closer
  // carry (see src/app.css): it answers the spin, never competes with it. Restrained
  // while idle, fully awake while the disc is turning, warm and settled once the
  // segment is under the pointer.
  const energyLevel = $derived(spinning && !landed ? 0.95 : landedSegment ? 0.7 : 0.34);
  const energy = $derived(energyLevel.toFixed(2));
</script>

<div class="wheel-screen" data-testid="wheel-screen">
  <!-- the ember thread: p1 on the left, p2 on the right; the wheel lands between them -->
  <div class="ethread wheel-thread" data-testid="ember-thread" style="--thread-energy:{energy}">
    <svg class="ethread-svg" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ethread-grad-wheel" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="var(--thread-a)" />
          <stop offset="0.44" stop-color="var(--thread-mid-a)" />
          <stop offset="0.56" stop-color="var(--thread-mid-b)" />
          <stop offset="1" stop-color="var(--thread-b)" />
        </linearGradient>
      </defs>
      <path class="ethread-line" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" stroke="url(#ethread-grad-wheel)" />
      <path class="ethread-spark" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" pathLength="100" />
    </svg>
    <span class="ethread-cap from" aria-hidden="true"></span>
    <span class="ethread-cap to" aria-hidden="true"></span>
  </div>

  <svg
    class="wheel"
    viewBox="0 0 350 350"
    aria-label="the naughty wheel"
    data-testid="wheel-svg"
  >
    <circle cx={CX} cy={CY} r={R} fill="var(--glass)" />
    <g bind:this={wheelGroup} class="wheel-disc">
      {#each segments as segment, i (segment.id)}
        <path
          d={wedgePath(i)}
          /* Ballot #1 Q2 (B): the ember palette, not gold/grey. Measured with the
             dark label: ember 5.7:1, p2 5.7:1 - both clear 4.5:1. */
          fill={segment.category === 'card' ? 'var(--ember)' : 'var(--p2)'}
          stroke="var(--edge)"
          stroke-width="1"
          data-segment={segment.id}
        />
        {@const mid = point(i * step + step / 2, LABEL_R)}
        <text
          x={mid.x.toFixed(2)}
          y={mid.y.toFixed(2)}
          text-anchor="middle"
          dominant-baseline="middle"
          font-size="16"
          font-weight="700"
          /* Measured 2026-12-17: --ink on --ember-soft = 1.40:1 and on --ink-dim =
             2.34:1, unreadable. Dark ink clears both (13.2:1 / 7.4:1). */
          fill="var(--bg)"
          style="pointer-events: none;"
          aria-hidden="true"
        >
          {i + 1}
        </text>
      {/each}
    </g>
    <!-- the pointer: fixed at 12 o'clock, outside the rotating disc -->
    <path d={`M${CX} 14 L${CX - 9} 0 L${CX + 9} 0 Z`} fill="var(--ember)" />
  </svg>

  {#if spinning && !landed}
    <p class="wheel-status" data-testid="wheel-spinning">Spinning…</p>
  {/if}

  {#if landedSegment}
    <p class="wheel-landed" role="status" data-testid="wheel-landed">{landedSegment.label}</p>
    {#if promise}
      <p class="wheel-promise" data-testid="wheel-promise">{promise}</p>
    {/if}
  {/if}

  <ol class="wheel-legend" data-testid="wheel-legend">
    {#each segments as segment, i (segment.id)}
      <li class:landed={segment.id === landedId}>{i + 1} · {segment.label}</li>
    {/each}
  </ol>

  {#if landed && controls}
    <div class="wheel-actions">
      <button class="btn btn-primary" onclick={() => onaccept?.()} data-testid="wheel-accept">
        Take it
      </button>
      <button class="btn btn-ghost" onclick={() => onskip?.()} data-testid="wheel-skip">
        Skip
      </button>
      <button class="btn btn-ghost" onclick={() => onsoften?.()} data-testid="wheel-soften">
        Soften next
      </button>
      <button class="btn btn-ghost" onclick={() => onexit?.()} data-testid="wheel-exit">
        Done
      </button>
    </div>
  {/if}
</div>

<style>
  .wheel-screen {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: clamp(12px, 3vmin, 28px);
    text-align: center;
    z-index: 1;
  }
  .wheel-thread {
    flex: none;
    width: min(88vw, 350px);
  }
  .wheel {
    /* Square by BOTH axes: in landscape, 88vw is huge while vh is tiny —
       a width-only size + max-height squash letterboxed the disc and the
       centered column pushed its top off-screen (S23 device proof
       2026-12-16, s23-qw2-landscape.png). Cap by vh too, keep aspect. */
    width: min(88vw, 350px, 46vh);
    height: auto;
    aspect-ratio: 1;
    overflow: visible;
  }
  .wheel-disc {
    transform-box: view-box;
    transform-origin: 175px 175px;
    transition: none;
  }
  .wheel-status {
    margin: 0;
    color: var(--ink-dim);
    font-size: 0.95rem;
    letter-spacing: 0.02em;
  }
  .wheel-landed {
    margin: 0;
    color: var(--ink);
    font-size: clamp(1.2rem, 4.4vmin, 1.9rem);
    font-weight: 700;
    /* the landing beat: a short spring pop so the result reads as an arrival */
    animation: landed-pop 0.42s var(--spring) both;
  }
  @keyframes landed-pop {
    from { transform: scale(0.86); opacity: 0; }
    to { transform: scale(1); opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    .wheel-landed { animation: none; }
  }
  .wheel-promise {
    margin: 0;
    color: var(--ink-dim);
    font-size: 0.95rem;
    max-width: 34ch;
  }
  .wheel-legend {
    display: grid; grid-template-columns: 1fr 1fr; gap: 2px 18px;
    margin: 0; padding: 0 8px; list-style: none;
    font-size: 12.5px; color: var(--ink-dim); text-align: left;
    max-width: 430px; width: min(92vw, 430px);
  }
  .wheel-legend li { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .wheel-legend li.landed { color: var(--ember-soft); font-weight: 700; }
  .wheel-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    justify-content: center;
  }
  .wheel-actions .btn {
    padding: 13px 16px;
  }

  /* LANDSCAPE (780x360): the old one-column stack pushed the legend and the action row
     under the 360px fold and the screen does not scroll — Take it / Skip / Soften next /
     Done were unreachable except by rotating back to portrait (S21 capture 2026-12-22).
     Wide-and-short gets two columns: the disc on the left, result + legend + actions on
     the right. The disc scales by height (not 42vh) so the segment numbers stay legible;
     the media block is appended last so it wins over the base rules by source order. */
  @media (max-height: 480px) {
    .wheel-screen {
      display: grid;
      grid-template-columns: auto minmax(0, 470px);
      grid-template-rows: auto auto auto auto auto;
      column-gap: clamp(16px, 4vmin, 40px);
      row-gap: 4px;
      align-items: center;
      justify-content: center;
      justify-items: center;
      align-content: safe center;
      padding: clamp(8px, 2vmin, 14px);
      overflow-y: auto;
    }
    .wheel-thread { grid-column: 1; grid-row: 1; width: min(36vw, 230px); }
    .wheel { grid-column: 1; grid-row: 2 / span 4; width: min(64vh, 250px); }
    .wheel text { font-size: 23px; }
    .wheel-status, .wheel-landed, .wheel-promise, .wheel-legend, .wheel-actions { grid-column: 2; }
    .wheel-status { grid-row: 1; }
    .wheel-landed { grid-row: 2; font-size: clamp(1.1rem, 4.6vmin, 1.6rem); }
    .wheel-promise { grid-row: 3; }
    .wheel-legend { grid-row: 4; width: 100%; max-width: none; font-size: 12px; }
    .wheel-actions { grid-row: 5; align-self: end; }
  }
</style>
