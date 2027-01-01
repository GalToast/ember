<script lang="ts">
  // Trade — three prompts each, ranked in private, then sixty seconds to agree on one.
  import CoachLine from './CoachLine.svelte';
  //
  // The order of the screen is the mechanic: while one player ranks, the other's order is not in the DOM; the
  // negotiation only opens when both are committed. The clock is real, and expiry has a STATED outcome rather
  // than a silent default — the pair can see the fallback rule before it bites.
  import {
    initTrade,
    beginTrade,
    rank,
    completeDraft,
    commitRank,
    passVeil,
    tick,
    settle,
    playRound,
    closingLine,
    tally,
    goalProgress,
    goalLine,
    outcomeOf,
    actForRound,
    presentationFor,
    EACH_GOAL,
    PROMPTS_BY_ID,
    NEGOTIATE_MS,
    ROUNDS,
    type TradeState,
    type PromptId,
  } from '../../lib/minigames/trade';
  import EmberThread from '../EmberThread.svelte';

  let { onclose, oncomplete, onrecord, names = { a: '', b: '' } }: { onclose: () => void; oncomplete?: () => void; onrecord?: (counts: Record<string, number>) => void; names?: { a: string; b: string } } = $props();

  let seed = $state(3);
  let proposer: 0 | 1 = $state(0);
  let g: TradeState = $state(initTrade());
  let awardedRun = -1;

  const start = () => {
    seed = Math.floor(Math.random() * 1e6);
    awardedRun = -1;
    g = beginTrade(initTrade(), seed);
  };

  const round = $derived(g.rounds[g.roundIndex] ?? null);
  const picked = $derived(round?.pick ? PROMPTS_BY_ID[round.pick] : null);

  // The negotiation clock runs from the reveal; 250ms is plenty for a 60s countdown.
  $effect(() => {
    if (g.phase !== 'negotiate' || !round?.talking) return;
    const id = setInterval(() => (g = tick(g, 250)), 250);
    return () => clearInterval(id);
  });

  const move = (id: PromptId, dir: -1 | 1) => {
    const at = g.draft.indexOf(id);
    if (at === -1) return;
    g = rank(g, id, at + dir);
  };

  const seconds = $derived(Math.ceil((round?.msLeft ?? 0) / 1000));
  const t = $derived(tally(g));
  const act = $derived(actForRound(g.roundIndex));
  const gp = $derived(goalProgress(g));
  const outcome = $derived(outcomeOf(g));

  // Fire oncomplete once per natural completion (phase === 'end'), not on again/restart
  $effect(() => {
    if (g.phase !== 'end' || awardedRun === seed) return;
    awardedRun = seed;
    oncomplete?.();
  });
</script>

