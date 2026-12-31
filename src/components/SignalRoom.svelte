<script lang="ts">
  /**
   * Signal, on two phones.
   *
   * This component renders a PROJECTION of the room and nothing else: it never holds the partner's target, because
   * the transport never sends it. The one thing it must get right is honesty in the waiting states — a phone that
   * is waiting on the other person should say so plainly and never pretend to know more than it does.
   *
   * The surface is deliberately the same three dials as the one-phone game, so the rule is unchanged; only the
   * direction the information travels is.
   */
  import {
    project,
    openRound,
    setGuess,
    revealTarget,
    claimForfeit,
    waitingLine,
    type SignalView,
  } from '../lib/net/games/signal-room';
  import { DIAL_ORDER, DIALS, ROUNDS, GOAL, type Dial, type Readings } from '../lib/minigames/signal';
  import { RoomClient } from '../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import { roomSeed, type Seat } from '../lib/net/room';
  import { rememberRoom, getIdentity, syncPartnerLastAt } from '../lib/net/session';
  import EmberThread from './EmberThread.svelte';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: SignalView = $state(project([], seat, roomSeed(code, 'signal'))); // seat is fixed per room mount
  let draft: Readings = $state({ heat: 5, pace: 3, closeness: 3 });
  /** which run/round/role the draft belongs to — a new one starts clean, so
   * last round's target/guess is never prefilled into this round's dials */
  let draftKey = '';
  let error = $state('');
  let busy = $state(false);

  const refresh = async () => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch (e) {
      // a room that is gone (or a store that is down) must say so, not throw into an effect
      error = String((e as Error).message ?? e);
      return;
    }
    // B4 slice 2: catchUp records transport failures instead of throwing; surface honestly.
    error = client.lastError ?? '';
    // Update partner's last event for presence
    await syncPartnerLastAt(code, seat, fresh);
    view = project(client.events, seat, roomSeed(code, 'signal'), Date.now());
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    const key = `${resetSeq}:${view.roundIndex}:${view.phase === 'psychic' ? 'set' : view.phase === 'guess' ? 'guess' : ''}`;
    if (key !== draftKey) {
      draftKey = key;
      if (view.phase === 'psychic' || view.phase === 'guess') draft = { heat: 5, pace: 3, closeness: 3 };
    }
    /**
     * ONE WRITE for cursor and turn.
     *
     * These were two: syncRoomTurn wrote the turn, then this block wrote the cursor using a `stored` snapshot taken
     * BEFORE that write — so the second write put the old turn back. Two writers, one record, last one wins with stale
     * data. The home screen then said "it is on you" forever, which is the one thing it must get right.
     */
    const identity = await getIdentity();
    const stored = identity.rooms.find((r) => r.code === code);
    if (stored) {
      const turn: 'a' | 'b' = view.mine ? seat : seat === 'a' ? 'b' : 'a';
      const cursor = client.position.cursor;
      if (stored.cursor !== cursor || stored.turn !== turn) {
        // NARROW, never a spread of a snapshot: the queue writes from the CURRENT record, and a spread would
        // hand it stale values for fields this surface never meant to touch.
        await rememberRoom(identity, { code, seat, cursor, turn, game: stored.game, joinedAt: stored.joinedAt, lastAt: Date.now() });
      }
    }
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

  const set = (dial: Dial, value: number) => (draft = { ...draft, [dial]: value });

  /**
   * A rejected send must be LOUD. RoomClient.send returns {ok:false} instead of throwing, so the first version of
   * this surface swallowed refusals entirely: a tap did nothing, with no error and no clue — the same silent-
   * rejection class that cost time in the adapters. Every send goes through here.
   */
  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join' | 'reset'; payload: unknown }) => {
    const res = await client.send(send.type, send.payload);
    if (!res.ok) throw new Error(res.reason);
  };

  const act = async (fn: () => Promise<unknown>): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    error = '';
    try {
      await fn();
      await refresh();
    } catch (e) {
      error = String((e as Error).message ?? e);
      // A refused send may mean the event already landed (lost ack): pull
      // so the board shows the landed state instead of a stale retry loop.
      const shown = error;
      await refresh();
      if (!error) error = shown;
      return false;
    } finally {
      busy = false;
    }
    return true;
  };

  const sendTarget = () =>
    act(async () => {
      const [given, secret] = openRound(view.roundIndex, draft);
      // The secret is the send that recovers a given-only round: attempt it
      // even when the identical given is refused (spaced retry), or the
      // refusal would brick the round before the secret is ever tried.
      let givenError: unknown = null;
      try {
        await sendOrThrow(given);
      } catch (e) {
        givenError = e;
      }
      await sendOrThrow(secret);
      void givenError; // secret landed: the given refusal was the retry shape, not a failure
    });

  const sendGuess = () =>
    act(async () => {
      // the told dials are fixed by the psychic; only the hidden ones are the reader's to choose
      const merged: Readings = { ...draft };
      for (const d of view.hints) {
        const given = view.given[d];
        if (typeof given === 'number') merged[d] = given;
      }
      const send = setGuess(view.roundIndex, merged);
      await sendOrThrow(send);
    });

  const doReveal = () =>
    act(async () => {
      const own = view.target;
      if (!own) return;
      const send = revealTarget(seat, view.roundIndex, own);
      await sendOrThrow(send);
    });

  // The reveal has been withheld past the claim window: settle at full marks
  // instead of waiting forever on the seat who knows the score.
  // Again is a fresh run on the SAME room code (reset marker), not an exit.
  const again = () =>
    act(async () => {
      await sendOrThrow({ type: 'reset', payload: {} });
    });

  const claim = () =>
    act(async () => {
      await sendOrThrow(claimForfeit(view.roundIndex));
    });

  // A forfeited round's target can still be published late (#95): send it
  // once when I next open the room; a failure clears the mark after a
  // pause so a later refresh retries instead of stranding it.
  let lateRevealSent = $state<Record<number, boolean>>({});
  $effect(() => {
    const owed = view.lateRevealOwed;
    if (!owed || lateRevealSent[owed.round] || busy) return;
    lateRevealSent = { ...lateRevealSent, [owed.round]: true };
    void act(async () => {
      await sendOrThrow(revealTarget(seat, owed.round, owed.target));
    }).then((ok) => {
      if (!ok) setTimeout(() => { lateRevealSent = { ...lateRevealSent, [owed.round]: false }; }, 3000);
    });
  });

  const isPsychic = $derived(view.psychic === seat);
  const who = $derived(isPsychic ? 'you' : 'they');
  const mineToSet = $derived(view.phase === 'psychic' && view.mine);
  const mineToGuess = $derived(view.phase === 'guess' && view.mine);
  const mineToReveal = $derived(view.phase === 'reveal' && view.mine);
