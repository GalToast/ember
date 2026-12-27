<script lang="ts">
  // A closeness / teamwork / togetherness round.
  //
  // House style (CONTENT-GUIDE.md): the work is smuggled inside joy. The framing line
  // comes from content/games.json, the warm line comes from the same place, and the
  // controls are plain words. Nothing here explains the exercise.
  //
  // ONE WRITER: the reducer owns the countdown and the rally count. This component
  // renders `round` and asks the reducer to advance it. The previous build kept a
  // SECOND local copy of the timer and mutated it — two timers drift the moment one
  // of them misses a tick, and the number on screen stops matching the number the
  // state machine thinks it has.

  import { GAMES, runPrompt, revealText, warmLine } from '../lib/closer';
  import { minigameFor } from '../lib/minigames/registry';
  import type { GameId, CloserStage, CloserRound } from '../lib/closer';

  let {
    game,
    stage,
    round,
    onbegin,
    ontick,
    onpickcomfort,
    ontap,
    onclose,
    onskip,
    onleave,
    oncomplete,
    onrecord,
    backlabel = 'Back to the night',
    names = { a: '', b: '' },
  }: {
    game: GameId;
    stage: CloserStage;
    round: CloserRound;
    onbegin: () => void;
    ontick: () => void;
    onpickcomfort: (value: 'hands' | 'shoulder' | 'close') => void;
    ontap: () => void;
    onclose: () => void;
    onskip: () => void;
    names?: { a: string; b: string };
    /** minigames leave directly: their own result screen is the peak-end line */
    onleave?: () => void;
    /** D2: a minigame completed (natural end) — App deals the answer card */
    oncomplete?: () => void;
    /** D5: A Life book entry — called once per completed life */
    onrecord?: (counts: Record<string, number>) => void;
    /** where the exit button says it goes — the night, or the games hub */
    backlabel?: string;
  } = $props();

  // One tick per second while the round is live. The reducer decides what happens at
  // zero (reveal or close); this component only asks for the next second.
  $effect(() => {
    if (stage !== 'run') return;
    const id = setInterval(() => ontick(), 1000);
    return () => clearInterval(id);
  });

  const def = $derived(GAMES[game]);
  const minigame = $derived(minigameFor(game));
  const prompt = $derived(runPrompt(game, round));

  // The thread's energy is the round's own clock — the only live number this screen
  // owns. It wakes as the timer drains (the room warming), sits quiet on the intro,
  // and comes up warm on the two closing beats. Nothing else here animates.
  const drained = $derived(
    stage === 'run'
      ? 1 - Math.min(1, Math.max(0, round.secondsLeft / Math.max(1, round.secondsTotal)))
      : 0,
  );
  const energyLevel = $derived(
    stage === 'run' ? 0.3 + 0.6 * drained : stage === 'intro' ? 0.28 : 0.82,
  );
  const energy = $derived(energyLevel.toFixed(2));
  /** whose beat it is — lights that end of the thread, dims the other */
  const turn = $derived(round.turn ?? null);

  // Tap is a mechanic of hot-cold only in the prompt-runner; the other tap games own
  // their own screens (Stack has its own tap buttons). A Tap button that does nothing
  // is worse than no control.
  const TAP_GAMES: GameId[] = ['hot-cold'];
  const canTap = $derived(TAP_GAMES.includes(game));
</script>

