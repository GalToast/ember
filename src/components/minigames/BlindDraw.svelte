<script lang="ts">
  // Blind Draw — one phone, one shape, two people who cannot see each other's hand.
  import CoachLine from './CoachLine.svelte';
  //
  // Player A draws the shape; the phone is handed over behind a veil; B draws the same shape seeing only a
  // WARMTH field — a glow that grows near A's line and fades away from it. A's stroke is never rendered while
  // B is drawing, and it is not merely transparent: it is not in the DOM.
  //
  // SVG, not canvas: the target is an Android WebView and canvas performance there is unmeasured, while an
  // SVG polyline with a viewBox is resolution-independent and cheap.
  import {
    initRound,
    beginRound,
    addPoint,
    submitDraw,
    submitCopy,
    isValidStroke,
    isRepeatShape,
    retry,
    warmthAt,
    toSvgPoints,
    revealLine,
    useGlimpse,
    tick,
    glimpsing,
    GLIMPSE_MS,
    bandValue,
    judgeCopy,
    verdictLine,
    beginRun,
    nextRound,
    actForRound,
    runOutcome,
    goalLine,
    GOAL_READS,
    RUN_ROUNDS,
    type Round,
    type Stroke,
  } from '../../lib/minigames/blind-draw';
  import EmberThread from '../EmberThread.svelte';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } } = $props();

  // The seed is injectable so a journey can pin the run (window.__blindSeed) instead of racing Math.random.
  const rollSeed = () => { const g = globalThis as unknown as { __blindSeed?: number }; return typeof g.__blindSeed === 'number' ? g.__blindSeed : Math.floor(Math.random() * 1000); };
  let round: Round = $state(initRound(rollSeed()));
  let draft: Stroke = $state([]);
  let drawing = $state(false);
  let activePointer: number | null = null;
  // STROKE LOCK (redesign 2026-12-30): one stroke per hand, and lifting locks it. Without this every
  // pointer-down reset the draft, so B could scout the warmth field with throwaway probe strokes and
  // then draw the real copy already knowing where A's line sat. Now the probe IS the copy. A bare tap
  // (fewer than two points, no warmth ever shown) does not lock — an accidental touch is not a stroke.
  let locked = $state(false);
  let warmth = $state(0);
  let awardedRun = -1;

  const path = $derived(toSvgPoints(draft));
  const aPath = $derived(round.a ? toSvgPoints(round.a) : '');
  const act = $derived(actForRound(round.roundIndex));
  const outcome = $derived(runOutcome(round));

  // ONE RESTART RULE across the six games: "again" puts you back IN PLAY, not back on the rules screen.
  // A Life is the only exception, and it is not an exception to the rule — re-dealing the two secret
  // objectives IS gameplay, so its veils are the playable state. Blind Draw was the odd one out here: it
  // returned to the intro and made the player tap Begin again for no reason.
  const newRound = () => {
    round = beginRun(rollSeed());
    draft = [];
    locked = false;
    warmth = 0;
    awardedRun = -1;
  };

  const begin = () => {
    round = beginRun(round.seed);
    draft = [];
    locked = false;
  };

  const advanceRun = () => {
    round = nextRound(round);
    draft = [];
    locked = false;
    warmth = 0;
  };

  const pointFrom = (el: SVGSVGElement, ev: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };

  const down = (ev: PointerEvent) => {
    if (round.phase !== 'draw' && round.phase !== 'copy') return;
    if (locked || drawing) return;
    const el = ev.currentTarget as SVGSVGElement;
    el.setPointerCapture(ev.pointerId);
    activePointer = ev.pointerId;
    drawing = true;
    draft = [];
    draft = addPoint(draft, pointFrom(el, ev));
  };

  const move = (ev: PointerEvent) => {
    if (!drawing || ev.pointerId !== activePointer) return;
    const el = ev.currentTarget as SVGSVGElement;
    const p = pointFrom(el, ev);
    draft = addPoint(draft, p);
    if (round.phase === 'copy' && round.a) warmth = warmthAt(round.a, p);
  };

  // Lifting locks the copy always (a too-small copy may not be redrawn —
  // that would reopen warmth scouting with probe dashes; it just scores ~0).
  // The drawer's own shape is different: they can see it, so a too-small
  // shape does not lock and may be redrawn bigger (submitDraw rejects it).
  // N-sweep product fix (round-10): a REPEATED shape must not lock either —
  // liftLocks() only checked isValidStroke, so a repeat stroke locked the
  // canvas, Done rendered disabled (repeat gate), and down() refused while
  // locked: the round was unplayable with no path to a different shape
  // (measured 2027-01-01, bd3 probe). A repeat now lifts unlocked so the
  // player can draw a different shape; the repeat hint explains why.
  const liftLocks = () => draft.length >= 2 && (round.phase === 'copy' || (isValidStroke(draft) && !isRepeatShape(round, draft)));

  const up = (ev?: PointerEvent) => {
    // A second finger lifting must not lock the first finger's stroke.
    if (ev && ev.pointerId !== activePointer) return;
    activePointer = null;
    drawing = false;
    warmth = 0;
    if (liftLocks()) locked = true;
  };

  // Keyboard pen (audit 2026-12-17 #26): the canvas is role=application, so a screen
  // reader's own keys are suspended - it must be operable from the keyboard. Arrows move
  // a visible pen, Space starts/lifts the stroke, Shift = fine step.
  let kx = $state(0.5), ky = $state(0.5), penDown = $state(false), keyboardActive = $state(false);
  const keyPoint = () => ({ x: kx, y: ky });
  const onCanvasKey = (ev: KeyboardEvent) => {
    if (round.phase !== 'draw' && round.phase !== 'copy') return;
    if (locked) return;
    const step = ev.shiftKey ? 0.02 : 0.06;
    let moved = false;
    if (ev.key === 'ArrowLeft') { kx = Math.max(0, kx - step); moved = true; }
    else if (ev.key === 'ArrowRight') { kx = Math.min(1, kx + step); moved = true; }
    else if (ev.key === 'ArrowUp') { ky = Math.max(0, ky - step); moved = true; }
    else if (ev.key === 'ArrowDown') { ky = Math.min(1, ky + step); moved = true; }
    else if (ev.key === ' ' || ev.key === 'Enter') {
      keyboardActive = true;
      if (!penDown) { penDown = true; draft = [keyPoint()]; }
      else { penDown = false; if (liftLocks()) locked = true; }
      ev.preventDefault(); return;
    } else if (ev.key === 'Escape') { penDown = false; if (liftLocks()) locked = true; ev.preventDefault(); return; }
    else return;
    ev.preventDefault();
    keyboardActive = true;
    if (moved && penDown) {
      draft = addPoint(draft, keyPoint());
      if (round.phase === 'copy' && round.a) warmth = warmthAt(round.a, keyPoint());
    }
  };

  const doneDraw = () => {
    const submitted = submitDraw(round, draft);
    if (submitted === round) {
      // N-sweep product fix (round-10, 2027-01-01): a REJECTED draw (repeat of a
      // shape already shown this run — submitDraw returns the same object) used to
      // keep `locked` true from the lift, and down() refuses while locked, so the
      // canvas was permanently dead this round: no redraw, no different shape, no
      // hint (locked masked the repeat message). The only escape was New shape —
      // abandoning the whole run's progress. Reject must UNLOCK and KEEP the draft
      // so the repeat hint renders and the player draws a different shape.
      locked = false;
      return;
    }
    round = submitted;
    draft = [];
    locked = false;
    penDown = false;
    keyboardActive = false;
  };
  const doneCopy = () => {
    round = submitCopy(round, draft);
    draft = [];
    locked = false;
    penDown = false;
    keyboardActive = false;
  };

  // the glimpse clock lives in the reducer; this only feeds it, so a flash can be tested without a browser
  const flashing = $derived(round.flashMs > 0);
  $effect(() => {
    // Gate on the boolean: reading flashMs directly recreated the interval
    // every 50ms tick (effect reran on its own writes).
    if (!flashing) return;
    const id = setInterval(() => (round = tick(round, 50)), 50);
    return () => clearInterval(id);
  });

  const spendGlimpse = () => (round = useGlimpse(round));

  // Fire oncomplete once per natural completion (phase === 'end'), not on again/restart
  $effect(() => {
    if (round.phase !== 'end' || awardedRun === round.seed) return;
    awardedRun = round.seed;
    oncomplete?.();
  });
