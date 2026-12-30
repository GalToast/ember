<script lang="ts">
  // Hot & Cold — one hides a spot, the other searches by warmth.
  import CoachLine from './CoachLine.svelte';
  //
  // The hider's point lives in the reducer, but the SEEK screen must not render it: the journey asserts the
  // marker is absent from the DOM, not merely invisible. Warmth is a word plus a glow, never colour alone.
  import {
    initGame,
    beginGame,
    hide,
    passVeil,
    confirmHide,
    seek,
    nextRound,
    bandFor,
    heatFor,
    distance,
    score,
    closingLine,
    FOUND_RADIUS,
    MAX_TAPS,
    ROUNDS,
    type GameState,
    type Point,
    chooseDifficulty,
    DIFFICULTIES,
    radiusFor,
    rewardFor,
    payoutLine,
    personPayout,
    TAP_POOL,
    type Difficulty,
  } from '../../lib/minigames/hot-cold';
  import EmberThread from '../EmberThread.svelte';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } } = $props();

  let g: GameState = $state(initGame());
  let awardedRun = -1;

  const round = $derived(g.rounds[g.roundIndex] ?? null);
  const last = $derived(round?.guesses[round.guesses.length - 1] ?? null);
  // the hider's stake, made visible: what this finished round banked, and the running role totals (the hider
  // alternates each round, so the tallies are role-based, not name-based)
  const payout = $derived(payoutLine(g));
  const totals = $derived(personPayout(g));
  const restart = () => {
    awardedRun = -1;
    g = beginGame(initGame());
  };

  const pointFrom = (el: HTMLElement, ev: PointerEvent): Point => {
    const r = el.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
  };

  const onField = (ev: PointerEvent) => {
    const el = ev.currentTarget as HTMLElement;
    const p = pointFrom(el, ev);
    if (g.phase === 'hide' && round?.difficulty) g = hide(g, p);
    else if (g.phase === 'seek') g = seek(g, p);
  };

  // Keyboard path (audit 2026-12-17 #26): the field is one focusable surface with
  // continuous coordinates, so full parity needs a cursor UI that does not exist yet.
  // Enter/Space activates the CENTRE - a real, playable choice - and the label says so.
  const onFieldKey = (ev: KeyboardEvent) => {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    const p = { x: 0.5, y: 0.5 };
    if (g.phase === 'hide' && round?.difficulty) g = hide(g, p);
    else if (g.phase === 'seek') g = seek(g, p);
  };

  const hiderName = $derived(g.hider === 0 ? (names.a || 'player one') : (names.b || 'player two'));
  const seekerName = $derived(g.hider === 0 ? (names.b || 'player two') : (names.a || 'player one'));

  // Fire oncomplete once per natural completion (phase === 'end'), not on again/restart
  $effect(() => {
    if (g.phase !== 'end' || awardedRun === g.roundIndex) return;
    awardedRun = g.roundIndex;
    oncomplete?.();
  });
</script>

