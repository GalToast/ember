<script lang="ts">
  import CoachLine from './CoachLine.svelte';
  import {
    initStack,
    beginStack,
    tap,
    tick,
    chooseStake,
    closingLine,
    BEAT_COUNTS,
    STACK_MAX_TOWER,
    STACK_BOLD_MAX_TOWER,
    stackBeatTarget,
    stackIntervalMs,
    type Stake,
  } from '../../lib/minigames/stack.ts';
  import { haptics } from '../../lib/haptics.ts';

  let { onclose, oncomplete, onrecord }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void } = $props();

  // Test-only manual clock seam: ?stackTestClock=1 disables the rAF loop and exposes
  // window.__emberStackTestClock so a journey can advance the 90 s run deterministically
  // while still tapping the real A/B buttons. Production behavior is identical when absent.
  const urlParams = new URLSearchParams(window.location.search);
  const testClock = urlParams.get('stackTestClock') === '1';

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
    if (testClock || stack.phase !== 'run' || stack.outcome !== 'running') return;
    lastTs = performance.now();
    rafId = requestAnimationFrame(runLoop);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = null;
    };
  });

  $effect(() => {
    if (!testClock) return;
    type StackTestClock = {
      advance(ms: number): void;
      state(): { t: number; actIndex: number; beatIndex: number; phase: string; outcome: string; tower: number; bestTogether: number; beats: number; multiplier: number; stakePick: { a: string | null; b: string | null }; stakeWord: string | null };
    };
    const w = window as unknown as { __emberStackTestClock?: StackTestClock };
    w.__emberStackTestClock = {
      advance(ms) { stack = tick(stack, ms); },
      state() {
        return {
          t: stack.t,
          actIndex: stack.actIndex,
          beatIndex: stack.beatIndex,
          phase: stack.phase,
          outcome: stack.outcome,
          tower: stack.tower,
          bestTogether: stack.bestTogether,
          beats: stack.beats.length,
          multiplier: stack.multiplier,
          stakePick: { a: stack.stakePick.a, b: stack.stakePick.b },
          stakeWord: stack.lastStakeResult?.word ?? null,
        };
      },
    };
    return () => { delete w.__emberStackTestClock; };
  });

  const feedbackTier = $derived.by(() => {
    const last = stack.beats.at(-1);
    if (!last) return 'neutral';
    if (last.together) return 'perfect';
    if (last.aIn || last.bIn) return 'together';
    return 'miss';
  });

  // Stake screen: pass-and-pick behind a veil. The pick buttons are not in
  // the DOM until the pending seat confirms they hold the phone — A used to
  // pick on the shared screen with B watching, so the coordination risk the
  // stake exists for never existed. After each pick the veil drops again.
  let veilLiftedFor = $state<string | null>(null);
  const pendingSeat = $derived(stack.stakePick.a === null ? 'a' : 'b');
  const veilKey = $derived(`${stack.actIndex}-${pendingSeat}`);
  const pickStake = (stake: Stake) => {
    veilLiftedFor = null;
    stack = chooseStake(stack, pendingSeat, stake);
  };

  // Reveal beat: the resolved stake stays on the run screen until the act's first beat lands.
  const beatsBefore = $derived(
    stack.actIndex === 0 ? 0 : stack.actIndex === 1 ? BEAT_COUNTS[0] : BEAT_COUNTS[0] + BEAT_COUNTS[1],
  );
  const revealLine = $derived.by(() => {
    const r = stack.lastStakeResult;
    if (!r || stack.phase !== 'run' || stack.beats.length > beatsBefore) return '';
    if (r.word === 'mismatch') return `A: ${r.a} · B: ${r.b} — mismatch, −1`;
    if (r.word === 'both-bold') return `A: bold · B: bold — both bold, ×2`;
    return `A: steady · B: steady — both steady, ×1`;
  });

  const feedbackText = $derived.by(() => {
    const last = stack.beats.at(-1);
    if (!last) return '';
    if (last.together) return `together +${last.delta}`;
    if (last.aIn || last.bIn) return `only one of you — ${last.delta}`;
    return `miss ${last.delta}`;
  });

  const beatsInAct = $derived(BEAT_COUNTS[stack.actIndex]);
  const shownBeat = $derived(Math.min(stack.beatIndex + 1, beatsInAct));
  // Beat cue: intensity (0..1) at the current visual ring tied to the next stackBeatTarget.
  const beatCue = $derived.by(() => {
    if (stack.phase !== 'run') return 0;
    const beat = Math.min(stack.beatIndex, BEAT_COUNTS[stack.actIndex] - 1);
    const target = stackBeatTarget(stack.actIndex, beat);
    const span = Math.max(1, stackIntervalMs(stack.actIndex, beat) * 0.7);
    return Math.max(0, Math.min(1, 1 - Math.abs(stack.t - target) / span));
  });

  // Beat haptic: fire once per resolved beat - a beat "lands" when the reducer
  // closes it (second tap in, or the clock's tolerance window).
  let notifiedBeatCount = -1;
  $effect(() => {
    const n = stack.beats.length;
    if (n > notifiedBeatCount + 1) {
      notifiedBeatCount = n - 1;
      haptics.landed();
    }
  });

  let seed = 0;
  let awardedRun = -1;

  const start = () => {
    seed = Math.floor(Math.random() * 1e6);
    awardedRun = -1;
    notifiedBeatCount = -1;
    awardedRun = -1;
    stack = beginStack(stack);
  };

  // Fire oncomplete once per natural completion (phase === 'end'), not on again/restart
  $effect(() => {
    if (stack.phase !== 'end' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });
</script>

<div class="stack" data-testid="stack" data-phase={stack.phase}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="stack-exit" onclick={onclose}>Back</button>
    <span class="meta mg-meta">Stack</span>
  </header>

  {#if stack.phase === 'intro'}
    <main class="panel mg-panel" data-testid="stack-intro">
      <h1 class="mg-title">Stack</h1>
      <CoachLine gameId="stack" />
      <p class="goal">
        Keep the tower standing for ninety seconds. Both of you, every beat — a beat only one of you lands drops it.
      </p>
      <button class="primary mg-primary-ink" type="button" data-testid="stack-begin" onclick={start}>Begin</button>
    </main>
  {:else if stack.phase === 'stake'}
    <main class="panel mg-panel" data-testid="stack-stake">
      <h2 data-testid="stack-stake-title">Act {stack.actIndex + 1} — pick a stake</h2>
      {#if veilLiftedFor !== veilKey}
        <p class="stake-turn" data-testid="stack-stake-turn">Pass to Player {pendingSeat === 'a' ? 'A' : 'B'} — the other player looks away</p>
        <div class="taps">
          <button class="tap-btn" type="button" data-testid="stack-stake-veil" onclick={() => (veilLiftedFor = veilKey)}>I'm Player {pendingSeat === 'a' ? 'A' : 'B'} — show my pick</button>
        </div>
      {:else}
        <p class="stake-turn" data-testid="stack-stake-turn">Player {pendingSeat === 'a' ? 'A' : 'B'} picks — steady or bold? No peeking.</p>
        <div class="taps">
          <button class="tap-btn" type="button" data-testid="stack-stake-steady" aria-label="Pick steady for this act" onclick={() => pickStake('steady')}>Steady</button>
          <button class="tap-btn" type="button" data-testid="stack-stake-bold" aria-label="Pick bold for this act" onclick={() => pickStake('bold')}>Bold</button>
        </div>
      {/if}
      <p class="goal">Both steady = ×1 · both bold = ×2 and the tower can bank to 18 · a mismatch costs the tower 1</p>
    </main>
  {:else if stack.phase === 'run'}
    <main class="panel mg-panel" data-testid="stack-run">
      <h2 data-testid="stack-act">Act {stack.actIndex + 1} of 3{#if stack.multiplier > 1}<span class="mult-badge" data-testid="stack-mult">×{stack.multiplier}</span>{/if}</h2>

      {#if revealLine}
        <p class="stake-result" data-testid="stack-stake-result">{revealLine}</p>
      {/if}

      <div class="tower-wrap">
        <div
          class="tower"
          data-testid="stack-tower"
          role="progressbar"
          aria-label="Tower level"
          aria-valuemin="0"
          aria-valuemax={stack.multiplier > 1 ? STACK_BOLD_MAX_TOWER : STACK_MAX_TOWER}
          aria-valuenow={stack.tower}
        >
          <div class="tower-fill" style="transform: scaleX({stack.tower / (stack.multiplier > 1 ? STACK_BOLD_MAX_TOWER : STACK_MAX_TOWER)})"></div>
        </div>
        <span class="tower-text" data-testid="stack-tower-level">{stack.tower} / {stack.multiplier > 1 ? STACK_BOLD_MAX_TOWER : STACK_MAX_TOWER}</span>
      </div>

      <p class="beat" data-testid="stack-beat">Beat {shownBeat} of {beatsInAct}</p>
      <div class="beat-cue" data-testid="stack-beat-cue" data-beat-p={beatCue.toFixed(2)} style={`--beat-p: ${beatCue.toFixed(3)}`} aria-hidden="true"></div>

      <div class="taps">
        <button class="tap-btn" type="button" data-testid="stack-tap-a" onclick={() => { stack = tap(stack, 'a', stack.t); haptics.tap(); }}>
          Tap A
        </button>
        <button class="tap-btn" type="button" data-testid="stack-tap-b" onclick={() => { stack = tap(stack, 'b', stack.t); haptics.tap(); }}>
          Tap B
        </button>
      </div>

      <p class={`feedback ${feedbackTier}`} role="status" aria-live="polite" data-testid="stack-feedback">{feedbackText}</p>
    </main>
  {:else}
    <main class="panel mg-panel" data-testid="stack-end">
      <h2 class="mg-headline" data-testid="stack-outcome">
        {stack.outcome === 'won' ? 'You kept it standing' : 'The tower fell'}
      </h2>
      <p class="goal" data-testid="stack-goal-line">{closingLine(stack)}</p>
      <p class="best" data-testid="stack-best">Best together streak: {stack.bestTogether}</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary-ink" type="button" data-testid="stack-back-night" onclick={onclose}>Back to the night</button>
        <button class="mg-ghost" type="button" data-testid="stack-again" onclick={start}>Again</button>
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
  h2 { margin: 0; font-size: clamp(20px, 5vmin, 28px); }
  .goal { margin: 0; text-align: center; font-size: 12.5px; letter-spacing: 0.06em; color: var(--ink-dim); max-width: 34ch; }
  .best { margin: 0; font-size: 13px; color: var(--ink-dim); }
  .tower-wrap { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; }
  .tower { width: min(100%, 320px); height: 22px; border-radius: 999px; border: 1px solid var(--edge-strong); background: var(--glass); overflow: hidden; }
  .tower-fill { height: 100%; width: 100%; background: linear-gradient(90deg, var(--ember), var(--ember-soft)); transform-origin: left; transition: transform var(--motion-med) var(--spring); }
  .tower-text { font-size: 12px; color: var(--ink-dim); font-variant-numeric: tabular-nums; }
  .beat { margin: 0; font-size: 13px; color: var(--ember-soft); }
  .taps { display: flex; gap: 12px; margin: 6px 0; width: 100%; justify-content: center; }
  .tap-btn { min-height: 52px; min-width: 120px; padding: 0 20px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; touch-action: manipulation; transition: background var(--motion-fast) ease; }
  .tap-btn:hover { background: var(--glass); }
  .feedback { margin: 0; min-height: 18px; font-size: 13px; color: var(--ink-dim); }
.stake-turn, .stake-result { margin: 0; font-size: 13px; color: var(--ember-soft); }
.mult-badge { display: inline-block; margin-left: 8px; padding: 2px 8px; border-radius: var(--r-pill); border: 1px solid var(--ember); background: var(--glass); font-size: 12px; font-weight: 700; }
.beat-cue {
  position: absolute;
  top: -7px;
  left: 50%;
  width: 30px;
  height: 30px;
  margin-left: -15px;
  border-radius: var(--r-pill);
  border: 2px solid var(--ember);
  background: transparent;
  pointer-events: none;
  opacity: calc(0.25 + 0.75 * var(--beat-p));
  transform: scale(calc(0.8 + 0.55 * var(--beat-p)));
}
  @media (prefers-reduced-motion: reduce) {
    .tower-fill, .tap-btn { transition: none; }
    .beat-cue { transform: none; opacity: 0.5; }
  }
</style>