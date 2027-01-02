<script lang="ts">
  import type { Card } from '../lib/schema';
  import CardFace from './CardFace.svelte';
  import { heatBand } from '../lib/heat';
  import { haptics } from '../lib/haptics';
  import { DECK_META } from '../lib/game.svelte';
  import { computeFitScale, fitFloorForHeight } from '../lib/card-fit';
  import { softenTimebox } from '../lib/card-timebox';
  import { dragTransform, flyTransform, rubberBand, smoothToward, springStep, springSettled, clamp } from '../lib/card-juice';
  import { onDestroy, untrack } from 'svelte';
  import { stagePeek } from '../lib/engine/stage-peek.svelte';

  // Card-face v4 (Fred GO 2026-12-26): hybrid material is a pure function of (deck, level) —
  // never text or seed, preserving Tier-1 seed indistinguishability.
  // Grade 2026-12-31: bone decks' --paper was cream (hsl 94%), but the art-less
  // DeckPlate covers the whole card dark — so the SAME deck flipped cream/dark
  // between deals depending only on staged-art availability. All three stocks
  // are now dark warm (bone = warm brown, heat-deepened); deck identity rides
  // --tint, never a pale frame.
  const BONE_DECKS = new Set(['spark', 'closer', 'slowburn']);
  const INK_DECKS = new Set(['extreme', 'mindfuck']);

  let cardEl = $state<HTMLElement | null>(null);

  let {
    card,
    playerColor,
    soft,
    names = { a: '', b: '' },
    safeword = '',
    landing = false,
    /** command card: the night's request token is being spent — golden flash */
    command = false,
    paused = false,
    remainingSeconds,
    onRemaining,
    /** suppress the SPICE BOMB badge (UX-5): in inferno mode EVERY card is a bomb,
     *  so the badge carries no information there — it only means "surprising heat"
     *  when the card's deck is hotter than the night's ambient mode. */
    hideBadge = false,
    /** D2: this card was dealt as a minigame award — CardMeta shows the quiet framing line */
    award = false,
    onSwipe,
    onprogress,
  }: {
    card: Card;
    playerColor: 'p1' | 'p2';
    soft?: boolean;
    names?: { a: string; b: string };
    safeword?: string;
    landing?: boolean;
    command?: boolean;
    hideBadge?: boolean;
    award?: boolean;
    paused?: boolean;
    remainingSeconds?: number;
    onRemaining?: (seconds: number) => void;
    onSwipe?: (dir: 'next' | 'skip') => void;
    /** Signed drag progress (-1..1) for the stack-peek layer behind the card. */
    onprogress?: (p: number) => void;
  } = $props();

  const isSoft = $derived(soft === true && !!card.soften);
  // fix300 #68: the soft take keeps a timer — the soften's own stated
  // duration when it states one, otherwise the card's timebox. Clearing it
  // made 151 duration-stating softens render timerless.
  const raw = $derived(isSoft && card.soften ? { ...card, text: card.soften, speak: undefined, timebox: softenTimebox(card) } : card);


  /**
   * RUNTIME FIT (2026-11-25). The size envelope above is a CHARACTER COUNT, not a measurement, so
   * it cannot know how a font actually wraps. Measured on the S23: the pinned slowburn-006 card
   * passed card-fit.journey headless (prompt gap 0, speak gap 0) and still clipped on the device,
   * because the variable font (Fraunces) needs more lines there. Character counts cannot fix that;
   * only measuring the rendered box can.
   *
   * So after every card change, and again once webfonts have actually loaded, we shrink the type in
   * 4% steps (floor 0.68) until NEITHER the prompt nor the speak panel overflows. Bounded at eight
   * steps, so it is a few synchronous reads on a card change, not a layout loop. The result is that
   * a card either fits or is as close as the floor allows — on any device, with any font metrics.
   */
  $effect(() => {
    // dependencies: the content that determines the height
    void shown.text; void shown.speak; void shown.timebox;
    const el = cardEl;
    if (!el) return;
    let dead = false;
    const over = (node: Element | null) => (node ? node.scrollHeight - node.clientHeight : 0);
    // A speak panel that has reached its own max-height cap is designed to scroll ("Cap tighter
    // and let it scroll; the fade applies when more content remains" — CardText.css). Shrinking
    // the prompt cannot un-clip a capped panel, and counting that overflow dragged --fit to the
    // 0.54 floor on short portrait (S23 Chrome 360x691: prompt measured 10.8px although the
    // prompt alone fits at 1.0). Only uncapped speak overflow should shrink the prompt.
    const speakOverflow = (node: Element | null) => {
      const gap = over(node);
      if (gap <= 0 || !node) return Math.max(0, gap);
      const cap = parseFloat(getComputedStyle(node).maxHeight);
      return Number.isFinite(cap) && node.getBoundingClientRect().height >= cap - 1.5 ? 0 : gap;
    };
    const run = () => {
      if (dead || !cardEl) return;
      // Decision logic lives in lib/card-fit (unit-tested); this component
      // only applies each scale and reads the two panels' overflow.
      const k = computeFitScale((scale) => {
        cardEl!.style.setProperty('--fit', String(scale));
        return {
          textOver: over(cardEl!.querySelector('.textscroll')),
          speakOver: speakOverflow(cardEl!.querySelector('.speak')),
          sheetOver: over(cardEl!.querySelector('.sheet')),
        };
      }, fitFloorForHeight(innerHeight, !!cardEl!.querySelector('[data-testid="card-art-treatment"]')));
      const prevFit = cardEl.style.getPropertyValue('--fit');
      cardEl.style.setProperty('--fit', String(k));
      // Only wake CardText when the fit actually changed (flicker churn).
      if (prevFit !== String(k)) cardEl.dispatchEvent(new CustomEvent('ember:card-fit'));
    };
    run();
    // Deal-in reveal (CardText): .text / .speak animate translateY(8px) for ~380ms. scrollHeight
    // counts a transformed child's overflow, so every in-window measure saw a phantom 8px and
    // over-shrank (measured 2026-12-31: timed+speak cards kept --fit 0.68-0.92 where 1.0 fits;
    // the phantom was constant 8px across every scale). Re-measure when the reveal finishes
    // (animationend bubbles from .text/.speak; infinite loops never fire it).
    const onRevealEnd = () => { if (!dead) run(); };
    el.addEventListener('animationend', onRevealEnd);
    // Fonts land after first paint; re-run so the fit reflects the real metrics. The old
    // `status !== 'loaded'` guard missed the face THIS card first requests (the status was
    // already 'loaded' before the display face was asked for, so the promise was never
    // attached and the card kept a fallback-font fit: measured 0.72-0.92 where 1.0 fits).
    // Always attach ready (resolves at once when idle) AND re-run on each loadingdone.
    const onFonts = () => { if (!dead) run(); };
    document.fonts?.ready.then(onFonts);
    document.fonts?.addEventListener?.('loadingdone', onFonts);
    // Art arriving swaps plate->art geometry without resizing the card:
    // refit against the staged-art floor instead of staying art-less-fit.
    const onArt = () => run();
    window.addEventListener('ember:art-ready', onArt);
    // S24 device capture 2026-12-22: rotation changes the card zone and the fit floor, but the
    // effect's dependencies (card copy) do not change - re-fit on resize so the card uses the
    // landscape type sizes instead of keeping its portrait --fit.
    window.addEventListener('resize', run);
    // Chrome appearing/disappearing (undo bar, coach) resizes the card zone
    // without a window resize — refit so prompt text never clips mid-line.
    let lastW = 0, lastH = 0;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (!r) return;
      // RO fires once on observe and on sub-pixel churn; only real resizes refit.
      if (Math.abs(r.width - lastW) < 1 && Math.abs(r.height - lastH) < 1) return;
      lastW = r.width; lastH = r.height;
      run();
    });
    ro.observe(el);
    // NOTE (2026-12-31): do NOT observe the sheet here. run() sets --fit, which resizes the
    // sheet, so a sheet ResizeObserver that calls run() synchronously inside its own callback
    // fires "ResizeObserver loop completed with undelivered notifications" — the S23 app's
    // global error handler caught that as a fatal crash on the first card ("Something broke
    // mid-night"). The reveal animationend + fonts re-runs above cover the late-settle case.
    return () => { dead = true; window.removeEventListener('resize', run); window.removeEventListener('ember:art-ready', onArt); el.removeEventListener('animationend', onRevealEnd); document.fonts?.removeEventListener?.('loadingdone', onFonts); ro.disconnect(); };
  });

  const sizeClass = $derived.by(() => {
    const len = raw.text.length + (raw.speak ? raw.speak.length * 1.6 : 0) + (raw.timebox ? 40 : 0);
    if (len <= 80) return 'xl';
    if (len <= 145) return 'lg';
    if (len <= 210) return 'md';
    if (len <= 260) return 'sm';
    return 'xs';
  });

  /**
   * S23 play-test defect 6 (2026-11-10): a long prompt scrolls inside a fixed card, and
   * without a cue the reader sees a sentence cut mid-word. Both panels' overflow
   * tracking (and the textscroll/speak markup) now lives in CardText.svelte (slice 5);
   * the fit measurement above still queries their classes in the DOM.
   */

  const fill = (s: string | undefined) =>
    s ? s.replaceAll('{a}', names.a || 'you').replaceAll('{b}', names.b || 'them') : s;

  const shown = $derived({ ...raw, text: fill(raw.text), speak: fill(raw.speak), soften: fill(raw.soften) });
  const typeIcon = $derived(shown.type as 'truth' | 'dare' | 'challenge' | 'ice' | 'topic');
  const typeName = $derived(shown.type.toUpperCase());

  // ---- swipe physics + juice (bend / tilt / spring / overshoot) ----
  // Math lives in lib/card-juice (unit-tested); this component owns events + rAF.
  // The card pivots under the finger, its leading edge curls (perspective bend),
  // it squashes under tension, and a sub-threshold release springs home with a
  // real overshoot wobble. All transform-only on its own compositor layer, and
  // every angle is capped — uncapped rotation re-rasterised the prompt under a
  // finger (the old "text glitch").
  const reducedMotion = () =>
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let dragging = $state(false);
  // dx/dy are the RENDERED pose; tx/ty are the pointer target. The rAF loop
  // low-passes rendered toward target (smoothToward) so irregular pointer
  // timing can't jitter the bend, and the body trails the finger like paper.
  let dx = $state(0);
  let dy = $state(0);
  let tx = 0;
  let ty = 0;
  let poseRaf = 0;
  let fly = $state<'none' | 'right' | 'left'>('none');
  let settling = $state(false);
  let grabX = $state(0);
  let grabY = $state(0);
  let vxSmooth = $state(0); // px/ms, decayed + smoothed in move()
  const THRESHOLD = 96;
  // Exit pose shares dragTransform's function list/pivot/bend vars, so the
  // transition interpolates from the exact held pose (no origin snap).
  const flyStyle = $derived(fly === 'none' ? '' : flyTransform(fly, grabX, grabY));
  const dragStyle = $derived(
    dragging || settling
      ? `${dragTransform({ dx, dy, vx: vxSmooth, grabX, grabY }).css} transition: none; will-change: transform;`
      : '',
  );
  const settleStyle = '';
  const hint = $derived.by(() => {
    if (!dragging || Math.abs(tx) < 36) return '';
    return tx > 0 ? 'next' : 'skip';
  });

  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastT = 0;
  let crossed = false;
  let springRaf = 0;

  function cancelSpring() {
    if (springRaf) cancelAnimationFrame(springRaf);
    springRaf = 0;
    settling = false;
  }
  let flyTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => { cancelSpring(); cancelPose(); if (flyTimer) clearTimeout(flyTimer); });

  function cancelPose() {
    if (poseRaf) cancelAnimationFrame(poseRaf);
    poseRaf = 0;
  }
  // Rendered-pose follower: runs only while dragging. Velocity lean decays
  // here too, so holding still mid-bend relaxes the curl instead of freezing
  // yesterday's velocity into the pose until the next pointermove.
  function startPose() {
    cancelPose();
    if (reducedMotion()) { dx = tx; dy = ty; return; }
    let last = performance.now();
    const step = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      dx = smoothToward(dx, tx, dt);
      dy = smoothToward(dy, ty, dt);
      if (now - lastT > 60) vxSmooth *= Math.exp(-dt / 0.09);
      if (!dragging) { poseRaf = 0; return; }
      poseRaf = requestAnimationFrame(step);
    };
    poseRaf = requestAnimationFrame(step);
  }

  // Sub-threshold release: underdamped spring home. It crosses rest, overshoots
  // to the other side and wobbles in — release velocity feeds the overshoot, so
  // a flick back toward centre bounces harder than a dead drop. Reduced motion
  // (and the global transition kill) gets an instant, still return.
  function startSpring() {
    cancelPose();
    if (reducedMotion() || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) {
      dx = 0; dy = 0; tx = 0; ty = 0; settling = false; onprogress?.(0);
      return;
    }
    settling = true;
    let sx = { x: dx, v: clamp(vxSmooth, -1.6, 1.6) * 1000 };
    let sy = { x: dy, v: 0 };
    let last = performance.now();
    const step = (now: number) => {
      // Substep so low-fps frames advance real time instead of slow-motion.
      let dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      while (dt > 0) { const h = Math.min(dt, 1 / 60); sx = springStep(sx, h); sy = springStep(sy, h); dt -= h; }
      dx = sx.x;
      dy = sy.x;
      tx = sx.x; ty = sy.x;
      // Bend follows the spring's live velocity — v1 kept the release
      // vxSmooth frozen through the whole wobble, so the curl leaned the
      // wrong way on the overshoot half of the swing.
      vxSmooth = clamp(sx.v / 1000, -2.5, 2.5);
      onprogress?.(clamp(dx / (innerWidth * 0.6), -1, 1));
      if (springSettled(sx) && springSettled(sy)) {
        dx = 0; dy = 0; tx = 0; ty = 0; vxSmooth = 0; settling = false; springRaf = 0; onprogress?.(0);
        return;
      }
      springRaf = requestAnimationFrame(step);
    };
    springRaf = requestAnimationFrame(step);
  }

  let activePointer: number | null = null;
  let startT = 0;

  function down(e: PointerEvent) {
    if (fly !== 'none') return;
    // Card-art treatment: a press that starts on the art (or its stage dialog) is
    // for tilt/tap, not a swipe — capturing it here would retarget the click away
    // from the art button and kill tap-to-stage. Swiping from the text still works.
    if ((e.target as HTMLElement).closest?.('[data-testid="card-art-open"], .art-stage')) return;
    // Multi-touch: only the first pointer owns the drag. A second finger landing
    // mid-swipe used to hijack the coordinates.
    if (activePointer !== null) return;
    activePointer = e.pointerId;
    cancelSpring();
    dragging = true;
    crossed = Math.abs(tx) >= THRESHOLD;
    // Anchor the gesture to the CURRENT rendered pose: grabbing mid-spring
    // (or mid-deal, whose animation .dragging now cancels) continues from
    // where the card is instead of snapping it to rest under the finger.
    startX = e.clientX - tx;
    startY = e.clientY - (ty / 0.32);
    lastX = e.clientX;
    lastT = 0;
    startT = performance.now();
    vxSmooth = 0;
    startPose();
    // Pivot under the finger: where the card was grabbed decides its torque.
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    grabX = rect.width ? clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1) : 0;
    grabY = rect.height ? clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1) : 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!dragging || e.pointerId !== activePointer) return;
    // Latest coalesced sample: bursts of queued moves otherwise replay
    // stale positions and the bend stutters behind the finger.
    const samples = e.getCoalescedEvents?.() ?? [];
    const pt = samples.length ? samples[samples.length - 1] : e;
    const raw = pt.clientX - startX;
    const ny = pt.clientY - startY;
    // vertical intent → hand the gesture back to native scrolling; the card
    // springs home instead of teleporting to rest (v1 zeroed dx/dy here).
    if (Math.abs(ny) > Math.abs(raw) && Math.abs(ny) > 14 && Math.abs(tx) < THRESHOLD) {
      dragging = false;
      startSpring();
      return; // keep activePointer until up/cancel: no second-finger hijack
    }
    // Rubber-band past 60% of the viewport: the drag resists instead of following
    // 1:1, so the fling reads as released tension rather than a slide.
    const limit = innerWidth * 0.6;
    const nx = rubberBand(raw, limit);
    const now = performance.now();
    if (lastT) {
      // Decay-then-blend: a held-still finger must not keep yesterday's lean.
      const inst = (pt.clientX - lastX) / Math.max(1, now - lastT);
      vxSmooth = clamp(vxSmooth * Math.exp(-(now - lastT) / 90) * 0.65 + inst * 0.35, -2.5, 2.5);
    }
    lastX = pt.clientX;
    lastT = now;
    tx = nx;
    // The card follows the finger vertically too, damped and capped, so a
    // diagonal pull arcs instead of railing along one axis.
    ty = clamp(ny * 0.32, -30, 30);
    if (reducedMotion()) { dx = tx; dy = ty; }
    onprogress?.(Math.max(-1, Math.min(1, nx / (innerWidth * 0.6))));
    // one light tick when the swipe becomes a real decision
    if (!crossed && Math.abs(nx) >= THRESHOLD) { crossed = true; haptics.tap(); }
  }
  function up(e?: PointerEvent) {
    if (!dragging) { if (!e || e.pointerId === activePointer) activePointer = null; return; }
    if (e && e.pointerId !== activePointer) return;
    dragging = false;
    activePointer = null;
    // Average velocity over the drag, not the last event pair: a single
    // jittery pointer event could spike vx and fling a card that was being
    // dragged slowly (measured: the same gesture flung on some runs only).
    const avgV = tx / Math.max(1, performance.now() - startT);
    const fling = Math.abs(avgV) > 0.5 && Math.abs(tx) > 40;
    if (performance.now() - lastT > 80) vxSmooth = 0; // held still, then let go
    if (tx > THRESHOLD || (fling && avgV > 0)) flyCard('right');
    else if (tx < -THRESHOLD || (fling && avgV < 0)) flyCard('left');
    else startSpring(); // overshoot wobble home (instant under reduced motion)
    if (fly !== 'none') onprogress?.(0);
  }
  function flyCard(dir: 'right' | 'left') {
    cancelSpring();
    cancelPose();
    fly = dir;
    whooshSound(dir, Math.abs(vxSmooth) || 0.6);
    // No haptic here (B4/haptics census 2026-12-15): App's next()/skip() already
    // buzzes once via haptic() on the onSwipe dispatch, with the mute guard.
    // Firing here too double-buzzed every swipe (12/8ms + 10/14ms) and bypassed mute.
    const flyCardId = shown.id;
    flyTimer = setTimeout(() => {
      fly = 'none';
      // If dock/keyboard already advanced during the flight, this swipe's
      // card is gone — firing now would skip the fresh card unseen.
      if (!landing && shown.id === flyCardId) onSwipe?.(dir === 'right' ? 'next' : 'skip');
      // 290ms, not 190: `.card.flying` runs a 270ms transform transition; resetting
      // at 190ms yanked the card back mid-fly-out (snap/flicker; ported b184cca).
    }, reducedMotion() ? 60 : 290);
  }

  // ---- timer ----
  // Mount-time seeding is intentional: `remaining` is a countdown the
  // component owns (tick decrements + onRemaining writes back), so it must
  // NOT be $derived from remainingSeconds — App's own write-back would fight
  // the tick. The $effect below re-seeds whenever shown.timebox changes
  // (a new card), which is the only prop change that must reset the timer.
  // svelte-ignore state_referenced_locally -- mount-time seed; countdown owns `remaining` (see above)
  let remaining = $state(remainingSeconds ?? shown.timebox ?? 0);
  // svelte-ignore state_referenced_locally -- mount-time seed; effect re-seeds on timebox change
  let total = $state(shown.timebox ?? 0);
  let running = $state(false);
  let interval: ReturnType<typeof setInterval> | undefined;

  import { chime, tick as tickSound, dealOnce, whoosh as whooshSound, heartbeat as heartbeatSound } from '../lib/audio.svelte';
  let lastTick = $state(-1);
  let lastTimebox: number | undefined;
  let timerDeadline = 0;
  let timerLeftMs: number | null = null;
  let lastCardId: string | undefined;

  $effect(() => {
    const nextTotal = shown.timebox ?? 0;
    const cardId = shown.id;
    const isPaused = paused || stagePeek.artStageOpen;
    // Flicker/churn fix: remaining/remainingSeconds/total are read+written
    // below; tracked, every 1s tick tore down and recreated the interval
    // and re-ran reseeding. Only card/timebox/pause should re-run this.
    return untrack(() => {
    if (lastTimebox === undefined) { lastCardId = cardId;
      lastTimebox = nextTotal;
      total = nextTotal;
    } else if (nextTotal !== lastTimebox || cardId !== lastCardId) {
      const sameCard = cardId === lastCardId;
      lastCardId = cardId;
      timerDeadline = 0; timerLeftMs = null;
      // fix200 #62: a soft toggle on the SAME card changes timebox
      // (soft hides it) — preserve the countdown instead of resetting it
      // to full on "Back up" (or zeroing it on Soften). A genuinely new
      // card seeds from the night's persisted remaining or its timebox.
      remaining = sameCard && nextTotal === 0
        ? remaining
        : remainingSeconds !== undefined
          ? Math.min(remainingSeconds, nextTotal)
          : nextTotal;
      lastTick = -1;
      lastTimebox = nextTotal;
      total = nextTotal;
    }
    running = total > 0 && !isPaused && remaining > 0;
    if (interval) clearInterval(interval);
    if (isPaused && timerDeadline) { timerLeftMs = Math.max(0, timerDeadline - Date.now()); timerDeadline = 0; }
    if (total > 0 && !isPaused && remaining > 0) {
      // Wall-clock deadline kept OUTSIDE the effect's reactive reads: this
      // effect re-runs on every `remaining` tick, and recomputing
      // Date.now()+remaining*1000 each run granted up to +250ms per second
      // (pause-spam could freeze the countdown entirely). The deadline is
      // set once per card/resume from the exact ms left, never re-granted.
      if (!timerDeadline) timerDeadline = Date.now() + (timerLeftMs ?? remaining * 1000);
      timerLeftMs = null;
      const deadline = timerDeadline;
      interval = setInterval(() => {
        if (!running) return;
        const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
        if (next !== remaining) {
          remaining = next;
          onRemaining?.(remaining);
          if (remaining <= 10 && remaining > 0 && lastTick !== remaining) {
            lastTick = remaining;
            tickSound();
            if (remaining <= 3) heartbeatSound(0.45 + (3 - remaining) * 0.2);
          }
          if (remaining === 0) {
            running = false;
            chime();
          }
        }
      }, 250);
    }
    return () => { if (interval) clearInterval(interval); };
    });
  });

  // Deal + bomb sound/haptics fire once per freshly drawn card. The guard
  // is module-level (audio.dealOnce), not component-local: remounting the
  // same card (back from a game, gate prompt, pause) used to re-deal
  // audibly, and toggling soften re-sounded via the ':soft' key suffix.
  $effect(() => {
    const isBomb = shown.bomb && !isSoft;
    if (!dealOnce(shown.id, isBomb)) return;
    haptics.deal();
    if (isBomb) haptics.bomb();
  });

  // Card 10/10 pass: the timer is ONE form everywhere — the top row of the sheet: a hairline
  // progress rule with the countdown right-aligned above it. The old inline "always a pill"
  // style (true ? ... : ringStyle) floated a dark capsule over the art frame/card corner, and
  // the staged-art CSS override was dead against it. `--p` feeds the ::after progress rule.
  const timerPct = $derived(total > 0 ? `${Math.min(100, Math.max(0, (remaining / Math.max(total, 1)) * 100)).toFixed(1)}%` : '100%');
  /**
   * Text-heavy cards keep the `texty` class (fit/height budget pins read it); the compact timer
   * form is now the same sheet row for every card, so no separate pill style is needed.
   */
  const texty = $derived(sizeClass === 'sm' || sizeClass === 'xs' || (shown.speak && (shown.timebox ?? 0) > 0));

  // Play-only countdown row handed to CardFace, which renders it as the sheet's top line.
  const timerBar = $derived.by(() => {
    if (total <= 0) return null;
    const left = remaining;
    const label = left === 0 ? 'time up' : `${left} seconds left`;
    const mm = Math.floor(left / 60);
    const ss = String(left % 60).padStart(2, '0');
    return { left, label, mm, ss };
  });
