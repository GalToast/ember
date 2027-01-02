<script lang="ts">
  // A Life — one shared life, decided twice per chapter.
  import CoachLine from './CoachLine.svelte';
  //
  // The screen order IS the mechanic: each partner reads their own secret objective behind a veil, then
  // each chapter is two PRIVATE choices — one hand on screen at a time, a pass veil between them, who
  // goes first alternating by chapter — revealed together only once both are locked in. A pick the
  // second chooser can see is a pick they can copy or oppose, and the aligned/split record would lie.
  import {
    beginLife,
    initLife,
    tapLife,
    chooserFor,
    firstChooser,
    resolveChapter,
    nextChapter,
    profileOf,
    carryFrom,
    mergeCarry,
    carryLine,
    sanitizeCarry,
    type LifePlayer,
    type LifeState,
  } from '../../lib/minigames/life';
  import EmberThread from '../EmberThread.svelte';
  import { noteStorageWrite } from '../../lib/game.svelte';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } } = $props();

  // BETWEEN LIVES (D1): a COUNTS table in localStorage — never which way either of you went. The intro shows
  // what carries over and offers to wipe it; the record says when it was used.
  const CARRY_KEY = 'ember:life:carry';
  const loadCarry = () => {
    try {
      const raw = localStorage.getItem(CARRY_KEY);
      // Imported/hand-edited tables are untrusted: sanitizeCarry drops
      // bogus categories and non-numeric counts (string concat / "split
      // on undefined") instead of trusting the parse.
      return raw ? sanitizeCarry(JSON.parse(raw)) : {};
    } catch {
      // benign read: private mode/corrupt — fresh carry, no state change
      return {};
    }
  };
  let carry = $state<Record<string, number>>(loadCarry());
  const clearCarry = () => {
    carry = {};
    try {
      localStorage.removeItem(CARRY_KEY);
      noteStorageWrite(true, CARRY_KEY);
    } catch {
      /* a failed removal resurrects cleared carry next session — storage health */
      noteStorageWrite(false, CARRY_KEY);
    }
    // Clearing must change THIS life, not just the next reload (overflow):
    // the life on screen was already dealt against the carry — carried
    // categories weighted in, objectives dealt against that deck. Re-deal
    // the same seed with no carry and restart the objective veils, since
    // the objectives themselves may change.
    life = beginLife(seed, {});
    veil = 'a';
    choiceVeil = false;
  };

  type Veil = 'a' | 'b' | 'open';
  let veil = $state<Veil>('a');
  let seed = $state(Math.floor(Math.random() * 1e6));
  let life: LifeState = $state(beginLife(seed, loadCarry()));
  //
  // The guard is a PLAIN variable, not $state: an effect that reads `carry` and writes `carry` re-triggers
  // itself, and Svelte reports effect_update_depth_exceeded. Caught by the journey's pageerror listener, not by
  // a type check — the second life still worked, which is exactly how this kind of bug hides.
  let endedSeed = -1;
  $effect(() => {
    if (life.phase !== 'end' || endedSeed === seed) return;
    endedSeed = seed;
    const splitCounts = carryFrom(life.decisions);
    const next = mergeCarry(loadCarry(), splitCounts);
    carry = next;
    try {
      localStorage.setItem(CARRY_KEY, JSON.stringify(next));
      noteStorageWrite(true, CARRY_KEY);
    } catch {
      noteStorageWrite(false, CARRY_KEY);
    }
    oncomplete?.();
    onrecord?.({ chapters: profileOf(life).chapters, ...splitCounts });
  });

  // NOTE 2026-12-22: this used to be three effects - two extra ones re-fired oncomplete/onrecord
  // on the same `end` transition, double-counting every finished life. One effect owns the award.

  const newLife = () => {
    seed = Math.floor(Math.random() * 1e6);
    veil = 'a';
    choiceVeil = false;
    endedSeed = -1;
    // The carry saved at the end of the last life must apply HERE too - beginLife(seed) alone
    // ignored it until a reload, which silently disabled the between-lives feature (2026-12-22).
    life = beginLife(seed, loadCarry());
  };

  const bothIn = $derived(life.taps.a !== null && life.taps.b !== null);
  const profile = $derived(life.phase === 'end' ? profileOf(life) : null);
  // Between the two private picks the chapter itself leaves the DOM — event, options,
  // and the locked-in pick — until the second chooser confirms they hold the phone.
  let choiceVeil = $state(false);
  const chooser = $derived(chooserFor(life));
  const first = $derived(firstChooser(life.chapter));
  const nameOf = (who: LifePlayer) => (who === 'a' ? names.a || 'Player one' : names.b || 'Player two');

  const tap = (who: LifePlayer, opt: 0 | 1) => {
    const wasFirst = who === first && life.taps[who] === null;
    life = tapLife(life, who, opt);
    if (wasFirst && life.taps[who] !== null) choiceVeil = true;
  };
  const closeChapter = () => {
    life = resolveChapter(life, seed);
  };
  const advance = () => {
    choiceVeil = false;
    life = nextChapter(life, seed);
  };

  // Focus follows the handover, so the next chooser never hunts (or tabs back into
  // a control that would show them the first pick).
  let root: HTMLElement | undefined;
  let lastStage = '';
  $effect(() => {
    const stage = `${life.phase}:${life.chapter}:${choiceVeil ? 'veil' : bothIn ? 'both' : (chooser ?? '')}`;
    if (stage === lastStage) return;
    const firstRender = lastStage === '';
    lastStage = stage;
    if (firstRender || life.phase !== 'decide') return;
    const sel = choiceVeil ? '[data-testid="life-pass-choice"]' : bothIn ? '[data-testid="life-close-chapter"]' : '.opt';
    root?.querySelector<HTMLElement>(sel)?.focus();
  });
