<script lang="ts">
  // Cascade — both partners tap their own half. Matching keeps the chain alive; a split costs a
  // thread and is remembered (fragments → anchors). See src/lib/minigames/cascade.ts for the rules
  // and docs/minigames.md for the design.
  import CoachLine from './CoachLine.svelte';
  //
  // Rules that matter in this file:
  //  - the two halves are SEPARATE tap targets, so neither partner can see the other's choice first
  //  - the exit button is never captured by the tap surface
  //  - nothing is colour-only: the chain count and the thread count are both numbers
  //  - prefers-reduced-motion removes the pulse, not the game
  import {
    initRun,
    begin,
    tap,
    advance,
    windowMs,
    mergeRecord,
    anchorsFromRecord,
    sanitizeRecord,
    resultLine,
    endBeat,
    tickBeat,
    actFor,
    GOAL_CHAIN,
    anchorLine,
    START_THREAD,
    type CascadeState,
    type Category,
  } from '../../lib/minigames/cascade';
  import EmberThread from '../EmberThread.svelte';
  import { tick } from 'svelte';
  import { recordFinishedRun } from '../../lib/themes';
  import { noteStorageWrite } from '../../lib/game.svelte';

  let { onclose, oncomplete, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; names?: { a: string; b: string } } = $props();

  const RECORD_KEY = 'ember:cascade:record';

  const loadRecord = (): Record<string, number> => {
    try {
      const raw = localStorage.getItem(RECORD_KEY);
      // sanitize: a corrupt/imported record (negative or huge counts) must
      // not crash the mount — Array(count) on -1 threw RangeError here
      return raw ? sanitizeRecord(JSON.parse(raw)) : {};
    } catch {
      // benign read: private mode/corrupt — empty record, no state change
      return {};
    }
  };

  const savedRecord = loadRecord();

  // Anchors come from the record this device already has. Computed once per mount: the record only
  // changes when a run ends, and a run just ending does not need to re-bias the run in progress.
  const anchors: Category[] = anchorsFromRecord(savedRecord);

  let run: CascadeState = $state(initRun());
  let seed = $state(1);

  let savedRun = $state(-1);
  // Anchors from the save effect's merge. The result view must not merge
  // again from the already-saved record: that double-counted this run's
  // splits (and would now double-decay everything else).
  let mergedAnchors = $state<Category[] | null>(null);

  const progress = $derived(run.current ? Math.min(1, run.eventAge / windowMs(run.chain)) : 0);

  // One clock. 40ms is fine-grained enough for a 650ms window and cheap enough for the WebView.
  $effect(() => {
    if (run.phase !== 'run' && run.phase !== 'beat') return;
    const id = setInterval(() => {
      if (run.phase === 'run') {
        run = advance(run, 40, seed, anchors);
      } else if (run.phase === 'beat') {
        const t = tickBeat(run, 40);
        run = t.beatOver ? endBeat(t.state, seed, anchors) : t.state;
      }
    }, 40);
    return () => clearInterval(id);
  });

  // Persist ONCE per finished run (not inside a derived, which must not have side effects).
  $effect(() => {
    if (run.phase !== 'result') return;
    if (savedRun === seed) return;
    savedRun = seed;
    recordFinishedRun(run); // D1: counts-only theme record (never answer text)
    const merged = mergeRecord(loadRecord(), run);
    mergedAnchors = merged.anchors;
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(merged.record));
      noteStorageWrite(true, RECORD_KEY);
    } catch {
      noteStorageWrite(false, RECORD_KEY);
    }
  });

  // D2: completion (result phase, win or lose) hands back ONE card through the
  // night's normal draw. Fires once per run; the exit button never calls this.
  let awardedRun = -1;
  $effect(() => {
    if (run.phase !== 'result' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });

  const start = () => {
    mergedAnchors = null;
    seed = Math.floor(Math.random() * 1e6);
    run = begin(initRun(), seed, anchors);
  };

  const press = (who: 'a' | 'b', option: 0 | 1) => {
    if (run.phase !== 'run' || run.taps[who] !== null) return;
    const next = tap(run, who, option);
    // Both picks in: resolve NOW. Waiting out the window only gave the second tapper time to
    // read the first pick off the shared screen and copy it.
    run = next.taps.a !== null && next.taps.b !== null ? advance(next, windowMs(next.chain), seed, anchors) : next;
  };

  // The result view needs the anchors INCLUDING this run's, so it recomputes from the live record.
  const finish = $derived.by(() => {
    if (run.phase !== 'result') return null;
    const anchorsNow = mergedAnchors ?? mergeRecord(loadRecord(), run).anchors;
    return { line: resultLine(run, anchorsNow), anchors: anchorsNow };
  });

  // fix200 #79: timed choices were invisible to screen readers — the event
  // and options swapped with no live region, both halves' buttons had
  // identical names, and phase changes unmounted the focused button.
  const announcement = $derived(
    run.phase === 'run' && run.current
      ? `${run.current.text} Choices: ${run.current.options[0]} or ${run.current.options[1]}. Chain ${run.chain} of ${GOAL_CHAIN}.`
      : run.phase === 'beat' && run.lastBeat
        ? `${run.lastBeat.matched ? 'You matched.' : run.lastBeat.a === null || run.lastBeat.b === null ? 'Silence.' : 'You split.'} Chain ${run.chain}, thread ${run.thread}.`
        : run.phase === 'result'
          ? `${run.won ? 'You did it.' : 'It broke.'} Longest chain ${run.best}.`
          : '',
  );
  $effect(() => {
    const phase = run.phase;
    if (phase === 'intro') return;
    void tick().then(() => {
      const active = document.activeElement;
      if (active && active !== document.body) return;
      const target = document.querySelector<HTMLElement>(
        phase === 'run' ? '[data-testid="cascade-a-0"]'
        : phase === 'beat' ? '[data-testid="cascade-beat"]'
        : '[data-testid="cascade-back-night"]',
      );
      if (target) {
        if (target.tabIndex < 0 && target.tagName !== 'BUTTON') target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    });
  });
</script>

<div class="cascade" data-testid="cascade" data-phase={run.phase}>
  <header class="mg-top">
    <button class="exit mg-exit" type="button" data-testid="cascade-exit" onclick={onclose}>Back</button>
    <div class="meters">
      <span class="act" data-testid="cascade-act">{actFor(run.chain).label}</span>
      <span class="chain" data-testid="cascade-chain">chain <b>{run.chain}</b> / {GOAL_CHAIN}</span>
      <span class="thread" role="meter" aria-label="Threads left" aria-valuemin="0" aria-valuemax={START_THREAD} aria-valuenow={run.thread} aria-valuetext={`${run.thread} of ${START_THREAD}`}>
        {#each Array(START_THREAD) as _, i}
          <i class="bead" class:on={i < run.thread}></i>
        {/each}
      </span>
    </div>
  </header>

  <EmberThread id="cascade" energy={run.phase === 'intro' ? 0.32 : run.phase === 'result' ? 0.32 : 0.78} />
  <p class="sr-only" role="status" aria-live="polite" aria-atomic="true" data-testid="cascade-announcer">{announcement}</p>

  {#if run.phase === 'intro'}
    <div class="turn mg-panel intro">
      <h1 class="mg-title">Cascade</h1>
      <CoachLine gameId="cascade" />
      <p class="mg-rule-wide">
        One screen, two thumbs. You each get the same two choices — <b>tap the same one</b> and the
        chain grows. Split, and a thread snaps.
      </p>
      <p class="rule dim">Three threads. The longer the chain, the faster it comes.</p>
      {#if anchors.length}
        <p class="anchor" data-testid="cascade-anchor-intro">{anchorLine(anchors)}</p>
      {/if}
      <button class="begin" type="button" data-testid="cascade-begin" onclick={start}>Begin</button>
    </div>
  {:else if run.phase === 'run' && run.current}
    <p class="event" data-testid="cascade-event">{run.current.text}</p>
    <div class="window" aria-hidden="true"><div class="window-fill" style="transform: scaleX({1 - progress})"></div></div>

    <div class="hands">
      {#each ['a', 'b'] as const as who}
        <section class="hand" data-testid="cascade-hand-{who}" aria-label={who === 'a' ? (names.a || 'player one') : (names.b || 'player two')}>
          <span class="mg-who">{who === 'a' ? 'You' : 'Them'}{run.taps[who] !== null ? ' · locked ✓' : ''}</span>
          {#each [0, 1] as opt}
            <button
              class="opt"
              class:locked={run.taps[who] !== null}
              aria-disabled={run.taps[who] !== null}
              type="button"
              data-testid="cascade-{who}-{opt}"
              aria-label={`${who === 'a' ? (names.a || 'Player one') : (names.b || 'Player two')}: ${run.current?.options[opt]}${run.current?.stakes[opt] === 'bold' ? ', bold' : ''}`}
              onclick={() => press(who as 'a' | 'b', opt as 0 | 1)}
            >
              {run.current?.options[opt]}
              {#if run.current?.stakes[opt] === 'bold'}
                <em class="stake" data-testid="cascade-bold-{who}-{opt}">bold</em>
              {/if}
            </button>
          {/each}
        </section>
      {/each}
    </div>
  {:else if run.phase === 'beat' && run.lastBeat}
    <div class="beat" class:matched={run.lastBeat.matched} data-testid="cascade-beat">
      <p class="beat-line">{run.lastBeat.event.text}</p>
      <div class="beat-choices">
        <span class="pick" data-testid="cascade-beat-a">{run.lastBeat.a === null ? 'no pick' : run.lastBeat.event.options[run.lastBeat.a]}</span>
        <span class="mark" class:same={run.lastBeat.matched}>{run.lastBeat.matched ? '✓' : '✗'}<span class="sr-only">{run.lastBeat.matched ? 'you matched' : run.lastBeat.a === null || run.lastBeat.b === null ? 'silence' : 'you split'}</span></span>
        <span class="pick" data-testid="cascade-beat-b">{run.lastBeat.b === null ? 'no pick' : run.lastBeat.event.options[run.lastBeat.b]}</span>
      </div>
      <p class="beat-verdict">{run.lastBeat.matched ? 'the same' : run.lastBeat.a === null || run.lastBeat.b === null ? 'silence — two threads' : 'not the same'}</p>
    </div>
  {:else if run.phase === 'result' && finish}
    <div class="turn mg-panel result">
      <p class="outcome mg-outcome" data-testid="cascade-outcome">{run.won ? 'You did it' : 'It broke'}</p>
      <p class="big" data-testid="cascade-best">{run.best}</p>
      <p class="sub">longest chain</p>
      <p class="mg-line" data-testid="cascade-result">{finish.line}</p>
      {#if finish.anchors.length}
        <p class="anchor" data-testid="cascade-anchor">{anchorLine(finish.anchors)}</p>
      {/if}
      <div class="actions mg-actions">
        <!-- the night is the payoff: returning to it is the primary action, replaying the game is not -->
        <button class="begin" type="button" data-testid="cascade-back-night" onclick={onclose}>Back to the night</button>
        <button class="exit2 mg-ghost" type="button" data-testid="cascade-again" onclick={start}>Again</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .cascade {
    display: flex;
    flex-direction: column;
    gap: 14px;
    width: min(100%, 640px);
    margin: 0 auto;
    padding: clamp(12px, 3vmin, 28px);
    min-height: 100%;
    box-sizing: border-box;
  }
  .sr-only { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
  .exit:hover { color: var(--ink); }
  .meters { display: flex; align-items: center; gap: 14px; }
  .act { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
  .chain { font-size: 13px; color: var(--ink-dim); }
  .beat { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; }
  .beat-line { margin: 0; font-size: 15px; color: var(--ink-dim); max-width: 30ch; }
  .beat-choices { display: flex; align-items: center; gap: 14px; }
  .pick { font-size: clamp(16px, 4vmin, 21px); padding: 10px 14px; border-radius: 12px; border: 1px solid var(--edge-strong); }
  .mark { font-size: 24px; color: var(--p2, #c25a72); }
  .mark.same { color: var(--good, #7ec98a); }
  .beat-verdict { margin: 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .chain b { color: var(--ink); font-size: 16px; }
  .thread { display: inline-flex; gap: 6px; }
  .bead { width: 10px; height: 10px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 14%, transparent); }
  .bead.on { background: var(--ember); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 0 0 1px rgba(0, 0, 0, 0.35); }
  .rule.dim { color: var(--ink-dim); font-size: 13.5px; }
  .anchor { margin: 0; max-width: 40ch; font-size: 13px; color: var(--gold); }

  .begin {
    min-height: 52px;
    min-width: 160px;
    margin-top: 6px;
    border-radius: var(--cta-radius);
    border: 1px solid var(--cta-border);
    background: var(--cta-bg);
    color: var(--cta-ink);
    font: inherit;
    font-family: var(--font-display);
    font-size: 16px;
    font-weight: 700;
    box-shadow: var(--cta-shadow);
    cursor: pointer;
  }

  .event { margin: 4px 0 0; text-align: center; font-size: clamp(17px, 3.4vmin, 22px); line-height: 1.3; }
  .window { height: 4px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
  .window-fill { height: 100%; width: 100%; background: var(--ember); transform-origin: left; /* scaleX only, no width transition - 40ms tick = sawtooth + reverse sweep on event reset */ }

  .hands { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; min-height: 0; }
  .hand { display: flex; flex-direction: column; justify-content: center; gap: 8px; padding: 10px; border-radius: 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); }
  .opt {
    /* 44px floor, 132px ceiling: six panels of one short phrase at 320 used to read as empty boxes */
    flex: 1;
    max-height: 132px;
    min-height: 56px;
    border-radius: 12px;
    border: 1px solid var(--edge-strong);
    background: rgba(255, 255, 255, 0.04);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    line-height: 1.25;
    padding: 8px;
    cursor: pointer;
  }
  .opt.locked{opacity:.55}
  /* the stake is part of the decision, so it is on the button, not in a legend */
  .stake { display: block; margin-top: 4px; font-size: 11px; font-style: normal; letter-spacing: 0.12em;
    text-transform: uppercase; color: var(--gold); }

  .big { margin: 0; font-size: clamp(52px, 14vmin, 96px); line-height: 1; font-weight: 800; }
  .sub { margin: -6px 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }

  @media (max-height: 480px) and (min-width: 640px) {
    .cascade { gap: 8px; padding: 10px 16px; }
    .event { font-size: 16px; }
    .opt { min-height: 44px; font-size: 13px; }
    .big { font-size: 56px; }
  }
</style>
