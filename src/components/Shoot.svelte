<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { chime, unlockAudio } from '../lib/audio.svelte';
  import { haptics } from '../lib/haptics';
  import Icon from './Icon.svelte';
  import type { Target, ShootMode, ShootStage } from '../lib/shoot';
  // makeTargets comes from the tested module. The previous build inlined a SECOND
  // copy of it here, on the belief that importing would create a circular dependency
  // (there is none: shoot.ts does not import this component), so the layout logic
  // that actually shipped was the copy no test ever ran.
  import { hitTest, shotsToRoundEnd, makeTargets } from '../lib/shoot';

  // ---- Props (exact names per integration contract) ----
  let {
    mode,
    stage,
    shotCount,
    onhit,
    onfallback,
    onroundend,
    onexit,
  }: {
    mode: ShootMode;
    stage: ShootStage;
    shotCount: number;
    onhit: () => void;
    /** the camera was refused or is unavailable: the round continues as tap-the-shape */
    onfallback: () => void;
    onroundend: () => void;
    onexit: () => void;
  } = $props();

  // ---- Local state ----
  let targets = $state<Target[]>([]);
  let videoEl = $state<HTMLVideoElement | null>(null);
  let stream = $state<MediaStream | null>(null);
  let wakeLock: WakeLockSentinel | null = null;
  let containerEl = $state<HTMLDivElement | null>(null);
  let isMounted = $state(false);

  // Derived: the round is done when the reducer's shot count reaches the limit. The
  // counter is the single source of truth for that — not "are there any targets left".
  const roundDone = $derived(shotCount >= shotsToRoundEnd(mode));

  // ---- Camera lifecycle ----
  let cameraStarting = false;

  async function startCamera() {
    if (stream || cameraStarting) return; // already running, or a request is in flight
    cameraStarting = true;
    try {
      unlockAudio();
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      stream = s;
      if (videoEl) {
        videoEl.srcObject = s;
        await videoEl.play().catch(() => {});
      }
    } catch {
      // No camera, or permission refused. The camera is the PRIMARY path, so this is
      // not a dead end: the reducer moves the round to the tap-the-shape fallback and
      // the game carries on. The previous build swallowed the error and left a black
      // screen with invisible targets sitting on it.
      onfallback();
    } finally {
      cameraStarting = false;
    }
  }

  function stopCamera() {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }

  async function requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        wakeLock = await (navigator as any).wakeLock.request('screen');
        wakeLock?.addEventListener('release', () => { wakeLock = null; });
      }
    } catch {
      // Wake lock not supported or denied — not critical
    }
  }

  function releaseWakeLock() {
    try { wakeLock?.release(); } catch { /* ignore */ }
    wakeLock = null;
  }

  // ---- Target management ----
  // makeTargets is imported from ../lib/shoot — the tested module. The previous build
  // inlined a second copy of it here, so the layout logic that shipped was the copy
  // no test ever ran.
  let lastViewport = $state({ width: 0, height: 0 });

  function layoutTargets(width: number, height: number) {
    if (targets.length === 0) {
      targets = makeTargets(mode, shotsToRoundEnd(mode), { width, height });
      lastViewport = { width, height };
      return;
    }
    // A resize (keyboard, URL bar, rotation) must MOVE the targets, not replace them:
    // regenerating them mid-game makes the shot you were lining up jump away.
    //
    // IDEMPOTENCE: this runs inside an effect that also reads `targets`, so writing
    // `targets` unconditionally would re-trigger that effect forever (Svelte's
    // effect_update_depth_exceeded). When nothing moved, write NOTHING.
    const sx = lastViewport.width > 0 ? width / lastViewport.width : 1;
    const sy = lastViewport.height > 0 ? height / lastViewport.height : 1;
    if (sx === 1 && sy === 1) return;
    targets = targets.map((t) => ({ ...t, x: t.x * sx, y: t.y * sy }));
    lastViewport = { width, height };
  }

  // ---- Pointer handling ----
  function handlePointerDown(e: PointerEvent, target: Target) {
    e.preventDefault(); // Suppress pinch-zoom on target
    // The hit test works in AREA space (the same space the targets' x/y live in), so
    // the point must be measured from the game area's origin — NOT from the target's
    // own box. Measuring from the box put the point in a different space than the
    // one hitTest() expects, and no real click could ever land on a target.
    const area = containerEl?.getBoundingClientRect();
    const px = e.clientX - (area?.left ?? 0);
    const py = e.clientY - (area?.top ?? 0);

    if (hitTest(px, py, target)) {
      // Hit!
      chime();
      haptics.next();
      targets = targets.filter((t) => t.id !== target.id);
      onhit();
    }
  }

  // ---- Lifecycle ----
  $effect(() => {
    if (!isMounted) return;
    if (stage === 'camera') {
      startCamera();
      requestWakeLock();
    } else if (stage === 'card') {
      stopCamera();
      releaseWakeLock();
    }
  });

  $effect(() => {
    if (!isMounted || !containerEl) return;
    if (stage !== 'camera' && stage !== 'fallback') return;
    // The round is over: do NOT spawn a fresh set of targets. An empty target list
    // mid-round means "not laid out yet", but after the last shot it means "done" —
    // and regenerating there quietly rebuilt the board behind the round-end overlay.
    if (roundDone) return;
    layoutTargets(containerEl.clientWidth, containerEl.clientHeight);
  });

  onMount(() => {
    isMounted = true;
    if (containerEl && (stage === 'camera' || stage === 'fallback')) {
      layoutTargets(containerEl.clientWidth, containerEl.clientHeight);
    }
    if (stage === 'camera') {
      startCamera();
      requestWakeLock();
    }
  });

  onDestroy(() => {
    isMounted = false;
    stopCamera();
    releaseWakeLock();
  });

  // Handle viewport resize (reposition targets)
  $effect(() => {
    if (!isMounted || !containerEl) return;
    const ro = new ResizeObserver(() => {
      if (stage === 'camera' || stage === 'fallback') {
        layoutTargets(containerEl!.clientWidth, containerEl!.clientHeight);
      }
    });
    ro.observe(containerEl);
    return () => ro.disconnect();
  });
