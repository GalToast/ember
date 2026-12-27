<script lang="ts">
  import { chime, tick as tickSound } from '../lib/audio.svelte';

  interface Props {
    /** Time budget in seconds for the current card (0 = no timer). */
    timebox: number;
    /** Paused cards (e.g. on the landing card) show the ring but do not drain. */
    paused: boolean;
    /** Parent's own size/speak derivation; the ring is decoration on a crowded card. */
    texty: boolean;
    /** Optional override for the first render (parent already read it off `shown.timebox`). */
    initialRemaining?: number;
    /** App persists `night.timeRemaining` on every tick. */
    onRemaining?: (seconds: number) => void;
  }

  let { timebox, paused, texty, initialRemaining, onRemaining }: Props = $props();

  // Self-contained timer lifecycle. Parent keeps the decision (the callback); this
  // component owns the interval, the tick sound and the chime at 0.
  let remaining = $state(0);
  let total = $state(0);
  let running = $state(false);
  let interval: ReturnType<typeof setInterval> | undefined;
  let lastTick = $state(-1);
  let lastTimebox: number | undefined;

  $effect(() => {
    const nextTotal = timebox ?? 0;
    const isPaused = paused;
    if (lastTimebox === undefined) {
      lastTimebox = nextTotal;
      total = nextTotal;
      remaining = initialRemaining ?? nextTotal;
    } else if (nextTotal !== lastTimebox) {
      remaining = nextTotal;
      lastTick = -1;
      lastTimebox = nextTotal;
      total = nextTotal;
    }
    running = total > 0 && !isPaused;
    if (interval) clearInterval(interval);
    if (total > 0 && !isPaused) {
      interval = setInterval(() => {
        if (running && remaining > 0) {
          remaining -= 1;
          onRemaining?.(remaining);
        }
        if (remaining <= 10 && remaining > 0 && running && lastTick !== remaining) {
          lastTick = remaining;
          tickSound();
        }
        if (remaining === 0 && running) {
          running = false;
          chime();
        }
      }, 1000);
    }
    return () => { if (interval) clearInterval(interval); };
  });

  const ringStyle = $derived(
    total > 0
      ? `background: linear-gradient(to right, color-mix(in srgb, var(--ember-soft) 30%, var(--ink-dim)) ${(remaining / Math.max(total, 1)) * 100}%, var(--shell-stock) ${(remaining / Math.max(total, 1)) * 100}%);`
      : '',
  );
  /**
   * Text-heavy cards (sm/xs) get a compact timer. The ring is 112px of decoration on a 618px card;
   * taking it back is what lets a long prompt FIT instead of scrolling behind a dimming fade. The
   * number is the information, the ring is not - so an inline style is used here because ringStyle
   * above is inline and would otherwise win over a class.
   */
  const timerStyle = $derived(
    texty
      ? 'background: var(--shell-stock); border: 1px solid color-mix(in srgb, var(--gold) 28%, var(--edge)); border-bottom: 2px solid color-mix(in srgb, var(--ember-soft) 35%, transparent); padding: 5px 14px; width: auto; height: auto; aspect-ratio: auto; border-radius: 2px;'
      : ringStyle,
  );
</script>

{#if total > 0}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="timer"
    class:done={remaining === 0}
    class:urgent={remaining <= 10 && remaining > 0}
    style={timerStyle}
  >
    <div class="timer-inner">
      {#if remaining === 0}
        <span>take your time anyway</span>
      {:else}
        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
      {/if}
    </div>
  </div>
{/if}

<style>
  /* Slim full-width hairline progress bar: the fill drains left->right, the number sits at the
     right end. Height stays inside the layout budget the old 112px ring blew. The texty pill
     form is driven by the inline timerStyle (a class could not beat the inline ring style). */
  .timer {
    width: 100%;
    border-radius: 999px;
    display: flex; align-items: center; justify-content: flex-end;
    color: color-mix(in oklab, var(--ember-soft) 45%, var(--ink-dim));
    padding: 3px 12px;
    flex: 0 1 auto;
    min-height: 0;
  }
  .timer.done {
    color: var(--ink-dim);
    opacity: 0.9;
    animation: none;
    box-shadow: inset 0 0 14px color-mix(in srgb, var(--bg) 70%, transparent);
  }
  .timer.urgent {
    color: var(--ember-soft);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { filter: brightness(1); color: var(--ember-soft); }
    50% { filter: brightness(1.35); color: var(--p2); }
  }
  .timer-inner {
    width: auto; height: auto; border-radius: 999px;
    background: transparent;
    display: flex; align-items: center;
    font-variant-numeric: tabular-nums; font-weight: 600;
    font-size: clamp(11px, 1.8vmin, 13px);
    padding: 0; text-align: right;
    color: var(--ink);
  }
</style>