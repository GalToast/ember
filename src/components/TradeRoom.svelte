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
    claimForfeit,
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
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import { syncRoomTurn, syncPartnerLastAt, isRoomGoneError } from '../lib/net/session';
  import { roomSeed, type Seat } from '../lib/net/room';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: TradeView = $state(project([], seat, roomSeed(code, 'trade'))); // seat is fixed per room mount
  let order: string[] = $state([]);
  /** which round the draft order belongs to; a new round (or a reset) starts from the dealt order */
  let orderRound = $state(-1);
  let orderResetSeq = $state(-1);
  let error = $state('');
  let busy = $state(false);
  /** the store says this room is gone — the honest ended-room panel instead of a stale board */
  let gone = $state(false);
  /** subtle, accessible resync cue — no endless spinner; only an honest "couldn't reach" persists */
  let resyncCue = $state('');
  let cueTimer: ReturnType<typeof setTimeout> | null = null;
  /** ms of the partner's most recent event this client has seen — the presence line is never invented */
  let partnerLastAt = $state(0);

  const clearCueTimer = () => {
    if (cueTimer) { clearTimeout(cueTimer); cueTimer = null; }
  };
  const showCue = (text: string, fade: boolean) => {
    clearCueTimer();
    resyncCue = text;
    if (fade) cueTimer = setTimeout(() => (resyncCue = ''), 2600);
  };
  const relTime = (at: number): string => {
    const ms = Date.now() - at;
    const s = Math.floor(ms / 1000);
    if (s < 45) return 'just now';
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
  };

  const refresh = async (opts: { cue?: boolean } = {}) => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch {
      fresh = []; // catchUp records transport failures in lastError; belt and braces
    }
    if (client.lastError) {
      if (isRoomGoneError(client.lastError)) {
        // The store says the room is gone: stop showing a dead game board, say so plainly.
        gone = true;
        resyncCue = '';
        error = '';
        return;
      }
      // An unreachable store is a different fact from an ended room; say so instead of echoing a network error.
      gone = false;
      error = '';
      showCue('couldn’t reach the room store — showing last known', false);
      return;
    }
    gone = false;
    error = '';
    // Update partner's last event for presence
    await syncPartnerLastAt(code, seat, fresh);
    partnerLastAt = Math.max(0, ...client.events.filter((e) => e.seat !== seat).map((e) => e.at));
    view = project(client.events, seat, roomSeed(code, 'trade'), Date.now());
    void syncRoomTurn(code, view.mine, seat);
    // The ranking draft is per-round AND per-deal: carrying round 1's order
    // into round 2 opened it pre-filled (and the untouched-order discount
    // then priced a draft nobody dealt), a reset restarts it the same way,
    // and each round/reset run deals a new set — a draft naming prompts that
    // are not on this table is re-dealt.
    const dealt = view.round.promptSet.map((p) => p.id);
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    // A committed ranking is in the projection (myRanking): on reload the
    // draft used to fall back to the DEALT order, so the pick list and its
    // worth labels described an order nobody ranked. Restore mine.
    const mine = view.round.myRanking;
    const restored = mine.length === dealt.length && mine.every((id) => dealt.includes(id)) ? mine : null;
    if (restored && (orderRound !== view.roundIndex || orderResetSeq !== resetSeq
        || order.some((id, i) => id !== restored[i]))) {
      order = restored.slice();
      orderRound = view.roundIndex;
      orderResetSeq = resetSeq;
    } else if (!order.length || orderRound !== view.roundIndex || orderResetSeq !== resetSeq
        || order.length !== dealt.length || order.some((id) => !dealt.includes(id))) {
      order = dealt;
      orderRound = view.roundIndex;
      orderResetSeq = resetSeq;
    }
    if (opts.cue) showCue('up to date', true);
  };

  $effect(() => {
    void refresh();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh({ cue: true });
    const onOnline = () => void refresh({ cue: true });
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      clearCueTimer();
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

  /** Leave the room and tell the list to refresh — the hub is still mounted, so it needs the nudge. */
  const exitRoom = () => {
    window.dispatchEvent(new Event('ember:room-closed'));
    onclose();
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
    const [marker, secret] = sendPick(view.roundIndex, id);
    // The secret is the send that recovers a marker-only round: attempt
    // it even when the identical marker is refused (retry budget spent),
    // or the refusal bricks the round before the secret is tried (#81).
    let markerError: unknown = null;
    try { await sendOrThrow(marker); } catch (e) { markerError = e; }
    await sendOrThrow(secret);
    void markerError;
  });

  const publish = () => act(async () => {
    if (!view.round.myPick) return;
    await sendOrThrow(publishPickAs(seat, view.roundIndex, view.round.myPick));
  });

  // The publish/secret has been withheld past the claim window: claim the
  // round — only the claimer scores it — instead of waiting forever.
  const claim = () => act(async () => {
    if (!view.round.myPick) return;
    await sendOrThrow(claimForfeit(view.roundIndex, view.round.myPick));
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

<div class="troom mg-room-shell" data-testid="trade-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="trade-room-exit" onclick={exitRoom}>Back</button>
    <h1>Trade</h1>
    <span class="code" data-testid="trade-room-code">{code}</span>
    <span class="meta mg-meta-sm">{view.done ? 'the tally' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="trade-room" energy={view.phase === 'resolved' ? 0.5 : 0.72} />

  {#if gone}
    <div class="gone-panel mg-gone" data-testid="trade-room-gone" role="alert">
      <p class="gone-title">This room ended</p>
      <p class="gone-line">It may have been deleted, expired, or never existed on the store. Both phones are locked out of it now.</p>
      <button class="primary mg-primary-flush" type="button" data-testid="trade-room-gone-back" onclick={exitRoom}>Back to my rooms</button>
    </div>
  {:else}
    {#if partnerLastAt > 0}
      <p class="presence" data-testid="trade-room-presence">partner last active {relTime(partnerLastAt)}</p>
    {/if}
    {#if resyncCue}
      <p class="resync-cue" role="status" aria-live="polite" data-testid="trade-room-resync">{resyncCue}</p>
    {/if}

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
            <button type="button" class:mv-off={i === 0} data-testid="trade-room-up-{id}" aria-label={`Move up: ${textFor(id)} (rank ${i + 1} of ${order.length})`} aria-disabled={i === 0} onclick={() => move(i, -1)}>↑</button>
            <button type="button" class:mv-off={i === order.length - 1} data-testid="trade-room-down-{id}" aria-label={`Move down: ${textFor(id)} (rank ${i + 1} of ${order.length})`} aria-disabled={i === order.length - 1} onclick={() => move(i, 1)}>↓</button>
          </span>
        </li>
      {/each}
    </ol>
    <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="trade-room-rank-done" onclick={commitRanking}>That is my order</button>
  {:else if view.phase === 'pick'}
    <p class="sub">Pick the one you want to end up with. They will not see it until you both have chosen.</p>
    <ul class="pick" data-testid="trade-room-pick">
      {#each order as id (id)}
        <li><button type="button" class="pickbtn" disabled={busy} data-testid="trade-room-pick-{id}" onclick={() => commitPick(id)}>{textFor(id)}</button></li>
      {/each}
    </ul>
  {:else if view.phase === 'reveal'}
    <p class="sub">Both picks are in. {iAmFirst ? 'You are the one who opens it this round.' : 'They open theirs first this round.'}</p>
    <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="trade-room-publish" onclick={publish}>Show my pick</button>
  {:else if view.phase === 'resolved'}
    <p class="outcome" data-testid="trade-room-outcome">{view.round.outcome === 'agreed' ? `settled on ${textFor(view.round.agreedPick ?? view.round.myPick ?? '')}` : view.round.outcome === 'forfeit' ? (view.round.forfeitedBy === seat ? 'you claimed that round' : 'they claimed that round') : 'you chose different things — nothing scored'}</p>
    <p class="sub" data-testid="trade-room-picks">
      you chose {view.round.myPick ? textFor(view.round.myPick) : '—'} · they chose {view.round.theirPick ? textFor(view.round.theirPick) : 'never opened theirs'}
    </p>
    {#if view.round.myValue}
      <p class="worth" data-testid="trade-room-worth">that was worth {view.round.myValue} to you</p>
    {/if}
    {#if view.iTurned}
      <p class="sub" data-testid="trade-room-turned-waiting">waiting for them to see the result too</p>
    {:else}
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="trade-room-next" onclick={next}>
        {view.roundIndex + 1 < ROUNDS ? 'Next round' : 'Finish the run'}
      </button>
    {/if}
  {:else if view.phase === 'end'}
    <div class="panel" data-testid="trade-room-end">
      <p class="outcome" data-testid="trade-room-end-outcome">{tradeOutcome(view) === 'won' ? 'You did it' : 'Not this time'}</p>
      <p class="line" data-testid="trade-room-end-goal-line">{tradeGoalLine(view)}</p>
      <p class="tally" data-testid="trade-room-end-tally">{tradeTally(view).agreed} agreed · {tradeTally(view).expired} ran out · {tradeTally(view).forfeited} claimed · {tradeTally(view).free} not yet played</p>
      <p class="score mg-score" data-testid="trade-room-end-score">your total {view.mineTotal}</p>
      <p class="sub" data-testid="trade-room-end-their-total">their total is their own secret — it never crossed the wire</p>
      <div class="actions">
        <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="trade-room-again" onclick={reset}>Again</button>
      </div>
    </div>
  {:else}
    <p class="sub" data-testid="trade-room-waiting">waiting on them</p>
    {#if view.canClaimForfeit}
      <p class="sub">They have not opened their pick in over a day. Claim the round — only you score it?</p>
      <button class="primary mg-primary-flush" type="button" disabled={busy} data-testid="trade-room-claim" onclick={claim}>Claim the round</button>
    {/if}
    <button class="ghost mg-room-ghost" type="button" disabled={busy} data-testid="trade-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="trade-room-history">
      {#each view.rounds as r}
        <li class="hrow mg-hrow">
          <span>r{r.index + 1}</span>
          <span>{r.outcome ?? 'open'}</span>
          <span>{r.myValue !== null ? `+${r.myValue}` : '—'}</span>
        </li>
      {/each}
    </ol>
    <p class="score mg-score" data-testid="trade-room-score">your total {view.mineTotal}</p>
  {/if}


  {#if !view.done}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}<p class="err" role="alert" data-testid="trade-room-error">{error}</p>{/if}
  {/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .line { margin: 0; text-align: center; font-size: 16px; }
  .sub { margin: 0; text-align: center; font-size: 12.5px; color: var(--ink-dim); max-width: 42ch; align-self: center; }
  .rank, .pick, .history { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
  .rrow { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; align-items: center; padding: 8px 10px; border-radius: 10px; background: rgba(255,255,255,0.04); }
  .rtext { font-size: 13.5px; }
  .rworth { font-size: 11px; color: var(--ink-dim); }
  .rmoves { display: flex; gap: 4px; }
  .rmoves button { width: 44px; height: 44px; border-radius: 10px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; cursor: pointer; }
  .rmoves button:disabled, .rmoves button.mv-off { opacity: 0.3; cursor: not-allowed; }
  .pickbtn { width: 100%; min-height: 52px; text-align: left; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 13.5px; cursor: pointer; }
  .outcome { margin: 4px 0 0; text-align: center; font-size: 17px; }
  .worth { margin: 0; text-align: center; font-size: 13px; color: var(--gold); }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .actions { display: flex; gap: 10px; justify-content: center; margin-top: 8px; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
  .gone-title { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: 0.02em; }
  .gone-line { margin: 0; font-size: 13px; color: var(--ink-dim); max-width: 38ch; }
  .resync-cue { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.04em; color: var(--ink-dim); }
  .presence { margin: 2px 0 0; text-align: center; font-size: 12px; color: var(--ink-dim); }
</style>
