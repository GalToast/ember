<script lang="ts">
  import {
    initStack,
    beginStack,
    tap,
    tick,
    closingLine,
    BEAT_COUNTS,
    STACK_MAX_TOWER,
  } from '../../lib/minigames/stack.ts';

  let { onclose }: { onclose: () => void } = $props();

  let stack = $state(initStack());
  let rafId: number | null = null;
  let lastTs = 0;

  // rAF tick loop — dt capped at 250ms so a background tab does not jump the clock.
  function runLoop(now: number) {
    rafId = null;
    const dt = Math.min(Math.max(0, now - lastTs), 250);
    lastTs = now;
    stack = tick(stack, dt);
    if (stack.phase === 'run' && stack.outcome === 'running') {
      rafId = requestAnimationFrame(runLoop);
    }
  }

  $effect(() => {
    if (stack.phase !== 'run' || stack.outcome !== 'running') return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(runLoop);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    };
  });

  const feedback = $derived.by(() => {
    const last = stack.beats.at(-1);
    if (!last) return '';
    if (last.together) return `together +${last.delta}`;
    if (last.aIn || last.bIn) return `+${last.delta}`;
    return `miss ${last.delta}`;
  });
  const beatsInAct = $derived(BEAT_COUNTS[stack.actIndex]);
  const shownBeat = $derived(Math.min(stack.beatIndex + 1, beatsInAct));
</script>

<div class="stack" data-testid="stack" data-phase={stack.phase}>
  <header class="top">
    <button class="exit" type="button" data-testid="stack-exit" onclick={onclose}>Back</button>
    <span class="meta">Stack</span>
  </header>

  {#if stack.phase === 'intro'}
    <main class="panel" data-testid="stack-intro">
      <h1>Stack</h1>
      <p class="goal">
        Keep the tower standing for ninety seconds. Tap the beat — together earns a bonus.
      </p>
      <button class="primary" type="button" data-testid="stack-begin" onclick={() => (stack = beginStack(stack))}>Begin</button>
    </main>
  {:else if stack.phase === 'run'}
    <main class="panel" data-testid="stack-run">
      <h2 data-testid="stack-act">Act {stack.actIndex + 1} of 3</h2>

      <div class="tower-wrap">
        <div
          class="tower"
          data-testid="stack-tower"
          role="progressbar"
          aria-label="Tower level"
          aria-valuemin="0"
          aria-valuemax={STACK_MAX_TOWER}
          aria-valuenow={stack.tower}
        >
          <div class="tower-fill" style="width: {(stack.tower / STACK_MAX_TOWER) * 100}%"></div>
        </div>
        <span class="tower-text" data-testid="stack-tower-level">{stack.tower} / {STACK_MAX_TOWER}</span>
      </div>

      <p class="beat" data-testid="stack-beat">Beat {shownBeat} of {beatsInAct}</p>

      <div class="taps">
        <button class="tap-btn" type="button" data-testid="stack-tap-a" onclick={() => (stack = tap(stack, 'a', stack.t))}>
          Tap A
        </button>
        <button class="tap-btn" type="button" data-testid="stack-tap-b" onclick={() => (stack = tap(stack, 'b', stack.t))}>
          Tap B
        </button>
      </div>

      <p class="feedback" role="status" aria-live="polite" data-testid="stack-feedback">{feedback}</p>
    </main>
  {:else}
    <main class="panel" data-testid="stack-end">
      <h2 class="outcome" data-testid="stack-outcome">
        {stack.outcome === 'won' ? 'You kept it standing' : 'The tower fell'}
      </h2>
      <p class="goal" data-testid="stack-goal-line">{closingLine(stack)}</p>
      <p class="best" data-testid="stack-best">Best together streak: {stack.bestTogether}</p>
      <div class="actions">
        <button class="primary" type="button" data-testid="stack-again" onclick={() => (stack = beginStack(stack))}>Again</button>
        <button class="ghost" type="button" data-testid="stack-exit" onclick={onclose}>Back</button>
      </div>
    </main>
  {/if}
</div>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: min(100%, 560px);
    margin: 0 auto;
    padding: clamp(10px, 2.5vmin, 22px);
    min-height: 100%;
    box-sizing: border-box;
    font-family: var(--font-ui);
    color: var(--ink);
    font-size: 14px;
  }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .meta { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .panel { flex: 1; display: flex; flex-direction: column; gap: 12px; align-items: center; text-align: center; justify-content: center; }
  h1 { margin: 0; font-size: clamp(24px, 5.6vmin, 34px); }
  h2 { margin: 0; font-size: clamp(20px, 5vmin, 28px); }
  .outcome { font-size: clamp(26px, 6.4vmin, 38px); font-weight: 800; line-height: 1.05; }
  .goal { margin: 0; text-align: center; font-size: 12.5px; letter-spacing: 0.06em; color: var(--ink-dim); max-width: 34ch; }
  .best { margin: 0; font-size: 13px; color: var(--ink-dim); }
  .tower-wrap { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; }
  .tower { width: min(100%, 320px); height: 22px; border-radius: 999px; border: 1px solid var(--edge-strong); background: var(--glass); overflow: hidden; }
  .tower-fill { height: 100%; background: linear-gradient(90deg, var(--ember), var(--ember-soft)); transition: width 120ms linear; }
  .tower-text { font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
  .beat { margin: 0; font-size: 13px; color: var(--ember-soft); }
  .taps { display: flex; gap: 12px; margin: 6px 0; width: 100%; justify-content: center; }
  .tap-btn { min-height: 52px; min-width: 120px; padding: 0 20px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; touch-action: manipulation; transition: background 120ms ease; }
  .tap-btn:hover { background: var(--glass); }
  .feedback { margin: 0; min-height: 18px; font-size: 13px; color: var(--ink-dim); }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }
  .primary { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .ghost { min-height: 48px; padding: 0 18px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 14px; cursor: pointer; }
  @media (prefers-reduced-motion: reduce) {
    .tower-fill, .tap-btn { transition: none; }
  }
</style>
