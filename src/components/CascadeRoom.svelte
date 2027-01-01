<script lang="ts">
  /**
   * Cascade, on two phones.
   *
   * Renders a pure projection of the shared room log. Both phones compute the same round origin, deadline and
   * abandon moment from the store's stamps, so no phone has to tell the other it gave up. The partner's choice
   * stays hidden until the beat.
   */
  import { codeSeed, openSend, readySend, tapSend, revealDue, projectCascade, retryDelayMs, type CascadeRoomView } from '../lib/net/games/cascade-room';
  import { GOAL_CHAIN, START_THREAD } from '../lib/minigames/cascade';
  import { RoomClient } from '../lib/net/transport';
  import { resetProposeSend, partnerResetProposed } from '../lib/net/games/payoff-claim';
  import type { Seat } from '../lib/net/room';
  import { getIdentity, rememberRoom, syncPartnerLastAt } from '../lib/net/session';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: CascadeRoomView = $state(projectCascade([], seat, Date.now(), codeSeed(code)));
  let error = $state('');
  let busy = $state(false);
  let nowMs = $state(Date.now());
  let openInFlight = $state<number | null>(null);
  let revealInFlight = $state<number | null>(null);
  // Failed auto-open/reveal retries back off (retryDelayMs) instead of
  // re-firing on the next recompute tick against a stale board.
  let openAttempts = $state<Record<number, number>>({});
  let openRetryAt = $state(0);
  let revealAttempts = $state<Record<number, number>>({});
  let revealRetryAt = $state(0);
  // A round's clock starts at its `open`, so opening is starting the game. Never auto-open before
  // the first sync+pull (the initial empty projection always "needs" round 0, even mid-game) and
  // never while the partner seat is empty: creating a room used to burn the whole run — three
  // threads in ~10s — before the code could even be shared.
  let ready = $state(false);
  let partnerHere = $state(false);

  let seenResetSeq = -1;
  const recompute = () => {
    nowMs = client.storeNow();
    // A partner's Again (reset) must not inherit this run's retry backoff.
    const resetSeq = client.events.reduce((m, e) => (e.type === 'reset' ? Math.max(m, e.seq) : m), -1);
    if (resetSeq !== seenResetSeq) {
      seenResetSeq = resetSeq;
      openAttempts = {};
      revealAttempts = {};
      openRetryAt = 0;
      revealRetryAt = 0;
      openInFlight = null;
      revealInFlight = null;
    }
    partnerHere = client.bothSeated;
    view = projectCascade(client.events, seat, nowMs, codeSeed(code));
    if (openInFlight !== null && (!view.needOpen || view.round > openInFlight)) {
      openInFlight = null;
    }
  };

  const refresh = async () => {
    let fresh: { seat: 'a' | 'b'; at: number }[] = [];
    try {
      fresh = await client.catchUp();
    } catch (e) {
      error = String((e as Error).message ?? e);
      return;
    }
    error = client.lastError ?? '';
    await syncPartnerLastAt(code, seat, fresh);
    recompute();
    const identity = await getIdentity();
    const stored = identity.rooms.find((r) => r.code === code);
    if (stored) {
      const cursor = client.position.cursor;
      if (stored.cursor !== cursor) {
        await rememberRoom(identity, {
          code,
          seat,
          cursor,
          turn: null,
          game: stored.game,
          joinedAt: stored.joinedAt,
          lastAt: Date.now(),
        });
      }
    }
  };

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
      return true;
    } catch (e) {
      error = String((e as Error).message ?? e);
      return false;
    } finally {
      busy = false;
    }
  };

  const openRound = (round: number) =>
    act(async () => {
      await sendOrThrow(openSend(round));
    });

  const choose = (option: 0 | 1) => {
    if (view.phase !== 'run' || view.myTap !== null || busy) return;
    const round = view.round;
    return act(async () => {
      await sendOrThrow(tapSend(round, option, client.storeNow()));
    });
  };

  $effect(() => {
    void (async () => {
      try {
        if (typeof client.syncClock === 'function') await client.syncClock();
      } catch (e) {
        error = String((e as Error).message ?? e);
      }
      await refresh();
      ready = true;
      recompute();
    })();
    const stop = client.listen(() => void refresh());
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    const timer = setInterval(recompute, 60);
    // Join broadcasts over SSE, but if realtime is down the creator would wait forever for a
    // partner who already joined — poll while waiting so the gate can actually open.
    let polling = false;
    const waitPoll = setInterval(() => {
      if (partnerHere || polling) return;
      polling = true;
      void refresh().finally(() => {
        polling = false;
      });
    }, 2000);
    return () => {
      stop();
      window.removeEventListener('focus', onFocus);
      clearInterval(timer);
      clearInterval(waitPoll);
    };
  });

  // Auto-open once per projected round. Keep the round marked after a successful
  // send until the projection advances; clear it on failure so a later refresh retries.
  // Presence handshake (#91): announce I'm here once per run segment;
  // round 0 auto-opens only once both phones have.
  let readySentFor = $state(-2);
  $effect(() => {
    if (!ready || busy || view.phase !== 'open' || view.round !== 0 || view.ready[seat]) return;
    if (readySentFor === seenResetSeq) return;
    readySentFor = seenResetSeq;
    void act(async () => { await sendOrThrow(readySend()); }).then((ok) => { if (!ok) readySentFor = -2; });
  });

  $effect(() => {
    // nowMs is read so the backoff gate re-evaluates on the recompute tick.
    if (!ready || !partnerHere || !view.needOpen || busy || openInFlight === view.round || nowMs < openRetryAt) return;
    if (view.round === 0 && !view.bothReady) return; // seated-but-absent partner: do not burn the run
    const round = view.round;
    openInFlight = round;
    void openRound(round).then(async (ok) => {
      if (ok) {
        if (openAttempts[round]) openAttempts = { ...openAttempts, [round]: 0 };
        return;
      }
      if (openInFlight === round) openInFlight = null;
      // The usual failure is losing the auto-open race: the partner's open
      // landed first. Pull before retrying so needOpen can clear; if the
      // board is still stale (realtime down), back off instead of looping.
      await refresh();
      const attempt = (openAttempts[round] ?? 0) + 1;
      openAttempts = { ...openAttempts, [round]: attempt };
      openRetryAt = client.storeNow() + retryDelayMs(attempt - 1);
    });
  });

  // Taps are secret commitments; publish mine once both seats committed or
  // the deadline passes (revealDue decides), exactly once per round.
  $effect(() => {
    if (!ready || busy || nowMs < revealRetryAt) return;
    const due = revealDue(client.events, seat, nowMs, codeSeed(code));
    if (!due) return;
    const round = (due.payload as { round: number }).round;
    if (revealInFlight === round) return;
    revealInFlight = round;
    void act(async () => {
      await sendOrThrow(due);
    }).then(async (ok) => {
      if (ok) return;
      if (revealInFlight === round) revealInFlight = null;
      await refresh();
      const attempt = (revealAttempts[round] ?? 0) + 1;
      revealAttempts = { ...revealAttempts, [round]: attempt };
      revealRetryAt = client.storeNow() + retryDelayMs(attempt - 1);
    });
  });

  // Again is a fresh run on the SAME room code (reset marker), not an exit:
  // exiting left a finished room neither phone could restart.
  const again = () =>
    act(async () => {
      await sendOrThrow({ type: 'reset', payload: {} });
      openInFlight = null;
      revealInFlight = null;
      openAttempts = {};
      revealAttempts = {};
      openRetryAt = 0;
      revealRetryAt = 0;
    });

  const exitRoom = () => {
    window.dispatchEvent(new Event('ember:room-closed'));
    onclose();
  };

  const canTap = $derived(view.phase === 'run' && view.myTap === null && !busy);
  const beatText = $derived.by(() => {
    const lb = view.lastBeat;
    if (!lb) return '';
    if (lb.a === null && lb.b === null) return 'nobody tapped';
    return lb.matched ? 'the same' : 'not the same';
  });
  const abandonText = $derived(view.absent === seat ? 'you missed two beats — the round ended.' : 'they missed two beats — the round ended.');
