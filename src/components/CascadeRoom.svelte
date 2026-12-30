<script lang="ts">
  /**
   * Cascade, on two phones.
   *
   * Renders a pure projection of the shared room log. Both phones compute the same round origin, deadline and
   * abandon moment from the store's stamps, so no phone has to tell the other it gave up. The partner's choice
   * stays hidden until the beat.
   */
  import { codeSeed, openSend, tapSend, projectCascade, type CascadeRoomView } from '../lib/net/games/cascade-room';
  import { GOAL_CHAIN, START_THREAD } from '../lib/minigames/cascade';
  import { RoomClient } from '../lib/net/transport';
  import type { Seat } from '../lib/net/room';
  import { getIdentity, rememberRoom, syncPartnerLastAt } from '../lib/net/session';

  let { code, seat, client, onclose }: { code: string; seat: Seat; client: RoomClient; onclose: () => void } = $props();

  // svelte-ignore state_referenced_locally -- seat is fixed per room mount
  let view: CascadeRoomView = $state(projectCascade([], seat, Date.now(), codeSeed(code)));
  let error = $state('');
  let busy = $state(false);
  let nowMs = $state(Date.now());
  let openInFlight = $state<number | null>(null);
  // A round's clock starts at its `open`, so opening is starting the game. Never auto-open before
  // the first sync+pull (the initial empty projection always "needs" round 0, even mid-game) and
  // never while the partner seat is empty: creating a room used to burn the whole run — three
  // threads in ~10s — before the code could even be shared.
  let ready = $state(false);
  let partnerHere = $state(false);

  const recompute = () => {
    nowMs = client.storeNow();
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

  const sendOrThrow = async (send: { type: 'move' | 'secret' | 'reveal' | 'state' | 'seat-join'; payload: unknown }) => {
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
  $effect(() => {
    if (!ready || !partnerHere || !view.needOpen || busy || openInFlight === view.round) return;
    const round = view.round;
    openInFlight = round;
    void openRound(round).then((ok) => {
      if (!ok && openInFlight === round) openInFlight = null;
    });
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

<div class="croom" data-testid="cascade-room" data-phase={view.phase} data-round={view.round} data-abandoned={view.abandoned ? 'true' : 'false'}>
  <header class="top">
    <button class="exit" type="button" data-testid="cascade-room-exit" onclick={exitRoom}>Back</button>
    <span class="code" data-testid="cascade-room-code">{code}</span>
    <span class="meta" data-testid="cascade-room-meta">{view.phase === 'result' ? 'the run' : `round ${view.round + 1}`}</span>
  </header>

  <div class="tally">
    <span class="stat" data-testid="cascade-room-chain">chain {view.chain} / {GOAL_CHAIN}</span>
    <span class="stat" data-testid="cascade-room-thread">thread {view.thread} / {START_THREAD}</span>
  </div>

  {#if view.phase === 'open'}
    <p class="waiting" data-testid="cascade-room-waiting">{partnerHere ? 'opening the round…' : 'waiting for them to join — share the code above. The clock starts when they arrive.'}</p>
  {:else if view.phase === 'run'}
    <p class="prompt" data-testid="cascade-room-event">{view.event?.text ?? ''}</p>
    {#if view.event}
      <div class="opts">
        <button class="opt" type="button" disabled={!canTap || view.myTap !== null} data-testid="cascade-room-opt-0" onclick={() => choose(0)}>
          {view.event.options[0]}
        </button>
        <button class="opt" type="button" disabled={!canTap || view.myTap !== null} data-testid="cascade-room-opt-1" onclick={() => choose(1)}>
          {view.event.options[1]}
        </button>
      </div>
    {/if}
    <p class="partner" data-testid="cascade-room-partner">{view.partnerTapped ? 'they tapped' : 'waiting for them'}</p>
    {#if view.myTap !== null}
      <p class="waiting" data-testid="cascade-room-waiting">you tapped — waiting for them</p>
    {/if}
  {:else if view.phase === 'beat'}
    <p class="prompt" data-testid="cascade-room-event">{view.event?.text ?? ''}</p>
    <p class="beat" data-testid="cascade-room-beat">{beatText}</p>
  {:else if view.phase === 'result'}
    {#if view.abandoned}
      <p class="abandoned" role="status" data-testid="cascade-room-abandoned">{abandonText}</p>
    {:else}
      <p class="beat" data-testid="cascade-room-beat">{beatText}</p>
    {/if}
    <p class="result" data-testid="cascade-room-result">{view.line}</p>
    <button class="primary" type="button" data-testid="cascade-room-again" onclick={exitRoom}>Again</button>
  {/if}

  {#if error}
    <p class="err" role="alert" data-testid="cascade-room-error">{error}</p>
  {/if}
</div>

<style>
  .croom { display: flex; flex-direction: column; gap: 10px; width: min(100%, 560px); margin: 0 auto; padding: clamp(10px, 2.5vmin, 22px); box-sizing: border-box; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .exit { min-height: 44px; padding: 0 14px; border-radius: 12px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink-dim); font: inherit; font-size: 13px; cursor: pointer; }
  .code { font-size: 15px; font-weight: 800; letter-spacing: 0.18em; }
  .meta { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .tally { display: flex; justify-content: space-between; gap: 8px; }
  .stat { font-size: 12px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ink-dim); }
  .prompt { margin: 0; text-align: center; font-size: clamp(18px, 4vmin, 24px); line-height: 1.3; }
  .opts { display: flex; flex-direction: column; gap: 10px; }
  .opt { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 1px solid var(--edge-strong); background: transparent; color: var(--ink); font: inherit; font-size: 15px; cursor: pointer; }
  .opt:disabled { opacity: 0.45; cursor: not-allowed; }
  .partner { margin: 0; text-align: center; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ink-dim); }
  .waiting { margin: 8px 0; text-align: center; font-size: 15px; }
  .beat { margin: 0; text-align: center; font-size: clamp(20px, 5vmin, 28px); font-weight: 700; }
  .abandoned { margin: 8px 0; text-align: center; font-size: 16px; color: var(--gold); }
  .result { margin: 0; text-align: center; font-size: 16px; }
  .primary { min-height: 52px; padding: 0 20px; border-radius: 14px; border: 0; background: linear-gradient(135deg, var(--ember), var(--p2)); color: var(--ink); font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; }
  .primary:disabled { opacity: 0.45; cursor: not-allowed; }
  .err { margin: 0; font-size: 13px; color: var(--bad); }
</style>
