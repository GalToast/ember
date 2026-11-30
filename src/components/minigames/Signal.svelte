<script lang="ts">
  // Signal — three dials, two people, one prompt nobody sees the other's answer to.
  //
  // The veil between A and B is the game: A dials and commits, the phone changes hands, B dials blind. The
  // reveal scores per dial (exact = 3, one step = 2, else 0) and names the dial they landed furthest apart on,
  // because that is the thing worth talking about.
  import {
    initSignal,
    beginSignal,
    setDial,
    commit,
    passVeil,
    nextRound,
    agreement,
    closingLine,
    missedLine,
    evidenceFor,
    currentPrompt,
    DIALS,
    DIAL_ORDER,
    ROUNDS,
    GOAL_POINTS,
    won,
    actForRound,
    worstDial,
    type SignalState,
    type Dial,
  } from '../../lib/minigames/signal';
  import EmberThread from '../EmberThread.svelte';

  let { onclose }: { onclose: () => void } = $props();

  let seed = $state(4);
  let g: SignalState = $state(initSignal(4));

  const start = () => {
    seed = Math.floor(Math.random() * 1e6);
    g = beginSignal(initSignal(seed), seed);
  };

  const active = $derived(g.phase === 'a' || g.phase === 'b');
  const round = $derived(g.rounds[g.roundIndex] ?? null);
  const counts = $derived(agreement(g));
  /** The end-screen headline is the dial they landed furthest apart on — a word, never a score. */
  const headlineWord = $derived.by(() => {
    const last = g.rounds.filter((r) => r.score).pop();
    const a = last?.a;
    const b = last?.b;
    if (!a || !b) return 'Nothing played';
    const d = worstDial(a, b);
    const delta = Math.abs(a[d] - b[d]);
    return delta === 0 ? 'Aligned' : d.charAt(0).toUpperCase() + d.slice(1);
  });
  /** Per-dial feedback as language: the points stay in the reducer, where they belong. */
  const gapWord = (pts: number) => (pts === 3 ? 'matched' : pts === 2 ? 'one step' : 'far apart');
</script>