</script>

<div class="croom mg-room-shell" data-testid="cascade-room" data-phase={view.phase} data-round={view.round} data-abandoned={view.abandoned ? 'true' : 'false'}>
  <header class="top mg-room-top">
    <button class="exit mg-exit" type="button" data-testid="cascade-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="cascade-room-code">{code}</span>
    <span class="meta mg-meta" data-testid="cascade-room-meta">{view.phase === 'result' ? 'the run' : `round ${view.round + 1}`}</span>
  </header>

  <div class="tally">
    <span class="stat" data-testid="cascade-room-chain">chain {view.chain} / {GOAL_CHAIN}</span>
    <span class="stat" data-testid="cascade-room-thread">thread {view.thread} / {START_THREAD}</span>
  </div>

  {#if view.phase === 'open'}
    <p class="waiting" data-testid="cascade-room-waiting">{partnerHere && view.bothReady ? 'opening the round…' : partnerHere ? 'waiting for them to open the room — the clock starts when you are both here.' : 'waiting for them to join — share the code above. The clock starts when they arrive.'}</p>
  {:else if view.phase === 'run'}
    <p class="prompt mg-prompt" data-testid="cascade-room-event">{view.event?.text ?? ''}</p>
    {#if view.event}
      <div class="opts">
        {#each [0, 1] as opt}
          <button class="opt" class:opt-off={!canTap || view.myTap !== null} type="button" aria-disabled={!canTap || view.myTap !== null} data-testid="cascade-room-opt-{opt}" aria-label={`${view.event.options[opt]}${view.event.stakes[opt] === 'bold' ? ', bold' : ''}`} onclick={() => choose(opt as 0 | 1)}>
            {view.event.options[opt]}
            {#if view.event.stakes[opt] === 'bold'}<em class="stake" data-testid="cascade-room-bold-{opt}">bold</em>{/if}
          </button>
        {/each}
      </div>
    {/if}
    <p class="partner" data-testid="cascade-room-partner">{view.partnerTapped ? 'they tapped' : 'waiting for them'}</p>
    {#if view.myTap !== null}
      <p class="waiting" data-testid="cascade-room-waiting">you tapped — waiting for them</p>
    {/if}
  {:else if view.phase === 'beat'}
    <p class="prompt mg-prompt" data-testid="cascade-room-event">{view.event?.text ?? ''}</p>
    <p class="beat" data-testid="cascade-room-beat">{beatText}</p>
  {:else if view.phase === 'result'}
    {#if view.abandoned}
      <p class="abandoned" role="status" data-testid="cascade-room-abandoned">{abandonText}</p>
    {:else}
      <p class="beat" data-testid="cascade-room-beat">{beatText}</p>
    {/if}
    <p class="result" data-testid="cascade-room-result">{view.line}</p>
    <button class="primary mg-primary-ink" type="button" disabled={busy} data-testid="cascade-room-again" onclick={again}>Again</button>
  {/if}


  {#if view.phase === 'run' || view.phase === 'beat'}
    {#if partnerResetProposed(client.events, seat)}
      <p class="sub" data-testid="reset-proposed">They want to restart this run.</p>
      <button class="ghost" type="button" disabled={busy} data-testid="reset-consent" onclick={() => void act(async () => { await sendOrThrow({ type: 'reset', payload: {} }); })}>Restart together</button>
    {:else}
      <button class="ghost" type="button" disabled={busy} data-testid="reset-propose" onclick={() => void act(async () => { const snd = resetProposeSend(); await sendOrThrow(snd); })}>Propose restart</button>
    {/if}
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="cascade-room-error">{error}</p>
  {/if}
</div>

<style>
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .tally { display: flex; justify-content: space-between; gap: 8px; }
  .stat { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .opts { display: flex; flex-direction: column; gap: 10px; }
  .opt { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 15px; cursor: pointer; }
  .opt:disabled, .opt.opt-off { opacity: 0.45; cursor: not-allowed; }
  .stake { font-style: normal; font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: var(--ember-soft); margin-left: 8px; }
  .partner { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .waiting { margin: 8px 0; text-align: center; font-size: 15px; }
  .beat { margin: 0; text-align: center; font-size: clamp(20px, 5vmin, 28px); font-weight: 700; }
  .abandoned { margin: 8px 0; text-align: center; font-size: 16px; color: var(--gold); }
  .result { margin: 0; text-align: center; font-size: 16px; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
