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
    backlabel = 'Back to the night',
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
  const prompt = $derived(runPrompt(game, round));

  // Tap is a mechanic of two games only (hot-cold and in-sync). On every other game a
  // Tap button would be a control that does nothing, which is worse than no control.
  const TAP_GAMES: GameId[] = ['hot-cold', 'in-sync'];
  const canTap = $derived(TAP_GAMES.includes(game));
</script>

<div class="closer" data-testid="closer-screen" data-game={game} data-stage={stage}>
  {#if stage === 'intro'}
    <div class="closer-card" data-testid="closer-intro">
      <h2 class="game-name">{def.name}</h2>
      <p class="intro-line">{def.intro}</p>

      {#if def.touch}
        <div class="comfort-pick" data-testid="closer-comfort">
          <p class="comfort-ask">How do you want to land?</p>
          <div class="comfort-row">
            <button class="chip" onclick={() => { onpickcomfort('hands'); onbegin(); }} data-testid="closer-comfort-hands">Hands</button>
            <button class="chip" onclick={() => { onpickcomfort('shoulder'); onbegin(); }} data-testid="closer-comfort-shoulder">Shoulder</button>
            <button class="chip" onclick={() => { onpickcomfort('close'); onbegin(); }} data-testid="closer-comfort-close">Just close</button>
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
      <p class="timer" data-testid="closer-timer">{round.secondsLeft}</p>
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
      <p class="reveal-text" data-testid="closer-reveal-text">{revealText(game, round)}</p>
      <!-- Done moves to the warm close line, never straight out: the peak-end line
           always comes before the way back. -->
      <button class="btn btn-primary" onclick={onclose} data-testid="closer-done">Done</button>
    </div>

  {:else if stage === 'close'}
    <div class="closer-card" data-testid="closer-close">
      <p class="warm-line" data-testid="closer-warm-line">{warmLine(game)}</p>
      <button class="btn btn-primary" onclick={onclose} data-testid="closer-back">{backlabel}</button>
    </div>
  {/if}
</div>

<style>
  .closer {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    padding: clamp(16px, 4vmin, 32px);
    text-align: center;
    z-index: 1;
  }
  .closer-card {
    width: min(560px, 100%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: clamp(14px, 2.6vmin, 22px);
    padding: clamp(22px, 4.5vmin, 38px);
    border-radius: var(--r-lg);
    background: var(--glass);
    border: 1px solid var(--edge);
    backdrop-filter: blur(24px) saturate(140%);
    -webkit-backdrop-filter: blur(24px) saturate(140%);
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
  .timer {
    margin: 0;
    font-size: clamp(52px, 12vmin, 96px);
    font-weight: 700;
    line-height: 1;
    color: var(--ember-soft);
    font-variant-numeric: tabular-nums;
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
    border-radius: var(--r-pill);
    background: var(--glass-strong);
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
