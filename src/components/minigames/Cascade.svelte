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
    promoteAnchors,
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
  import { recordFinishedRun } from '../../lib/themes';
  import { noteStorageWrite } from '../../lib/game.svelte';

  let { onclose, oncomplete, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; names?: { a: string; b: string } } = $props();

  const RECORD_KEY = 'ember:cascade:record';

  const loadRecord = (): Record<string, number> => {
    try {
      const raw = localStorage.getItem(RECORD_KEY);
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      // benign read: private mode/corrupt — empty record, no state change
      return {};
    }
  };

  const savedRecord = loadRecord();
  const flatten = (r: Record<string, number>) => Object.keys(r).flatMap((k) => Array(r[k]).fill(k));

  // Anchors come from the record this device already has. Computed once per mount: the record only
  // changes when a run ends, and a run just ending does not need to re-bias the run in progress.
  const anchors: Category[] = promoteAnchors(flatten(savedRecord));

  let run: CascadeState = $state(initRun());
  let seed = $state(1);

  let savedRun = $state(-1);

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
    try {
      localStorage.setItem(RECORD_KEY, JSON.stringify(merged.record));
      noteStorageWrite(true);
    } catch {
      noteStorageWrite(false);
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
    seed = Math.floor(Math.random() * 1e6);
    run = begin(initRun(), seed, anchors);
  };

  const press = (who: 'a' | 'b', option: 0 | 1) => {
    if (run.phase !== 'run') return;
    const next = tap(run, who, option);
    // Both picks in: resolve NOW. Waiting out the window only gave the second tapper time to
    // read the first pick off the shared screen and copy it.
    run = next.taps.a !== null && next.taps.b !== null ? advance(next, windowMs(next.chain), seed, anchors) : next;
  };

  // The result view needs the anchors INCLUDING this run's, so it recomputes from the live record.
  const finish = $derived.by(() => {
    if (run.phase !== 'result') return null;
    const merged = mergeRecord(loadRecord(), run);
    return { line: resultLine(run, merged.anchors), anchors: merged.anchors };
  });
</script>