<div class="trade mg-shell" data-testid="trade" data-phase={g.phase}>
  <header class="top mg-top">
    <button class="exit mg-exit" type="button" data-testid="trade-exit" onclick={onclose}>Back</button>
    <span class="meta mg-meta" data-testid="trade-meta">
      {g.phase === 'intro' ? 'before you start' : g.phase === 'end' ? 'the result' : `${act.label} · round ${Math.min(g.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}
    </span>
  </header>

  <EmberThread id="trade" energy={g.phase === 'negotiate' ? 0.8 : g.phase === 'rank' ? 0.5 : 0.32} />

  {#if g.phase !== 'intro' && g.phase !== 'end'}
    <p class="mg-goal" data-testid="trade-goal">the goal: {EACH_GOAL} each · {names.a || 'player one'} {gp.a} · {names.b || 'player two'} {gp.b}</p>
  {/if}

  {#if g.phase === 'intro'}
    <div class="panel mg-panel">
      <h1 class="mg-title">Trade</h1>
      <CoachLine gameId="trade" />
      <p class="rule mg-rule">Three prompts each, ranked alone in the order you would actually want them. Then a shrinking clock to agree on one: 60s, 45s, 30s.</p>
      <p class="mg-hint">Your ranking is what it is worth to you: first is 3, second 2, third 1. You BOTH have to bank {EACH_GOAL} over three rounds — giving your partner nothing cannot win it. If the clock runs out, the round plays the prompt you both ranked highest and nobody scores it.</p>
      <button class="primary mg-primary" type="button" data-testid="trade-begin" onclick={start}>Begin</button>
    </div>
  {:else if g.phase === 'rank'}
    <p class="who mg-who" data-testid="trade-who">{g.ranker === 0 ? (names.a || 'Player one') : (names.b || 'Player two')} ranks</p>
    <p class="mg-hint">Most wanted first. Reorder until it is honest.</p>

    <ol class="order" data-testid="trade-order">
      {#each g.draft as id, i (id)}
        <li class="row" data-testid="trade-rank-{i}">
          <span class="num">{i + 1}</span>
          <span class="text">{PROMPTS_BY_ID[id].text}<em class="worth" data-testid="trade-worth-{id}">worth {3 - i} to you</em></span>
          <span class="moves">
            <button type="button" class="mv" class:mv-off={i === 0} data-testid="trade-up-{id}" aria-disabled={i === 0} onclick={() => move(id, -1)} aria-label={`Move up: ${PROMPTS_BY_ID[id].text} (rank ${i + 1} of ${g.draft.length})`}>↑</button>
            <button type="button" class="mv" class:mv-off={i === g.draft.length - 1} data-testid="trade-down-{id}" aria-disabled={i === g.draft.length - 1} onclick={() => move(id, 1)} aria-label={`Move down: ${PROMPTS_BY_ID[id].text} (rank ${i + 1} of ${g.draft.length})`}>↓</button>
          </span>
        </li>
      {/each}
    </ol>

    {#if round}
      {@const left = presentationFor(g.seed, g.roundIndex, g.ranker).filter((id) => !g.draft.includes(id))}
      {#if left.length}
        <p class="mg-hint">Still to place:</p>
        <div class="rack">
          {#each left as id (id)}
            <button class="chip" type="button" data-testid="trade-place-{id}" onclick={() => (g = rank(g, id, g.draft.length))}>
{PROMPTS_BY_ID[id].text}
            </button>
          {/each}
        </div>
      {/if}
    {/if}

    <button
      class="primary mg-primary"
      type="button"
      data-testid="trade-commit"
      disabled={g.draft.length === 0}
      onclick={() => (g = commitRank(g.draft.length ? g : completeDraft(g)))}
    >Lock my order</button>
  {:else if g.phase === 'veil'}
    <div class="panel mg-panel">
      <p class="who mg-who">Pass the phone</p>
      <p class="rule mg-rule">Player one's order is hidden. Player two ranks now.</p>
      <button class="mg-primary" type="button" data-testid="trade-veil" onclick={() => (g = passVeil(g))}>It is hidden, pass it on</button>
    </div>
  {:else if g.phase === 'negotiate' && round}
    <p class="clock" data-testid="trade-clock">{seconds}s</p>
    <p class="mg-sub">The clock started at the reveal. Agree on one before it runs out — one of you proposes, the other confirms.</p>

    <div class="orders">
      <div class="side" data-testid="trade-side-a">
        <span class="sidehead">Player one</span>
        {#each round.a ?? [] as id, i}
          <span class="mini" class:top={i === 0}>{PROMPTS_BY_ID[id].text}</span>
        {/each}
      </div>
      <div class="side" data-testid="trade-side-b">
        <span class="sidehead">Player two</span>
        {#each round.b ?? [] as id, i}
          <span class="mini" class:top={i === 0}>{PROMPTS_BY_ID[id].text}</span>
        {/each}
      </div>
    </div>

      <p class="mg-hint" data-testid="trade-proposer">{proposer === 0 ? (names.a || 'Player one') : (names.b || 'Player two')} proposes — tap to switch
        <button type="button" class="mv" data-testid="trade-switch" onclick={() => (proposer = proposer === 0 ? 1 : 0)} aria-label={`Switch proposer to ${proposer === 0 ? (names.b || 'player two') : (names.a || 'player one')}`}>⇄</button></p>
      {#if round.proposal}
        <p class="mg-hint" role="status" data-testid="trade-proposal">{round.proposal.by === 0 ? (names.a || 'Player one') : (names.b || 'Player two')} proposed “{PROMPTS_BY_ID[round.proposal.id].text}” — {round.proposal.by === 0 ? (names.b || 'player two') : (names.a || 'player one')}, tap it to agree, or propose another.</p>
      {/if}
      <div class="rack">
        {#each round.deal as id (id)}
          <!-- fix200 #73: the tap always acts as the CURRENT proposer. The old
               handler flipped the seat to the partner when tapping a proposal,
               so the proposer agreed with themselves and settled solo. -->
          <button class="chip" type="button" data-testid="trade-pick-{id}" onclick={() => (g = settle(g, id, proposer))}>
            {PROMPTS_BY_ID[id].text}{round.proposal?.id === id ? (round.proposal.by === proposer ? ' — waiting for them to agree' : ' — tap to agree') : ''}
          </button>
        {/each}
      </div>
  {:else if g.phase === 'play' && picked}
    <div class="panel mg-panel">
      <p class="who mg-who">{round?.outcome === 'expired' ? 'time ran out' : round?.outcome === 'free' ? 'you wanted the same' : 'you agreed'}</p>
      <p class="played" role="status" data-testid="trade-played">{picked.text}</p>
        {#if round?.scored}
          <p class="worth-line" role="status" data-testid="trade-took">it was worth {round.scored.a} to you and {round.scored.b} to them</p>
        {:else if round?.outcome === 'expired'}
          <p class="worth-line dim" role="status" data-testid="trade-took">the clock ran out — this one scored nothing for either of you</p>
        {/if}
      <p class="mg-hint" data-testid="trade-progress">banked {gp.a} and {gp.b} of {gp.goal} each</p>
      <button class="primary mg-primary" type="button" data-testid="trade-next" onclick={() => (g = playRound(g))}>
        {g.roundIndex + 1 >= ROUNDS ? 'See the tally' : 'Next round'}
      </button>
    </div>
  {:else if g.phase === 'end'}
    <div class="panel mg-panel">
      <h2 class="mg-headline" data-testid="trade-outcome">{outcome === 'won' ? 'You did it' : 'Not this time'}</h2>
      <p class="mg-line" data-testid="trade-goal-line">{goalLine(g)}</p>
      <p class="counts" data-testid="trade-counts">{t.free} · {t.agreed} · {t.expired}</p>
      <p class="mg-of">free · agreed · ran out</p>
      <p class="took" data-testid="trade-tally">{names.a || 'player one'} took {t.tookA} · {names.b || 'player two'} took {t.tookB} · {EACH_GOAL} each to win</p>
      <p class="mg-line" data-testid="trade-closing">{closingLine(g)}</p>
      <div class="actions mg-actions">
        <button class="primary mg-primary" type="button" data-testid="trade-again" onclick={start}>Again</button>
        <button class="ghost mg-ghost" type="button" onclick={onclose}>Back to the games</button>
      </div>
    </div>
  {/if}
</div>

<style>

  .order { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .row { display: grid; grid-template-columns: 22px 1fr auto; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); }
  .num { font-size: 13px; color: var(--ink-dim); }
  .text { font-size: 14px; line-height: 1.3; }
  .moves { display: flex; gap: 6px; }
  .mv { min-width: 44px; min-height: 44px; border-radius: 10px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .mv:disabled, .mv.mv-off { opacity: 0.3; cursor: default; }

  .rack { display: flex; flex-direction: column; gap: 8px; }
  .worth { display: inline-block; margin-left: 8px; font-size: 12px; font-style: normal; letter-spacing: 0.06em;
    text-transform: uppercase; color: var(--gold); }
  .worth-line { margin: 0; font-size: 14px; color: var(--gold); }
  .worth-line.dim { color: var(--ink-dim); }
  .took { margin: 2px 0 0; font-size: 14px; color: var(--ink-dim); }
  .chip { min-height: 48px; padding: 10px 12px; border-radius: 12px; border: 1px dashed var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 14px; text-align: left; cursor: pointer; }

  .clock { margin: 4px 0 0; text-align: center; font-size: clamp(34px, 9vmin, 54px); font-weight: 800; line-height: 1; }
  .orders { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .side { display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.03); }
  .sidehead { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .mini { font-size: 12.5px; line-height: 1.3; color: var(--ink-dim); }
  .mini.top { color: var(--ink); font-weight: 700; }

  .played { margin: 0; font-size: clamp(19px, 4.4vmin, 26px); max-width: 30ch; }
  .counts { margin: 0; font-size: clamp(34px, 9vmin, 56px); font-weight: 800; line-height: 1; }

  @media (max-height: 480px) and (min-width: 640px) {
    .trade { gap: 6px; padding: 8px 14px; }
    .mv { min-width: 44px; min-height: 44px; }
  }
</style>