<div class="sig" data-testid="signal" data-phase={g.phase}>
  <header class="top">
    <button class="exit" type="button" data-testid="signal-exit" onclick={onclose}>Back</button>
    <span class="meta" data-testid="signal-meta">
      {g.phase === 'intro'
        ? 'before you start'
        : g.phase === 'end'
          ? 'the reading'
          : `${actForRound(g.roundIndex).label} · round ${Math.min(g.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}
    </span>
  </header>

  <EmberThread id="signal" energy={g.phase === 'intro' ? 0.32 : g.phase === 'end' ? 0.32 : 0.78} />

  {#if g.phase === 'intro'}
    <div class="panel">
      <h1>Signal</h1>
      <p class="rule">One prompt, three dials each. Neither of you sees the other's answer until you both commit.</p>
      <p class="hint">Exact match is three points a dial. One step away is two. Anything further is nothing.</p>
      <button class="primary" type="button" data-testid="signal-begin" onclick={start}>Begin</button>
    </div>
  {:else if active}
    <p class="who" data-testid="signal-who">{g.phase === 'a' ? 'Player one' : 'Player two'}</p>
    <p class="prompt" data-testid="signal-prompt">{currentPrompt(g).text}</p>
    <!-- THE EVIDENCE: you are told two dials and must infer the third. That is what turns a guess into a read. -->
    {@const ev = evidenceFor(currentPrompt(g), g.phase === 'a' ? 'a' : 'b', g.roundIndex)}
    <p class="evidence" data-testid="signal-evidence">
      told {Object.entries(ev.told).map(([k, v]) => `${k} ${v}`).join(' · ')}
      <span class="infer">infer {ev.infer.join(' and ')}</span>
    </p>

    <div class="dials">
      {#each DIAL_ORDER as dial}
        <label class="dial" data-testid="signal-dial-{dial}">
          <span class="row-top"><span class="name">{dial}</span><b class="val" data-testid="signal-value-{dial}">{g.draft[dial]}</b></span>
          <input
            type="range"
            min={DIALS[dial].min}
            max={DIALS[dial].max}
            step="1"
            value={g.draft[dial]}
            aria-label={`${dial}, ${DIALS[dial].low} to ${DIALS[dial].high}`}
            aria-valuetext={`${g.draft[dial]} of ${DIALS[dial].max}`}
            oninput={(e) => (g = setDial(g, dial as Dial, Number((e.currentTarget as HTMLInputElement).value)))}
          />
          <span class="ends"><em>{DIALS[dial].low}</em><em>{DIALS[dial].high}</em></span>
        </label>
      {/each}
    </div>

    <button class="primary" type="button" data-testid="signal-commit" onclick={() => (g = commit(g))}>Lock it in</button>
  {:else if g.phase === 'veil'}
    <div class="panel">
      <p class="who">Pass the phone</p>
      <p class="rule">Player one's dials are hidden. Do not show the screen while you hand it over.</p>
      <button class="primary" type="button" data-testid="signal-pass" onclick={() => (g = passVeil(g))}>It is hidden, pass it on</button>
    </div>
  {:else if g.phase === 'reveal' && round?.score}
    <p class="prompt small" data-testid="signal-reveal-prompt">{currentPrompt(g).text}</p>
    <div class="reveal" data-testid="signal-reveal">
      <!-- whose reading is whose: "6 · 6" alone made the pair ambiguous -->
      <div class="row head" aria-hidden="true">
        <span class="rn"></span>
        <span class="vals">reads · you · them</span>
        <span class="pts">reading</span>
      </div>
      {#each DIAL_ORDER as dial}
        <div class="row" data-testid="signal-score-{dial}">
          <span class="rn">{dial}</span>
          <span class="vals" data-testid="signal-pair-{dial}">{currentPrompt(g).target[dial]} · {round.a?.[dial]} · {round.b?.[dial]}</span>
          <span class="pts">{gapWord(round.score[dial] ?? 0)}</span>
        </div>
      {/each}
      {#if missedLine(g)}
        <p class="gap" data-testid="signal-gap">{missedLine(g)}</p>
      {/if}
    </div>
    <button class="primary" type="button" data-testid="signal-next" onclick={() => (g = nextRound(g, seed))}>
      {g.roundIndex + 1 >= ROUNDS ? 'See the reading' : 'Next prompt'}
    </button>
  {:else if g.phase === 'end'}
    <div class="panel end">
      <p class="outcome" data-testid="signal-outcome">{won(g) ? 'You read the evidence' : 'Not enough landed'}</p>
      <p class="big" data-testid="signal-headline">{headlineWord}</p>
      <p class="of" data-testid="signal-count">{counts.exact} of {counts.played} readings matched</p>
      <p class="line" data-testid="signal-closing">{closingLine(g)}</p>
      <div class="actions">
        <button class="primary" type="button" data-testid="signal-again" onclick={start}>Again</button>
        <button class="ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .sig { display: flex; flex-direction: column; gap: 12px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); min-height: 100%; box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .meta { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }

  .panel { display: flex; flex-direction: column; gap: 12px; align-items: center; text-align: center; justify-content: center; flex: 1; }
  h1 { margin: 0; font-size: clamp(24px, 5.6vmin, 34px); }
  .rule { margin: 0; max-width: 36ch; font-size: 15px; line-height: 1.45; }
  .hint { margin: 0; max-width: 36ch; font-size: 12.5px; color: var(--ink-dim); }
  .who { margin: 2px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .prompt { margin: 0; text-align: center; font-size: clamp(18px, 4vmin, 24px); line-height: 1.3; }

  /* the dials own the middle of the screen: three sliders spread over the space are easier to hit than
     three sliders stacked at the top with a third of the phone empty underneath */
  .dials { display: flex; flex-direction: column; gap: 14px; margin-top: 6px; flex: 1; justify-content: center; }
  .dial { display: flex; flex-direction: column; gap: 6px; }
  .dial .name { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .row-top { display: flex; align-items: baseline; justify-content: space-between; }
  .row-top .val { font-size: 20px; color: var(--ink); }
  .prompt.small { font-size: 14px; color: var(--ink-dim); }
  .evidence { margin: 2px 0 0; text-align: center; font-size: 13px; color: var(--gold, #ffc46b); }
  .evidence .infer { display: block; margin-top: 2px; font-size: 11.5px; letter-spacing: 0.08em;
    text-transform: uppercase; color: var(--ink-dim); }
  .dial input[type='range'] { width: 100%; height: 44px; accent-color: var(--ember); }
  .ends { display: flex; align-items: baseline; justify-content: space-between; font-size: 11.5px; color: var(--ink-dim); }
  .ends b { font-size: 18px; color: var(--ink); }

  .reveal { display: flex; flex-direction: column; gap: 8px; flex: 1; justify-content: center; }
  .row { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; align-items: baseline; padding: 10px 12px; border-radius: 12px; background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.07); }
  .rn { font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .row.head { background: none; border: 0; padding: 0 12px; }
  .row.head .vals, .row.head .pts { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); font-weight: 400; }
  /* word-spacing, not literal spaces: "6·6" read as one number, "6 · 6" reads as two readings */
  .vals { font-size: 18px; font-weight: 700; word-spacing: 0.28em; }
  .pts { font-size: 13px; color: var(--ink-dim); }
  .gap { margin: 6px 0 0; font-size: 15px; text-align: center; }

  .outcome { margin: 0; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--gold, #ffc46b); }
  .big { margin: 0; font-size: clamp(52px, 14vmin, 88px); font-weight: 800; line-height: 1; }
  .of { margin: -6px 0 0; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .line { margin: 6px 0 0; font-size: 16px; max-width: 34ch; }
  .actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }

  .primary { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .ghost { min-height: 52px; padding: 0 18px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }

  @media (max-height: 480px) and (min-width: 640px) {
    .sig { gap: 6px; padding: 8px 14px; }
    .panel { margin-top: 2vh; }
    .dials { gap: 6px; }
    .dial input[type='range'] { height: 32px; }
  }
</style>