</script>

<div class="bd mg-shell" data-testid="blind-draw" data-phase={round.phase}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="blind-draw-exit" onclick={onclose}>Back</button>
    <span class="phase mg-meta">{round.phase === 'intro' ? 'before you start' : round.phase === 'end' ? 'the result' : round.phase === 'judge' ? 'your judgment' : round.phase === 'reveal' ? 'the reveal' : `${act.label} · shape ${round.roundIndex + 1} of ${RUN_ROUNDS}`}</span>
  </header>

  <EmberThread id="blind-draw" energy={round.phase === 'intro' ? 0.32 : round.phase === 'reveal' || round.phase === 'end' ? 0.32 : 0.78} />

  {#if round.phase !== 'intro' && round.phase !== 'end'}
    <p class="mg-goal" data-testid="blind-draw-goal">the goal: bank {GOAL_READS} reads across {RUN_ROUNDS} shapes · you have {outcome.total}</p>
  {/if}

  {#if round.phase === 'intro'}
    <div class="panel mg-panel">
      <h1 class="mg-title">Blind Draw</h1>
      <CoachLine gameId="minddraw" />
      <p class="rule mg-rule">One of you draws the shape. The other copies it without ever seeing it — only warmth.</p>
      <p class="word" data-testid="blind-draw-word">{round.word}</p>
      <p class="mg-hint">Three shapes, three acts: 3 glimpses, then 2, then 1. After each copy the drawer says how close it landed — bank {GOAL_READS} reads together to win the run. Hand the phone to whoever draws first.</p>
      <button class="primary mg-primary" type="button" data-testid="blind-draw-begin" onclick={begin}>Start</button>
    </div>
  {:else if round.phase === 'draw'}
    <p class="word" data-testid="blind-draw-word">{round.word}</p>
    <p class="mg-hint">One stroke, big enough to copy. Lift your finger and it locks.</p>
    <!-- role="application" + aria-label: an interactive pen surface, not a static image -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -- keyboard pen: focus + arrows are the point (#31) -->
    <svg
      class="canvas"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      data-testid="blind-draw-canvas" data-locked={locked} role="application" tabindex="0" aria-label="Drawing canvas - arrow keys move the pen, space starts and lifts a stroke"
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
      onkeydown={onCanvasKey}
    >
      {#if keyboardActive}<circle class="kpen" cx={kx * 100} cy={ky * 100} r="2.4" />{/if}
      <polyline class="ink" points={path} />
    </svg>
    {#if locked}<p class="mg-hint" data-testid="blind-draw-locked">Locked — that is your line.</p>
    {:else if draft.length >= 2 && isValidStroke(draft) && isRepeatShape(round, draft)}<p class="mg-hint" data-testid="blind-draw-repeat">That shape has already been shown — draw a different one.</p>
    {:else if draft.length >= 2}<p class="mg-hint" data-testid="blind-draw-too-small">Too small or too straight to copy — draw a shape with a bend in it.</p>{/if}
    <button class="primary mg-primary" type="button" data-testid="blind-draw-done-draw" disabled={!isValidStroke(draft) || isRepeatShape(round, draft)} onclick={doneDraw}>Done</button>
  {:else if round.phase === 'veil'}
    <div class="panel mg-panel">
      <p class="mg-who">Pass the phone</p>
      <p class="rule mg-rule">The shape is hidden. Whoever copies picks it up now.</p>
      <button class="mg-primary" type="button" data-testid="blind-draw-veil" onclick={() => (round = { ...round, phase: 'copy' })}>It is hidden, pass it on</button>
    </div>
  {:else if round.phase === 'copy'}
    <p class="word" data-testid="blind-draw-word">{round.word}</p>
    <p class="mg-hint">Warm is close. Cold is far. One stroke — lifting locks it.</p>
    <div class="glimpse-row">
      <button
        class="glimpse"
        type="button"
        data-testid="blind-draw-glimpse"
        disabled={round.glimpsesLeft <= 0 || round.flashMs > 0}
        onclick={spendGlimpse}
      >{round.glimpsesLeft > 0 ? `Use a glimpse (${round.glimpsesLeft} left)` : 'No glimpses left'}</button>
      {#if glimpsing(round)}
        <span class="flashing">showing their line</span>
      {/if}
    </div>
    <div class="canvas-wrap">
      <!-- role="application" + aria-label: an interactive pen surface, not a static image -->
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex -- keyboard pen: focus + arrows are the point (#31) -->
      <svg
        class="canvas copy"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        data-testid="blind-draw-canvas" data-locked={locked} role="application" tabindex="0" aria-label="Drawing canvas - arrow keys move the pen, space starts and lifts a stroke"
        onpointerdown={down}
        onpointermove={move}
        onpointerup={up}
        onpointercancel={up}
        onkeydown={onCanvasKey}
      >
        {#if glimpsing(round) && round.a}
          <!-- A's line, visible ONLY inside a spent glimpse and never otherwise before the reveal -->
          <polyline class="ink glimpse-ink" data-testid="blind-draw-glimpse-ink" points={aPath} />
        {/if}
        {#if keyboardActive}<circle class="kpen" cx={kx * 100} cy={ky * 100} r="2.4" />{/if}
        <polyline class="ink" points={path} />
      </svg>
      <!-- THE WARMTH FIELD. It used to be an SVG circle in this stretched viewBox, which turned it into a
           tall gold ellipse that read as a deliberate shape — the one thing the field must never look like.
           A positioned div with a radial gradient keeps it circular at any viewport and costs nothing. -->
      {#if drawing}
        <div
          class="warmth"
          data-testid="blind-draw-warmth"
          data-warmth={warmth.toFixed(2)}
          style="left:{(draft[draft.length - 1]?.x ?? 0) * 100}%; top:{(draft[draft.length - 1]?.y ?? 0) * 100}%; --w:{warmth.toFixed(2)}"
        ></div>
      {/if}
    </div>
    {#if locked}<p class="mg-hint" data-testid="blind-draw-locked">Locked — that is your line.</p>{/if}
    <button class="primary mg-primary" type="button" data-testid="blind-draw-done-copy" disabled={draft.length < 2} onclick={doneCopy}>Done</button>
  {:else if round.phase === 'judge'}
    <p class="score" data-testid="blind-draw-score" role="status" aria-live="polite">{round.band || '—'}</p>
    <p class="line" data-testid="blind-draw-line" role="status" aria-live="polite">Judge what you see</p>
    <svg class="canvas reveal" viewBox="0 0 100 100" preserveAspectRatio="none" data-testid="blind-draw-reveal">
      <polyline class="ink theirs" points={aPath} />
      <polyline class="ink yours" points={round.b ? toSvgPoints(round.b) : ''} />
    </svg>
    <div class="mg-actions">
        <button class="primary mg-primary" type="button" data-testid="blind-draw-band-notit" onclick={() => (round = judgeCopy(round, 'not it'))}>Not it</button>
        <button class="primary mg-primary" type="button" data-testid="blind-draw-band-close" onclick={() => (round = judgeCopy(round, 'close'))}>Close</button>
        <button class="primary mg-primary" type="button" data-testid="blind-draw-band-youreadmyhand" onclick={() => (round = judgeCopy(round, 'you read my hand'))}>You read my hand</button>
        <p class="mg-hint-center" data-testid="blind-draw-best">the drawer decides — you drew it, so you are the judge</p>
      {#if round.attempt < 1}
        <button class="primary mg-primary" type="button" data-testid="blind-draw-retry" onclick={() => { round = retry(round); draft = []; locked = false; }}>Once more — new shape</button>
      {/if}
      <button class="ghost mg-ghost" type="button" data-testid="blind-draw-again" onclick={newRound}>New shape</button>
    </div>
  {:else if round.phase === 'reveal'}
    <p class="score" data-testid="blind-draw-verdict" role="status" aria-live="polite">{verdictLine(round.band)}</p>
    <p class="line" data-testid="blind-draw-line">{revealLine(round.score ?? 0)}</p>
    {#if round.bandCapped}
      <p class="mg-hint" data-testid="blind-draw-capped">the read needed the lines to meet it — close is what landed, so close is what you banked</p>
    {/if}
    <svg class="canvas reveal" viewBox="0 0 100 100" preserveAspectRatio="none" data-testid="blind-draw-reveal">
      <polyline class="ink theirs" points={aPath} />
      <polyline class="ink yours" points={round.b ? toSvgPoints(round.b) : ''} />
    </svg>
    <p class="legend" data-testid="blind-draw-legend">
      <span class="key theirs"></span>theirs
      <span class="key yours"></span>yours
    </p>
    {#if round.attempt > 0}
      <p class="mg-hint-center" data-testid="blind-draw-best">best of two: {Math.round((round.best ?? 0) * 100)}%</p>
    {/if}
    <div class="mg-actions">
      {#if round.attempt < 1}
        <button class="primary mg-primary" type="button" data-testid="blind-draw-retry" onclick={() => { round = retry(round); draft = []; locked = false; }}>Once more — new shape</button>
      {/if}
      <button class="primary mg-primary" type="button" data-testid="blind-draw-next" onclick={advanceRun}>{round.roundIndex + 1 < RUN_ROUNDS ? `Next shape (${round.roundIndex + 2} of ${RUN_ROUNDS})` : 'See the result'}</button>
      <button class="mg-ghost" type="button" data-testid="blind-draw-again" onclick={newRound}>New run</button>
    </div>
  {:else if round.phase === 'end'}
    <div class="panel">
      <h2 class="mg-headline" data-testid="blind-draw-outcome">{outcome.won ? 'You read each other' : 'Not this time'}</h2>
      <p class="line" data-testid="blind-draw-goal-line">{goalLine(round)}</p>
      <p class="mg-hint-center" data-testid="blind-draw-bank">{outcome.total} / {outcome.goal} reads across {RUN_ROUNDS} shapes</p>
      <div class="mg-actions">
        <button class="primary mg-primary" type="button" data-testid="blind-draw-again" onclick={newRound}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .word { margin: 0; text-align: center; font-size: clamp(20px, 4.6vmin, 27px); }

  .kpen { fill: none; stroke: var(--ember-soft); stroke-width: 1; vector-effect: non-scaling-stroke; }
  .canvas { flex: 1; min-height: 240px; width: 100%; border-radius: 16px; border: 1px solid var(--hairline); background: var(--panel-tint); touch-action: none; }
  .canvas:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 3px; }
  .canvas.copy { border-color: var(--glow-warm); }
  .ink { fill: none; stroke: var(--ember); stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
  .ink.theirs { stroke: var(--ink-theirs); stroke-dasharray: 3 2; }
  .ink.yours { stroke: var(--ember); }
  .canvas-wrap { position: relative; flex: 1; display: flex; min-height: 240px; }
  .canvas-wrap .canvas { flex: 1; }
  /* radius AND alpha move with warmth: never colour alone */
  .warmth {
    position: absolute;
    width: 120px;
    height: 120px;
    margin: -60px 0 0 -60px;
    pointer-events: none;
    border-radius: 999px;
    background: radial-gradient(closest-side, var(--glimpse-ink), var(--glow-warm-mid) 55%, transparent 78%);
    transform: scale(calc(0.55 + var(--w) * 0.45));
    opacity: calc(0.25 + var(--w) * 0.6);
    transition: transform var(--motion-glow) linear, opacity var(--motion-glow) linear;
  }
  .glimpse-row { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .glimpse { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px dashed var(--edge-strong);
    background: transparent; color: var(--ink); font: inherit; font-size: 13px; cursor: pointer; }
  .glimpse:disabled { opacity: 0.45; cursor: default; }
  .flashing { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--gold); }
  .ink.glimpse-ink { stroke: var(--glimpse-ink); stroke-dasharray: 3 2; }
  .legend { margin: 2px 0 0; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 12px; color: var(--ink-dim); }
  .key { width: 18px; height: 0; border-top: 2px solid; display: inline-block; }
  .key.theirs { border-top-style: dashed; border-color: var(--ink-theirs-key); }
  .key.yours { border-color: var(--ember); }

  .score { margin: 6px 0 0; text-align: center; font-size: clamp(40px, 11vmin, 64px); font-weight: 800; line-height: 1; }
  .line { margin: 0; text-align: center; font-size: 15px; max-width: 34ch; align-self: center; }

  @media (max-height: 480px) and (min-width: 640px) {
    .bd { gap: 6px; padding: 8px 14px; }
    .canvas { min-height: 150px; }
    .panel { margin-top: 2vh; }
  }
</style>