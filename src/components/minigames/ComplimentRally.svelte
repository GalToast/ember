<script lang="ts">
  // Compliment Rally — partner-rated praise under a 60-second clock.
  // The writer adds one line; the phone passes to the partner, who rates it warm/hot/scorching.
  // The rater becomes the next writer. Reach 12 partner-given points before the clock runs out.
  import CoachLine from './CoachLine.svelte';
  import EmberThread from '../EmberThread.svelte';
  import {
    initRally,
    beginRally,
    addCompliment,
    rateCompliment,
    tick,
    closingLine,
    totalRally,
    bestLine,
    bestHeat,
    actFor,
    otherSeat,
    HEAT_LABELS,
    RALLY_GOAL,
    RALLY_DURATION_MS,
    type RallyState,
    type Heat,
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
  let lastSubmittedAt = $state(0);

  const start = () => {
    awardedRun = -1;
    seed = Math.floor(Math.random() * 1e6);
    g = beginRally(initRally(seed));
    draft = '';
    lastSubmittedAt = 0;
  };

  const nameOf = (who: 'a' | 'b') => (who === 'a' ? (names.a || 'Player one') : (names.b || 'Player two'));
  const currentPlayer = $derived(nameOf(g.turn));
  const rater = $derived(g.pending ? otherSeat(g.pending.by) : g.turn);
  const secondsLeft = $derived(Math.max(0, Math.ceil((RALLY_DURATION_MS - g.t) / 1000)));
  const progress = $derived(g.t / RALLY_DURATION_MS);
  const act = $derived(actFor(g.t));

  // Fire oncomplete once per natural completion
  $effect(() => {
    if (g.phase !== 'end' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });

  // Tick the clock (250 ms so the last second does not stretch)
  $effect(() => {
    if (g.phase !== 'run') return;
    const id = setInterval(() => {
      g = tick(g, 250);
    }, 250);
    return () => clearInterval(id);
  });

  const submit = () => {
    if (!draft.trim()) return;
    const now = Date.now();
    // Debounce: prevent accidental double-submit
    if (now - lastSubmittedAt < 300) return;
    lastSubmittedAt = now;
    g = addCompliment(g, draft);
    draft = '';
  };

  const rate = (heat: Heat) => {
    g = rateCompliment(g, heat);
  };

  const handleKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };
</script>

<div class="cr mg-shell" data-testid="compliment-rally" data-phase={g.phase} data-mode={g.mode}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="cr-exit" onclick={onclose}>Back</button>
    <span class="meta" data-testid="cr-meta">
      {g.phase === 'intro' ? 'before you start' : g.phase === 'end' ? 'the best line' : `${act.label} · ${secondsLeft}s`}
    </span>
  </header>

  <EmberThread id="compliment-rally" energy={g.phase === 'intro' || g.phase === 'end' ? 0.32 : 0.78} />

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1>Compliment Rally</h1>
      <CoachLine gameId="compliment-rally" />
      <p class="rule">Take turns. One of you writes a compliment with a new detail — then pass the phone and let them rate it.</p>
      <p class="hint">You both want {RALLY_GOAL} partner-given points in 60 seconds: Warm-up, Rally, Blitz.</p>
      <button class="primary mg-primary" type="button" data-testid="cr-begin" onclick={start}>Begin</button>
    </div>

  {:else if g.phase === 'run'}
    <div class="cr-run">
      <div class="cr-scorebar">
        <span class="cr-score-label" data-testid="cr-act">{act.label}</span>
        <span class="cr-goal" data-testid="cr-goal">
          <span class="cr-score" data-testid="cr-score">{g.score}</span> / {RALLY_GOAL}
        </span>
      </div>

      {#if g.mode === 'rate' && g.pending}
        <div class="cr-veil" data-testid="cr-veil">
          <p class="who" data-testid="cr-who">Pass to {nameOf(rater)}</p>
          <p class="cr-pending-label">{nameOf(g.pending.by)} wrote:</p>
          <p class="cr-pending-line" data-testid="cr-pending-line">“{g.pending.text}”</p>
          <p class="cr-rate-ask">How good was it? ({nameOf(rater)} rates it)</p>
          <div class="heat-picker" data-testid="cr-heat" role="group" aria-label="Rate the compliment">
            {#each [1, 2, 3] as h (h)}
              <button
                class="heat-btn"
                type="button"
                data-testid={`cr-rate-${h}`}
                aria-label={`${HEAT_LABELS[h as Heat]} (+${h})`}
                onclick={() => rate(h as Heat)}
              >
                <span class="heat-n">{h}</span>
                <span>{HEAT_LABELS[h as Heat]}</span>
              </button>
            {/each}
          </div>
        </div>
      {:else}
        <p class="who" data-testid="cr-who">{currentPlayer}'s turn to write</p>

        {#if g.lastRating}
          <p class="cr-last" data-testid="cr-last-rating">
            {nameOf(g.lastRating.ratedBy)} rated it: <strong>{HEAT_LABELS[g.lastRating.heat]}</strong> (+{g.lastRating.heat})
          </p>
        {/if}

        <div class="cr-input" data-testid="cr-input">
          <textarea
            bind:value={draft}
            placeholder="Add a specific detail…"
            onkeydown={handleKeydown}
            aria-label="Your compliment"
            rows={2}
            maxlength={280}
          ></textarea>
          <button class="primary mg-primary" type="button" data-testid="cr-submit" onclick={submit} disabled={!draft.trim()}>
            Pass it over to rate
          </button>
        </div>
      {/if}

      {#if g.compliments.length > 0}
        <div class="cr-log" data-testid="cr-log">
          <p class="cr-tally" data-testid="cr-tally">Rally · {totalRally(g)} rated</p>
          {#each g.compliments.slice().reverse() as c (c.atMs + '-' + c.by)}
            <div class="cr-entry" data-testid="cr-entry-{c.atMs}-{c.by}">
              <span class="cr-by">{nameOf(c.by)} · rated by {nameOf(c.ratedBy)}</span>
              <span class="cr-heat" style="--heat-level: {c.heat}">{HEAT_LABELS[c.heat]} (+{c.heat})</span>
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
      <p class="outcome" data-testid="cr-outcome">{g.outcome === 'won' ? 'You got there' : 'Time.'}</p>
      <p class="cr-final-score" data-testid="cr-goal">
        <span class="cr-score" data-testid="cr-score">{g.score}</span> / {RALLY_GOAL}
      </p>
      {#if bestLine(g)}
        <p class="big" data-testid="cr-best-line">"{bestLine(g)}"</p>
        <p class="of" data-testid="cr-best-heat">{HEAT_LABELS[bestHeat(g) as Heat]} · rated by your partner</p>
      {/if}
      <p class="line" data-testid="cr-closing">{closingLine(g)}</p>
      <p class="cr-tally" data-testid="cr-tally">Rally · {totalRally(g)} rated</p>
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

  .cr-scorebar {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 14px;
    margin: 2px 0 6px;
  }
  .cr-score-label {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .cr-goal {
    font-size: 14px;
    color: var(--ink-dim);
    font-variant-numeric: tabular-nums;
  }
  .cr-score {
    font-size: 28px;
    font-weight: 700;
    color: var(--ember-soft);
  }
  .cr-tally {
    margin: 0 0 6px;
    font-size: 11px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .cr-last {
    margin: 4px 0 0;
    text-align: center;
    font-size: 13px;
    color: var(--ink);
  }
  .cr-last strong { color: var(--ember-soft); text-transform: uppercase; letter-spacing: 0.08em; font-size: 11px; }

  .cr-veil {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 480px;
    margin: 6px auto 0;
    padding: 14px 14px 12px;
    border-radius: var(--r-md);
    border: 1px solid color-mix(in srgb, var(--ember) 40%, var(--edge));
    background: var(--glass);
  }
  .cr-pending-label { margin: 0; font-size: 12px; color: var(--ink-dim); }
  .cr-pending-line { margin: 0; font-size: clamp(17px, 3vmin, 22px); line-height: 1.35; text-align: center; font-style: italic; }
  .cr-rate-ask { margin: 2px 0 0; font-size: 13px; color: var(--ink-dim); }

  .heat-picker {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  .heat-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 44px;
    padding: 8px 14px;
    border-radius: 999px;
    border: 1px solid var(--edge);
    background: var(--glass);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
    transition: border-color 0.2s, background 0.2s;
  }
  .heat-btn:hover, .heat-btn:focus-visible {
    border-color: var(--ember-soft);
    background: color-mix(in srgb, var(--ember) 15%, transparent);
  }
  .heat-btn:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }
  .heat-n {
    display: inline-grid;
    place-items: center;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: color-mix(in srgb, var(--ember) 25%, transparent);
    font-size: 11px;
    font-weight: 700;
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
    transition: width 0.25s linear;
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
  .cr-final-score { margin: 6px 0 0; font-size: 16px; color: var(--ink-dim); }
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