</script>

<div class="sroom mg-room-shell" data-testid="signal-room" data-phase={view.phase} data-round={view.roundIndex}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="signal-room-exit" onclick={onclose}>Back</button>
    <span class="code" data-testid="signal-room-code">{code}</span>
    <span class="meta mg-meta-sm">{view.done ? 'the reading' : `round ${Math.min(view.roundIndex + 1, ROUNDS)} of ${ROUNDS}`}</span>
  </header>

  <EmberThread id="signal-room" energy={view.phase === 'reveal' || view.done ? 0.5 : 0.75} />

  <p class="who mg-who" data-testid="signal-room-who" aria-live="polite">{isPsychic ? 'you mean' : 'they mean'}</p>
  <p class="prompt mg-prompt" data-testid="signal-room-prompt">{view.prompt}</p>

  {#if mineToSet}
    <p class="hint mg-hint-center">Set what this means to you. Their phone will never be sent these numbers — only the dials you hand over.</p>
    <div class="dials">
      {#each DIAL_ORDER as dial}
        <label class="dial" data-testid="signal-room-dial-{dial}">
          <span class="row"><span class="name">{dial}</span><b class="val">{draft[dial]}</b></span>
          <input
            type="range"
            min={DIALS[dial].min}
            max={DIALS[dial].max}
            step="1"
            value={draft[dial]}
            aria-label={`${dial}, ${DIALS[dial].low} to ${DIALS[dial].high}`}
            oninput={(e) => set(dial as Dial, Number((e.currentTarget as HTMLInputElement).value))}
          />
          <span class="ends"><em>{DIALS[dial].low}</em><em>{DIALS[dial].high}</em></span>
        </label>
      {/each}
    </div>
    <p class="note" data-testid="signal-room-giving">they will be told: {view.hints.join(' and ')}</p>
    <button class="primary mg-primary" type="button" disabled={busy} data-testid="signal-room-set" onclick={sendTarget}>
      That is what it means
    </button>
  {:else if mineToGuess}
    <p class="hint mg-hint-center">They gave you {view.hints.join(' and ')}. Read {view.hidden.join(' and ')}.</p>
    <div class="dials">
      {#each DIAL_ORDER as dial}
        {#if view.hints.includes(dial)}
          <div class="dial given" data-testid="signal-room-given-{dial}">
            <span class="row"><span class="name">{dial}</span><b class="val">{view.given[dial]}</b></span>
            <span class="tag">given to you</span>
          </div>
        {:else}
          <label class="dial" data-testid="signal-room-dial-{dial}">
            <span class="row"><span class="name">{dial}</span><b class="val">{draft[dial]}</b></span>
            <input
              type="range"
              min={DIALS[dial].min}
              max={DIALS[dial].max}
              step="1"
              value={draft[dial]}
              aria-label={`${dial}, ${DIALS[dial].low} to ${DIALS[dial].high}`}
              oninput={(e) => set(dial as Dial, Number((e.currentTarget as HTMLInputElement).value))}
            />
            <span class="ends"><em>{DIALS[dial].low}</em><em>{DIALS[dial].high}</em></span>
          </label>
        {/if}
      {/each}
    </div>
    <button class="primary mg-primary" type="button" disabled={busy} data-testid="signal-room-guess" onclick={sendGuess}>
      That is what I read
    </button>
  {:else if mineToReveal}
    <p class="hint mg-hint-center">They have read you. Open your meaning so you both see the same thing.</p>
    <button class="primary mg-primary" type="button" disabled={busy} data-testid="signal-room-reveal" onclick={doReveal}>
      Show them what I meant
    </button>
  {:else}
    <p class="waiting" data-testid="signal-room-waiting">{waitingLine(view) ?? 'waiting'}</p>
    {#if view.canClaimForfeit}
      <p class="hint mg-hint-center">They have not opened their meaning in over a day. Claim the round at full marks?</p>
      <button class="primary mg-primary" type="button" disabled={busy} data-testid="signal-room-claim" onclick={claim}>Claim the round</button>
    {/if}
    {#if view.done}
      <p class="waiting" data-testid="signal-room-verdict" role="status">{view.points >= GOAL ? 'You read each other' : 'Not enough landed'}</p>
      <p class="big" data-testid="signal-room-points">{view.points}</p>
      <p class="of">of a goal of {GOAL} — points of hidden readings landed</p>
      <button class="primary mg-primary" type="button" disabled={busy} data-testid="signal-room-again" onclick={again}>Again</button>
    {/if}
    <button class="ghost mg-room-ghost" type="button" data-testid="signal-room-refresh" onclick={() => void refresh()}>Check again</button>
  {/if}

  {#if view.rounds.length}
    <ol class="history" data-testid="signal-room-history">
      {#each view.rounds as r, i}
        <li class="hrow" class:scored={Boolean(r.score)}>
          <span class="hn">round {r.round + 1}</span>
          <span class="hv">{r.target ? `${r.target.heat}·${r.target.pace}·${r.target.closeness}` : '—'} vs {r.guess ? `${r.guess.heat}·${r.guess.pace}·${r.guess.closeness}` : '—'}</span>
          <span class="hs">{r.score ? Object.values(r.score).reduce((a, b) => a + (b ?? 0), 0) : '—'}</span>
        </li>
      {/each}
    </ol>
  {/if}


  {#if !view.done}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="signal-room-error">{error}</p>
  {/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }

  .note { margin: 0; text-align: center; font-size: 12px; color: var(--gold); }

  .dials { display: flex; flex-direction: column; gap: 12px; }
  .dial { display: flex; flex-direction: column; gap: 6px; }
  .dial.given { opacity: 0.7; }
  .row { display: flex; align-items: baseline; justify-content: space-between; }
  .name { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .val { font-size: 20px; }
  .dial input[type='range'] { width: 100%; height: 44px; accent-color: var(--ember); }
  .ends { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--ink-dim); }
  .tag { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ink-dim); }

  .waiting { margin: 8px 0; text-align: center; font-size: 15px; }
  .big { margin: 0; text-align: center; font-size: 56px; font-weight: 800; line-height: 1; }
  .of { margin: -4px 0 0; text-align: center; font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }

  .history { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .hrow { display: grid; grid-template-columns: 1fr auto auto; gap: 8px; font-size: 12px; color: var(--ink-dim); padding: 4px 8px; border-radius: 8px; background: rgba(255,255,255,0.03); }
  .hrow.scored { color: var(--ink); }
  .hs { font-weight: 700; }

  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
