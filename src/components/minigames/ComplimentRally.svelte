<script lang="ts">
  // Compliment Rally — build a rally of specific praise, reveal the best line.
  import CoachLine from './CoachLine.svelte';
  import EmberThread from '../EmberThread.svelte';
  import {
    initRally,
    beginRally,
    addCompliment,
    tick,
    closingLine,
    totalRally,
    bestLine,
    bestHeat,
    HEAT_LABELS,
    RALLY_DURATION_MS,
    type RallyState,
    type Compliment,
  } from '../../lib/minigames/compliment-rally';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: {
    onclose: () => void;
    oncomplete?: () => void;
    onrecord?: (counts: Record<string, number>) => void;
    names?: { a: string; b: string };
  } = $props();

  let seed = $state(4);
  let awardedRun = -1;
  let g: RallyState = $state(initRally(4));

  // Input state
  let draft = $state('');
  let heat = $state<1 | 2 | 3>(1);
  let lastSubmittedAt = $state(0);

  const start = () => {
    awardedRun = -1;
    seed = Math.floor(Math.random() * 1e6);
    g = beginRally(initRally(seed));
    draft = '';
    heat = 1;
    lastSubmittedAt = 0;
  };

  const nameOf = (who: 'a' | 'b') => (who === 'a' ? (names.a || 'Player one') : (names.b || 'Player two'));
  const currentPlayer = $derived(nameOf(g.turn));
  const secondsLeft = $derived(Math.max(0, Math.ceil((RALLY_DURATION_MS - g.t) / 1000)));
  const progress = $derived(g.t / RALLY_DURATION_MS);

  // Fire oncomplete once per natural completion
  $effect(() => {
    if (g.phase !== 'end' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });

  // Tick the clock
  $effect(() => {
    if (g.phase !== 'run') return;
    const id = setInterval(() => {
      g = tick(g, 1000);
    }, 1000);
    return () => clearInterval(id);
  });

  const submit = () => {
    if (!draft.trim()) return;
    const now = Date.now();
    // Debounce: prevent accidental double-submit
    if (now - lastSubmittedAt < 300) return;
    lastSubmittedAt = now;
    g = addCompliment(g, draft, heat);
    draft = '';
    heat = 1;
  };

  const handleKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };
</script>