<div class="hc mg-shell" data-testid="hot-cold" data-phase={g.phase}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="hot-cold-exit" onclick={onclose}>Back</button>
    <span class="meta" data-testid="hot-cold-meta">
      {g.phase === 'intro'
        ? 'before you start'
        : g.phase === 'end'
          ? 'the tally'
          : `round ${Math.min(g.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}
    </span>
  </header>

  <EmberThread id="hot-cold" energy={g.phase === 'seek' ? 0.78 : g.phase === 'hide' ? 0.5 : 0.32} />

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1>Hot &amp; Cold</h1>
      <CoachLine gameId="hotcold" />
      <p class="rule">One of you hides a spot. The other taps to find it, and all they get is how warm it is.</p>
      <p class="hint">{ROUNDS} rounds, taking turns hiding. You share {TAP_POOL} taps across all {ROUNDS} rounds — a round ends after {MAX_TAPS}, so the goal is to find every spot before the pocket runs out.</p>
      <button class="primary mg-primary" type="button" data-testid="hot-cold-begin" onclick={restart}>Begin</button>
    </div>
  {:else if g.phase === 'hide'}
    <p class="who">{hiderName} hides</p>
    <p class="prompt">Pick how tight a spot you are giving them, then tap where it is.</p>
    <div class="rungs" data-testid="hot-cold-rungs">
      {#each DIFFICULTIES as d}
        <button
          class="rung"
          class:on={round?.difficulty === d.id}
          type="button"
          data-testid="hot-cold-rung-{d.id}"
          onclick={() => (g = chooseDifficulty(g, d.id as Difficulty))}
        >
          <b>{d.id}</b>
          <span>{Math.round(radiusFor(d.id) * 100)}% of the board · worth {rewardFor(d.id)}</span>
        </button>
      {/each}
    </div>
    <p class="prompt">{round?.difficulty ? 'Now tap the spot.' : 'A tight spot is hard to survive and pays more.'}</p>
    <div class="field hide" data-testid="hot-cold-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to hide a spot, or press enter to use the middle">
      {#if round?.hidden}
        <span class="hidden-mark" data-testid="hot-cold-hidden"></span>
      {/if}
    </div>
    <button
      class="primary mg-primary"
      type="button"
      data-testid="hot-cold-hide-done"
      disabled={!round?.hidden}
      onclick={() => (g = confirmHide(g))}
    >Hidden, pass it on</button>
  {:else if g.phase === 'veil'}
    <div class="panel mg-panel">
      <p class="who">Pass the phone</p>
      <p class="rule">{seekerName} searches now. The spot is hidden.</p>
      <button class="primary mg-primary" type="button" data-testid="hot-cold-veil" onclick={() => (g = passVeil(g))}>It is hidden, pass it on</button>
    </div>
  {:else if g.phase === 'seek'}
    <p class="who">{seekerName} searches</p>
    <p class="band" data-testid="hot-cold-band" data-heat={last ? heatFor(last.distance) : 0}>
      {last ? last.band : 'tap anywhere to start'}
      {#if g.lastDelta && g.lastDelta !== 'first'}
        <em class="delta" class:good={g.lastDelta === 'closer' || g.lastDelta === 'found'} data-testid="hot-cold-delta">{g.lastDelta}</em>
      {/if}
      <span class="taps">{g.tapsLeft} taps left</span>
    </p>
    <div class="field" data-testid="hot-cold-field" onpointerdown={onField} onkeydown={onFieldKey} role="button" tabindex="0" aria-label="tap to search, or press enter to search the middle">
      {#each round?.guesses ?? [] as guess, i}
        <span
          class="guess heat-{heatFor(guess.distance)}"
          style="left:{guess.point.x * 100}%; top:{guess.point.y * 100}%"
          data-testid="hot-cold-guess-{i}"
          data-band={guess.band}
        ></span>
      {/each}
      {#if last}
        <span
          class="glow heat-{heatFor(last.distance)}"
          style="left:{last.point.x * 100}%; top:{last.point.y * 100}%; --r:{12 + heatFor(last.distance) * 9}px"
        ></span>
      {/if}
    </div>
  {:else if g.phase === 'reveal' && round?.hidden}
    <p class="result" data-testid="hot-cold-result">
      {round.foundIn ? `Found in ${round.foundIn} taps.` : `Not found in ${MAX_TAPS} taps.`}
    </p>
    {#if payout}
      <p class="payout" data-testid="hc-payout">{payout}</p>
      <p class="payout" data-testid="hc-totals">{names.a || 'player one'} {totals.a} · {names.b || 'player two'} {totals.b}</p>
    {/if}
    <div class="field reveal" data-testid="hot-cold-field">
      <span class="hidden-mark" data-testid="hot-cold-hidden" style="left:{round.hidden.x * 100}%; top:{round.hidden.y * 100}%"></span>
      {#each round.guesses as guess, i}
        <span
          class="guess heat-{heatFor(guess.distance)}"
          style="left:{guess.point.x * 100}%; top:{guess.point.y * 100}%"
          data-testid="hot-cold-guess-{i}"
        ></span>
      {/each}
      <span class="catch" style="left:{round.hidden.x * 100}%; top:{round.hidden.y * 100}%; width:{FOUND_RADIUS * 200}%"></span>
    </div>
    <button class="primary mg-primary" type="button" data-testid="hot-cold-next" onclick={() => (g = nextRound(g))}>
      {g.roundIndex + 1 >= ROUNDS ? 'See the tally' : 'Next round'}
    </button>

  {:else if g.phase === 'end'}
    <div class="panel mg-panel">
      <p class="outcome" data-testid="hot-cold-outcome">{g.won ? 'You found them all' : 'The pocket ran out'}</p>
      <p class="big" data-testid="hot-cold-taps">{score(g).found} / {ROUNDS}</p>
      <p class="of">found · {g.tapsLeft} taps left</p>
      <p class="payout" data-testid="hc-totals">{names.a || 'player one'} {totals.a} · {names.b || 'player two'} {totals.b}</p>
      <p class="line" data-testid="hot-cold-closing">{closingLine(g)}</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary" type="button" data-testid="hot-cold-again" onclick={restart}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .meta { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }

  h1 { margin: 0; font-size: clamp(24px, 5.6vmin, 34px); }
  .rule { margin: 0; max-width: 36ch; font-size: 15px; line-height: 1.45; }
  .hint { margin: 0; max-width: 34ch; font-size: 12.5px; color: var(--ink-dim); }
  .who { margin: 2px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .prompt { margin: 0; text-align: center; font-size: 15px; color: var(--ink-dim); }

  .band { margin: 0; text-align: center; font-size: clamp(20px, 4.6vmin, 26px); display: flex; align-items: baseline; justify-content: center; gap: 12px; }
  .delta { font-size: 12px; font-style: normal; letter-spacing: 0.1em; text-transform: uppercase; color: var(--p2, #ff3d6e); }
  .delta.good { color: var(--good, #7ec98a); }
  .outcome { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--gold); }
  .band .taps { font-size: 12px; letter-spacing: 0.08em; color: var(--ink-dim); }

  .rungs { display: flex; gap: 8px; width: 100%; }
  .rung { flex: 1; min-height: 56px; display: flex; flex-direction: column; gap: 2px; align-items: center; justify-content: center; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; padding: 6px; }
  .rung b { font-size: 14px; text-transform: capitalize; }
  .rung span { font-size: 11px; color: var(--ink-dim); text-align: center; }
  .rung.on { border-color: var(--ember); background: rgba(255,140,80,0.12); }
  .field { position: relative; flex: 1; min-height: 260px; border-radius: 16px; border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.03); touch-action: manipulation; cursor: crosshair; }
  .field.hide { cursor: cell; }
  .field.reveal { cursor: default; min-height: 220px; }

  .hidden-mark { position: absolute; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 999px; border: 2px solid var(--gold); background: rgba(255, 196, 107, 0.25); }
  .guess { position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 999px; border: 1px solid rgba(255, 255, 255, 0.5); }
  /* heat is a size AND a tone: the band word on screen carries the meaning, this carries the feel */
  .guess.heat-5, .guess.heat-4 { background: rgba(255, 107, 53, 0.9); border-color: rgba(255, 196, 107, 0.9); }
  .guess.heat-3 { background: rgba(255, 140, 80, 0.7); }
  .guess.heat-2, .guess.heat-1 { background: rgba(140, 170, 255, 0.6); }
  .guess.heat-0 { background: rgba(160, 160, 170, 0.45); }
  .glow { position: absolute; width: calc(var(--r) * 2); height: calc(var(--r) * 2); margin: calc(var(--r) * -1) 0 0 calc(var(--r) * -1); border-radius: 999px; pointer-events: none; background: radial-gradient(closest-side, rgba(255, 196, 107, 0.55), transparent 75%); }
  .glow.heat-2, .glow.heat-1, .glow.heat-0 { background: radial-gradient(closest-side, rgba(140, 170, 255, 0.35), transparent 75%); }
  .catch { position: absolute; height: 0; margin: 0 0 0 0; border-top: 1px dashed rgba(255, 196, 107, 0.45); transform: translateY(0); }

  .result { margin: 0; text-align: center; font-size: clamp(17px, 3.8vmin, 22px); }
  .payout { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.08em; color: var(--ink-dim); }
  .big { margin: 0; font-size: clamp(46px, 12vmin, 76px); font-weight: 800; line-height: 1; }
  .of { margin: -4px 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .line { margin: 6px 0 0; font-size: 16px; max-width: 34ch; }

  .primary:disabled { opacity: 0.4; cursor: default; }

  @media (max-height: 480px) and (min-width: 640px) {
    .hc { gap: 6px; padding: 8px 14px; }
    .field { min-height: 150px; }
    .panel { margin-top: 0; }
  }
</style>
