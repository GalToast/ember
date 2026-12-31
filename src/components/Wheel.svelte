<script lang="ts">
  // The naughty wheel.
  //
  // GEOMETRY CONTRACT (the thing that makes this honest): every segment's BISECTOR
  // is measured clockwise from the pointer at 12 o'clock. A segment owns the wedge
  // [span.start, span.end) from segmentSpans(), whose width is exactly the
  // segment's weight share — the wedge IS the odds (fix300 #30: equal wedges
  // over weights 2..18 lied). The spin's final rotation is
  // `turns*360 - bisector(target)`, so the wedge the reducer chose lands
  // EXACTLY under the pointer. The couple sees the segment that takes effect, and
  // onlanded() reports that same segment - the reducer still owns the truth.
  import { segmentSpans, type WheelSegment, type WheelSegmentId } from '../lib/wheel';
  import { onDestroy, tick } from 'svelte';

  let {
    segments,
    targetId,
    spinning,
    landedId = null,
    promise = '',
    controls = true,
    declinesLeft = null,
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
    /** rerolls left before the wheel locks until the next card (fix300 #29) */
    declinesLeft?: number | null;
    onlanded: (id: WheelSegmentId) => void;
    onaccept: () => void;
    onskip: () => void;
    onsoften: () => void;
    onexit: () => void;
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

  const spans = $derived(segmentSpans(segments));

  const landedSegment = $derived(segments.find((s) => s.id === landedId) ?? null);

  /** a point at `deg` degrees clockwise from 12 o'clock */
  function point(deg: number, radius: number): { x: number; y: number } {
    const rad = (deg * Math.PI) / 180;
    return { x: CX + radius * Math.sin(rad), y: CY - radius * Math.cos(rad) };
  }

  /** the wedge path for segment i: its weighted span, clockwise from the top */
  function wedgePath(i: number): string {
    const span = spans[i];
    const a = point(span.start, R);
    const b = point(span.end, R);
    const large = span.end - span.start > 180 ? 1 : 0;
    return `M${CX} ${CY} L${a.x.toFixed(2)} ${a.y.toFixed(2)} A${R} ${R} 0 ${large} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)} Z`;
  }

  /** where a segment's middle sits, clockwise from the pointer */
  function bisector(id: WheelSegmentId): number {
    return spans.find((s) => s.id === id)?.bisector ?? 0;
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
  // Landing unmounts the spinning status and mounts the actions; focus was
  // on <body> (or the now-gone status) and the result was colour + text with
  // no announcement (audit #88). Speak it (role=status below) and, when the
  // controls are ours to offer, land focus on Take it — but never steal it
  // from a control the player is already on (kind picker / end confirm).
  $effect(() => {
    if (!landed || !controls) return;
    void tick().then(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      document.querySelector<HTMLElement>('[data-testid="wheel-accept"]')?.focus({ preventScroll: true });
    });
  });

  const energyLevel = $derived(spinning && !landed ? 0.95 : landedSegment ? 0.7 : 0.34);
  const energy = $derived(energyLevel.toFixed(2));
</script>

<div class="wheel-screen" data-testid="wheel-screen">
  <h1 class="sr-only">The wheel</h1>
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
    role="img"
    aria-label="the naughty wheel"
    data-testid="wheel-svg"
  >
    <defs>
      <radialGradient id="wg-card" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="var(--ember-soft)" />
        <stop offset=".62" stop-color="var(--ember)" />
        <stop offset="1" stop-color="color-mix(in srgb, var(--ember) 55%, var(--bg))" />
      </radialGradient>
      <radialGradient id="wg-move" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="color-mix(in srgb, var(--p1) 45%, var(--bg))" />
        <stop offset=".68" stop-color="color-mix(in srgb, var(--p2-deep) 70%, var(--bg))" />
        <stop offset="1" stop-color="color-mix(in srgb, var(--p2-deep) 45%, var(--bg))" />
      </radialGradient>
    </defs>
    <circle class="rim" cx={CX} cy={CY} r="158" />
    <circle cx={CX} cy={CY} r={R} fill="var(--glass)" />
    <g bind:this={wheelGroup} class="wheel-disc">
      {#each segments as segment, i (segment.id)}
        <path
          class="wedge"
          class:won={landed && segment.id === landedId}
          d={wedgePath(i)}
          fill={segment.category === 'card' ? 'url(#wg-card)' : 'url(#wg-move)'}
          data-segment={segment.id}
        />
        {@const mid = point(spans[i].bisector, LABEL_R)}
        {@const stud = point(spans[i].start, R - 11)}
        <circle class="stud" cx={stud.x.toFixed(1)} cy={stud.y.toFixed(1)} r="3" />
        <text class="num {segment.category}" x={mid.x.toFixed(2)} y={mid.y.toFixed(2)} aria-hidden="true">{i + 1}</text>
      {/each}
      <circle class="facet" cx={CX} cy={CY} r="112" />
      <circle class="facet" cx={CX} cy={CY} r="58" />
    </g>
    <circle class="rim inner" cx={CX} cy={CY} r="152.5" />
    <!-- hub gem: fixed cap over the axle -->
    <g class="hub" class:lit={landed}>
      <circle cx={CX} cy={CY} r="27" />
      <path d={`M${CX} ${CY - 15} L${CX + 11} ${CY} L${CX} ${CY + 15} L${CX - 11} ${CY} Z`} />
      <circle cx={CX} cy={CY} r="3.2" fill="var(--ink)" stroke="none" />
    </g>
    <!-- the pointer: a cut gem at 12 o'clock, outside the rotating disc -->
    <path class="pointer" class:tick={spinning && !landed}
      d={`M${CX} 30 L${CX - 11} 12 L${CX} 1 L${CX + 11} 12 Z`} />
  </svg>

  {#if spinning && !landed}
    <p class="wheel-status" data-testid="wheel-spinning" role="status">Spinning…</p>
  {/if}

  {#if landedSegment}
    <p class="wheel-landed" data-testid="wheel-landed" role="status" aria-live="polite">{landedSegment.label}</p>
    {#if promise}
      <p class="wheel-promise" data-testid="wheel-promise">{promise}</p>
    {/if}
  {/if}

  <ol class="wheel-legend" data-testid="wheel-legend">
    {#each segments as segment, i (segment.id)}
      <li class:won={landed && segment.id === landedId}>{i + 1} · {segment.label} · {Math.round(spans[i].share * 100)}%</li>
    {/each}
  </ol>

  {#if landed && controls}
    <div class="wheel-actions">
      <button class="btn btn-primary" onclick={() => onaccept?.()} data-testid="wheel-accept">
        Take it
      </button>
      <button class="btn btn-ghost" onclick={() => onskip?.()} data-testid="wheel-skip">
        Skip{declinesLeft !== null ? ` (${declinesLeft} rerolls)` : ''}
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
  .wheel-screen{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:14px;padding:clamp(12px,3vmin,28px);text-align:center;z-index:1;overflow-y:auto;overscroll-behavior:contain}
  .wheel-thread{flex:none;width:min(88vw,350px)}
  .wheel{width:min(88vw,350px,50vh);aspect-ratio:1;height:auto;overflow:visible;filter:drop-shadow(0 18px 30px color-mix(in srgb, var(--bg) 55%, transparent)) drop-shadow(0 0 22px color-mix(in srgb, var(--ember) 18%, transparent))}
  .wheel-disc{transform-box:view-box;transform-origin:175px 175px}
  .rim,.facet{fill:none;stroke:color-mix(in srgb, var(--gold) 55%, transparent)}
  .rim.inner{stroke:var(--edge-strong)}
  .facet{stroke:color-mix(in srgb, var(--ink) 9%, transparent);pointer-events:none}
  .wedge{stroke:color-mix(in srgb, var(--gold) 34%, transparent);transition:filter .5s}
  .wedge.won{stroke:var(--ember-soft);stroke-width:2.5;filter:brightness(1.22) drop-shadow(0 0 10px color-mix(in srgb, var(--ember) 65%, transparent))}
  .stud{fill:var(--ember-soft);stroke:color-mix(in srgb, var(--gold) 65%, var(--bg));stroke-width:.8}
  .num{text-anchor:middle;dominant-baseline:middle;font-size:16px;font-weight:700;fill:var(--ink);pointer-events:none}
  .num.card{fill:var(--cta-ink)}
  .hub circle{fill:var(--shell-stock);stroke:color-mix(in srgb, var(--gold) 65%, transparent);stroke-width:1.2}
  .hub path{fill:url(#wg-card);stroke:var(--ember-soft);filter:drop-shadow(0 0 7px color-mix(in srgb, var(--ember) 55%, transparent))}
  .hub.lit path{animation:pulse .9s ease}
  @keyframes pulse{35%{filter:drop-shadow(0 0 18px var(--ember-soft)) brightness(1.35)}}
  .pointer{fill:var(--ember);stroke:var(--ember-soft);stroke-width:1.2;stroke-linejoin:round;transform-box:fill-box;transform-origin:50% 0;filter:drop-shadow(0 3px 8px color-mix(in srgb, var(--ember) 60%, transparent))}
  .pointer.tick{animation:tick .16s ease-in-out infinite alternate}
  @keyframes tick{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}
  .wheel-status,.wheel-landed,.wheel-promise{margin:0}
  .wheel-status{color:var(--ink-dim);font-size:.82rem;letter-spacing:.22em;text-transform:uppercase}
  .wheel-landed{font-family:var(--font-display);font-size:clamp(1.35rem,4.6vmin,2rem);font-weight:700;line-height:1.12;background:linear-gradient(92deg,var(--ember-soft),var(--ember) 55%,var(--p2));-webkit-background-clip:text;background-clip:text;color:transparent;animation:rise .5s cubic-bezier(.2,1.4,.4,1) both}
  .wheel-promise{color:var(--ink-dim);font-size:.95rem;max-width:34ch;animation:rise .5s .08s both}
  @keyframes rise{from{opacity:0;transform:translateY(8px)}}
  .wheel-legend{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:2px 18px;margin:0;padding:13px 16px 11px;list-style:none;font-size:13px;color:var(--ink-dim);text-align:left;border:1px solid color-mix(in srgb, var(--gold) 30%, transparent);border-radius:var(--r-md);background:var(--glass);box-shadow:inset 0 1px 0 color-mix(in srgb, var(--ember-soft) 9%, transparent);max-width:430px;width:min(92vw,430px)}
  .wheel-legend::before{content:'';position:absolute;top:-4.5px;left:50%;width:8px;height:8px;transform:translateX(-50%) rotate(45deg);background:var(--ember);border:1px solid var(--ember-soft);box-shadow:0 0 9px color-mix(in srgb, var(--ember) 70%, transparent)}
  /* Grade 2026-12-31: nowrap+ellipsis truncated 'Intimacy Challenge · 1…' —
     legend entries wrap in full instead of clipping the odds. */
  .wheel-legend li{white-space:normal;overflow-wrap:break-word;line-height:1.35;padding-block:2px}
  .wheel-legend li.won{color:var(--ember-soft);font-weight:700;text-shadow:0 0 12px color-mix(in srgb, var(--ember) 55%, transparent)}
  /* Grade 2026-12-31: four buttons in one row clipped 'Skip (3 rerol…' and
     'Soften next'. Take it owns row one; the three secondary actions share
     row two at ~1/3 width each, where every label (reroll count included)
     fits unclipped. */
  .wheel-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;width:min(94vw,430px)}
  .wheel-actions .btn{min-width:0;min-height:52px;padding-inline:10px;white-space:nowrap}
  .wheel-actions .btn-primary{grid-column:1/-1}
  /* Short phones (320x568 / 360x640, audit #28): thread + disc + landed +
     promise + legend + actions measured ~662px in a centred non-scrolling
     column, clipping Take it/Skip/Done off-screen. Shrink the disc and the
     gaps so the whole decision fits; overflow-y above is the backstop. */
  @media (max-height:700px){
    .wheel-screen{gap:8px;padding:10px 12px}
    .wheel-screen>*{flex:none}
    .wheel{width:min(88vw,350px,32dvh)}
    .wheel-legend{padding:8px 14px 7px;font-size:12px}
    .wheel-legend li{padding-block:1px}
    .wheel-landed{font-size:1.2rem}
    .wheel-promise{font-size:.88rem}
  }
  @media (prefers-reduced-motion:reduce){.pointer.tick,.hub.lit path,.wheel-landed,.wheel-promise{animation:none}.wedge{transition:none}}
</style>
