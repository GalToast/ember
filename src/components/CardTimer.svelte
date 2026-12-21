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
  let remaining = $state(initialRemaining ?? timebox ?? 0);
  let total = $state(timebox ?? 0);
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
      ? `background: linear-gradient(to right, currentColor ${(remaining / Math.max(total, 1)) * 100}%, rgba(255,255,255,0.07) ${(remaining / Math.max(total, 1)) * 100}%);`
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
      ? 'background: rgba(255,179,92,0.10); border: 1px solid rgba(255,179,92,0.28); padding: 5px 14px; width: auto; height: auto; aspect-ratio: auto; border-radius: 999px;'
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
  /* The timer RING is 112px of decoration. On a text-heavy card (sizeClass sm/xs) that is the
     single biggest non-essential consumer, and taking it back is what lets the prompt fit instead of
     being dimmed behind a fade. Compact form keeps the number - which is the actual information. */
  .card.texty :global(.band) {
    height: clamp(48px, 12%, 80px);
  }

  .card.texty .timer {
    width: auto;
    aspect-ratio: auto;
    height: auto;
    border-radius: var(--r-pill);
    padding: 5px 14px;
    background: rgba(255, 179, 92, 0.10);
    border: 1px solid rgba(255, 179, 92, 0.28);
  }

  .timer {
    /* UI-upgrade pass (from next-50 A12): the ring — even shrunk/desaturated — kept
       reading as a clock object competing with the prompt. It is now a slim full-width
       hairline progress bar: the fill drains left→right, the number sits at the right
       end. Height stays in the layout budget the old 112px ring blew (S23 defect 6).
       The texty pill form (.card.texty .timer) is unchanged. Measured by card-fit phase 2. */
    width: 100%;
    border-radius: 999px;
    display: flex; align-items: center; justify-content: flex-end;
    color: color-mix(in oklab, var(--ember-soft) 45%, var(--ink-dim));
    padding: 3px 12px;
    flex: 0 1 auto;
    min-height: 0;
  }
  .timer.done { color: var(--ink-dim); }
  .timer.urgent { animation: pulse 1s ease-in-out infinite; }
  @keyframes pulse { 50% { filter: brightness(1.5); } }
  .timer-inner {
    width: auto; height: auto; border-radius: 999px;
    background: transparent;
    display: flex; align-items: center;
    font-variant-numeric: tabular-nums; font-weight: 600;
    font-size: clamp(11px, 1.8vmin, 13px);
    padding: 0; text-align: right;
    color: var(--ink);
  }

  /* ---- deal-in stagger: badge leads, then meta → text → speak → timer ---- */
  @keyframes deal-reveal {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: none; }
  }
  .deal .meta,
  .deal .text,
  .deal .speak,
  .deal .timer,
  .deal .safeword {
    animation: deal-reveal 260ms var(--spring) both;
  }
  .deal .meta { animation-delay: 40ms; }
  .deal .text { animation-delay: 80ms; }
  .deal .speak { animation-delay: 120ms; }
  .deal .timer { animation-delay: 160ms; }
  .deal .safeword { animation-delay: 160ms; }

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
    box-shadow: inset 0 0 14px rgba(0, 0, 0, 0.35);
  }
</style>