</script>

<div
  class="shoot-screen"
  bind:this={containerEl}
  style="touch-action: none;"
  data-testid="shoot-screen"
  data-mode={mode}
  data-stage={stage}
>
  {#if stage === 'camera'}
    <video
      bind:this={videoEl}
      class="shoot-video"
      playsinline
      muted
      autoplay
      aria-hidden="true"
    />
  {:else if stage === 'fallback'}
    <div class="shoot-fallback" aria-hidden="true" />
  {/if}

  <div class="shoot-overlay" role="group" aria-label="Shoot game">
    {#each targets as target (target.id)}
      <!-- a real button, not a div: the target is the one thing in this game a user
           must be able to reach by keyboard and by screen reader. The prompt is its
           accessible name — "shoot something soft" IS the instruction. -->
      <!-- The target's x/y IS its centre, so the box is placed one radius up and to
           the left. The hit test and the box must agree on where the centre is, or
           the shot lands next to the thing it was aimed at. -->
      <button
        class="shoot-target {target.kind}"
        style="left: {target.x - target.r}px; top: {target.y - target.r}px; width: {target.r * 2}px; height: {target.r * 2}px;"
        data-target-id={target.id}
        data-testid="shoot-target"
        aria-label={target.prompt}
        onpointerdown={(e) => handlePointerDown(e, target)}
      >
        {#if target.kind === 'heart'}
          <Icon name="heart" size={target.r * 0.7} />
        {:else if target.kind === 'shape'}
          <div class="shape-icon" style="--r: {target.r * 0.6}px;" />
        {:else}
          <Icon name="target" size={target.r * 0.7} />
        {/if}
      </button>
    {/each}
  </div>

  {#if !roundDone}
    <div class="shoot-hud">
      <div class="shot-counter" data-testid="shot-counter">
        <span>{shotCount}</span> / <span>{shotsToRoundEnd(mode)}</span>
      </div>
      <p class="hud-hint">tap a target to shoot</p>
    </div>
  {:else if stage !== 'card'}
    <div class="shoot-round-end" data-testid="shoot-round-end">
      <p>round complete</p>
      <button class="btn btn-primary" onclick={onroundend} data-testid="continue-btn">
        Continue <Icon name="pass" />
      </button>
    </div>
  {/if}

  <button
    class="shoot-exit"
    onclick={onexit}
    data-testid="shoot-exit"
    aria-label="Exit shoot game"
  >
    <Icon name="end" size={20} />
  </button>
</div>

<style>
  .shoot-screen {
    position: relative;
    flex: 1;
    min-height: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    background: #0e0a12;
    overflow: hidden;
  }

  .shoot-video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    z-index: 0;
  }

  .shoot-fallback {
    position: absolute;
    inset: 0;
    z-index: 0;
    background:
      radial-gradient(ellipse at 20% 30%, rgba(90, 167, 255, 0.08), transparent 60%),
      radial-gradient(ellipse at 80% 70%, rgba(255, 82, 115, 0.06), transparent 60%),
      #0e0a12;
  }

  .shoot-overlay {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
  }

  .shoot-target {
    position: absolute;
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    transition: transform 0.15s ease, opacity 0.15s ease;
    z-index: 2;
  }

  .shoot-target.heart {
    background: radial-gradient(circle at 30% 30%, rgba(255, 82, 115, 0.25), rgba(255, 82, 115, 0.05) 70%);
    border: 2px solid rgba(255, 82, 115, 0.4);
    box-shadow:
      0 0 20px rgba(255, 82, 115, 0.2),
      inset 0 0 20px rgba(255, 255, 255, 0.05);
  }
  .shoot-target.heart :global(svg) { color: #ff5273; }

  .shoot-target.shape {
    background: radial-gradient(circle at 30% 30%, rgba(90, 167, 255, 0.2), rgba(90, 167, 255, 0.05) 70%);
    border: 2px solid rgba(90, 167, 255, 0.4);
    box-shadow:
      0 0 20px rgba(90, 167, 255, 0.15),
      inset 0 0 20px rgba(255, 255, 255, 0.05);
  }

  .shoot-target.object {
    background: radial-gradient(circle at 30% 30%, rgba(255, 179, 92, 0.2), rgba(255, 179, 92, 0.05) 70%);
    border: 2px solid rgba(255, 179, 92, 0.4);
    box-shadow:
      0 0 20px rgba(255, 179, 92, 0.15),
      inset 0 0 20px rgba(255, 255, 255, 0.05);
  }
  .shoot-target.object :global(svg) { color: #ffb35c; }

  .shape-icon {
    position: relative;
    width: var(--r);
    height: var(--r);
    border: 2px solid currentColor;
    border-radius: 4px;
    transform: rotate(12deg);
  }
  .shape-icon::before {
    content: '';
    position: absolute;
    inset: 15%;
    border: 2px solid currentColor;
    border-radius: 2px;
    transform: rotate(-24deg);
  }

  .shoot-hud {
    position: absolute;
    bottom: env(safe-area-inset-bottom, 20px);
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    z-index: 10;
    padding: 0 env(safe-area-inset-left, 16px) 0 env(safe-area-inset-right, 16px);
  }

  .shot-counter {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 16px;
    background: rgba(14, 10, 18, 0.85);
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 999px;
    backdrop-filter: blur(12px);
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 55, 'WONK' 1;
    font-size: clamp(18px, 3vmin, 28px);
    font-weight: 600;
    color: var(--ink);
  }
  .shot-counter span:first-child { color: var(--ember-soft); }

  .hud-hint {
    font-size: clamp(12px, 1.8vmin, 14px);
    color: var(--ink-dim);
    letter-spacing: 0.04em;
  }

  .shoot-round-end {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 20px;
    background: rgba(14, 10, 18, 0.92);
    backdrop-filter: blur(20px);
    z-index: 20;
    padding: env(safe-area-inset-top, 20px) env(safe-area-inset-right, 20px) env(safe-area-inset-bottom, 20px) env(safe-area-inset-left, 20px);
  }
  .shoot-round-end p {
    font-family: var(--font-display);
    font-variation-settings: 'SOFT' 60, 'WONK' 0.5;
    font-size: clamp(22px, 4vmin, 36px);
    font-weight: 500;
    color: var(--ink);
  }

  .shoot-exit {
    position: absolute;
    top: env(safe-area-inset-top, 12px);
    right: env(safe-area-inset-right, 12px);
    z-index: 30;
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: rgba(14, 10, 18, 0.8);
    border: 1px solid rgba(255, 255, 255, 0.1);
    backdrop-filter: blur(12px);
    color: var(--ink-dim);
    transition: background 0.2s, color 0.2s, transform 0.1s;
  }
  .shoot-exit:active { transform: scale(0.95); }
  .shoot-exit:hover,
  .shoot-exit:focus-visible {
    background: rgba(255, 82, 115, 0.2);
    border-color: rgba(255, 82, 115, 0.4);
    color: #ff5273;
    outline: none;
  }
  .shoot-exit :global(svg) { width: 20px; height: 20px; }
</style>