{#if def.kind === 'minigame' && minigame}{@const MiniGame = minigame.component}
    <!-- A minigame owns its own stages, timer and result screen. The prompt runner below would box a
         mechanic into a card layout, so it is bypassed entirely. Dispatch is data (minigames/registry),
         not an if-chain: two lanes adding two games must not edit the same line. -->
    <MiniGame onclose={() => (onleave ?? onskip)()} {oncomplete} {onrecord} {names} />
{:else}
<div class="closer" data-testid="closer-screen" data-game={game} data-stage={stage}>
  <!-- the ember thread, here as the connector the round hangs from: p1 on the left,
       p2 on the right, and the lit end is whose beat it is. -->
  <div class="ethread closer-thread" data-testid="ember-thread" data-turn={turn} style="--thread-energy:{energy}">
    <svg class="ethread-svg" viewBox="0 0 100 26" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="ethread-grad-closer" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="var(--thread-a)" />
          <stop offset="0.44" stop-color="var(--thread-mid-a)" />
          <stop offset="0.56" stop-color="var(--thread-mid-b)" />
          <stop offset="1" stop-color="var(--thread-b)" />
        </linearGradient>
      </defs>
      <path class="ethread-line" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" stroke="url(#ethread-grad-closer)" />
      <path class="ethread-spark" d="M0 15 C 22 8, 38 8, 50 13 S 78 18, 100 15" pathLength="100" />
    </svg>
    <span class="ethread-cap from" aria-hidden="true"></span>
    <span class="ethread-cap to" aria-hidden="true"></span>
  </div>

  <div class="closer-inner">
  {#if stage === 'intro'}
    <div class="closer-card" data-testid="closer-intro">
      <h1 class="game-name">{def.name}</h1>
      <p class="intro-line">{def.intro}</p>

      {#if def.touch}
        <div class="comfort-pick" data-testid="closer-comfort">
          <p class="comfort-ask">How do you want to land?</p>
          <div class="comfort-row">
            <!-- Audit 2026-12-22 #29: Skip was visually brighter than the real choices.
                 The comfort pick is the actual way in, so it wears the primary weight. -->
            <button class="btn btn-primary comfort-choice" onclick={() => { onpickcomfort('hands'); onbegin(); }} data-testid="closer-comfort-hands">Hands</button>
            <button class="btn btn-primary comfort-choice" onclick={() => { onpickcomfort('shoulder'); onbegin(); }} data-testid="closer-comfort-shoulder">Shoulder</button>
            <button class="btn btn-primary comfort-choice" onclick={() => { onpickcomfort('close'); onbegin(); }} data-testid="closer-comfort-close">Just close</button>
          </div>
        </div>
      {/if}

      <div class="closer-actions">
        <!-- For a touch game the comfort pick IS the way in: choosing how you want to
             land is not a preference to collect, it is the consent step. Skip stays
             free and visible on every game. -->
        {#if !def.touch}
          <button class="btn btn-primary" onclick={onbegin} data-testid="closer-begin">Begin</button>
        {/if}
        <button class="btn btn-ghost" onclick={onskip} data-testid="closer-skip-intro">Skip this one</button>
      </div>
    </div>

  {:else if stage === 'run'}
    <div class="closer-card" data-testid="closer-run">
      <!-- Audit 2026-12-22 #29: a bare number ("68") read as dead decoration. The unit
           sits under the digits; closer-timer keeps the bare number for existing probes. -->
      <p class="timer"><span data-testid="closer-timer">{round.secondsLeft}</span><span class="timer-unit">seconds left</span></p>
      {#if prompt}
        <p class="prompt" data-testid="closer-prompt">{prompt}</p>
      {/if}
      <div class="closer-actions">
        {#if canTap}
          <button class="btn btn-primary" onclick={ontap} data-testid="closer-tap">
            Tap{#if round.rally > 0}<span class="rally">{round.rally}</span>{/if}
          </button>
        {/if}
        <button class="btn btn-ghost" onclick={onskip} data-testid="closer-skip">Skip</button>
      </div>
    </div>

  {:else if stage === 'reveal'}
    <div class="closer-card" data-testid="closer-reveal">
      <p class="reveal-text" role="status" data-testid="closer-reveal-text">{revealText(game, round)}</p>
      <!-- Done moves to the warm close line, never straight out: the peak-end line
           always comes before the way back. -->
      <button class="btn btn-primary" onclick={onclose} data-testid="closer-done">Done</button>
    </div>

  {:else if stage === 'close'}
    <div class="closer-card" data-testid="closer-close">
      <p class="warm-line" role="status" data-testid="closer-warm-line">{warmLine(game)}</p>
      <button class="btn btn-primary" onclick={onclose} data-testid="closer-back">{backlabel}</button>
    </div>
  {/if}
  </div>
</div>
{/if}


<style>
  .closer {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: clamp(8px, 1.6vmin, 14px);
    padding: clamp(16px, 4vmin, 32px);
    text-align: center;
    z-index: 1;
    overflow-y: auto;
  }
  /* auto margins rather than justify-content: centre — when a long prompt makes the
     column taller than the phone, the top stays reachable instead of being clipped
     above the scroll origin (the classic flex-centring overflow bug). */
  .closer-inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(14px, 2.6vmin, 22px);
    margin-block: auto;
    width: 100%;
  }
  .closer-thread {
    flex: none;
    width: min(560px, 100%);
  }
  .closer-card {
    width: min(560px, 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(14px, 2.6vmin, 22px);
    padding: clamp(22px, 4.5vmin, 38px);
    border-radius: var(--r-lg);
    /* Matte paper/ink — opaque cardstock, de-glassed; token-only per games-frame-contract. */
    background: linear-gradient(180deg, color-mix(in srgb, var(--bg) 88%, var(--ember-soft)), var(--bg));
    border: 1px solid var(--edge);
    /* physical-tabletop: no frosted blur; solid inked surface */
  }
  .game-name {
    margin: 0;
    font-size: clamp(26px, 5vmin, 40px);
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--ink);
  }
  .intro-line {
    margin: 0;
    font-size: clamp(15px, 2.2vmin, 19px);
    line-height: 1.5;
    color: var(--ink-dim);
  }
  .comfort-ask {
    margin: 0 0 10px;
    font-size: 12px;
    font-weight: 800;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .comfort-row { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; }
  .comfort-choice { min-height: 48px; min-width: 88px; }
  .timer {
    margin: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    font-family: var(--font-display);
    font-size: clamp(52px, 12vmin, 96px);
    font-weight: 600;
    line-height: 1;
    color: var(--ink);
    text-shadow: 0 1px 0 color-mix(in srgb, var(--ink) 10%, transparent);
    font-variant-numeric: tabular-nums;
  }
  .timer-unit {
    font-family: var(--font-display);
    font-variant: small-caps;
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: var(--ink-dim);
  }
  .prompt {
    margin: 0;
    font-size: clamp(17px, 2.8vmin, 24px);
    line-height: 1.4;
    color: var(--ink);
  }
  .rally {
    display: inline-block;
    margin-left: 8px;
    padding: 2px 10px;
    border-radius: 3px;
    background: var(--shell-stock);
    border: 1px solid var(--edge);
    font-size: 0.6em;
    vertical-align: middle;
  }
  .reveal-text,
  .warm-line {
    margin: 0;
    font-size: clamp(19px, 3vmin, 26px);
    line-height: 1.4;
    color: var(--ink);
  }
  .warm-line { color: var(--ember-soft); }
  .closer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    justify-content: center;
    align-items: center;
  }
</style>