</script>

{#snippet timerRow()}
  {#if timerBar}
    <div class="timer" role="timer" aria-label={timerBar.label} class:done={remaining === 0} class:urgent={remaining <= 10 && remaining > 0} style="--p:{timerPct}">
      <div class="timer-inner">
        {#if remaining === 0}
          <span>take your time anyway</span>
        {:else}
          <span class="timer-lbl">time left</span>{timerBar.mm}:{timerBar.ss}
        {/if}
      </div>
      <span class="timer-bead" aria-hidden="true"></span>
    </div>
  {/if}
{/snippet}

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  bind:this={cardEl}
  class="card deal {playerColor} {isSoft ? 'soft' : ''} {shown.bomb ? 'bomb' : ''} {heatBand(shown.level)} {texty ? 'texty' : ''} {fly !== 'none' ? 'flying' : ''} {command ? 'command' : ''} {BONE_DECKS.has(shown.deck) ? 'bone' : INK_DECKS.has(shown.deck) ? 'ink' : 'velvet'} {dragging ? 'dragging' : ''} {settling ? 'settling' : ''}"
  data-level={shown.level}
  data-deck={shown.deck}
  data-type={shown.type}
  style="{dragStyle} {flyStyle} {settleStyle} --tint:var(--deck-{shown.deck}, var(--ember));--tint-dye:color-mix(in srgb, var(--deck-{shown.deck}, var(--ember)) 55%, #150a0e);--heat-a:{(8 + 18 * ((shown.level ?? 1) / 10)).toFixed(1)}%;--heat-b:{(6 + 16 * ((shown.level ?? 1) / 10)).toFixed(1)}%;--paper:{BONE_DECKS.has(shown.deck) ? `hsl(22 36% ${(15 - (shown.level ?? 1) * 0.4).toFixed(1)}%)` : INK_DECKS.has(shown.deck) ? '#170e14' : '#20131b'}"
  data-testid="card"
  role="group"
  aria-label={`${isSoft ? 'Softer take' : typeName} card, heat level ${shown.level} of 10`}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={(e) => { if (e.pointerId === activePointer) { const wasDragging = dragging; dragging=false; activePointer=null; if (wasDragging) startSpring(); } }}
>


  {#if hint}
    <div class="swipe-hint {hint}" aria-hidden="true" style="--p:{Math.min(1, Math.abs(tx) / THRESHOLD).toFixed(2)}">{hint === 'next' ? 'NEXT' : 'SKIP'}</div>
  {/if}

  <CardFace
    card={shown}
    {sizeClass}
    {typeIcon}
    {typeName}
    {isSoft}
    {hideBadge}
    {landing}
    {award}
    timer={timerRow}
  />

  <!-- Bend light: specular crease + leading highlight / trailing shade,
       driven by --flex vars from lib/card-juice. This shading is what sells
       paper flex over a rigid tilt; transform-only, no layout, AT-hidden. -->
  <div class="bend-light" aria-hidden="true"></div>

  {#if safeword && shown.level >= 7}
    <div class="safeword">safe word <strong>{safeword}</strong></div>
  {/if}

</div>

<style>
  .card {
    position: relative;
    /* 2026-12-23 card audit: 68vmin strangled the portrait card to 265px on a 390px phone
       (a third of the width unused) while the prompt hid 74px at 1.3. Measured at 390x844 @1.3:
       265px -> prompt 205/279, speak 119/155; 359px -> prompt 216/216, speak 108/108, 8 -> 6
       lines. The landscape block below keeps its own long-axis width. */
    width: min(92vw, 520px);
    /* Height-capped so it can never outgrow .cardzone (defect 5); the inner .text absorbs the
       slack and scrolls, everything else stays fixed. */
    max-height: 100%;
    /* Use the whole zone: a card with prompt + speak + timer needs more than the old implicit size
       on a 780px viewport, and centred content in a short box is what produced the mid-word clips. */
    height: 100%;
    overflow: hidden;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    padding: clamp(22px, 4vmin, 44px) clamp(20px, 3.6vmin, 40px);
    /* r10 die-cut edge: organic corner variance instead of one geometric radius. */
    border-radius: 27px 23px 25px 22px / 24px 26px 23px 25px;
    display: flex;
    flex-direction: column;
    gap: clamp(14px, 2.4vmin, 26px);
    text-align: center;
    align-items: center;
    /* UI-polish 2026-12-25: deck + heat are the ONLY inputs to this material (never seed/text).
       A warm top wash and a low ember glow give the card object presence even on PWA builds,
       where no staged art exists; the fine diagonal grain reads as velvet/paper, not flat glass. */
    background:
      radial-gradient(120% 66% at 50% 0%, color-mix(in srgb, var(--tint-dye, var(--tint, var(--ember))) var(--heat-a, 14%), transparent), transparent 72%),
      linear-gradient(180deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.015)),
      var(--paper, var(--bg-2));
    /* Printed cardstock, not frosted glass (live 10/10 pass): opaque body with a
       pressed bevel edge; blur made the card read as a mobile UI sheet. */
    border: 0;
    /* r10 stacked-deck lip + contact shadow: the card rests as the top card of a deck on
       the felt (worn foil edge, dark under-lip, soft throw) instead of a floating UI sheet. */
    --card-lip:
      0 3px 0 -1px #0d0709,
      0 4px 0 0 rgba(212, 164, 90, 0.14),
      0 6px 0 -1px rgba(8, 4, 6, 0.7),
      0 18px 30px -12px rgba(0, 0, 0, 0.62),
      0 2px 4px rgba(0, 0, 0, 0.5);
    box-shadow: var(--card-lip);
    scrollbar-width: thin;
    transition: transform 0.3s var(--spring), opacity 0.3s ease, box-shadow 0.4s ease;
  }
  .card.flying { transition: transform 0.27s cubic-bezier(0.32, 0.02, 0.64, 0.28), opacity 0.24s ease-in; animation: none; }
  /* Deal-in with squash-and-overshoot. Fill BACKWARDS only: app.css .deal fills
     both, and a finished fill-forwards animation at identity transform overrides
     the inline drag/fly transform forever — measured computed matrix identity
     while style.transform said translate3d(65px). That silently killed the
     swipe's visual movement; backwards fill ends clean and hands transform back. */
  .card.deal { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards; }
  @keyframes card-deal-juice {
    0% { opacity: 0; transform: translateY(30px) rotate(-2deg) scale(0.96, 0.98); }
    55% { opacity: 1; transform: translateY(-6px) rotate(0.7deg) scale(1.012, 0.992); }
    78% { transform: translateY(2px) rotate(-0.3deg) scale(0.997, 1.004); }
    100% { opacity: 1; transform: translateY(0) rotate(0deg) scale(1, 1); }
  }
  /* Held card lifts off the table: deeper throw shadow while dragging/settling.
     Transform itself is inline (lib/card-juice); this is only the light. */
  .card { cursor: grab; }
  /* Grabbing mid-deal: the running deal animation overrides the inline drag
     transform, so the card ignored the finger for up to 420ms then snapped
     to it. Held/settling/flying cards take their transform from juice only. */
  .card.dragging, .card.settling { animation: none; cursor: grabbing; }
  /* V4 hybrid material: deck sets the body (bone / velvet / ink), heat modulates within its band.
     Pure (deck, level) — see BONE_DECKS / INK_DECKS and --paper inline above. */
  .card.bone {
    background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--tint-dye, var(--tint)) var(--heat-a), transparent), transparent 72%), var(--paper);
    box-shadow: var(--card-lip), inset 0 0 0 1px rgba(212,164,90,.22);
  }
  /* Real cotton-rag paper tooth across every cardstock (bone + ink): raster fibre +
     rag-weave maps in soft-light (r10: multiply was invisible on near-black stock, so the
     card read as a smooth digital panel; soft-light fibre + weave makes it printed board). */
  .card::before {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 1;
    opacity: .92;
    mix-blend-mode: soft-light;
    /* r10 (jurors: "dot-matrix / flat noise"): organic fibre + large soft-grain noise +
       two low-frequency mottling washes. The regular rag-weave grid is gone — the stock
       now varies like real cotton board instead of tiling a dot pattern. */
    background-image:
      radial-gradient(64% 42% at 20% 16%, rgba(255, 238, 210, 0.10), transparent 70%),
      radial-gradient(52% 38% at 82% 80%, rgba(0, 0, 0, 0.24), transparent 72%),
      url('../textures/paper-fiber.webp'),
      url('../textures/paper-tooth.webp');
    background-size: auto, auto, 128px 128px, 448px 448px;
    background-blend-mode: normal, normal, soft-light, soft-light;
  }
  .card.ink {
    background: radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--tint-dye, var(--tint)) var(--heat-a), transparent), transparent 72%), var(--paper);
  }
  /* Bone stock is dark warm now (grade 2026-12-31): the old cream-sheet /
     espresso-ink overrides are gone — every deck's sheet is the same dark
     gilded plate in CardFace, so deals never flip light/dark. */
  /* T1 posture: Fraunces italic at the product's existing edge (heat >= 6). */
  .card[data-level="6"] :global(.prompt),
  .card[data-level="7"] :global(.prompt),
  .card[data-level="8"] :global(.prompt),
  .card[data-level="9"] :global(.prompt),
  .card[data-level="10"] :global(.prompt) { font-style: italic; }


  .swipe-hint {
    /* Top band, not the middle: at 50% the stamp sat ON the prompt text at half swipe. */
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%) rotate(-6deg) scale(calc(0.85 + 0.25 * var(--p, 1)));
    opacity: calc(0.35 + 0.65 * var(--p, 1));
    pointer-events: none;
    z-index: 3;
    transition: opacity 80ms linear;
    padding: 6px 16px;
    border-radius: var(--r-pill);
    font-weight: 800;
    font-size: 15px;
    letter-spacing: 0.18em;
    z-index: 3;
  }
  .swipe-hint.next { color: var(--good); border: 1.5px solid var(--good); background: rgba(126, 201, 138, 0.12); }
  .swipe-hint.skip { color: var(--p2); border: 1.5px solid var(--p2); background: rgba(255, 82, 115, 0.12); }

  /* The deck rim is an inset shadow on a pseudo-element, NOT an `outline`: an outline follows the
     border box and gives SQUARE corners on a rounded card — invisible at 16 %, obvious the moment the
     strength is raised (captured at 30 %, 2026-11-30). box-shadow inherits the radius; a pseudo-element
     keeps the heat-band rules free to own .card's own box-shadow. */
  .card::after {
    content: "";
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    z-index: 1;
    /* r10 worn foil nicks along the upper-left die-cut edge (sparse, irregular) + pressed
       rim: a lit top lip, a dark bottom sink and the deck-tinted border hairline. */
    background:
      radial-gradient(38% 2px at 8% 0%, rgba(255, 230, 180, 0.34), transparent 70%),
      radial-gradient(22% 1.5px at 46% 0%, rgba(255, 230, 180, 0.20), transparent 70%),
      radial-gradient(30% 1.5px at 86% 0%, rgba(255, 230, 180, 0.16), transparent 70%),
      radial-gradient(24% 1.5px at 100% 46%, rgba(255, 230, 180, 0.14), transparent 70%);
    /* r17 card edge: dark die-cut seat + lit top lip, NOT a uniform gold vector ring
       (jurors across r10-r16 named the 1px rim a flat digital line / faint glow). */
    box-shadow:
      inset 0 0 0 1px color-mix(in srgb, var(--tint, var(--ember)) 12%, rgba(10, 5, 4, 0.6)),
      inset 0 1px 0 rgba(255, 232, 188, 0.22),
      inset 1px 0 0 rgba(255, 232, 188, 0.07),
      inset 0 -3px 5px rgba(0, 0, 0, 0.7);
  }

  /* Affordance for hidden content: a fade at the BOTTOM edge only while more text remains below.
     The `local` gradient trick painted a band across the first line instead (visible as a dark
     rectangle behind the opening words), because `local` positions relative to the scroll origin.
     A sibling overlay anchored to the scroll container's bottom is predictable. */
  /* Short viewports (landscape phones). Measured at 780x360: the text window was 196px tall for
     292px of content, so a long card was mostly scrolled out of sight. Shrink the type one step
     and let the window keep more of the card before it starts to scroll. */
  @media (max-height: 480px) {
    /* LANDSCAPE (measured 2026-11-25 at 780x360): the card needed 235px inside a 172px box — 63px
       clipped — and no amount of type shrinking fixes a 172px-tall column that must hold a prompt,
       a speak panel and a timer. But landscape has 780px of WIDTH doing nothing, so the fix is
       two columns, not smaller type: prompt left, speak right, meta and timer spanning both.
       Decoration (hairline, badge) goes entirely. */
    /* The bomb/landing badge lives in CardMeta: a bare `:global(.badge-badge)` loses the
       specificity tie with CardMeta's scoped `.badge-badge.svelte-*` rule (display:inline-flex),
       so the badge stayed in the grid as an auto-placed row. Implicit rows take their content
       height first, so the 1fr prompt row collapsed to 0 and the prompt vanished behind an
       empty frame at font_scale 1.3 (S24 device capture 2026-12-22). Pin it to the empty
       top-right corner of the meta row instead: out of flow, no row, signal kept. */
    .card :global(div.badge-badge) {
      position: absolute; top: 7px; right: 12px;
      padding: 2px 8px; font-size: 11px;
    }
    /* The decorative band (motif glyph / staged art) is a flex-column block; in this
       two-column grid it has no cell of its own and painted over the prompt ("Door locks"
       overlap, S21 landscape capture 2026-12-22). Landscape is text-only. */
    .card :global(.band) { display: none; }
    .card {
      /* width follows the long axis here: the base min(92vw, 68vmin) strangles the card to
         ~245px on a 780x360 phone (vmin is height-derived), collapsing both columns. */
      width: min(96vw, 760px);
      display: grid;
      grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
      grid-template-rows: auto minmax(0, 1fr) auto;
      column-gap: 12px; row-gap: 4px; align-items: start;
      padding: 6px 10px;
      /* Even two columns cannot fit a prompt + speak + timer into the ~172px a 360px-tall phone
         leaves after the topbar and dock. Rather than shrink type into illegibility or hide the
         timer, the card scrolls in landscape — the content stays reachable and nothing is cut off
         with no way to see it. */
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .card :global(header.meta) { grid-column: 1 / -1; grid-row: 1; }
    .timer, .safeword { grid-column: 1 / -1; }
    .timer { padding: 1px 12px; }
  }

  /* Small portrait phones (<=600px tall, e.g. 320x568): at font_scale 1.3 the art band,
     in-flow badge and 14px gaps filled the whole card and left the prompt 0px (makeover audit
     2026-12-23). Compact the chrome: badge out of flow (same recipe as landscape), smaller
     band, tighter padding/gaps. The prompt keeps the freed height. */
  @media (max-height: 700px) and (orientation: portrait) {
    .card { padding: 6px 10px; gap: 3px; }
    /* Art stays on short portrait (Fred 2026-12-31: "where's our art on the cards???" — the
       64px speak cap was removed and a hiding rule for .band/.art-treatment/.decksk deleted:
       S23 Chrome 360x691 showed a bare text plate, and the capped speak panel had dragged
       --fit to the 0.54 floor with 10.8px prompt type). The sheet floats over the bleed art
       again like every other phone size. */
    .card :global(header.meta) { padding-bottom: 2px; }
    /* At font_scale 1.3 the meta row (CHALLENGE + Heat 6 of 10 + dots) is wider than a
       218px card; nowrap clipped both ends ("HALLENGE"). Let it wrap and center instead. */
    .card :global(header.meta) { flex-wrap: wrap; justify-content: center; row-gap: 2px; column-gap: 8px; padding-bottom: 4px; }
  }

  /* UX-10(B) (audit 2026-11-10): the wide-screen card. Below 1024px nothing changes —
     mobile is the design center and is bit-identical. On a desk/tablet canvas the
     vmin-driven card stalled at ~610px and the Fraunces headline stopped scaling, so
     the display face never read like print. Widen the card AND raise the type caps:
     the card is the product, let it breathe. Pure CSS, no new DOM. */
  @media (min-width: 1024px) and (min-height: 700px) {
    /* Card 10/10 pass: wide two-panel card (art left / sheet right, see CardFace) */
    .card { width: min(88vw, 980px); }
  }

  .safeword {
    /* 2.9.45 (S23 2.9.44 audit): right:190px was the old timer reserve — the timer moved into the
       sheet in 2.9.41, so the leftover reserve stretched the pill to 129px and dragged it over the
       deck eyebrow cartouche (measured 38.6px overlap at 360x780, ~72px emulated @1.3, visible on
       the S23 as FFFF covering the cartouche border). Shrink-wrap to the text; cap at the card. */
    position: absolute; top: 8px; left: 10px; right: auto; max-width: calc(100% - 24px); z-index: 5; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-start;
    /* r10 stamped tab instead of a floating pill over the frame corner: matte dark stock,
       gold hairline, debossed. Same geometry pins (clears the deck eyebrow >= 4px). */
    /* r13 PAPER CHIT (jury: "flat digital capsule"): a paler kraft-paper slip PASTED over
       the corner — lighter than the card stock so the paste edge reads; torn-paper radius
       variance, cast shadow, fibre grain, debossed code. No border. */
    /* r13c INKED, NOT A SLIP: tabletop jurors read the pasted-slip treatment as a "sterile
       system pill" — the safeword is now INKED STRAIGHT INTO THE PLATE like the DARE/HEAT
       row: no container at all, display serif small-caps, debossed ink + lit lip. The
       geometry pins (top-left corner, clears the deck eyebrow) are kept. */
    background: none;
    padding: 4px 2px;
    border: 0;
    clip-path: none;
    box-shadow: none;
    font-family: var(--font-display, Georgia, serif);
    font-variant: small-caps;
    font-size: clamp(11px, 1.4vmin, 13px); color: var(--ink-dim);
    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.6), 0 -1px 0 rgba(255, 232, 188, 0.10);
  }
  .safeword strong { color: var(--ember-soft); letter-spacing: 0.1em; text-transform: uppercase; }
  /* r12: the safeword code was a clean digital sans (jury gap). Set in the display serif
     so the stamped code matches the card's letterpress voice.
     r13d: jurors x2 call the code "stark / digital text-field flattening" — give the code
     the full deboss stack (pressed wall + lit lip) like the DARE row, and small-caps it. */
  .safeword strong {
    font-family: var(--font-display, Georgia, serif); font-weight: 620; font-size: 1.06em;
    font-variant: small-caps;
    text-shadow: 0 2px 1px rgba(0, 0, 0, 0.7), 0 -1px 0 rgba(255, 232, 188, 0.22), 0 1px 0 rgba(0, 0, 0, 0.45);
  }
  /* Q3 (2.9.44): the old right:190px timer reserve stretched the pill across the whole card in
     landscape (measured 526.8px at 780x360) and its z5 painted the dark band OVER the sheet's
     top-left (type label dimmed). Landscape: cap it inside the art panel. Kept AFTER the base
     .safeword rule above — same specificity, so source order decides. */
  @media (max-height: 480px) {
    .safeword { right: auto; max-width: calc(52% - 24px); }
  }

  /* The timer RING is 112px of decoration. On a text-heavy card (sizeClass sm/xs) that is the
     single biggest non-essential consumer, and taking it back is what lets the prompt fit instead of
     being dimmed behind a fade. Compact form keeps the number - which is the actual information. */
  .card.texty :global(.band) {
    height: clamp(48px, 12%, 80px);
  }

  .timer {
    /* Card 10/10 pass: ONE timer form everywhere — the top row of the sheet plate. The countdown
       sits right-aligned above a 2px hairline progress rule whose ember fill drains left→right
       (--p from the component). No floating pill over the art frame, no absolute corner chip, no
       duplicate staged-art override. Height stays <= 30px (card-fit phase-2 pin) and width is
       the full sheet column (>= 72% of the card on phones). Desaturated text keeps the timer
       secondary to the prompt (card-fit sat <= 0.45). */
    position: relative;
    width: 100%;
    display: flex; align-items: center; justify-content: flex-end;
    color: color-mix(in srgb, var(--bg) 62%, var(--ember-soft));
    border: 0;
    text-shadow: none;
    padding: 0 2px 9px;
    flex: none;
    min-height: 0;
  }
  /* r34 (calibrated jury x2: "thin orange gradient / digital thin line"): the countdown is
     now a SCORCHED CHANNEL cut into the sheet. ::before is the pressed groove (dark well +
     lit lower lip); ::after is a flat matte burnt-ember fill that drains left→right (--p).
     r34b (jury: "high-contrast glowing orange track, not a pressed channel"): the well goes
     deeper and the fill drops to a burnt oxide ember — ink in a groove, not a glowing LED. */
  .timer::before {
    content: ''; position: absolute; left: 0; right: 0; bottom: 0;
    height: 5px; border-radius: 1px;
    background: color-mix(in srgb, var(--bg) 78%, transparent);
    box-shadow: inset 0 2px 2px color-mix(in srgb, var(--bg) 85%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--gold) 20%, transparent), 0 1px 0 color-mix(in srgb, var(--bg) 55%, transparent);
  }
  .timer::after {
    content: ''; position: absolute; left: 1px; bottom: 1px;
    width: calc(var(--p, 100%) - 2px); max-width: calc(100% - 2px); height: 3px;
    border-radius: 1px;
    background: color-mix(in srgb, var(--ember) 34%, var(--cta-bg));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--bg) 55%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--gold) 16%, transparent);
    transition: width 0.3s linear;
  }
  .timer.done::after { display: none; }
  /* r34c (jury: "standard tech progress line, not a burned fuse"): the leading end of
     the drained channel carries a matte ember BEAD — the lit tip of the fuse sitting in
     the groove. Decorative only (AT-hidden); it moves with --p. */
  .timer-bead {
    position: absolute; bottom: -1px; left: calc(var(--p, 100%) - 4px);
    width: 8px; height: 8px; border-radius: 50%; z-index: 1;
    background: color-mix(in srgb, var(--ember-soft) 62%, var(--cta-bg));
    box-shadow: inset 0 1px 0 color-mix(in srgb, var(--ink) 30%, transparent), inset 0 -1px 1px color-mix(in srgb, var(--bg) 55%, transparent), 0 1px 2px color-mix(in srgb, var(--bg) 70%, transparent);
    transition: left 0.3s linear;
  }
  .timer.done .timer-bead { display: none; }
  .timer-lbl { margin-right: 7px; font-family: var(--font-display, Georgia, serif); font-variant: small-caps; font-size: 11.5px; letter-spacing: 0.12em; text-transform: none; opacity: 0.85; }
  .timer-inner {
    width: auto; height: auto; border-radius: 0;
    background: transparent;
    display: flex; align-items: baseline;
    font-family: var(--font-display, Georgia, serif);
    font-variant-numeric: tabular-nums; font-weight: 650; letter-spacing: 0.02em;
    font-size: clamp(11px, 1.8vmin, 13px);
    padding: 0; text-align: right;
    color: var(--ink);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--bg) 68%, transparent), 0 -1px 0 color-mix(in srgb, var(--gold) 15%, transparent);
  }

  /* UI audit 2026-12-10 #19: the app sets user-select:none globally (game feel), which also locked
     the card text, the speak line and the safeword — a couple who wants the safeword in their own
     notes cannot select it, and selection-based AT cannot read it. Card content opts back in. */
  .safeword { user-select: text; -webkit-user-select: text; }

  /* ---- deal-in stagger: badge leads, then meta → text → speak → timer ---- */
  @keyframes deal-reveal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  .deal :global(.meta),
  .deal .timer,
  .deal .safeword {
    animation: deal-reveal 260ms var(--spring) both;
  }
  .deal :global(.meta) { animation-delay: 40ms; }
  .deal .timer { animation-delay: 160ms; }
  .deal .safeword { animation-delay: 160ms; }

  /* ---- heat styling: level-4 / spice bomb ---- */
  .card.bomb {
    /* Keep the deck stock + wash; the bomb adds a warm ember wash instead of replacing
       the card body with translucent glass (r10). */
    background:
      radial-gradient(120% 70% at 50% 0%, rgba(255, 122, 61, 0.16), transparent 62%),
      radial-gradient(120% 66% at 50% 0%, color-mix(in srgb, var(--tint-dye, var(--tint, var(--ember))) var(--heat-a, 14%), transparent), transparent 72%),
      var(--paper, var(--bg-2));
    border-color: rgba(255, 122, 61, 0.35);
    box-shadow: var(--card-lip), 0 0 44px rgba(255, 122, 61, 0.10);
  }
  .card.bomb::before {
    content: '';
    position: absolute;
    inset: 0;
    background: radial-gradient(700px circle at 50% 28%, rgba(255, 122, 61, 0.07), transparent 48%);
    pointer-events: none;
  }
  .card.bomb :global(.dots) { color: var(--ember-soft); }
  .card.l4 {
    border-color: rgba(255, 122, 61, 0.3);
    box-shadow: var(--card-lip), 0 0 24px rgba(255, 122, 61, 0.06);
  }
  /* Heat bands for the 10-level scale. Deep = negotiation territory, Reserve = the floor of the
     drawer. The visual weight should say "this is serious" without shouting - the content shouts. */
  .card.heat-deep {
    border-color: rgba(255, 82, 115, 0.42);
    box-shadow: var(--card-lip), 0 0 28px rgba(255, 82, 115, 0.10);
  }
  .card.heat-reserve {
    border-color: rgba(220, 40, 70, 0.58);
    box-shadow: var(--card-lip), 0 0 34px rgba(220, 40, 70, 0.16);
  }

  /* heat-responsive glow: the card's ambient light intensifies with the level */
  .card[data-level="7"],
  .card[data-level="8"] { box-shadow: var(--card-lip), 0 0 32px rgba(255, 82, 115, 0.12); }
  .card[data-level="9"],
  .card[data-level="10"] { box-shadow: var(--card-lip), 0 0 48px rgba(255, 61, 110, 0.18); }

  /* ---- card-type accents: each type has a visual personality ---- */
  /* TRUTH: cool steel-ink (r13r: was raw #4a9eff blue — same neon the jurors flagged
     on the seat dots; now shares the deepened seat hue so type + players agree) */
  .card[data-type="truth"] :global(.type) { color: color-mix(in srgb, var(--p1) 72%, #8a96ad); }

  /* DARE: bold, energetic — ember gradient left border */
  .card[data-type="dare"] :global(.type) { color: var(--ember-soft); }

  /* CHALLENGE: balanced, two-sided — split p1→p2 gradient */
  .card[data-type="challenge"] :global(.type) { color: var(--ink); }

  /* ICE: light, airy — gold tint */
  .card[data-type="ice"] :global(.type) { color: var(--gold); }

  /* TOPIC: conversational, flowing — warm violet */
  .card[data-type="topic"] :global(.type) { color: rgba(180, 150, 220, 0.7); }

  /* ---- soften cooling sweep: blue tint when switching to the softer variant ---- */
  /* Flicker fix: compose with deal — equal-specificity single-animation
     rules meant toggling soft/bomb/command changed animation-name and
     replayed deal from opacity 0 (full-card blink on Back-up). */
  .card.deal.soft { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, coolSweep 0.6s ease-out both; }
  @keyframes coolSweep {
    0% { box-shadow: var(--card-lip); }
    /* r13r: neon #4a9eff halo out; the softened card now cools with a paper-cold steel wash */
    30% { box-shadow: var(--card-lip), 0 0 60px rgba(122, 148, 180, 0.14); }
    100% { box-shadow: var(--card-lip); }
  }

  /* ---- spice bomb screen-edge pulse: the room reacts when a bomb is drawn ---- */
  .card.deal.bomb { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, bombPulse 1.2s ease-out both; }
  @keyframes bombPulse {
    0% { box-shadow: var(--card-lip); }
    15% { box-shadow: var(--card-lip), 0 0 80px rgba(255, 107, 53, 0.3), inset 0 0 60px rgba(255, 107, 53, 0.08); }
    100% { box-shadow: var(--card-lip), 0 0 44px rgba(255, 122, 61, 0.10); }
  }

  /* ---- command golden flash: the token's power made visible ---- */
  .card.deal.command { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, commandFlash 1s ease-out both; }
  @keyframes commandFlash {
    0% { box-shadow: var(--card-lip); }
    20% { box-shadow: var(--card-lip), 0 0 60px rgba(212, 165, 116, 0.4), inset 0 0 40px rgba(212, 165, 116, 0.1); }
    100% { box-shadow: var(--card-lip), 0 0 44px rgba(255, 122, 61, 0.10); }
  }
  .card.command .hairline { opacity: 1; background: linear-gradient(90deg, transparent, var(--gold), var(--ember), transparent); }

  /* ---- timer ring polish ---- */
  .timer.urgent {
    color: var(--ember-soft);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { filter: brightness(1); color: var(--ember-soft); }
    50% { filter: brightness(1.35); color: var(--p2); }
  }
  .timer.done {
    color: var(--ink-dim);
    opacity: 0.9;
    animation: none;
  }
  /* ---- bend light + throw shadow (flex vars from lib/card-juice) ---- */
  .bend-light {
    position: absolute; inset: 0; border-radius: inherit;
    pointer-events: none; z-index: 4;
    opacity: var(--flex-abs, 0);
    /* Trailing shade -> specular crease (travels with --crease) -> leading
       edge highlight. Direction flips with --flex sign via the crease
       position and the two edge gradients' relative strength below. */
    background:
      linear-gradient(90deg,
        rgba(0,0,0, calc(0.24 * max(0, var(--flex, 0)))) 0%,
        transparent 34%,
        rgba(255,244,220, 0.20) var(--crease, 50%),
        transparent 72%,
        rgba(0,0,0, calc(0.24 * max(0, calc(-1 * var(--flex, 0))))) 100%),
      linear-gradient(90deg,
        rgba(255,246,226, calc(0.15 * max(0, calc(-1 * var(--flex, 0))))) 0%,
        transparent 12%,
        transparent 88%,
        rgba(255,246,226, calc(0.15 * max(0, var(--flex, 0)))) 100%);
  }
  /* Held card lifts off the table: shadow slides opposite the drag and
     deepens with lift. Doubled class beats the heat-band shadows below in
     source order (they used to override the dragging shadow entirely). */
  .card.dragging.dragging, .card.settling.settling, .card.flying.flying {
    box-shadow:
      var(--shadow-x, 0px) calc(10px + var(--lift, 0px)) 22px -8px rgba(0,0,0,0.55),
      calc(var(--shadow-x, 0px) * 1.8) calc(34px + var(--lift, 0px) * 2.2) 58px -18px rgba(0,0,0,0.66),
      inset 0 1px 0 rgba(255,255,255,0.08);
  }
  .card.deal.soft.bomb { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, coolSweep 0.6s ease-out both, bombPulse 1.2s ease-out both; }
  .card.deal.command.bomb { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, commandFlash 1s ease-out both, bombPulse 1.2s ease-out both; }
  .card.deal.soft.command { animation: card-deal-juice 420ms cubic-bezier(0.22, 1, 0.36, 1) backwards, coolSweep 0.6s ease-out both, commandFlash 1s ease-out both; }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } .bend-light { display: none; } }
</style>