<div class="cr mg-shell" data-testid="compliment-rally" data-phase={g.phase}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="cr-exit" onclick={onclose}>Back</button>
    <span class="meta" data-testid="cr-meta">
      {g.phase === 'intro' ? 'before you start' : g.phase === 'end' ? 'the best line' : `rally · {secondsLeft}s`}
    </span>
  </header>

  <EmberThread id="compliment-rally" energy={g.phase === 'intro' || g.phase === 'end' ? 0.32 : 0.78} />

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1>Compliment Rally</h1>
      <CoachLine gameId="compliment-rally" />
      <p class="rule">Take turns. Each compliment must add a new detail. Rate the heat: warm, hot, or scorching.</p>
      <p class="hint">60 seconds. The highest-heat line wins — ties go to the most recent.</p>
      <button class="primary mg-primary" type="button" data-testid="cr-begin" onclick={start}>Begin</button>
    </div>

  {:else if g.phase === 'run'}
    <div class="cr-run">
      <p class="who" data-testid="cr-who">{currentPlayer}'s turn</p>

      <div class="rally-tally" data-testid="cr-tally">
        <span class="tally-label">Rally</span>
        <span class="tally-count">{totalRally(g)}</span>
      </div>

      <div class="cr-input" data-testid="cr-input">
        <textarea
          bind:value={draft}
          placeholder="Add a specific detail…"
          onkeydown={handleKeydown}
          aria-label="Your compliment"
          rows={2}
          maxlength={280}
        ></textarea>
        <div class="heat-picker" data-testid="cr-heat">
          {#each [1, 2, 3] as h}
            <label class="heat-chip" class:active={heat === h}>
              <input type="radio" name="heat" value={h} bind:group={heat} />
              <span>{HEAT_LABELS[h as 1 | 2 | 3]}</span>
            </label>
          {/each}
        </div>
        <button class="primary mg-primary" type="button" data-testid="cr-submit" onclick={submit} disabled={!draft.trim()}>
          Add to rally
        </button>
      </div>

      {#if g.compliments.length > 0}
        <div class="cr-log" data-testid="cr-log">
          {#each g.compliments.slice().reverse() as c (c.atMs)}
            <div class="cr-entry" data-testid="cr-entry-{c.atMs}">
              <span class="cr-by">{nameOf(c.by)}</span>
              <span class="cr-heat" style="--heat-level: {c.heat}">{HEAT_LABELS[c.heat]}</span>
              <span class="cr-text">"{c.text}"</span>
            </div>
          {/each}
        </div>
      {/if}

      <div class="cr-timer" data-testid="cr-timer" style="--progress: {progress}">
        <span>{secondsLeft}s</span>
      </div>
    </div>

  {:else if g.phase === 'end'}
    <div class="panel mg-panel">
      <p class="outcome" data-testid="cr-outcome">Rally complete — {totalRally(g)} compliments</p>
      {#if bestLine(g)}
        <p class="big" data-testid="cr-best-line">"{bestLine(g)}"</p>
        <p class="of">{HEAT_LABELS[bestHeat(g) as 1 | 2 | 3]}</p>
      {/if}
      <p class="line" data-testid="cr-closing">{closingLine(g)}</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary" type="button" data-testid="cr-again" onclick={start}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .meta { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }

  h1 { margin: 0; font-size: clamp(24px, 5.6vmin, 34px); }
  .rule { margin: 0; max-width: 40ch; font-size: 15px; line-height: 1.45; }
  .hint { margin: 0; max-width: 38ch; font-size: 12.5px; color: var(--ink-dim); }
  .who { margin: 2px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }

  .rally-tally {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin: 4px 0 8px;
    font-size: 12px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .tally-count {
    font-size: 28px;
    font-weight: 700;
    color: var(--ember-soft);
    font-variant-numeric: tabular-nums;
  }

  .cr-input {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 480px;
    margin: 0 auto;
  }
  .cr-input textarea {
    width: 100%;
    min-height: 68px;
    padding: 12px 14px;
    border-radius: var(--r-md);
    border: 1px solid var(--edge);
    background: var(--glass);
    color: var(--ink);
    font-family: inherit;
    font-size: 16px;
    line-height: 1.4;
    resize: vertical;
    box-sizing: border-box;
  }
  .cr-input textarea:focus-visible {
    outline: 2px solid var(--ember-soft);
    outline-offset: 2px;
  }

  .heat-picker {
    display: flex;
    gap: 8px;
    justify-content: center;
  }
  .heat-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid var(--edge);
    background: var(--glass);
    cursor: pointer;
    font-size: 12px;
    color: var(--ink-dim);
    transition: border-color 0.2s, background 0.2s;
  }
  .heat-chip input { position: absolute; opacity: 0; pointer-events: none; }
  .heat-chip.active {
    border-color: var(--ember-soft);
    background: color-mix(in srgb, var(--ember) 15%, transparent);
    color: var(--ember-soft);
  }
  .heat-chip:has(input:focus-visible) {
    outline: 2px solid var(--ember-soft);
    outline-offset: 2px;
  }

  .cr-log {
    flex: 1;
    overflow-y: auto;
    margin: 8px 16px 0;
    padding: 8px;
    border-radius: var(--r-md);
    background: var(--panel-tint);
    border: 1px solid var(--edge);
  }
  .cr-entry {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 8px 10px;
    margin-bottom: 6px;
    border-radius: var(--r-sm);
    background: var(--glass);
    border-left: 3px solid var(--thread-mid-a);
  }
  .cr-by { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .cr-heat {
    font-size: 12px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .cr-heat::before {
    content: '';
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 6px;
    border-radius: 50%;
    background: var(--ember-soft);
    opacity: calc(var(--heat-level) / 3);
  }
  .cr-text { font-size: 14px; line-height: 1.4; color: var(--ink); }

  .cr-timer {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    height: 4px;
    background: var(--edge);
    z-index: 10;
  }
  .cr-timer::before {
    content: '';
    display: block;
    height: 100%;
    width: var(--progress);
    background: var(--ember-soft);
    transition: width 1s linear;
  }
  .cr-timer span {
    position: absolute;
    right: 16px;
    top: -28px;
    font-size: 14px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--ember-soft);
  }

  .outcome { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--gold); }
  .big { margin: 8px 0 0; font-size: clamp(20px, 4vmin, 28px); line-height: 1.3; font-style: italic; }
  .of { margin: 4px 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .line { margin: 8px 0 0; font-size: 16px; max-width: 34ch; color: var(--ember-soft); }

  @media (max-height: 480px) and (min-width: 640px) {
    .cr { gap: 6px; padding: 8px 14px; }
    .panel { margin-top: 0; }
    .cr-input { gap: 6px; }
    .cr-input textarea { min-height: 56px; }
  }
</style>