</script>

<div class="life" data-testid="life" data-phase={life.phase} data-veil={veil} bind:this={root}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="life-exit" onclick={onclose}>Back</button>
    <div class="age" data-testid="life-age">
      <!-- The age belongs to a life that has STARTED. On the veils it read "24 YEARS" before the first
           chapter, which the device capture caught: a game about a shared life should not begin by showing
           an age nobody has reached yet. -->
      {#if life.phase === 'end'}
        the record
      {:else if life.phase === 'intro' || veil !== 'open'}
        the deal
      {:else}
        {life.age} years
      {/if}
    </div>
  </header>

  <EmberThread id="life" energy={life.phase === 'intro' ? 0.32 : life.phase === 'end' ? 0.32 : 0.5} />

  {#if life.phase === 'intro' || veil !== 'open'}
    <div class="veil" data-testid="life-veil-{veil}">
      <CoachLine gameId="life" />
      <p class="who">{veil === 'a' ? (names.a || 'Player one') : veil === 'b' ? (names.b || 'Player two') : ''}</p>
      <p class="label">your objective for this life — read it, then hide it</p>
      <p class="obj" data-testid="life-obj-{veil}">{veil === 'b' ? life.objectives.b.text : life.objectives.a.text}</p>
      <p class="mg-hint">Your partner never sees this. Neither of you is told the other's.</p>
      {#if carryLine(carry)}
        <p class="carry" data-testid="life-carry">{carryLine(carry)}</p>
        <button class="ghost small" type="button" data-testid="life-carry-clear" onclick={clearCarry}>Forget what you carried</button>
      {/if}
      <button
        class="mg-primary"
        type="button"
        data-testid={veil === 'a' ? 'life-pass-to-b' : 'life-begin'}
        onclick={() => {
          if (veil === 'a') veil = 'b';
          else {
            veil = 'open';
            life = { ...life, phase: 'decide' };
          }
        }}
      >{veil === 'a' ? `Hide it, pass to ${names.b || 'player two'}` : 'Begin the life'}</button>
    </div>
  {:else if life.phase === 'decide' && life.current && choiceVeil && chooser}
    <div class="veil" data-testid="life-choice-veil">
      <p class="who">{nameOf(first)} has chosen</p>
      <p class="obj">Locked in, and hidden.</p>
      <p class="mg-hint">Pass the phone to {nameOf(chooser)}. Neither choice is shown until both are in.</p>
      <button class="mg-primary" type="button" data-testid="life-pass-choice" onclick={() => (choiceVeil = false)}>
        I am {nameOf(chooser)} — show the chapter
      </button>
    </div>
  {:else if life.phase === 'decide' && life.current}
    <div class="decide">
    <p class="chapter-eye">{life.chapter + 1} of 14</p>
    <p class="event" data-testid="life-event">{life.current.text}</p>
    {#if life.forcedCurrent}
      <p class="forced" data-testid="life-forced">This chapter was not a choice — you ran out.</p>
    {/if}

    {#if bothIn}
      <p class="mg-hint" data-testid="life-both-in">Both choices are in — here they are, together.</p>
      <div class="hands">
        {#each ['a', 'b'] as const as who}
          <section class="hand" data-testid="life-hand-{who}" aria-label={nameOf(who)}>
            <span class="who">{nameOf(who)}</span>
            {#each [0, 1] as opt}
              <button
                class="opt"
                class:picked={life.taps[who] === opt}
                aria-pressed={life.taps[who] === opt}
                type="button"
                disabled
                data-testid="life-{who}-{opt}"
              >{life.current?.options[opt].label}</button>
            {/each}
          </section>
        {/each}
      </div>
      <button class="mg-primary wide" type="button" data-testid="life-close-chapter" onclick={closeChapter}>
        Close the chapter
      </button>
    {:else if chooser}
      <section class="hand" data-testid="life-hand-{chooser}" aria-label={nameOf(chooser)}>
        <span class="who" data-testid="life-chooser">{nameOf(chooser)} — choose privately</span>
        {#each [0, 1] as opt}
          <button
            class="opt"
            type="button"
            data-testid="life-{chooser}-{opt}"
            onclick={() => tap(chooser, opt as 0 | 1)}
          >{life.current?.options[opt].label}</button>
        {/each}
      </section>
      <p class="mg-hint">Your partner does not see this until both choices are in.</p>
    {/if}
    </div>
  {:else if life.phase === 'chapter'}
    <div class="outcome" data-testid="life-outcome">
      <p class="line">{life.lastOutcome}</p>
      {#if life.forcedNext === 'burnout'}<p class="forced">You have nothing left. Next chapter is not yours to choose.</p>{/if}
      {#if life.forcedNext === 'broke'}<p class="forced">The money is gone. Next chapter is not yours to choose.</p>{/if}
      <button class="mg-primary" type="button" data-testid="life-next" onclick={advance}>Next chapter</button>
    </div>
  {:else if life.phase === 'end' && profile}
    <div class="record" data-testid="life-record">
      <p class="years" data-testid="life-years">{profile.years}</p>
      <p class="epilogue" data-testid="life-epilogue">{life.epilogue}</p>
      <h2>What this life says</h2>
      {#each profile.exposures as e}
        <p class="exposure" data-testid="life-exposure">{e}</p>
      {/each}
      <h2>What you each wanted</h2>
      {#each profile.objectives as o}
        <p class="objective" class:met={o.met} data-testid="life-objective">
          <b>{o.met ? 'met' : 'missed'}</b> — {o.text}
        </p>
      {/each}
      <p class="question" data-testid="life-question">{profile.question}</p>
      <div class="mg-actions">
        <button class="mg-primary" type="button" data-testid="life-back-night" onclick={onclose}>Back to the night</button>
        <button class="ghost mg-ghost" type="button" data-testid="life-again" onclick={newLife}>Another life</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .life { display: flex; flex-direction: column; gap: 12px; width: min(100%, 640px); margin: 0 auto; padding: clamp(12px, 3vmin, 26px); min-height: 100%; box-sizing: border-box; }
  .age { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }

  .veil { display: flex; flex-direction: column; gap: 10px; align-items: center; text-align: center; justify-content: center; flex: 1; }
  .decide { display: flex; flex-direction: column; gap: 12px; flex: 1; justify-content: center; width: 100%; }
  .outcome { display: flex; flex-direction: column; gap: 12px; flex: 1; justify-content: center; }
  .veil .who { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .label { margin: 0; font-size: 13px; color: var(--ink-dim); }
  .obj { margin: 4px 0; font-size: clamp(20px, 4.6vmin, 28px); line-height: 1.3; max-width: 24ch; }
  .carry { margin: 4px 0 0; max-width: 36ch; font-size: 12.5px; color: var(--gold); }
  .ghost.small { min-height: 44px; padding: 0 14px; font-size: 12.5px; }

  .chapter-eye { margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
  .event { margin: 2px 0 0; text-align: center; font-size: clamp(17px, 3.6vmin, 22px); line-height: 1.3; }
  .forced { margin: 0; text-align: center; font-size: 12px; color: var(--gold); }

  .hands { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .hand { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); }
  .hand .who { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); text-align: center; }
  .opt { min-height: 64px; border-radius: 12px; border: 1px solid var(--edge-strong); background: rgba(255,255,255,0.04); color: var(--ink); font: inherit; font-size: 14px; line-height: 1.25; padding: 10px; cursor: pointer; }
  .opt.picked { border-color: var(--ember); background: rgba(255,107,53,0.16); }
  .wide { width: 100%; }

  .record { display: flex; flex-direction: column; gap: 8px; }
  .years { margin: 0; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
  .epilogue { margin: 0 0 4px; font-size: clamp(17px, 3.4vmin, 21px); line-height: 1.35; }
  h2 { margin: 10px 0 2px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .exposure, .objective { margin: 0; font-size: 14px; line-height: 1.4; }
  .objective b { color: var(--ink-dim); text-transform: uppercase; font-size: 11px; letter-spacing: 0.08em; }
  .objective:not(.met) b { color: var(--p2, #c25a72); }
  .question { margin: 12px 0 4px; font-size: 16px; font-style: italic; }

  @media (max-height: 480px) and (min-width: 640px) {
    .life { gap: 8px; padding: 10px 16px; }
    .event { font-size: 16px; }
    .opt { min-height: 48px; font-size: 13px; }
    .veil { margin-top: 2vh; }
  }
</style>