<div class="cascade" data-testid="cascade" data-phase={run.phase}>
  <header class="top">
    <button class="exit" type="button" data-testid="cascade-exit" onclick={onclose}>Back</button>
    <div class="meters">
      <span class="act" data-testid="cascade-act">{actFor(run.chain).label}</span>
      <span class="chain" data-testid="cascade-chain">chain <b>{run.chain}</b> / {GOAL_CHAIN}</span>
      <span class="thread" aria-label={`thread ${run.thread} of ${START_THREAD}`}>
        {#each Array(START_THREAD) as _, i}
          <i class="bead" class:on={i < run.thread}></i>
        {/each}
      </span>
    </div>
  </header>

  <EmberThread id="cascade" energy={run.phase === 'intro' ? 0.32 : run.phase === 'result' ? 0.32 : 0.78} />

  {#if run.phase === 'intro'}
    <div class="stage mg-panel intro">
      <h1>Cascade</h1>
      <CoachLine gameId="cascade" />
      <p class="rule">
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
    <div class="window" aria-hidden="true"><div class="window-fill" style="width:{(1 - progress) * 100}%"></div></div>

    <div class="hands">
      {#each ['a', 'b'] as const as who}
        <section class="hand" data-testid="cascade-hand-{who}" aria-label={who === 'a' ? (names.a || 'player one') : (names.b || 'player two')}>
          <span class="who">{who === 'a' ? 'You' : 'Them'}{run.taps[who] !== null ? ' · locked ✓' : ''}</span>
          {#each [0, 1] as opt}
            <button
              class="opt"
              class:locked={run.taps[who] !== null}
              disabled={run.taps[who] !== null}
              type="button"
              data-testid="cascade-{who}-{opt}"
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
        <span class="pick" data-testid="cascade-beat-a">{run.lastBeat.event.options[run.lastBeat.a ?? 0]}</span>
        <span class="mark" class:same={run.lastBeat.matched}>{run.lastBeat.matched ? '✓' : '✗'}<span class="sr-only">{run.lastBeat.matched ? 'you matched' : 'you split'}</span></span>
        <span class="pick" data-testid="cascade-beat-b">{run.lastBeat.event.options[run.lastBeat.b ?? 1]}</span>
      </div>
      <p class="beat-verdict">{run.lastBeat.matched ? 'the same' : 'not the same'}</p>
    </div>
  {:else if run.phase === 'result' && finish}
    <div class="stage mg-panel result">
      <p class="outcome" data-testid="cascade-outcome">{run.won ? 'You did it' : 'It broke'}</p>
      <p class="big" data-testid="cascade-best">{run.best}</p>
      <p class="sub">longest chain</p>
      <p class="line" data-testid="cascade-result">{finish.line}</p>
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
  .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .exit {
    min-height: 44px;
    padding: 0 14px;
    border-radius: 12px;
    border: 1px solid var(--edge-strong);
    background: transparent;
    color: var(--ink-dim);
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .exit:hover { color: var(--ink); }
  .meters { display: flex; align-items: center; gap: 14px; }
  .act { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--gold); }
  .chain { font-size: 13px; color: var(--ink-dim); }
  .beat { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; text-align: center; }
  .beat-line { margin: 0; font-size: 15px; color: var(--ink-dim); max-width: 30ch; }
  .beat-choices { display: flex; align-items: center; gap: 14px; }
  .pick { font-size: clamp(16px, 4vmin, 21px); padding: 10px 14px; border-radius: 12px; border: 1px solid var(--edge-strong); }
  .mark { font-size: 24px; color: var(--p2, #ff3d6e); }
  .mark.same { color: var(--good, #7ec98a); }
  .beat-verdict { margin: 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .outcome { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--gold); }
  .chain b { color: var(--ink); font-size: 16px; }
  .thread { display: inline-flex; gap: 6px; }
  .bead { width: 10px; height: 10px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); }
  .bead.on { background: var(--ember); box-shadow: 0 0 8px var(--ember); }

  h1 { margin: 0; font-size: clamp(26px, 6vmin, 38px); }
  .rule { margin: 0; max-width: 42ch; font-size: 15px; line-height: 1.45; color: var(--ink); }
  .rule.dim { color: var(--ink-dim); font-size: 13.5px; }
  .anchor { margin: 0; max-width: 40ch; font-size: 13px; color: var(--gold); }

  .begin {
    min-height: 52px;
    min-width: 160px;
    margin-top: 6px;
    border-radius: 14px;
    border: 0;
    background: linear-gradient(135deg, var(--ember), var(--p2));
    color: #fff;
    font: inherit;
    font-size: 16px;
    font-weight: 700;
    cursor: pointer;
  }

  .event { margin: 4px 0 0; text-align: center; font-size: clamp(17px, 3.4vmin, 22px); line-height: 1.3; }
  .window { height: 4px; border-radius: 999px; background: rgba(255, 255, 255, 0.1); overflow: hidden; }
  .window-fill { height: 100%; background: var(--ember); transition: width 40ms linear; }
  @media (prefers-reduced-motion: reduce) { .window-fill { transition: none; } }

  .hands { flex: 1; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; min-height: 0; }
  .hand { display: flex; flex-direction: column; justify-content: center; gap: 8px; padding: 10px; border-radius: 16px; background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); }
  .who { font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); text-align: center; }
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
  .line { margin: 6px 0 0; font-size: 16px; max-width: 34ch; }

  @media (max-height: 480px) and (min-width: 640px) {
    .cascade { gap: 8px; padding: 10px 16px; }
    .event { font-size: 16px; }
    .opt { min-height: 44px; font-size: 13px; }
    .big { font-size: 56px; }
  }
</style>
