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
  import { createWakeLockController } from '../lib/app-wakelock';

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
  // Shared controller: double-requests dedupe and a hide/show cycle re-acquires
  // instead of leaking the first sentinel (audit #29).
  const wakeLock = createWakeLockController();
  // The ARENA is the play field. Targets' x/y live in ITS coordinate space and hit
  // testing measures from its origin. The screen root is only the backdrop (camera /
  // fallback wash, thread, HUD, exit): targeting the whole overlay let the field bleed
  // out to the screen edges, so the middle read empty and targets sat in the corners.
  let arenaEl = $state<HTMLDivElement | null>(null);
  let isMounted = $state(false);

  // Derived: the round is done when the reducer's shot count reaches the limit. The
  // counter is the single source of truth for that — not "are there any targets left".
  const roundDone = $derived(shotCount >= shotsToRoundEnd(mode));

  // The thread is the same signature element the hub, closer and wheel carry (see
  // src/app.css). Here its energy is the round's own progress — every hit adds light —
  // plus one short flare on the hit itself, so the shot registers in the corner of the
  // eye without a screen-wide flash. What it is NOT: a second progress meter. The
  // shot counter stays the only number in this game.
  let hitFlash = $state(0);
  const progress = $derived(Math.min(1, shotCount / Math.max(1, shotsToRoundEnd(mode))));
  const energyLevel = $derived(Math.min(1, 0.26 + 0.5 * progress + hitFlash));
  const energy = $derived(energyLevel.toFixed(2));

  // ---- Camera lifecycle ----
  let cameraStarting = false;
  // fix300 #43: a getUserMedia request still pending when the round ends /
  // the component unmounts used to resolve into a dead component — the late
  // stream was assigned, nobody ever stopped its tracks, and the camera
  // stayed on with no UI. A generation counter invalidates the pending
  // request on stop/destroy; the late stream is stopped on arrival.
  let cameraGen = 0;
  let destroyed = false;

  async function startCamera() {
    if (stream || cameraStarting) return; // already running, or a request is in flight
    cameraStarting = true;
    const gen = ++cameraGen;
    try {
      unlockAudio();
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (destroyed || gen !== cameraGen) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      if (videoEl) {
        videoEl.srcObject = s;
        await videoEl.play().catch(() => {});
      }
    } catch {
      if (destroyed || gen !== cameraGen) return; // nobody left to fall back for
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
    cameraGen++; // invalidate any pending getUserMedia (see #43 above)
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
  }

  function requestWakeLock() { void wakeLock.lock(); }
  function releaseWakeLock() { void wakeLock.unlock(); }

  // ---- Target management ----
  // Arena geometry, in arena pixels. PAD keeps a circle fully inside the field; GAP is
  // the clear space required between two TAP AREAS (their bounding boxes); the radius
  // floor is the 70px finger-size minimum the journey asserts.
  const PAD = 10;
  const GAP = 6;
  const MIN_R = 35;
  const MAX_R = 55;
  // makeTargets is imported from ../lib/shoot — the tested module. The previous build
  // inlined a second copy of it here, so the layout logic that shipped was the copy
  // no test ever ran.
  let lastViewport = $state({ width: 0, height: 0 });

  function layoutTargets(width: number, height: number) {
    // A zero-sized arena means layout has not settled (or the screen is not painted yet).
    // Spawning there would pin every target to the origin.
    if (width < 80 || height < 80) return;
    if (targets.length === 0) {
      targets = fitToArena(makeTargets(mode, shotsToRoundEnd(mode), { width, height }), width, height);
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
    clampIntoView(width, height);
    lastViewport = { width, height };
  }

  // ---- Placement inside the arena ----
  // makeTargets sizes itself for a full screen (margins of max(40, 8%) / max(60, 12%) and
  // a span that subtracts r twice, lib/shoot.ts:96), so its output has to be fitted to the
  // arena rather than used raw: recentre it, cap the radii when the field is tight, then
  // separate the sets that land on top of each other.
  //
  // SEPARATION IS NOT COSMETIC. A target whose box overlaps a neighbour's swallows that
  // neighbour's tap (the top box wins the hit), so the round stalls on a target that can
  // never be shot. makeTargets' rejection loop gives up silently after 50 attempts
  // (lib/shoot.ts:98), which on a bounded field happens most of the time.
  function recenter(ts: Target[], width: number, height: number): Target[] {
    if (ts.length < 2) return ts;
    const n = ts.length;
    const cx = ts.reduce((sum, t) => sum + t.x, 0) / n;
    const cy = ts.reduce((sum, t) => sum + t.y, 0) / n;
    const dx = Math.round(width / 2 - cx);
    const dy = Math.round(height / 2 - cy);
    return ts.map((t) => ({ ...t, x: t.x + dx, y: t.y + dy }));
  }

  function clamped(ts: Target[], width: number, height: number): Target[] {
    return ts.map((t) => ({
      ...t,
      x: Math.min(Math.max(t.x, t.r + PAD), width - t.r - PAD),
      y: Math.min(Math.max(t.y, t.r + PAD), height - t.r - PAD),
    }));
  }

  function capRadii(ts: Target[], width: number, height: number): Target[] {
    if (ts.length === 0) return ts;
    const cap = Math.max(MIN_R, Math.min(MAX_R, Math.sqrt((width * height * 0.4) / ts.length) / 2));
    return ts.map((t) => (t.r > cap ? { ...t, r: cap } : t));
  }

  function conflictsIn(ts: Target[]): number {
    let conflicts = 0;
    for (let i = 0; i < ts.length; i++) {
      for (let j = i + 1; j < ts.length; j++) {
        const a = ts[i];
        const b = ts[j];
        const need = a.r + b.r + GAP;
        if (Math.abs(a.x - b.x) < need && Math.abs(a.y - b.y) < need) conflicts++;
      }
    }
    return conflicts;
  }

  // Push every overlapping pair apart along its shallower axis, keeping both inside the
  // arena. Pure: returns a new set.
  function relax(ts: Target[], width: number, height: number): Target[] {
    const next = ts.map((t) => ({ ...t }));
    for (let pass = 0; pass < 40; pass++) {
      let moved = false;
      for (let i = 0; i < next.length; i++) {
        for (let j = i + 1; j < next.length; j++) {
          const a = next[i];
          const b = next[j];
          const need = a.r + b.r + GAP;
          const overlapX = need - Math.abs(b.x - a.x);
          const overlapY = need - Math.abs(b.y - a.y);
          if (overlapX <= 0 || overlapY <= 0) continue; // already clear on an axis
          if (overlapX < overlapY) {
            const dir = b.x >= a.x ? 1 : -1;
            a.x -= (dir * overlapX) / 2;
            b.x += (dir * overlapX) / 2;
          } else {
            const dir = b.y >= a.y ? 1 : -1;
            a.y -= (dir * overlapY) / 2;
            b.y += (dir * overlapY) / 2;
          }
          moved = true;
        }
      }
      next.splice(0, next.length, ...clamped(next, width, height));
      if (!moved) break;
    }
    return next;
  }

  // A push that runs into an arena edge needs a new direction, so nudge and relax again.
  function nudge(ts: Target[], width: number, height: number): Target[] {
    const step = Math.max(12, Math.min(width, height) * 0.06);
    return ts.map((t) => ({
      ...t,
      x: t.x + (Math.random() - 0.5) * 2 * step,
      y: t.y + (Math.random() - 0.5) * 2 * step,
    }));
  }

  function fitToArena(seed: Target[], width: number, height: number): Target[] {
    let current = clamped(capRadii(recenter(seed, width, height), width, height), width, height);
    let best = current;
    let bestConflicts = conflictsIn(current);
    for (let round = 0; round < 24 && bestConflicts > 0; round++) {
      current = clamped(relax(current, width, height), width, height);
      const conflicts = conflictsIn(current);
      if (conflicts < bestConflicts) {
        best = current;
        bestConflicts = conflicts;
      }
      current = clamped(nudge(current, width, height), width, height);
    }
    return best;
  }

  // Row 3 (round 2): a target must stay fully on screen after ANY layout pass. The resize path
  // scales centers but never radii, so a shrink can slide a circle past an edge (m12-r2-shoot:
  // a heart half off the left edge = an unreachable target). Clamp after every pass; write only
  // when something actually moved (the idempotence note above applies to this too).
  // The bounds are the ARENA's, not the screen's, and the pad is uniform: the exit button
  // and the HUD now live outside the arena, so no extra top inset is needed.
  function clampIntoView(width: number, height: number): boolean {
    const next = clamped(targets, width, height);
    const moved = next.some((t, i) => t.x !== targets[i].x || t.y !== targets[i].y);
    if (moved) targets = next;
    return moved;
  }

  // ---- Pointer handling ----
  // ---- Pointer + keyboard handling (composed merge: arena origin + keyboard path) ----
  function shootAt(target: Target, px: number, py: number) {
    if (!hitTest(px, py, target)) return;
    chime();
    haptics.next();
    // fix300 #57: the shot unmounts the focused target button and focus fell
    // to <body> after EVERY shot — a keyboard player had to Tab back in from
    // the top each time. If the shot target held focus, hand it to the next
    // remaining target (or Continue when the round ends, else Exit). Touch
    // shots never focus the target (pointerdown preventDefault), so this
    // never steals focus from a touch player.
    const hadFocus = document.activeElement instanceof HTMLElement
      && document.activeElement.dataset.targetId === target.id;
    targets = targets.filter((t) => t.id !== target.id);
    hitFlash = 0.3;
    setTimeout(() => { hitFlash = 0; }, 420);
    onhit();
    if (hadFocus) {
      requestAnimationFrame(() => {
        const next = arenaEl?.querySelector<HTMLElement>('[data-testid="shoot-target"]')
          ?? document.querySelector<HTMLElement>('[data-testid="continue-btn"]')
          ?? document.querySelector<HTMLElement>('[data-testid="shoot-exit"]');
        next?.focus({ preventScroll: true });
      });
    }
  }

  function handlePointerDown(e: PointerEvent, target: Target) {
    e.preventDefault(); // Suppress pinch-zoom on target
    // The hit test works in AREA space (the same space the targets' x/y live in), so
    // the point must be measured from the ARENA's origin — NOT from the target's
    // own box. Measuring from the box put the point in a different space than the
    // one hitTest() expects, and no real click could ever land on a target.
    const area = arenaEl?.getBoundingClientRect();
    const px = e.clientX - (area?.left ?? 0);
    const py = e.clientY - (area?.top ?? 0);
    shootAt(target, px, py);
  }

  // Targets are real buttons (Tab-reachable, prompt-labelled) — but a button fires
  // click on Enter/Space, never pointerdown, so keyboard/SR activation used to do
  // nothing at all. Keyboard intent is unambiguous: the shot lands at the centre.
  function handleKeyDown(e: KeyboardEvent, target: Target) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    shootAt(target, target.x, target.y);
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
    if (!isMounted || !arenaEl) return;
    if (stage !== 'camera' && stage !== 'fallback') return;
    // The round is over: do NOT spawn a fresh set of targets. An empty target list
    // mid-round means "not laid out yet", but after the last shot it means "done" —
    // and regenerating there quietly rebuilt the board behind the round-end overlay.
    if (roundDone) return;
    layoutTargets(arenaEl.clientWidth, arenaEl.clientHeight);
  });

  onMount(() => {
    isMounted = true;
    if (arenaEl && (stage === 'camera' || stage === 'fallback')) {
      layoutTargets(arenaEl.clientWidth, arenaEl.clientHeight);
    }
    if (stage === 'camera') {
      startCamera();
      requestWakeLock();
    }
  });

  onDestroy(() => {
    destroyed = true;
    isMounted = false;
    stopCamera();
    releaseWakeLock();
  });

  // Handle viewport resize (reposition targets)
  $effect(() => {
    if (!isMounted || !arenaEl) return;
    const ro = new ResizeObserver(() => {
      if (stage === 'camera' || stage === 'fallback') {
        layoutTargets(arenaEl!.clientWidth, arenaEl!.clientHeight);
      }
    });
    ro.observe(arenaEl);
    return () => ro.disconnect();
  });
