<script lang="ts">
  /**
   * Trade, on two phones.
   *
   * You rank the prompts yourself and that ranking never leaves your phone; the other person only ever sees your
   * PICK. So the negotiation is about two people rather than two value tables a machine dealt them — which is what
   * the one-phone version could not do, because the phone held both tables.
   *
   * Ordering here is buttons, not drag: a couple on a sofa with one thumb each should not have to fight a gesture,
   * and a mis-drop on a private list is unrecoverable.
   */
  import {
    project,
    sendRanking,
    sendPick,
    publishPickAs,
    turnPage,
    waitingLine,
    pointsFor,
    PROMPT_COUNT,
    type TradeView,
    tradeOutcome,
    tradeGoalLine,
    tradeTally,
    TRADE_GOAL,
  } from '../lib/net/games/trade-room';
  import { PROMPTS, ROUNDS } from '../lib/minigames/trade';
  import { RoomClient } from '../lib/net/transport';
  import { syncRoomTurn, syncPartnerLastAt } from '../lib/net/session';
  import type { Seat } from '../lib/net/room';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: TradeView = $state(project([], seat)); // seat is fixed per room mount
  let order: string[] = $state([]);
  let error = $state('');
  let busy = $state(false);

  const refresh = async () => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch (e) {
      error = String((e as Error).message ?? e);
      return;
    }
    // B4 slice 2: catchUp records transport failures instead of throwing; surface honestly.
    error = client.lastError ?? '';
    // Update partner's last event for presence
    await syncPartnerLastAt(code, seat, fresh);
    view = project(client.events, seat);
    void syncRoomTurn(code, view.mine, seat);
    if (!order.length) order = view.round.promptSet.map((p) => p.id);
  };

  $effect(() => {
    void refresh();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
    };
  });

  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join' | 'reset'; payload: unknown }) => {
    const res = await client.send(send.type, send.payload);
    if (!res.ok) throw new Error(res.reason);
  };

  const act = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    busy = true;
    error = '';
    try {
      await fn();
      await refresh();
    } catch (e) {
      error = String((e as Error).message ?? e);
    } finally {
      busy = false;
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    const next = order.slice();
    [next[i], next[j]] = [next[j], next[i]];
    order = next;
  };

  const commitRanking = () => act(async () => {
    const send = sendRanking(view.roundIndex, order);
    await sendOrThrow(send);
  });

  const commitPick = (id: string) => act(async () => {
    for (const send of sendPick(view.roundIndex, id)) await sendOrThrow(send);
  });

  const publish = () => act(async () => {
    if (!view.round.myPick) return;
    await sendOrThrow(publishPickAs(seat, view.roundIndex, view.round.myPick));
  });

  /**
   * Turn the page on the result.
   *
   * The adapter now HOLDS the resolved round on screen until someone asks for the next one — before this, the
   * result flashed past in the same frame as the next ranking, so a couple never learned whether they matched.
   * Either phone may turn it; the move is on the wire, so both advance together.
   */
  const next = () => act(async () => {
    await sendOrThrow(turnPage(view.roundIndex));
  });

  /**
   * Start a fresh run on the SAME room code — the room is not closed, it is reset.
   *
   * The reset is a room-level event: appended like any other event so both phones see it and a phone that has
   * been away still catches up. The room clears its own state (nothing revealed, either seat may move) and every
   * projection drops everything before the marker, so stale rankings and picks cannot leak into the new round.
   * A double-tap is a no-op in practice: the button is disabled while the send is in flight, and even if two
   * resets land, the marker is the same boundary — the new round is fresh either way.
   */
  const reset = () => act(async () => {
    await sendOrThrow({ type: 'reset', payload: {} });
  });

  const textFor = (id: string) => view.round.promptSet.find((p) => p.id === id)?.text ?? id;
  const worth = (id: string) => pointsFor(order, id);
  const iAmFirst = $derived(view.first === seat);
</script>

