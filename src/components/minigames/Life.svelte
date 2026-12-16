<script lang="ts">
  // A Life — one shared life, decided twice per chapter.
  //
  // The screen order IS the mechanic: each partner reads their own secret objective behind a veil, then the
  // chapters alternate between a private choice and a public consequence. Nothing on this surface shows the
  // other player's objective until the very end, which is the point of the game.
  import {
    beginLife,
    initLife,
    tapLife,
    resolveChapter,
    nextChapter,
    profileOf,
    carryFrom,
    mergeCarry,
    carryLine,
    RESOURCES,
    type LifeState,
    type Resource,
  } from '../../lib/minigames/life';
  import EmberThread from '../EmberThread.svelte';
  import { noteStorageWrite } from '../../lib/game.svelte';

  let { onclose, names = { a: '', b: '' } }: { onclose: () => void; names?: { a: string; b: string } } = $props();

  // BETWEEN LIVES (D1): a COUNTS table in localStorage — never which way either of you went. The intro shows
  // what carries over and offers to wipe it; the record says when it was used.
  const CARRY_KEY = 'ember:life:carry';
  const loadCarry = () => {
    try {
      const raw = localStorage.getItem(CARRY_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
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
      noteStorageWrite(true);
    } catch {
      /* a failed removal resurrects cleared carry next session — storage health */
      noteStorageWrite(false);
    }
  };

  type Veil = 'a' | 'b' | 'open';
  let veil = $state<Veil>('a');
  let seed = $state(4);
  let life: LifeState = $state(beginLife(4, loadCarry()));

  // When a life ends, add its split counts to the table and deal the next life with it.
  //
  // The guard is a PLAIN variable, not $state: an effect that reads `carry` and writes `carry` re-triggers
  // itself, and Svelte reports effect_update_depth_exceeded. Caught by the journey's pageerror listener, not by
  // a type check — the second life still worked, which is exactly how this kind of bug hides.
  let persistedFor = -1;
  $effect(() => {
    if (life.phase !== 'end') return;
    if (persistedFor === life.decisions.length) return;
    persistedFor = life.decisions.length;
    const next = mergeCarry(loadCarry(), carryFrom(life.decisions));
    carry = next;
    try {
      localStorage.setItem(CARRY_KEY, JSON.stringify(next));
      noteStorageWrite(true);
    } catch {
      noteStorageWrite(false);
    }
  });

  const newLife = () => {
    seed = Math.floor(Math.random() * 1e6);
    veil = 'a';
    life = beginLife(seed);
  };

  const bothIn = $derived(life.taps.a !== null && life.taps.b !== null);
  const profile = $derived(life.phase === 'end' ? profileOf(life) : null);

  const resLabel: Record<Resource, string> = {
    closeness: 'closeness',
    friction: 'friction',
    energy: 'energy',
    money: 'money',
  };
  const resIcon: Record<Resource, string> = { closeness: '♥', friction: '⚡', energy: '◐', money: '◈' };
  const tone = (r: Resource, v: number) =>
    r === 'friction' ? (v >= 7 ? 'bad' : v <= 3 ? 'good' : 'mid') : v >= 7 ? 'good' : v <= 2 ? 'bad' : 'mid';

  const tap = (who: 'a' | 'b', opt: 0 | 1) => {
    life = tapLife(life, who, opt);
  };
  const closeChapter = () => {
    life = resolveChapter(life, seed);
  };
  const advance = () => {
    life = nextChapter(life, seed);
  };
</script>

<div class="life" data-testid="life" data-phase={life.phase} data-veil={veil}>
  <header class="top">
    <button class="exit" type="button" data-testid="life-exit" onclick={onclose}>Back</button>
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
      <p class="who">{veil === 'a' ? (names.a || 'Player one') : veil === 'b' ? (names.b || 'Player two') : ''}</p>
      <p class="label">your objective for this life — read it, then hide it</p>
      <p class="obj" data-testid="life-obj-{veil}">{veil === 'b' ? life.objectives.b.text : life.objectives.a.text}</p>
      <p class="hint">Your partner never sees this. Neither of you is told the other's.</p>
      {#if carryLine(carry)}
        <p class="carry" data-testid="life-carry">{carryLine(carry)}</p>
        <button class="ghost small" type="button" data-testid="life-carry-clear" onclick={clearCarry}>Forget what you carried</button>
      {/if}
      <button
        class="primary"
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
  {:else if life.phase === 'decide' && life.current}
    <div class="decide">
    <p class="chapter-eye">{life.chapter + 1} of 14</p>
    <p class="event" data-testid="life-event">{life.current.text}</p>
    {#if life.forcedNext}
      <p class="forced" data-testid="life-forced">This chapter was not a choice — you ran out.</p>
    {/if}

    <div class="hands">
      {#each ['a', 'b'] as const as who}
        <section class="hand" data-testid="life-hand-{who}" aria-label={who === 'a' ? (names.a || 'player one') : (names.b || 'player two')}>
          <span class="who">{who === 'a' ? 'You' : 'Them'}</span>
          {#each [0, 1] as opt}
            <button
              class="opt"
              class:picked={life.taps[who] === opt}
              type="button"
              data-testid="life-{who}-{opt}"
              onclick={() => tap(who, opt as 0 | 1)}
            >{life.current?.options[opt].label}</button>
          {/each}
        </section>
      {/each}
    </div>

    <button class="primary wide" type="button" data-testid="life-close-chapter" disabled={!bothIn} onclick={closeChapter}>
      {bothIn ? 'Close the chapter' : 'Both of you choose'}
    </button>
    </div>
  {:else if life.phase === 'chapter'}
    <div class="outcome" data-testid="life-outcome">
      <p class="line">{life.lastOutcome}</p>
      <div class="meters">
        {#each RESOURCES as r}
          <div class="meter {tone(r, life.resources[r])}">
            <span class="ic" aria-hidden="true">{resIcon[r]}</span>
            <span class="val" data-testid="life-res-{r}">{life.resources[r]}</span>
            <span class="nm">{resLabel[r]}</span>
          </div>
        {/each}
      </div>
      {#if life.forcedNext === 'burnout'}<p class="forced">You have nothing left. Next chapter is not yours to choose.</p>{/if}
      {#if life.forcedNext === 'broke'}<p class="forced">The money is gone. Next chapter is not yours to choose.</p>{/if}
      <button class="primary" type="button" data-testid="life-next" onclick={advance}>Next chapter</button>
    </div>
  {:else if life.phase === 'end' && profile}
    <div class="record" data-testid="life-record">
      <p class="years" data-testid="life-years">{profile.years}</p>
      <p class="epilogue" data-testid="life-epilogue">{life.epilogue}</p>
      <div class="meters">
        {#each RESOURCES as r}
          <div class="meter {tone(r, profile.resources[r])}">
            <span class="ic" aria-hidden="true">{resIcon[r]}</span>
            <span class="val">{profile.resources[r]}</span>
            <span class="nm">{resLabel[r]}</span>
          </div>
        {/each}
      </div>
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
      <div class="actions">
        <button class="primary" type="button" data-testid="life-again" onclick={newLife}>Another life</button>
        <button class="ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .life { display: flex; flex-direction: column; gap: 12px; width: min(100%, 640px); margin: 0 auto; padding: clamp(12px, 3vmin, 26px); min-height: 100%; box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .age { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }

  .veil { display: flex; flex-direction: column; gap: 10px; align-items: center; text-align: center; justify-content: center; flex: 1; }
  .decide { display: flex; flex-direction: column; gap: 12px; flex: 1; justify-content: center; width: 100%; }
  .outcome { display: flex; flex-direction: column; gap: 12px; flex: 1; justify-content: center; }
  .veil .who { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .label { margin: 0; font-size: 13px; color: var(--ink-dim); }
  .obj { margin: 4px 0; font-size: clamp(20px, 4.6vmin, 28px); line-height: 1.3; max-width: 24ch; }
  .hint { margin: 0; font-size: 12px; color: var(--ink-dim); max-width: 34ch; }
  .carry { margin: 4px 0 0; max-width: 36ch; font-size: 12.5px; color: var(--gold, #ffc46b); }
  .ghost.small { min-height: 44px; padding: 0 14px; font-size: 12.5px; }

  .chapter-eye { margin: 0; text-align: center; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
  .event { margin: 2px 0 0; text-align: center; font-size: clamp(17px, 3.6vmin, 22px); line-height: 1.3; }
  .forced { margin: 0; text-align: center; font-size: 12px; color: var(--gold, #ffc46b); }

  .hands { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .hand { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); }
  .hand .who { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); text-align: center; }
  .opt { min-height: 64px; border-radius: 12px; border: 1px solid var(--edge-strong); background: rgba(255,255,255,0.04); color: var(--ink); font: inherit; font-size: 14px; line-height: 1.25; padding: 10px; cursor: pointer; }
  .opt.picked { border-color: var(--ember); background: rgba(255,107,53,0.16); }

  .primary { min-height: 52px; padding: 0 18px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: default; }
  .primary.wide { width: 100%; }
  .ghost { min-height: 52px; padding: 0 18px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }

  .meters { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .meter { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 4px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07); }
  .meter .ic { font-size: 13px; color: var(--ink-dim); }
  .meter .val { font-size: 20px; font-weight: 700; }
  .meter .nm { font-size: 10px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-dim); }
  .meter.good .val { color: var(--good, #7ec98a); }
  .meter.bad .val { color: var(--p2, #ff3d6e); }

  .record { display: flex; flex-direction: column; gap: 8px; }
  .years { margin: 0; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ink-dim); }
  .epilogue { margin: 0 0 4px; font-size: clamp(17px, 3.4vmin, 21px); line-height: 1.35; }
  h2 { margin: 10px 0 2px; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .exposure, .objective { margin: 0; font-size: 14px; line-height: 1.4; }
  .objective b { color: var(--ink-dim); text-transform: uppercase; font-size: 11px; letter-spacing: 0.08em; }
  .objective:not(.met) b { color: var(--p2, #ff3d6e); }
  .question { margin: 12px 0 4px; font-size: 16px; font-style: italic; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; }

  @media (max-height: 480px) and (min-width: 640px) {
    .life { gap: 8px; padding: 10px 16px; }
    .event { font-size: 16px; }
    .opt { min-height: 48px; font-size: 13px; }
    .veil { margin-top: 2vh; }
  }
</style>