</script>

<div
  class="shoot-screen"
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
    ></video>
  {:else if stage === 'fallback'}
    <div class="shoot-fallback" aria-hidden="true"></div>
  {/if}

  <!-- the ember thread: p1 blue to p2 pink across the top of the round. It sits below
       the exit button and never covers a target. -->
  <div class="ethread shoot-thread" data-testid="ember-thread" style="--thread-energy:{energy}">
    <svg class="ethread-svg" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ethread-grad-shoot" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="var(--thread-a)" />
          <stop offset="0.44" stop-color="var(--thread-mid-a)" />
          <stop offset="0.56" stop-color="var(--thread-mid-b)" />
          <stop offset="1" stop-color="var(--thread-b)" />
        </linearGradient>
      </defs>
      <path class="ethread-line" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" stroke="url(#ethread-grad-shoot)" />
      <path class="ethread-spark" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" pathLength="100" />
    </svg>
    <span class="ethread-cap from" aria-hidden="true"></span>
    <span class="ethread-cap to" aria-hidden="true"></span>
  </div>

  <!-- THE ARENA: a centred, bounded field. Targets spawn inside it, so the board reads
       as a board with a middle instead of dots scattered over the whole screen. -->
  <div class="shoot-arena" bind:this={arenaEl} data-testid="shoot-arena">
  <div class="shoot-overlay" role="group" aria-label="Shoot game">
    {#each targets as target, i (target.id)}
      <!-- a real button, not a div: the target is the one thing in this game a user
           must be able to reach by keyboard and by screen reader. The prompt is its
           accessible name — "shoot something soft" IS the instruction. -->
      <!-- The target's x/y IS its centre, so the box is placed one radius up and to
           the left. The hit test and the box must agree on where the centre is, or
           the shot lands next to the thing it was aimed at. -->
      <button
        class="shoot-target {target.kind}"
        style="left:{target.x - target.r}px;top:{target.y - target.r}px;width:{target.r * 2}px;height:{target.r * 2}px;--i:{i}"
        data-target-id={target.id}
        data-testid="shoot-target"
        aria-label={target.prompt}
        onpointerdown={(e) => handlePointerDown(e, target)}
        onkeydown={(e) => handleKeyDown(e, target)}
      >
        {#if target.kind === 'heart'}
          <Icon name="heart" size={target.r * 0.7} />
        {:else if target.kind === 'shape'}
          <div class="shape-icon" style="--r: {target.r * 0.6}px;"></div>
        {:else}
          <Icon name="target" size={target.r * 0.7} />
        {/if}
        <!-- The prompt is VISIBLE (overflow: it lived only in aria-label,
             so sighted players shot generic icons with no instruction).
             Each target carries its own prompt; you shoot the one you mean. -->
        <span class="shoot-prompt" data-testid="shoot-prompt">{target.prompt}</span>
      </button>
    {/each}
  </div>
  </div>

  <h1 class="shoot-title"><span>Shoot</span><i aria-hidden="true"></i></h1>
  {#if !roundDone}
    <div class="shoot-hud">
      <div class="shot-counter" data-testid="shot-counter" role="status" aria-live="polite">
        <span>{shotCount}</span> / <span>{shotsToRoundEnd(mode)}</span>
      </div>
      <p class="hud-hint">shoot the prompt you mean</p>
    </div>
  {:else if stage !== 'card'}
    <div class="shoot-round-end" data-testid="shoot-round-end">
      <p role="status">round complete</p>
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
  .shoot-screen{position:relative;flex:1;min-height:0;width:100%;display:flex;flex-direction:column;background:var(--bg);overflow:hidden}
  .shoot-video,.shoot-fallback{position:absolute;inset:0;z-index:0}
  .shoot-video{width:100%;height:100%;object-fit:cover}
  .shoot-fallback{background:repeating-radial-gradient(circle at 50% 50%,transparent 0 54px,color-mix(in srgb,var(--gold) 4%,transparent) 54px 55px),radial-gradient(ellipse at 20% 30%,color-mix(in srgb, var(--p1) 9%, transparent),transparent 60%),radial-gradient(ellipse at 80% 70%,color-mix(in srgb, var(--p2) 7%, transparent),transparent 60%),var(--bg)}
  .shoot-title{margin:0;position:absolute;top:calc(env(safe-area-inset-top,12px) + 8px);left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:7px;z-index:2;pointer-events:none}
  .shoot-title span{font-family:var(--font-display);font-weight:700;letter-spacing:.34em;text-transform:uppercase;font-size:15px;color:var(--ink)}
  .shoot-title i{width:7px;height:7px;transform:rotate(45deg);background:linear-gradient(135deg,var(--ink),var(--ember-soft) 55%,var(--ember));box-shadow:0 0 10px color-mix(in srgb,var(--ember) 70%,transparent)}
  /* Square arena: gold hairline frame + inset second hairline + top diamond. */
  .shoot-arena{position:absolute;inset-inline:0;top:50%;width:min(94vw,560px,100dvh - 224px);margin:0 auto;aspect-ratio:1;transform:translateY(-50%);z-index:1;border-radius:32px;border:1px solid color-mix(in srgb, var(--gold) 34%, transparent);background:radial-gradient(circle at 50% 45%,color-mix(in srgb, var(--p1) 6%, transparent),transparent 72%),radial-gradient(circle at 50% 45%,transparent 55%,color-mix(in srgb, var(--bg) 34%, transparent));box-shadow:inset 0 0 48px color-mix(in srgb, var(--p2) 7%, transparent),0 24px 44px -24px color-mix(in srgb, var(--bg) 87%, transparent)}
  .shoot-arena::before{content:'';position:absolute;inset:9px;border:1px solid color-mix(in srgb, var(--gold) 16%, transparent);border-radius:24px;pointer-events:none}
  .shoot-arena::after{content:'';position:absolute;top:-4.5px;left:50%;width:8px;height:8px;transform:translateX(-50%) rotate(45deg);background:var(--ember);border:1px solid var(--ember-soft);box-shadow:0 0 9px color-mix(in srgb, var(--ember) 70%, transparent)}
  .shoot-overlay{position:absolute;inset:0;z-index:1;pointer-events:none}
  /* Gem targets: --c token per kind drives facet, rim, hairline, glow. */
  .shoot-target{--c:var(--ember-soft);position:absolute;pointer-events:auto;display:flex;align-items:center;justify-content:center;border-radius:50%;z-index:2;color:var(--c);background:radial-gradient(circle at 32% 26%,color-mix(in srgb, var(--ink) 30%, transparent),transparent 42%),radial-gradient(circle at 50% 55%,color-mix(in srgb, var(--c) 30%, transparent),color-mix(in srgb, var(--c) 07%, transparent) 72%);border:1.5px solid color-mix(in srgb, var(--c) 62%, transparent);box-shadow:0 0 22px color-mix(in srgb, var(--c) 26%, transparent),inset 0 1px 1px color-mix(in srgb, var(--ink) 35%, transparent),inset 0 -10px 18px color-mix(in srgb, var(--bg) 42%, transparent);transition:transform .15s,filter .15s;animation:pop .45s cubic-bezier(.2,1.6,.4,1) both,breathe 2.6s ease-in-out infinite alternate;animation-delay:calc(var(--i,0)*70ms),calc(var(--i,0)*70ms)}
  .shoot-prompt{position:absolute;top:calc(100% + 4px);left:50%;transform:translateX(-50%);width:132px;padding:3px 7px;border-radius:999px;background:color-mix(in srgb, var(--bg) 82%, transparent);border:1px solid color-mix(in srgb, var(--c) 40%, transparent);color:var(--ink);font-size:11px;line-height:1.25;text-align:center;pointer-events:none}
  .shoot-target.heart{--c:var(--p2)}
  .shoot-target.shape{--c:var(--p1)}
  .shoot-target::before{content:'';position:absolute;inset:7px;border:1px solid color-mix(in srgb, var(--c) 42%, transparent);border-radius:50%;pointer-events:none}
  .shoot-target::after{content:'';position:absolute;top:17%;left:21%;width:7px;height:7px;transform:rotate(45deg);background:color-mix(in srgb, var(--ink) 90%, transparent);box-shadow:0 0 8px color-mix(in srgb, var(--ink) 85%, transparent);pointer-events:none}
  .shoot-target :global(svg),.shape-icon{filter:drop-shadow(0 0 6px color-mix(in srgb, var(--c) 65%, transparent))}
  @keyframes pop{from{opacity:0;transform:scale(1.3)}}
  @keyframes breathe{from{filter:brightness(1)}to{filter:brightness(1.14)}}
  @media (hover:hover){.shoot-target:hover{transform:scale(1.06)}}
  .shoot-target:active{transform:scale(.9);filter:brightness(1.3)}
  .shape-icon{position:relative;width:var(--r);height:var(--r);border:2px solid currentColor;border-radius:4px;transform:rotate(12deg)}
  .shape-icon::before{content:'';position:absolute;inset:15%;border:2px solid currentColor;border-radius:2px;transform:rotate(-24deg)}
  .shoot-thread{position:absolute;top:calc(env(safe-area-inset-top,12px) + 54px);left:50%;transform:translateX(-50%);width:min(58%,360px);z-index:1}
  .shoot-hud{position:absolute;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;z-index:10}
  .shot-counter{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:8px 18px;background:color-mix(in srgb, var(--bg) 86%, transparent);border:1px solid color-mix(in srgb, var(--gold) 42%, transparent);border-radius:999px;backdrop-filter:blur(12px);font-family:var(--font-display);font-size:clamp(18px,3vmin,28px);font-weight:600;font-variant-numeric:tabular-nums;color:var(--ink);box-shadow:0 0 18px -6px color-mix(in srgb, var(--ember) 55%, transparent)}
  .shot-counter::before{content:'';width:7px;height:7px;transform:rotate(45deg);background:var(--ember);border:1px solid var(--ember-soft);box-shadow:0 0 8px color-mix(in srgb, var(--ember) 70%, transparent)}
  .shot-counter span:first-child{color:var(--ember-soft)}
  .hud-hint{margin:0;font-size:clamp(12px,1.8vmin,14px);color:var(--ink-dim);letter-spacing:.14em;text-transform:uppercase}
  .shoot-round-end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:color-mix(in srgb, var(--bg) 95%, transparent);z-index:20;padding:20px}
  .shoot-round-end p{margin:0;font-family:var(--font-display);font-size:clamp(22px,4vmin,36px);color:var(--ink);animation:rise .5s cubic-bezier(.2,1.4,.4,1) both}
  .shoot-round-end .btn{min-height:48px}
  @keyframes rise{from{opacity:0;transform:translateY(10px)}}
  .shoot-exit{position:absolute;top:env(safe-area-inset-top,12px);right:env(safe-area-inset-right,12px);z-index:30;width:44px;height:44px;min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:color-mix(in srgb, var(--bg) 82%, transparent);border:1px solid color-mix(in srgb, var(--gold) 38%, transparent);backdrop-filter:blur(12px);color:var(--ink-dim);transition:background .2s,color .2s,transform .1s}
  .shoot-exit:active{transform:scale(.92)}
  .shoot-exit:hover,.shoot-exit:focus-visible{background:color-mix(in srgb, var(--p2) 18%, transparent);border-color:color-mix(in srgb, var(--p2) 42%, transparent);color:var(--p2)}
  .shoot-exit:focus-visible{color:var(--ink)}
  .shoot-exit :global(svg){width:20px;height:20px}
  @media (prefers-reduced-motion:reduce){.shoot-target,.shoot-round-end p{animation:none}.shoot-target,.shoot-exit{transition:none}}
  /* fix300 #57: landscape phones collapsed the arena — width was capped by
     100dvh-224px, so 780x360 got a 136px square and MIN_R=35 targets stacked
     on each other. Landscape has width to spare: the arena goes wide and
     short instead of square, and the HUD/title compact so they clear it. */
  @media (orientation:landscape) and (max-height:500px){
    .shoot-arena{width:min(94vw,760px);height:calc(100dvh - 108px);aspect-ratio:auto}
    .shoot-title{top:4px}
    .shoot-thread{top:34px}
    .shoot-hud{bottom:6px;flex-direction:row;align-items:center}
    .hud-hint{display:none}
    .shot-counter{min-height:36px;padding:4px 14px}
  }
</style>