<div class="troom" data-testid="trade-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top">
    <button class="exit" type="button" data-testid="trade-room-exit" onclick={onclose}>Back</button>
    <h1>Trade</h1>
    <span class="code" data-testid="trade-room-code">{code}</span>
    <span class="meta">{view.done ? 'the tally' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="trade-room" energy={view.phase === 'resolved' ? 0.5 : 0.72} />

  {#if view.phase !== 'end'}
    <p class="line" data-testid="trade-room-line" aria-live="polite">{waitingLine(view)}</p>
  {/if}

  {#if view.phase === 'rank'}
    <p class="sub">Most wanted at the top. Nobody sees this list — not even after the reveal.</p>
    <ol class="rank" data-testid="trade-room-rank">
      {#each order as id, i (id)}
        <li class="rrow">
          <span class="rtext">{textFor(id)}</span>
          <span class="rworth">{i === 0 ? 'top' : `+${worth(id)}`}</span>
          <span class="rmoves">
            <button type="button" data-testid="trade-room-up-{id}" aria-label="move up" disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
            <button type="button" data-testid="trade-room-down-{id}" aria-label="move down" disabled={i === order.length - 1} onclick={() => move(i, 1)}>↓</button>
          </span>
        </li>
      {/each}
    </ol>
    <button class="primary" type="button" disabled={busy} data-testid="trade-room-rank-done" onclick={commitRanking}>That is my order</button>
  {:else if view.phase === 'pick'}
    <p class="sub">Pick the one you want to end up with. They will not see it until you both have chosen.</p>
    <ul class="pick" data-testid="trade-room-pick">
      {#each order as id (id)}
        <li><button type="button" class="pickbtn" disabled={busy} data-testid="trade-room-pick-{id}" onclick={() => commitPick(id)}>{textFor(id)}</button></li>
      {/each}
    </ul>
  {:else if view.phase === 'reveal'}
    <p class="sub">Both picks are in. {iAmFirst ? 'You are the one who opens it this round.' : 'They open theirs first this round.'}</p>
    <button class="primary" type="button" disabled={busy} data-testid="trade-room-publish" onclick={publish}>Show my pick</button>
  {:else if view.phase === 'resolved'}
    <p class="outcome" data-testid="trade-room-outcome">{view.round.outcome === 'agreed' ? `you both chose ${textFor(view.round.myPick ?? '')}` : 'you chose different things — nothing scored'}</p>
    {#if view.round.outcome === 'agreed' && view.round.myValue}
      <p class="worth" data-testid="trade-room-worth">that was worth {view.round.myValue} to you</p>
    {/if}
    <button class="primary" type="button" disabled={busy} data-testid="trade-room-next" onclick={next}>
      {view.roundIndex + 1 < ROUNDS ? 'Next round' : 'Finish the run'}
    </button>
  {:else if view.phase === 'end'}
    <div class="panel" data-testid="trade-room-end">
      <p class="outcome" data-testid="trade-room-end-outcome">{tradeOutcome(view) === 'won' ? 'You did it' : 'Not this time'}</p>
      <p class="line" data-testid="trade-room-end-goal-line">{tradeGoalLine(view)}</p>
      <p class="tally" data-testid="trade-room-end-tally">{tradeTally(view).agreed} agreed · {tradeTally(view).expired} ran out · {tradeTally(view).free} not yet played</p>
      <p class="score" data-testid="trade-room-end-score">your total {view.mineTotal}</p>
      <p class="sub" data-testid="trade-room-end-their-total">their total is their own secret — it never crossed the wire</p>
      <div class="actions">
        <button class="primary" type="button" disabled={busy} data-testid="trade-room-again" onclick={reset}>Again</button>
      </div>
    </div>
  {:else}
    <p class="sub" data-testid="trade-room-waiting">waiting on them</p>
    <button class="ghost" type="button" disabled={busy} data-testid="trade-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="trade-room-history">
      {#each view.rounds as r}
        <li class="hrow">
          <span>r{r.index + 1}</span>
          <span>{r.outcome ?? 'open'}</span>
          <span>{r.myValue !== null ? `+${r.myValue}` : '—'}</span>
        </li>
      {/each}
    </ol>
    <p class="score" data-testid="trade-room-score">your total {view.mineTotal}</p>
  {/if}

  {#if error}<p class="err" role="alert" data-testid="trade-room-error">{error}</p>{/if}
</div>

<style>
  .troom { display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .meta { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .line { margin: 0; text-align: center; font-size: 16px; }
  .sub { margin: 0; text-align: center; font-size: 12.5px; color: var(--ink-dim); max-width: 42ch; align-self: center; }
  .rank, .pick, .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .rrow { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.04); }
  .rtext { font-size: 13.5px; }
  .rworth { font-size: 11px; color: var(--ink-dim); }
  .rmoves { display: flex; gap: 4px; }
  .rmoves button { width: 44px; height: 44px; border-radius: 10px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .rmoves button:disabled { opacity: 0.3; cursor: not-allowed; }
  .pickbtn { width: 100%; min-height: 52px; text-align: left; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; cursor: pointer; }
  .outcome { margin: 4px 0 0; text-align: center; font-size: 17px; }
  .worth { margin: 0; text-align: center; font-size: 13px; color: var(--gold, #ffc46b); }
  .hrow { display: grid; grid-template-columns: 1fr auto auto; gap: 10px; font-size: 12px; color: var(--ink-dim); padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,0.03); }
  .score { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }
  .primary { min-height: 52px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: #fff; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .ghost { min-height: 44px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; cursor: pointer; }
  .actions { display: flex; gap: 10px; justify-content: center; margin-top: 8px; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
