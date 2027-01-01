<script lang="ts">
  // Signal v3 — one of you MEANS something, the other reads it.
  import CoachLine from './CoachLine.svelte';
  //
  // The app is no longer the oracle (an outside critique's sharpest point: if the app holds the answer, the
  // pair are co-guessing a stranger). Each round one player sets the three dials to mean what they think the
  // prompt means; the phone changes hands; the other is told SOME of those dials and must infer the rest. Only
  // the dials they were not told are scored — copying a hint is not reading a person.
  import {
    initSignal,
    beginSignal,
    setDial,
    commitPsychic,
    passVeil,
    neutralReadings,
    commitGuess,
    nextRound,
    psychicFor,
    hintsForRound,
    hiddenForRound,
    currentPrompt,
    currentRound,
    actForRound,
    goalPoints,
    won,
    closingLine,
    gapLine,
    readLabel,
    DIAL_ORDER,
    DIALS,
    ROUNDS,
    GOAL,
    type Dial,
    type SignalState,
  } from '../../lib/minigames/signal';
  import EmberThread from '../EmberThread.svelte';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } } = $props();

  let seed = $state(4);
  let awardedRun = -1;
  // RESUME (a11y/robustness audit 2026-12-22): a refresh used to lose the whole run. The run is saved
  // while it is live and the key is REMOVED the moment it ends or restarts - nothing outlives the run.
  const RUN_KEY = 'ember:signal:run';
  const loadRun = (): { seed: number; g: SignalState } | null => {
    try {
      const raw = localStorage.getItem(RUN_KEY);
      if (!raw) return null;
      const v = JSON.parse(raw) as { seed?: number; g?: SignalState };
      if (typeof v?.seed !== 'number' || !v.g) return null;
      if (v.g.phase === 'end' || v.g.phase === 'intro') return null;
      // A resumed run re-enters behind the veil, never mid-secret: whoever reopens the
      // game may not be whoever set the dials. A guess in progress is discarded back to
      // the handover; an uncommitted meaning is wiped rather than shown to a new holder.
      const g = v.g.phase === 'guess'
        ? { ...v.g, phase: 'veil' as const, draft: neutralReadings() }
        : v.g.phase === 'psychic'
          ? { ...v.g, draft: neutralReadings() }
          : v.g;
      return { seed: v.seed, g };
    } catch {
      return null; // private mode / corrupt - fresh run, no state change
    }
  };
  const resumed = loadRun();
  let g: SignalState = $state(resumed?.g ?? initSignal(4));
  if (resumed) seed = resumed.seed;

  const start = () => {
    awardedRun = -1;
    seed = Math.floor(Math.random() * 1e6);
    g = beginSignal(initSignal(seed), seed);
  };

  const nameOf = (who: 'a' | 'b') => (who === 'a' ? (names.a || 'Player one') : (names.b || 'Player two'));
  const psychic = $derived(g.rounds[g.roundIndex]?.psychic ?? 'a');
  const guesser = $derived(psychic === 'a' ? 'b' : 'a');
  const hints = $derived(hintsForRound(g.roundIndex));
  const hidden = $derived(hiddenForRound(g.roundIndex));

  const set = (dial: Dial, value: number) => (g = setDial(g, dial, value));

  // Fire oncomplete once per natural completion (phase === 'end'), not on again/restart
  $effect(() => {
    if (g.phase !== 'end' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });

  // Persist the live run; clear it when nothing is worth resuming.
  $effect(() => {
    try {
      if (g.phase === 'end' || g.phase === 'intro') localStorage.removeItem(RUN_KEY);
      else localStorage.setItem(RUN_KEY, JSON.stringify({ seed, g }));
    } catch {
      /* storage health: the run still works unsaved */
    }
  });

  // Focus management across phases (a11y audit 2026-12-22): after a phase swap the focus
  // stayed on the button that caused it, so the next player had to hunt for the dials.
  // Move focus to the first actionable thing of the new phase; never on first render.
  let root: HTMLElement | undefined;
  let lastPhase: string | null = null;
  $effect(() => {
    const phase = g.phase;
    if (lastPhase === null) { lastPhase = phase; return; }
    if (lastPhase === phase) return;
    lastPhase = phase;
    const sel =
      phase === 'psychic' || phase === 'guess' ? 'input[type="range"]'
      : phase === 'veil' ? '[data-testid="signal-pass"]'
      : phase === 'reveal' ? '[data-testid="signal-next"]'
      : null;
    if (!sel) return;
    root?.querySelector<HTMLElement>(sel)?.focus();
  });
</script>

<div class="sig mg-shell" data-testid="signal" data-phase={g.phase} bind:this={root}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="signal-exit" onclick={onclose}>Back</button>
    <span class="meta mg-meta" data-testid="signal-meta">
      {g.phase === 'intro' ? 'before you start' : g.phase === 'end' ? 'the reading' : `${actForRound(g.roundIndex).label} · round ${Math.min(g.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}
    </span>
  </header>

  <EmberThread id="signal" energy={g.phase === 'intro' || g.phase === 'end' ? 0.32 : g.phase === 'reveal' ? 0.5 : 0.78} />

  <!-- Phase changes were silent to screen readers (audit 2026-12-22): the visual phase swap
       never reached assistive tech. One polite live region announces each step in words. -->
  <p class="sr-only" aria-live="polite" data-testid="signal-phase-announce">
    {g.phase === 'psychic' ? 'your turn: set the meaning with the dials' :
     g.phase === 'veil' ? 'hide it, then pass the phone' :
     g.phase === 'guess' ? 'their turn: read the hidden dials' :
     g.phase === 'reveal' ? 'their meaning is revealed' :
     g.phase === 'end' ? 'the reading is done' : ''}
  </p>

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1 class="mg-title">Signal</h1>
      <CoachLine gameId="signal" />
      <p class="rule mg-rule-wide">One prompt. One of you decides what it MEANS, and sets three dials. The other gets some of those dials and has to read the rest.</p>
      <p class="mg-hint">You take turns being the one who is read. Only the dials they were not shown are scored.</p>
      <button class="primary mg-primary" type="button" data-testid="signal-begin" onclick={start}>Begin</button>
    </div>
  {:else if g.phase === 'psychic'}
    <p class="who mg-who" data-testid="signal-who">{nameOf(psychic)} means</p>
    <p class="prompt mg-prompt" data-testid="signal-prompt">{currentPrompt(g)}</p>
    <p class="mg-hint">Set what this means to YOU. Only the shown dials are handed over — the rest stay hidden until the reveal.</p>
    <div class="dials">
      {#each DIAL_ORDER as dial}
        <label class="dial mg-card" data-testid="signal-dial-{dial}">
          <span class="row-top"><span class="name">{dial}</span><b class="val" data-testid="signal-value-{dial}">{g.draft[dial]}</b></span>
          <input type="range" min={DIALS[dial].min} max={DIALS[dial].max} step="1" value={g.draft[dial]}
            aria-label={`${dial}, ${DIALS[dial].low} to ${DIALS[dial].high}`}
            aria-valuetext={`${g.draft[dial]} of ${DIALS[dial].max}`}
            oninput={(e) => set(dial as Dial, Number((e.currentTarget as HTMLInputElement).value))} />
          <span class="ends"><em>{DIALS[dial].low}</em><em>{DIALS[dial].high}</em></span>
        </label>
      {/each}
    </div>
    <button class="primary mg-primary" type="button" data-testid="signal-commit-psychic" onclick={() => (g = commitPsychic(g))}>That is what it means</button>
  {:else if g.phase === 'veil'}
    <div class="panel mg-panel">
      <p class="who mg-who">Pass the phone</p>
      <p class="rule mg-rule-wide">{nameOf(guesser)} reads {nameOf(psychic)} now. Your dials are hidden.</p>
      <button class="primary mg-primary" type="button" data-testid="signal-pass" onclick={() => (g = passVeil(g))}>It is hidden, hand it over</button>
    </div>
  {:else if g.phase === 'guess'}
    <p class="who mg-who" data-testid="signal-who">{nameOf(guesser)} reads {nameOf(psychic)}</p>
    <p class="prompt mg-prompt" data-testid="signal-prompt">{currentPrompt(g)}</p>
    <p class="evidence" data-testid="signal-evidence">
      they showed you {hints.map((d) => `${d} ${currentRound(g).target?.[d]}`).join(' · ')}
      <span class="infer">read {hidden.join(' and ')}</span>
    </p>
    <div class="dials">
      {#each DIAL_ORDER as dial}
        {#if hints.includes(dial)}
          <div class="dial fixed mg-card" data-testid="signal-given-{dial}">
            <span class="row-top"><span class="name">{dial}</span><b class="val">{currentRound(g).target?.[dial]}</b></span>
            <span class="given">shown to you</span>
          </div>
        {:else}
          <label class="dial mg-card" data-testid="signal-dial-{dial}">
            <span class="row-top"><span class="name">{dial}</span><b class="val" data-testid="signal-value-{dial}">{g.draft[dial]}</b></span>
            <input type="range" min={DIALS[dial].min} max={DIALS[dial].max} step="1" value={g.draft[dial]}
              aria-label={`${dial}, ${DIALS[dial].low} to ${DIALS[dial].high}`}
              aria-valuetext={`${g.draft[dial]} of ${DIALS[dial].max}`}
              oninput={(e) => set(dial as Dial, Number((e.currentTarget as HTMLInputElement).value))} />
            <span class="ends"><em>{DIALS[dial].low}</em><em>{DIALS[dial].high}</em></span>
          </label>
        {/if}
      {/each}
    </div>
    <button class="primary mg-primary" type="button" data-testid="signal-commit-guess" onclick={() => (g = commitGuess(g))}>That is what I read</button>
  {:else if g.phase === 'reveal'}
    <p class="prompt small mg-prompt" data-testid="signal-reveal-prompt">{currentPrompt(g)}</p>
    <div class="reveal" data-testid="signal-reveal">
      <div class="row head" aria-hidden="true">
        <span class="rn"></span><span class="vals">meant · read</span><span class="pts">reading</span>
      </div>
      {#each DIAL_ORDER as dial}
        {@const scored = hidden.includes(dial)}
        <div class="row mg-card" class:free={!scored} data-testid="signal-score-{dial}">
          <span class="rn">{dial}</span>
          <span class="vals" data-testid="signal-pair-{dial}">{currentRound(g).target?.[dial]} · {currentRound(g).guess?.[dial]}</span>
          <span class="pts" class:exact={scored && currentRound(g).target?.[dial] === currentRound(g).guess?.[dial]}>{scored ? readLabel(currentRound(g).target?.[dial] ?? 0, currentRound(g).guess?.[dial] ?? 0) : 'shown'}</span>
        </div>
      {/each}
      {#if gapLine(g)}
        <p class="gap" data-testid="signal-gap">{gapLine(g)}</p>
      {/if}
    </div>
    <button class="primary mg-primary" type="button" data-testid="signal-next" onclick={() => (g = nextRound(g, seed))}>
      {g.roundIndex + 1 >= ROUNDS ? 'See the reading' : 'Next prompt'}
    </button>
  {:else if g.phase === 'end'}
    <div class="panel mg-panel">
      <p class="outcome mg-outcome" data-testid="signal-outcome">{won(g) ? 'You read each other' : 'Not enough landed'}</p>
      <p class="big" data-testid="signal-headline">{goalPoints(g)}</p>
      <p class="mg-of">of a goal of {GOAL}</p>
      <p class="line" data-testid="signal-closing">{closingLine(g)}</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary" type="button" data-testid="signal-again" onclick={start}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .prompt.small { font-size: 15px; color: var(--ink-dim); }
  .evidence { margin: 2px 0 0; text-align: center; font-size: 13px; color: var(--gold); }
  .evidence .infer { display: block; margin-top: 2px; font-size: 11.5px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-dim); }
  .dials { display: flex; flex-direction: column; gap: 10px; flex: 1; justify-content: center; }
  .dial { display: flex; flex-direction: column; gap: 2px; padding: 10px 16px 12px; box-shadow: var(--shadow-float), inset 1px 1px 0 color-mix(in srgb, var(--gold) 30%, transparent); }
  .dial.fixed { opacity: .72; box-shadow: none; }
  .row-top { display: flex; align-items: baseline; justify-content: space-between; }
  .name { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; color: var(--ink-dim); }
  .val { font-family: var(--font-display); font-size: 24px; line-height: 1; color: var(--ember-soft); }
  .dial input { -webkit-appearance: none; appearance: none; width: 100%; height: 44px; background: none; cursor: pointer; touch-action: pan-y; }
  .dial input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, var(--p1), var(--ember), var(--p2)); box-shadow: inset 0 1px 2px rgba(0,0,0,.6); }
  .dial input::-webkit-slider-thumb {
    -webkit-appearance: none; width: 28px; height: 28px; margin-top: -11px; border-radius: 50%;
    background: radial-gradient(circle at 35% 30%, var(--cta-border), var(--ember-soft) 55%, var(--ember));
    border: 1px solid var(--cta-border); box-shadow: 0 2px 8px rgba(0,0,0,.55), 0 0 14px -2px var(--glow-warm);
    transition: transform var(--motion-fast) var(--spring-pop);
  }
  .dial input:active::-webkit-slider-thumb { transform: scale(1.18); }
  .ends { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--ink-dim); }
  .given { min-height: 44px; display: flex; align-items: center; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-dim); }
  .reveal { display: flex; flex-direction: column; gap: 8px; flex: 1; justify-content: center; }
  .row { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: baseline; padding: 12px 14px; border-radius: 14px; }
  .row.free { opacity: .55; }
  .row.head { background: none; border: 0; box-shadow: none; padding: 0 14px; }
  .rn { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-dim); }
  .vals { font-family: var(--font-display); font-size: 19px; font-weight: 700; word-spacing: .28em; }
  .pts { font-size: 13px; color: var(--ink-dim); }
  .pts.exact { color: var(--good); font-weight: 700; }
  .row.head .vals, .row.head .pts { font-family: var(--font-ui); font-size: 12px; letter-spacing: .1em; text-transform: uppercase; font-weight: 400; }
  .gap { margin: 6px 0 0; font-family: var(--font-display); font-size: 16px; text-align: center; }
  .big {
    margin: 0; font-family: var(--font-display); font-size: clamp(56px, 15vmin, 92px);
    font-weight: 800; line-height: 1; color: transparent;
    background: linear-gradient(180deg, var(--cta-border), var(--ember-soft) 55%, var(--ember));
    -webkit-background-clip: text; background-clip: text;
  }
  .line { margin: 6px 0 0; font-family: var(--font-display); font-size: 17px; line-height: 1.4; max-width: 34ch; }
  @media (max-height: 480px) and (min-width: 640px) {
    .sig { gap: 6px; padding: 8px 14px; }
    .dials { gap: 6px; }
    .dial { padding: 6px 14px 8px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .dial input::-webkit-slider-thumb { transition: none; }
    .dial input:active::-webkit-slider-thumb { transform: none; }
  }
</style>
