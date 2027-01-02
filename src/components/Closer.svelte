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

  import { tick } from 'svelte';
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

  // Stage transitions unmount the focused control (Begin -> run, timer ->
  // reveal, Done -> close), stranding keyboard/SR focus on <body> with no
  // announcement (audit #88). On a stage CHANGE (not mount — App owns the
  // arrival focus), land focus on the new stage's primary action; the live
  // region below speaks the stage. Reveal/close lines already role=status.
  let prevStage: CloserStage | null = null;
  $effect(() => {
    const s = stage;
    if (prevStage === null || prevStage === s) { prevStage = s; return; }
    prevStage = s;
    void tick().then(() => {
      const sel = s === 'run'
        ? '[data-testid="closer-tap"], [data-testid="closer-skip"]'
        : s === 'reveal' ? '[data-testid="closer-done"]'
        : s === 'close' ? '[data-testid="closer-back"]'
        : '[data-testid="closer-begin"], [data-testid="closer-comfort-hands"]';
      document.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    });
  });
  const stageAnnounce = $derived(
    stage === 'intro' ? `${def.name}. ${def.intro}`
    : stage === 'run' ? (prompt ?? `${def.name} — go.`)
    : '',
  );
</script>

{#if def.kind === 'minigame' && minigame}{@const MiniGame = minigame.component}
    <!-- A minigame owns its own stages, timer and result screen. The prompt runner below would box a
         mechanic into a card layout, so it is bypassed entirely. Dispatch is data (minigames/registry),
         not an if-chain: two lanes adding two games must not edit the same line. -->
    <MiniGame onclose={() => (onleave ?? onskip)()} {oncomplete} {onrecord} {names} />
{:else}
<div class="closer" data-testid="closer-screen" data-game={game} data-stage={stage}>
  <p class="sr-only" aria-live="polite" aria-atomic="true" data-testid="closer-announce">{stageAnnounce}</p>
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
  {#if stage !== 'intro'}<h1 class="sr-only">{def.name}</h1>{/if}
  {#if stage === 'intro'}
    <div class="closer-card" data-testid="closer-intro">
      <h1 class="game-name display">{def.name}</h1>
      <p class="intro-line dim">{def.intro}</p>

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
      <p class="timer"><span data-testid="closer-timer">{round.secondsLeft}</span><span class="timer-unit dim">seconds left</span></p>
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
  /* Closer in setup's language: tall shell-stock card owning the screen
     (AgeGate/Pause), jeweller's hairline + cut diamond on its top rule,
     serif voice, living ember glow. Token colours only (games-frame
     contract); the ember thread above keeps its pinned SVG. */
  .closer { flex: 1; min-height: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 12px; padding: 20px; text-align: center; z-index: 1; overflow-y: auto; }
  /* auto margins, not justify-content: centre — a long prompt taller than the
     phone keeps its top reachable instead of clipped above the scroll origin. */
  .closer-inner { margin-block: auto; width: 100%; }
  .closer-thread { width: min(560px,100%); }
  .closer-card { position: relative; width: min(560px,100%);
    min-height: min(540px,72dvh); margin-inline: auto;
    display: flex; flex-direction: column; align-items: center; justify-content: space-evenly;
    gap: 20px; padding: 32px 24px;
    border-radius: var(--r-surface);
    /* r30 matte: opaque cardstock (was a radial warm wash over --shell-stock + a 44px glow),
       gold rim, groove lip, dark foot (same stock as the Splash / AgeGate cards). */
    background: color-mix(in srgb, var(--gold) 6%, var(--bg-2));
    border: 1px solid color-mix(in srgb, var(--gold) 24%, var(--edge));
    box-shadow: var(--shadow-card), inset 0 1px 0 color-mix(in srgb, var(--gold) 22%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--bg) 85%, transparent); }
  /* r30: was a p1→ember-soft→p2 rainbow "neon" top edge. Now a solid brass hairline
     with faded ends, and a flat matte gold diamond (no glow). */
  .closer-card::before { content: ''; position: absolute; inset: -1px 12% auto; height: 1px;
    background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--gold) 65%, transparent) 15%, color-mix(in srgb, var(--gold) 65%, transparent) 85%, transparent);
}
  .closer-card::after { content: ''; position: absolute; top: -4px; left: 50%; width: 7px; height: 7px;
    translate: -50%; rotate: 45deg;
    background: var(--gold); }
  .game-name { font-size: min(10vw,42px); }
  .intro-line { font-family: var(--font-display); font-size: 17px; line-height: 1.5; }
  .comfort-pick { width: 100%; }
  /* r30: sans uppercase label → display-serif italic, same voice as the other intros. */
  .comfort-ask { font-family: var(--font-display); font-style: italic; font-size: 15px; }
  .timer-unit { font-size: 11.5px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }
  .comfort-ask { margin-bottom: 12px; }
  .comfort-ask, .warm-line { color: var(--ember-soft); }
  .comfort-row { display: flex; flex-wrap: wrap; gap: 10px; }
  .comfort-choice { flex: 1 1 30%; padding-inline: 10px; }
  .timer { font-size: min(24vw,96px); font-weight: 700; line-height: 1;
    color: var(--ember-soft); font-variant-numeric: tabular-nums;
    text-shadow: 0 0 34px var(--glow-warm); }
  .timer-unit { display: block; margin-top: 8px; }
  .prompt, .reveal-text, .warm-line { font-family: var(--font-display); font-style: italic; line-height: 1.4; }
  .prompt { font-size: 22px; }
  .rally { display: inline-block; margin-left: 8px; padding: 2px 10px; border-radius: var(--r-pill);
    background: var(--ember-soft); font-size: .6em; }
  .reveal-text, .warm-line { max-width: 30ch; font-size: 27px; font-weight: 560; }
  .closer-actions { display: flex; flex-wrap: wrap; gap: 12px; width: 100%; }
  .closer-actions .btn { flex: 1; padding-inline: 14px; }
  .closer-card > .btn { width: min(100%,340px); }
</style>


