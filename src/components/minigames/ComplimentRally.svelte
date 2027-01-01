<script lang="ts">
  // Compliment Rally — partner-rated praise under a 90-second clock.
  // The writer adds a line (3+ words) and calls the rating; the phone passes behind a veil;
  // the partner rates warm/hot/scorching (one scorching token each). Call matched = +1 bonus.
  import CoachLine from './CoachLine.svelte';
  import EmberThread from '../EmberThread.svelte';
  import {
    initRally,
    beginRally,
    addCompliment,
    complimentRefusal,
    complimentWords,
    confirmPass,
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
  let refusal = $state('');
  let call = $state<Heat>(2);
  let lastSubmittedAt = $state(0);

  const start = () => {
    awardedRun = -1;
    seed = Math.floor(Math.random() * 1e6);
    g = beginRally(initRally(seed));
    draft = '';
    refusal = '';
    call = 2;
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
    const next = addCompliment(g, draft, call);
    if (next === g) {
      // Refused lines used to vanish silently with the clock running. Keep
      // the draft and say why, so the writer can fix the line they wrote.
      refusal = complimentRefusal(draft) ?? 'That line cannot be sent yet.';
      return;
    }
    refusal = '';
    g = next;
    draft = '';
    // The call is hidden information: leaving the writer's preset selected
    // handed it to the next writer (and anchored their call). Reset it.
    call = 2;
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
    <span class="meta mg-meta" data-testid="cr-meta">
      {g.phase === 'intro' ? 'before you start' : g.phase === 'end' ? 'the best line' : `${act.label} · ${secondsLeft}s`}
    </span>
  </header>

  <EmberThread id="compliment-rally" energy={g.phase === 'intro' || g.phase === 'end' ? 0.32 : 0.78} />

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1 class="mg-title">Compliment Rally</h1>
      <CoachLine gameId="compliment-rally" />
      <p class="rule mg-rule-wide">Write a compliment with a real detail, call how they'll rate it — then pass the phone and let them rate it. Read them right for a bonus point.</p>
      <p class="mg-hint">You both want {RALLY_GOAL} points in 90 seconds. Each of you holds one scorching to spend — or save.</p>
      <button class="primary mg-primary" type="button" data-testid="cr-begin" onclick={start}>Begin</button>
    </div>

  {:else if g.phase === 'run'}
    <div class="cr-run">
      <div class="cr-scorebar">
        <span class="meta mg-meta" data-testid="cr-act">{act.label}</span>
        <span data-testid="cr-goal">
          <span class="cr-score" data-testid="cr-score">{g.score}</span> / {RALLY_GOAL}
        </span>
      </div>

      {#if g.mode === 'pass' && g.pending}
        <div class="cr-veil" data-testid="cr-pass">
          <p class="mg-who" data-testid="cr-who">Pass to {nameOf(rater)}</p>
          <p>{nameOf(g.pending.by)} wrote you a line. No peeking at their call.</p>
          <button class="primary mg-primary" type="button" data-testid="cr-pass-confirm" onclick={() => { g = confirmPass(g); }}>
            I'm {nameOf(rater)} — show me
          </button>
        </div>
      {:else if g.mode === 'rate' && g.pending}
        <div class="cr-veil" data-testid="cr-veil">
          <p class="mg-who" data-testid="cr-who">{nameOf(rater)} rates it</p>
          <p>{nameOf(g.pending.by)} wrote:</p>
          <p class="cr-pending-line" data-testid="cr-pending-line">“{g.pending.text}”</p>
          <p>How good was it? ({nameOf(rater)} rates it)</p>
          <div class="heat-picker" data-testid="cr-heat" role="group" aria-label="Rate the compliment">
            {#each [1, 2, 3] as h (h)}
              <button
                class="heat-btn"
                type="button"
                data-testid={`cr-rate-${h}`}
                aria-label={`${HEAT_LABELS[h as Heat]} (+${h})`}
                disabled={h === 3 && g.scorchingLeft[rater] <= 0}
                onclick={() => rate(h as Heat)}
              >
                <span>{h} · {HEAT_LABELS[h as Heat]}{#if h === 3} · {g.scorchingLeft[rater]} left{/if}</span>
              </button>
            {/each}
          </div>
        </div>
      {:else}
        <p class="mg-who" data-testid="cr-who">{currentPlayer}'s turn to write</p>

        {#if g.lastRating}
          <p class="cr-last" data-testid="cr-last-rating">
            {nameOf(g.lastRating.ratedBy)} rated it: <strong>{HEAT_LABELS[g.lastRating.heat]}</strong> (+{g.lastRating.points}){#if g.lastRating.bonus} — you called it{/if}
          </p>
        {/if}

        <div class="cr-input" data-testid="cr-input">
          <textarea
            bind:value={draft}
            oninput={() => (refusal = '')}
            placeholder="Add a specific detail — three words or more…"
            onkeydown={handleKeydown}
            aria-label="Your compliment"
            rows={2}
            maxlength={280}
          ></textarea>
          <div class="heat-picker" data-testid="cr-call" role="group" aria-label="Call the rating you expect">
            <span class="meta mg-meta">They'll say:</span>
            {#each [1, 2, 3] as h (h)}
              <button
                class="heat-btn"
                style={call === h ? 'border-color:var(--ember-soft);background:var(--panel-tint)' : ''}
                type="button"
                data-testid={`cr-call-${h}`}
                aria-pressed={call === h}
                onclick={() => { call = h as Heat; }}
              >
                <span>{HEAT_LABELS[h as Heat]}</span>
              </button>
            {/each}
          </div>
          {#if refusal}
            <p class="cr-refusal" role="alert" data-testid="cr-refusal">{refusal}</p>
          {/if}
          <button class="primary mg-primary" type="button" data-testid="cr-submit" onclick={submit} disabled={new Set(complimentWords(draft)).size < 3}>
            Pass it over to rate
          </button>
        </div>
      {/if}

      {#if g.compliments.length > 0}
        <div class="cr-log" data-testid="cr-log">
          <p data-testid="cr-tally">Rally · {totalRally(g)} rated</p>
          {#each g.compliments.slice().reverse() as c (c.atMs + '-' + c.by)}
            <div class="cr-entry" data-testid="cr-entry-{c.atMs}-{c.by}">
              <span class="cr-by">{nameOf(c.by)} · rated by {nameOf(c.ratedBy)}</span>
              <span class="cr-heat" style="--heat-level: {c.heat}">{HEAT_LABELS[c.heat]} (+{c.points}){#if c.bonus} · called it{/if}</span>
              <span class="cr-text">"{c.text}"</span>
            </div>
          {/each}
        </div>
      {/if}

      <div class="cr-timer" data-testid="cr-timer" style="--progress: {progress * 100}%">
        <span>{secondsLeft}s</span>
      </div>
    </div>

  {:else if g.phase === 'end'}
    <div class="panel mg-panel">
      <p class="outcome mg-outcome" data-testid="cr-outcome">{g.outcome === 'won' ? 'You got there' : 'Time.'}</p>
      <p data-testid="cr-goal">
        <span class="cr-score" data-testid="cr-score">{g.score}</span> / {RALLY_GOAL}
      </p>
      {#if bestLine(g)}
        <p class="big" data-testid="cr-best-line">"{bestLine(g)}"</p>
        <p class="of" data-testid="cr-best-heat">{HEAT_LABELS[bestHeat(g) as Heat]} · rated by your partner</p>
      {/if}
      <p class="line" data-testid="cr-closing">{closingLine(g)}</p>
      <p data-testid="cr-tally">Rally · {totalRally(g)} rated</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary" type="button" data-testid="cr-again" onclick={start}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>

  .cr-scorebar {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 14px;
  }
  .cr-score {
    font-size: 28px;
    font-weight: 700;
    color: var(--ember-soft);
  }

  .cr-veil {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    max-width: 480px;
    margin: 6px auto 0;
  }

  .heat-picker {
    display: flex;
    gap: 8px;
    justify-content: center;
  }
  .heat-btn {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 8px 14px;
    border-radius: 999px;
    border: 1px solid var(--edge);
    background: var(--glass);
    color: var(--ink);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .heat-btn:hover, .heat-btn:focus-visible { border-color: var(--ember-soft); }
  .heat-btn[disabled]{opacity:.4}
  .heat-btn:focus-visible { outline: 2px solid var(--ember-soft); outline-offset: 2px; }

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
    box-sizing: border-box;
  }
  .cr-refusal { margin: 0; font-size: 13px; color: var(--p2, #ff3d6e); }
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
    width: 100%;
    background: var(--ember-soft);
    transform: scaleX(var(--progress, 0));
    transform-origin: left;
    transition: transform 0.25s linear;
  }
  .cr-timer span{position:absolute;right:16px;top:-28px;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;color:var(--ember-soft)}

  .big { margin: 8px 0 0; font-size: clamp(20px, 4vmin, 28px); line-height: 1.3; font-style: italic; }
  .of { margin: 4px 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .line { margin: 8px 0 0; font-size: 16px; max-width: 34ch; color: var(--ember-soft); }

  @media (max-height: 480px) and (min-width: 640px) {
    .cr { gap: 6px; padding: 8px 14px; }
    .cr-input { gap: 6px; }
    .cr-input textarea { min-height: 56px; }
  }
</style>
